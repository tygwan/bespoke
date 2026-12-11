#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  checkAuth, detectEnvironment, findJob, getLogsDir, getSuit, getSuitRoles,
  jobLogs, listJobs, listSuits, loadConfig, numberOption, prepareJob,
  readSessions, startJob, toWslPath, usageError, waitForJob,
} from '../src/index.mjs';

const help = `bespoke — skill-first multi-model runtime

  suits | roles [--suit NAME] [--no-notion] | doctor | status
  run|spawn --role ROLE [--suit NAME] [--no-notion] [--phase impl|verify|test|copy|notion] [--implemented-by ROLE]
      [--task NAME | --continue-task NAME] [--resume ID] [--fork] [--cwd DIR]
      [--effort LEVEL | --thinking LEVEL] [--agents FILE] [--image FILE] [--add-dir DIR]
      [--ui-ux] [--allow-edits] [--no-strict-mcp] [--autocompact SIZE] [--permission-mode MODE]
      [--allowed-tools LIST] [--disallowed-tools LIST] [--timeout SECONDS] [--max-consecutive-errors N]
      [--max-budget-usd USD] [--max-output-chars N] [--format json|md]
      [--prompt TEXT | --prompt-file FILE | --stdin] [--wait] [--dry-run]
  send --id JOB|TASK|SESSION [--wait] [prompt and run options]
  wait --id ID[,ID...] [--timeout SECONDS] | logs --id ID | inspect --id|--session ID [--tail N]
  sessions [--cwd DIR] | ls

run waits for completion. spawn and send return a job ID by default. Use --wait to wait for completion.
Repeat --agents, --image and --add-dir as needed.
Set BESPOKE_SUIT to select a suit and BESPOKE_NO_NOTION=1 to disable the Notion role.`;

const runOptions = 'role suit no-notion phase implemented-by task continue-task resume fork cwd effort thinking agents image add-dir ui-ux allow-edits no-strict-mcp autocompact permission-mode allowed-tools disallowed-tools timeout max-consecutive-errors max-budget-usd max-output-chars format prompt prompt-file stdin wait dry-run';
const optionNames = {
  suits: '', roles: 'suit no-notion', doctor: '', status: '', run: runOptions, spawn: runOptions,
  send: 'id ' + runOptions, wait: 'id timeout', logs: 'id session', sessions: 'cwd', inspect: 'session id tail',
  ls: '',
};
const boolean = new Set('no-notion dry-run fork ui-ux allow-edits no-strict-mcp stdin wait'.split(' '));
const repeated = new Set(['agents', 'image', 'add-dir']);
function readFlags(cmd, args) {
  const options = Object.fromEntries(optionNames[cmd].split(' ').filter(Boolean)
    .map(k => [k, { type: boolean.has(k) ? 'boolean' : 'string', multiple: repeated.has(k) }]));
  try {
    return parseArgs({ args, options, allowPositionals: false });
  } catch (err) { throw usageError(err.message); }
}

function promptText(f) {
  const sources = ['prompt', 'prompt-file', 'stdin'].filter(k => f[k] !== undefined);
  if (sources.length > 1) throw usageError('Choose one prompt source');
  const raw = f.stdin ? fs.readFileSync(0, 'utf8') : f['prompt-file'] ? fs.readFileSync(f['prompt-file'], 'utf8') : f.prompt || '';
  if (!raw.trim() && !f['dry-run']) throw usageError('Provide --prompt, --prompt-file or --stdin');
  return raw;
}

function output(value, format) {
  if (format === 'md') {
    console.log(`## ${value.role} · ${value.status}\n\nJob \`${value.jobId}\` · ${value.cli} / ${value.resolvedModel} · ${value.thinking}\n\n${value.output || value.statusReason || value.prompt || ''}`);
  } else console.log(JSON.stringify(value, null, 2));
}

