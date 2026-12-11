#!/usr/bin/env node
/**
 * 0-Token Antigravity Transcript Extractor (extract-transcript.mjs)
 *
 * Extracts a compact structured digest from `transcript.jsonl` (or `transcript_full.jsonl`)
 * for `/rc` (recover-context) 3-axis audits and `/handoff` session transitions.
 * Pure Node ESM, zero external dependencies, works on Windows and WSL/Linux.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const tok = argv[i];
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        flags[tok.slice(2, eq)] = tok.slice(eq + 1);
      } else {
        const key = tok.slice(2);
        const next = argv[i + 1];
        if (next === undefined || next.startsWith('--')) {
          flags[key] = true;
        } else {
          flags[key] = next;
          i++;
        }
      }
    }
  }
  return flags;
}

function candidateBrainRoots() {
  const home = os.homedir();
  const roots = [
    path.join(home, '.gemini', 'antigravity', 'brain'),
    path.join(home, '.gemini', 'antigravity-cli', 'brain'),
    path.join(home, '.gemini', 'antigravity-ide', 'brain'),
  ];
  if (process.env.BESPOKE_BRAIN_DIR) roots.unshift(process.env.BESPOKE_BRAIN_DIR);
  return roots;
}

function findTranscript(conversationId, full) {
  const filename = full ? 'transcript_full.jsonl' : 'transcript.jsonl';
  for (const root of candidateBrainRoots()) {
    const target = path.join(root, conversationId, '.system_generated', 'logs', filename);
    if (fs.existsSync(target)) return target;
  }
  return null;
}

function clip(str, max) {
  const s = String(str || '').replace(/\r/g, '').trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max)}… (+${s.length - max} chars)`;
}

function extractUserRequestText(raw) {
  const m = String(raw || '').match(/<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/);
  return m ? m[1].trim() : String(raw || '').trim();
}

function main() {
  const flags = parseArgs(process.argv.slice(2));
  const conversationId = flags['conversation-id'] || process.env.ANTIGRAVITY_CONVERSATION_ID;
  if (!conversationId && !flags.transcript) {
    console.error('Provide --conversation-id <id> or set ANTIGRAVITY_CONVERSATION_ID.');
    process.exit(2);
  }
  const full = Boolean(flags.full);
  const maxItemChars = Number(flags['max-item-chars']) || 600;
  const transcriptPath = flags.transcript ? path.resolve(flags.transcript) : findTranscript(conversationId, full);
  if (!transcriptPath || !fs.existsSync(transcriptPath)) {
    console.error(`Transcript not found for conversation "${conversationId}" (full=${full}).`);
    process.exit(1);
  }

  const lines = fs.readFileSync(transcriptPath, 'utf8').split(/\r?\n/).filter((l) => l.trim());
  const userRequests = [];
  const askQuestions = [];
  const directEdits = new Map();
  const workerRuns = [];
  const subagents = [];
  const plannerErrors = [];
  const compactions = [];

  let totalInput = 0;
  let totalCacheRead = 0;
  let totalOutput = 0;
  let plannerSteps = 0;
  let latestContextTokens = 0;

  for (const line of lines) {
    let ev;
    try {
      ev = JSON.parse(line);
    } catch {
      continue;
    }

    const step = ev.step_index;
    const ts = ev.created_at || '';

    if (ev.type === 'USER_INPUT' || ev.source === 'USER_EXPLICIT') {
      const raw = String(ev.content || '');
      if (raw.includes('<CONTEXT_SUMMARY>')) {
        compactions.push({ step, ts, summaryPreview: clip(raw, 280) });
      }
      const reqText = extractUserRequestText(raw);
      if (reqText && !reqText.startsWith('<CONTEXT_SUMMARY>')) {
        userRequests.push({ step, ts, text: clip(reqText, maxItemChars) });
      }
    }

    if (ev.content && typeof ev.content === 'string' && ev.content.includes('<CONTEXT_SUMMARY>') && ev.type !== 'USER_INPUT') {
      compactions.push({ step, ts, summaryPreview: clip(ev.content, 240) });
    }

    if (ev.type === 'PLANNER_RESPONSE') {
      plannerSteps++;
      const inp = Number(ev.input_tokens) || 0;
      const cache = Number(ev.cache_read_tokens) || 0;
      const out = Number(ev.output_tokens) || 0;
      totalInput += inp;
      totalCacheRead += cache;
      totalOutput += out;
      if (inp + cache > 0) latestContextTokens = inp + cache;

      if (ev.status === 'ERROR' || ev.error) {
        const tcs = Array.isArray(ev.tool_calls) ? ev.tool_calls.map((t) => t.name).join(', ') : '';
        plannerErrors.push({ step, ts, tools: tcs, error: clip(ev.error || 'ERROR', 240) });
      }

      if (Array.isArray(ev.tool_calls)) {
        for (const tc of ev.tool_calls) {
          const name = tc.name || '';
          const args = tc.args || {};

          if (name === 'write_file' || name === 'edit_file') {
            const p = String(args.Path || args.path || '').replace(/^"|"$/g, '');
            if (p) directEdits.set(p, (directEdits.get(p) || 0) + 1);
          } else if (name === 'ask_question') {
            const qs = Array.isArray(args.questions)
              ? args.questions.map((q) => q.question).join(' | ')
              : clip(JSON.stringify(args), 200);
            askQuestions.push({ step, ts, question: clip(qs, 260) });
          } else if (name === 'invoke_subagent') {
            subagents.push({
              step,
              ts,
              type: String(args.TypeName || '').replace(/^"|"$/g, ''),
              role: String(args.Role || '').replace(/^"|"$/g, ''),
              promptPreview: clip(String(args.Prompt || '').replace(/^"|"$/g, ''), 200),
            });
          } else if (name === 'run_command') {
            const cmd = String(args.CommandLine || '').replace(/^"|"$/g, '');
            if (/\b(bespoke(?:\.mjs)?["']?\s+(?:run|send|spawn)|orch\.mjs|run-worker\.mjs|claude\s+-p|codex\s+exec|agy\s+.*-p)\b/.test(cmd)) {
              workerRuns.push({
                step,
                ts,
                summary: String(args.toolSummary || '').replace(/^"|"$/g, ''),
                cmdPreview: clip(cmd, 240),
              });
            }
          }
        }
      }
    }
  }

  const md = [];
  md.push(`# Context Recovery Digest — \`${conversationId || path.basename(transcriptPath)}\``);
  md.push('');
  md.push(`- **Transcript**: \`${transcriptPath}\``);
  md.push(`- **Total Entries**: ${lines.length} | **Planner Turns**: ${plannerSteps} | **Compactions**: ${compactions.length}`);
  md.push(`- **Latest Turn Context Window**: ~${latestContextTokens.toLocaleString()} tokens`);
  md.push(`- **Cumulative Tokens**: input=${totalInput.toLocaleString()}, cache_read=${totalCacheRead.toLocaleString()}, output=${totalOutput.toLocaleString()}`);
  md.push('');

  md.push(`## 1. Chronological User Requests (${userRequests.length})`);
  if (userRequests.length === 0) {
    md.push('- (none found)');
  } else {
    userRequests.forEach((u, idx) => {
      md.push(`${idx + 1}. **[step ${u.step} · ${u.ts}]** ${u.text.replace(/\n/g, ' ↵ ')}`);
    });
  }
  md.push('');

  if (askQuestions.length > 0) {
    md.push(`## 2. Clarifying Questions Asked (${askQuestions.length})`);
    for (const q of askQuestions) {
      md.push(`- **[step ${q.step}]** ${q.question}`);
    }
    md.push('');
  }

  md.push(`## 3. Direct File Edits (${directEdits.size} unique files)`);
  if (directEdits.size === 0) {
    md.push('- (none)');
  } else {
    for (const [p, cnt] of directEdits.entries()) {
      md.push(`- \`${p}\` (${cnt}x)`);
    }
  }
  md.push('');

  md.push(`## 4. Worker Runs (${workerRuns.length}) & Subagents (${subagents.length})`);
  for (const w of workerRuns) {
    md.push(`- **[Worker · step ${w.step}]** ${w.summary || 'CLI worker'}: \`${w.cmdPreview.replace(/\n/g, ' ')}\``);
  }
  for (const s of subagents) {
    md.push(`- **[Subagent · step ${s.step}]** \`${s.type}\` (${s.role}): ${s.promptPreview.replace(/\n/g, ' ')}`);
  }
  if (workerRuns.length === 0 && subagents.length === 0) md.push('- (none)');
  md.push('');

  if (plannerErrors.length > 0) {
    md.push(`## 5. Planner Errors / Interruptions (${plannerErrors.length})`);
    for (const e of plannerErrors) {
      md.push(`- **[step ${e.step} · ${e.ts}]** tools=[${e.tools}] → \`${e.error}\``);
    }
    md.push('');
  }

  if (compactions.length > 0) {
    md.push(`## 6. Compaction / Checkpoint Events (${compactions.length})`);
    for (const c of compactions) {
      md.push(`- **[step ${c.step} · ${c.ts}]** ${c.summaryPreview.replace(/\n/g, ' ')}`);
    }
    md.push('');
  }

  const digestText = md.join('\n');

  if (flags.out) {
    const outPath = path.resolve(flags.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, digestText, 'utf8');
    console.log(
      JSON.stringify(
        {
          conversationId,
          transcriptPath,
          outPath,
          digestChars: digestText.length,
          recommend_subagent_audit: digestText.length > 12000,
          totalEntries: lines.length,
          plannerSteps,
          latestContextTokens,
          userRequestCount: userRequests.length,
          directFileEditsCount: directEdits.size,
          workerRunsCount: workerRuns.length,
          subagentCount: subagents.length,
          plannerErrorCount: plannerErrors.length,
          compactionCount: compactions.length,
        },
        null,
        2
      )
    );
  } else {
    process.stdout.write(digestText);
  }
}

main();
