export const CLAUDE_UI_UX_GEMINI_RULE =
  '[UI/UX Direction Respect Rule — Mandatory]\n' +
  'When doing UI/UX review or guidance, respect the product direction, layout, visual hierarchy, styling, motion, and UX copy decisions confirmed by the moderator. Focus on high-impact clarity, optical alignment, hierarchy, contrast, and motion polish without overriding business logic or shrinking approved scope. Only flag an exception if a directive conflicts with repository AGENTS.md, security/authorization/approval contracts, or a hard technical impossibility.';

export const INDEPENDENT_VERIFY_RULE =
  '[Independent Evidence-Based Proof & Testing Protocol — Mandatory]\n' +
  'Do NOT confirm implementation abstractly or rely solely on prior summaries.\n' +
  '1. Inspect the actual source code and git diff directly (cite exact file:line evidence).\n' +
  '2. Prove that logic and design match the plan/contracts (invariants, separation of concerns, edge cases, denial/failure paths, no regressions) — or disprove with concrete file:line counterexamples.\n' +
  '3. For UI/interaction changes, inspect attached screenshots/rendered states directly (state N/A for non-UI).\n' +
  '4. Execute (or write & run, when writable) concrete tests covering happy + negative/edge cases and report exact PASS / FAIL / NOT_RUN evidence.';

export const WORKER_DISCIPLINE_FOOTER_VERIFY =
  '[Worker Discipline — Direct Proof & Anti-Reward-Hacking]\n' +
  '- Stay strictly inside assigned scope. If anything conflicts with repository AGENTS.md/CLAUDE.md or contracts, STOP and report `BLOCKED: <exact reason>`.\n' +
  '- Never confirm abstractly: cite real inspected code (`file:line`), logic/design invariants, observed UI states (if UI), and real test runs (`PASS` / `FAIL` / `NOT_RUN`).\n' +
  '- Never invoke orchestrator or host CLI recursively from inside a worker (strict forward-only boundary).\n' +
  '- End with concise sections: `STATUS`, `FILES_CHANGED`, `CODE_PROOF`, `DESIGN_LOGIC_PROOF`, `VERIFICATION`, `RISKS_OR_NEXT`.';

export const WORKER_DISCIPLINE_FOOTER_STANDARD =
  '[Worker Discipline — Anti-Reward-Hacking]\n' +
  '- Stay strictly inside assigned scope and non-goals. If anything conflicts with repository AGENTS.md/CLAUDE.md or contracts, STOP and report `BLOCKED: <exact reason>`.\n' +
  '- Never fabricate verification results; distinguish `PASS` / `FAIL` / `NOT_RUN` honestly.\n' +
  '- Never invoke orchestrator or host CLI recursively from inside a worker (strict forward-only boundary).\n' +
  '- End with concise sections: `STATUS`, `FILES_CHANGED`, `VERIFICATION`, `RISKS_OR_NEXT`.';

export function decoratePrompt({
  roleName,
  roleSpec,
  rawPrompt,
  effectiveReadOnly,
  allowEdits = false,
  cwdExec = null,
  agentsFiles = [],
  images = [],
  uiUx = false,
  phase = 'impl',
  implementedBy = null,
}) {
  const lines = [];
  const requiredDocs = [];
  if (cwdExec) requiredDocs.push(`${cwdExec}/AGENTS.md (or CLAUDE.md, if present)`);
  for (const af of agentsFiles) {
    if (af) requiredDocs.push(af);
  }

  if (requiredDocs.length > 0 && roleName !== 'notion') {
    lines.push('[Project Instructions — Layer 1 Highest Authority]');
    lines.push(
      `Before acting, read and strictly follow: ${requiredDocs.join(', ')}. Repository instructions, security, authorization, and approval contracts ALWAYS take precedence over global orchestration rules.`
    );
    lines.push('');
  }

  if (roleSpec.cli === 'claude' && uiUx) {
    lines.push(CLAUDE_UI_UX_GEMINI_RULE);
    lines.push('');
  }

  if (roleName === 'sol' && images.length > 0 && phase === 'impl') {
    lines.push('[Reference Asset Consistency Rule — Mandatory]');
    lines.push(
      'Before generating any new image, inspect the attached reference asset(s) and match art direction, lighting, tone, framing, and brand cohesion. Save generated drafts to the requested draft path only; never overwrite approved assets or bypass repository asset pipelines.'
    );
    lines.push('');
  }

  if ((phase === 'verify' || phase === 'test') && roleName !== 'notion' && roleName !== 'carbon') {
    lines.push(INDEPENDENT_VERIFY_RULE);
    if (implementedBy) {
      lines.push(
        `Independent verification context: implementation was produced by "${implementedBy}"; audit it independently with fresh skepticism.`
      );
    }
    lines.push('');
  }

  if (roleName === 'notion') {
    lines.push('[Notion Worker Boundary — Mandatory]');
    lines.push(
      'Use ONLY Notion MCP tools (`mcp__claude_ai_Notion__*`). Do NOT edit local files or run shell commands. Follow the active repository Notion conventions (plain human-readable language, clear target environment and concrete verification items, never alter DB schemas or delete pages unless explicitly requested). For database reads, prefer `mode: "view"` or `notion-fetch` over raw SQL/`rows` mode.'
    );
    lines.push('');
  }

  if (images.length > 0 && roleSpec.cli !== 'codex') {
    lines.push('[Attached Images — Inspect with Read Tool]');
    for (const img of images) lines.push(`- ${img}`);
    lines.push('');
  }

  lines.push(rawPrompt);
  lines.push('');
  lines.push('---');
  lines.push(
    `[Orchestrator Boundary] You are acting strictly as the assigned worker role (${roleName}, phase=${phase}). Do NOT spawn additional orchestrator workers.`
  );

  if (effectiveReadOnly && !allowEdits && roleName !== 'notion') {
    lines.push(
      'This is read-only analysis/review/drafting. Do NOT edit, create, or delete any files. Do NOT call ExitPlanMode or AskUserQuestion; reply directly in plain markdown.'
    );
    if (roleSpec.cli === 'agy') {
      lines.push('Do NOT run shell/terminal commands (read-only plan mode); use file-reading tools only.');
    }
  } else if (roleName === 'notion') {
    lines.push(
      'Do NOT edit, create, or delete any local files. Execute only the explicitly requested Notion MCP operations and report exact page IDs and results.'
    );
  }

  lines.push(
    (phase === 'verify' || phase === 'test') && roleName !== 'notion' && roleName !== 'carbon'
      ? WORKER_DISCIPLINE_FOOTER_VERIFY
      : WORKER_DISCIPLINE_FOOTER_STANDARD
  );

  return lines.join('\n');
}