function resumeFlags(flags) {
  const prev = findJob(flags.id || flags.task);
  if (!prev.nativeSessionId || prev.status === 'running') throw usageError('No completed session available to send to');
  return {
    role: prev.role, suit: process.env.BESPOKE_SUIT ?? prev.suit, task: prev.task, phase: prev.phase, 'implemented-by': prev.implementedBy,
    cwd: prev.executionMode === 'wsl' ? prev.cwd : prev.cwdHost, 'ui-ux': prev.uiUx, 'allow-edits': prev.allowEdits,
    effort: flags.effort || flags.thinking || prev.thinking,
    'no-strict-mcp': !prev.strictMcp, autocompact: prev.autocompact, agents: prev.agentsFiles,
    'add-dir': prev.cli === 'codex' ? undefined : prev.addDirs, 'max-budget-usd': prev.maxBudgetUsd ?? undefined,
    ...(prev.role === 'notion' ? {} : { 'permission-mode': prev.permissionMode, 'allowed-tools': prev.allowedTools,
      'disallowed-tools': prev.disallowedTools }),
    ...flags, resume: prev.nativeSessionId,
  };
}

async function main([cmd, ...args]) {
  if (!cmd || ['help', '--help', '-h'].includes(cmd) || args.includes('--help')) return console.log(help);
  if (!Object.hasOwn(optionNames, cmd)) throw usageError(`Unknown command "${cmd}"`);
  const { values: f } = readFlags(cmd, args);
  const config = loadConfig(f);
  const detect = () => detectEnvironment({ preferredMode: config.executionMode, wslDistro: config.wslDistro });
  if (cmd === 'suits') return output(listSuits());
  if (cmd === 'roles') {
    const roles = getSuitRoles(config.suit, config);
    return output(Object.entries(roles).map(([role, spec]) => ({ role, ...spec })));
  }
  if (cmd === 'doctor' || cmd === 'status') {
    const suit = getSuit(config.suit);
    if (!suit) throw usageError(`Unknown suit ${JSON.stringify(config.suit)}`);
    const env = detect();
    return output({ ...env, currentSuit: suit.name, auth: checkAuth(env) });
  }
  if (['run', 'spawn', 'send'].includes(cmd)) {
    if (f.format && !['json', 'md'].includes(f.format)) throw usageError('Expected --format json|md');
    const flags = cmd === 'send' ? resumeFlags(f) : f;
    const job = prepareJob(flags, promptText(flags), config);
    if (f['dry-run']) return output({ ...job.meta, status: 'planned', dryRun: true, prompt: job.prompt }, f.format);
    const result = await startJob(job, cmd === 'run' || f.wait === true);
    output(result, f.format);
    process.exitCode = result.exitCode ?? 0;
    return;
  }
  if (cmd === 'ls') return output(listJobs());
  if (cmd === 'sessions') {
    const reg = readSessions();
    if (f.cwd) for (const key of Object.keys(reg)) {
      reg[key] = Object.fromEntries(Object.entries(reg[key]).filter(([, e]) => e.cwd === path.resolve(f.cwd) || e.cwd === f.cwd || (config.executionMode === 'wsl' && e.cwd === toWslPath(path.resolve(f.cwd)))));
    }
    return output(reg);
  }
  const key = f.id || f.session;
  if (!key) throw usageError('Provide --id or --session');
  if (cmd === 'wait') {
    const results = await Promise.all(key.split(',').map(k => waitForJob(k.trim(), numberOption(f.timeout, 900))));
    process.exitCode = results.find(r => r.exitCode)?.exitCode ?? 0;
    return output(results.length === 1 ? results[0] : results);
  }
  const job = findJob(key);
  if (cmd === 'logs') return console.log(jobLogs(job));
  const log = path.join(getLogsDir(), job.jobId + '.ndjson');
  const n = numberOption(f.tail, 25, true);
  output({ ...job, output: jobLogs(job), tail: fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trimEnd().split('\n').slice(-n) : [] });
}

main(process.argv.slice(2)).catch(err => {
  console.error(err.message);
  process.exitCode = err.exitCode || 1;
});
