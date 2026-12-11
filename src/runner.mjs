import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { getStateDir, getLogsDir, getSessionsFile, toWslPath, loadConfig, resolveSuitOptions } from './config.mjs';
import { detectDefaultWslDistro, PORTABLE_POSIX_PATH } from './detect.mjs';
import { getSuit, getSuitRoles } from './suits.mjs';
import { clampEffort, evaluateGuardrails, resolveAgyModel } from './guardrails.mjs';
import { decoratePrompt } from './prompt.mjs';
import { usageError } from './errors.mjs';
export { usageError };

const here = fileURLToPath(import.meta.url);
const own = (obj, key) => Object.hasOwn(obj, key) ? obj[key] : null;
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
function atomicJson(file, value) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function stateFile(id, suffix) {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Invalid job ID');
  return path.join(getStateDir(), id + suffix);
}

export function readSessions() {
  try {
    const reg = readJson(getSessionsFile());
    return { byTask: reg.byTask ?? {}, byId: reg.byId ?? {} };
  } catch (err) {
    if (err.code === 'ENOENT') return { byTask: {}, byId: {} };
    throw err;
  }
}

function hasImplementation(entry) {
  return Boolean(entry && (entry.hasImpl || !entry.phase || entry.phase === 'impl'));
}

async function register(meta) {
  const file = getSessionsFile();
  const lock = file + '.lock';
  const deadline = Date.now() + 5000;
  while (true) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (err) {
      if (err.code !== 'EEXIST' || Date.now() >= deadline) throw err;
      const stat = fs.statSync(lock, { throwIfNoEntry: false });
      if (!stat) continue;
      if (Date.now() - stat.mtimeMs >= 30_000) {
        fs.rmSync(lock, { recursive: true, force: true });
        continue;
      }
      await delay(20);
    }
  }
  try {
    const reg = readSessions();
    const entry = {
      sessionId: meta.nativeSessionId, lastJobId: meta.jobId, task: meta.task,
      role: meta.role, cli: meta.cli, model: meta.actualModel, phase: meta.phase,
      hasImpl: meta.phase === 'impl' || hasImplementation(own(reg.byId, meta.nativeSessionId)),
      cwd: meta.cwd, effort: meta.thinking, status: meta.status, updatedAt: meta.updatedAt,
    };
    reg.byId = { ...reg.byId, [entry.sessionId]: entry };
    if (entry.task) reg.byTask = { ...reg.byTask, [entry.task]: entry };
    atomicJson(file, reg);
  } finally {
    fs.rmdirSync(lock);
  }
}

export function listJobs() {
  if (!fs.existsSync(getStateDir())) return [];
  return fs.readdirSync(getStateDir()).filter(name => name.endsWith('.meta.json'))
    .map(name => readJson(path.join(getStateDir(), name)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function findJob(key) {
  if (!key) throw usageError('Provide a job ID, task or session');
  if (/^[a-zA-Z0-9_-]+$/.test(key)) {
    const direct = stateFile(key, '.meta.json');
    if (fs.existsSync(direct)) return readJson(direct);
  }
  const taskJob = listJobs().find(job => job.task === key);
  if (taskJob) return taskJob;
  const reg = readSessions();
  const entry = own(reg.byTask, key) || own(reg.byId, key);
  if (!entry?.lastJobId) throw new Error(`Unknown job or session "${key}"`);
  return readJson(stateFile(entry.lastJobId, '.meta.json'));
}

function newestFirst(a, b) {
  return (b.updatedAt || '').localeCompare(a.updatedAt || '');
}

function lastImplementation(reg, task) {
  const rows = [own(reg.byTask, task), ...Object.values(reg.byId)]
    .filter(e => hasImplementation(e) && (e.task === task || (!e.task && e === reg.byTask[task])));
  return rows.sort(newestFirst)[0];
}

export function numberOption(value, fallback, integer = false) {
  if (value === undefined) return fallback;
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0 || (integer && !Number.isSafeInteger(n))) {
    throw usageError(`Expected a positive ${integer ? 'integer' : 'number'}, received "${value}"`);
  }
  return n;
}

export function prepareJob(flags, rawPrompt = '', config = loadConfig()) {
  const { suit: name, includeNotion } = resolveSuitOptions(flags, config);
  const suit = getSuit(name);
  if (!suit?.providers) throw usageError('Unknown suit');
  const roles = getSuitRoles(suit.name, { modelOverrides: config.modelOverrides, includeNotion });
  const role = flags.role;
  const spec = own(roles, role);
  if (!spec) throw usageError(`Choose an active --role from ${Object.keys(roles).join(', ')}`);
  const reg = readSessions();
  const task = flags['continue-task'] || flags.task || null;
  let resumeId = flags.resume || null;
  if (flags['continue-task']) {
    if (resumeId || (flags.task && flags.task !== task)) throw usageError('Conflicting task or resume options');
    const sessions = Object.values(reg.byId).filter(e => e.task === task).sort(newestFirst);
    const latest = sessions.find(e => e.role === role) || sessions.find(e => e.cli === spec.cli) || own(reg.byTask, task);
    resumeId = latest?.sessionId;
    if (!resumeId) throw usageError(`No saved session for "${task}"`);
  }
  const phase = flags.phase || spec.defaultPhase;
  const auditing = ['verify', 'test'].includes(phase);
  const resumed = resumeId && own(reg.byId, resumeId);
  const effectiveTask = task || resumed?.task || null;
  const inferredImpl = auditing
    ? (effectiveTask && lastImplementation(reg, effectiveTask)) || (hasImplementation(resumed) ? resumed : null)
    : null;
  const { effort: thinking, guardrailNotes } = clampEffort(role, spec, flags.effort || flags.thinking);
  const check = evaluateGuardrails({ suit, roles, roleName: role, roleSpec: spec, phase,
    implementedBy: flags['implemented-by'], inferredImpl, resumeId, guardrailNotes });
  if (!check.ok) throw usageError(check.error);
  if (auditing && resumeId && (!resumed || !['verify', 'test'].includes(resumed.phase) || resumed.hasImpl)) {
    throw usageError('BLOCKED: start an independent review in a fresh session');
  }
  if (resumed && resumed.cli !== spec.cli) throw usageError('Session belongs to another provider');
  if (flags.fork && (!resumeId || spec.cli !== 'claude')) throw usageError('--fork requires a Claude session to resume');

  const readOnly = phase === 'verify' || role === 'notion' || (check.effectiveReadOnly && !flags['allow-edits']);
  const notion = role === 'notion';
  if (notion && (flags['allowed-tools'] || flags['disallowed-tools'] || flags['permission-mode'] || flags['allow-edits'])) {
    throw usageError('The Notion role has a fixed MCP tool and permission policy');
  }
  const bridge = process.platform === 'win32' && config.executionMode === 'wsl';
  const guestCwd = bridge && flags.cwd?.startsWith('/');
  const cwdHost = guestCwd ? process.cwd() : path.resolve(flags.cwd || '.');
  const cwd = guestCwd ? flags.cwd : bridge ? toWslPath(cwdHost) : cwdHost;
  function execPath(p) {
    if (!bridge) return path.resolve(cwdHost, p);
    if (p.startsWith('/')) return p;
    if (path.win32.isAbsolute(p)) return toWslPath(p);
    return path.posix.resolve(cwd, toWslPath(p));
  }
  const paths = key => (flags[key] || []).map(execPath);
  const implementedBy = flags['implemented-by'] || inferredImpl?.role || inferredImpl?.cli || null;
  const model = spec.model;
  const meta = {
    jobId: `${role}-${randomUUID()}`, suit: suit.name, task: effectiveTask, role, cli: spec.cli, model,
    resolvedModel: spec.cli === 'agy' ? resolveAgyModel(model, thinking) : model,
    thinking, phase, implementedBy, readOnly, allowEdits: Boolean(flags['allow-edits'] && !readOnly),
    permissionMode: notion ? 'dontAsk' : readOnly ? 'plan' : (flags['permission-mode'] || 'auto'),
    strictMcp: Boolean(spec.strictMcp && !flags['no-strict-mcp']),
    allowedTools: flags['allowed-tools'] || spec.allowedTools, disallowedTools: flags['disallowed-tools'] || spec.disallowedTools,
    autocompact: flags.autocompact || spec.autocompact, images: paths('image'), addDirs: paths('add-dir'),
    agentsFiles: paths('agents'), uiUx: Boolean(flags['ui-ux']), guardrail_notes: guardrailNotes,
    cwdHost, cwd, executionMode: bridge ? 'wsl' : 'native',
    wslDistro: bridge ? config.wslDistro || detectDefaultWslDistro() : null,
    resumeId, fork: Boolean(flags.fork), nativeSessionId: null,
    timeoutSec: numberOption(flags.timeout, 900), maxOutputChars: numberOption(flags['max-output-chars'], 4000, true),
    maxConsecutiveErrors: numberOption(flags['max-consecutive-errors'], 5, true),
    maxBudgetUsd: numberOption(flags['max-budget-usd'], null),
    createdAt: new Date().toISOString(), status: 'running',
  };
  if (bridge && !meta.wslDistro) throw usageError('No WSL distribution detected');
  const prompt = decoratePrompt({ roleName: role, roleSpec: spec, rawPrompt, phase, implementedBy,
    effectiveReadOnly: readOnly, cwdExec: meta.cwd, agentsFiles: meta.agentsFiles, images: meta.images, uiUx: meta.uiUx });
  return { meta, prompt };
}

// User-controlled values are positional arguments, never shell source.
export function providerCommand(meta, bin, args, platform = process.platform) {
  const script = PORTABLE_POSIX_PATH + '\nexec "$@"';
  if (platform === 'win32' && meta.executionMode === 'wsl') {
    return ['wsl.exe', ['-d', meta.wslDistro, '--cd', meta.cwd, '--exec', 'bash', '-c', script, 'bespoke', bin, ...args]];
  }
  if (platform !== 'win32') return ['bash', ['-c', script, 'bespoke', bin, ...args]];
  return [bin, args];
}

export function checkAuth(env) {
  const probes = { claude: ['auth', 'status'], codex: ['login', 'status'], agy: ['usage'] };
  return Object.fromEntries(Object.entries(env.providers).map(([cli, info]) => {
    if (!info.available) return [cli, 'unavailable'];
    const [bin, args] = providerCommand({ ...env, cwd: '~' }, cli, probes[cli]);
    const res = spawnSync(bin, args, { encoding: 'utf8', timeout: 8000, windowsHide: true });
    const output = (res.stdout || '') + (res.stderr || '');
    if (/not logged in|logged out|unauthenticated|authentication required|"loggedIn"\s*:\s*false/i.test(output)) return [cli, 'unauthenticated'];
    return [cli, res.status === 0 ? 'authenticated' : 'unknown'];
  }));
}

export function providerArgs(m, prompt) {
  const args = [];
  if (m.cli === 'claude') {
    args.push('-p', '--output-format', 'stream-json', '--verbose', '--model', m.model,
      '--effort', m.thinking, '--permission-mode', m.permissionMode);
    if (m.strictMcp) args.push('--strict-mcp-config');
    if (m.role === 'notion') {
      // allowedTools controls approvals. Also deny calls to ambient, pre-approved MCP servers.
      const rule = { matcher: '^(?!mcp__claude_ai_Notion__).+', hooks: [{ type: 'command', command: 'exit 2' }] };
      args.push('--tools', '', '--settings', JSON.stringify({ hooks: { PreToolUse: [rule] } }));
    }
    if (m.allowedTools) args.push('--allowedTools', m.allowedTools);
    if (m.disallowedTools) args.push('--disallowedTools', m.disallowedTools);
    if (m.autocompact) args.push('--autocompact', m.autocompact);
    if (m.maxBudgetUsd) args.push('--max-budget-usd', String(m.maxBudgetUsd));
    if (m.resumeId) args.push('--resume', m.resumeId);
    if (m.fork) args.push('--fork-session');
    for (const d of m.addDirs) args.push('--add-dir', d);
  } else if (m.cli === 'codex') {
    args.push('exec');
    if (m.resumeId) args.push('resume', m.resumeId);
    args.push('-m', m.model, '-c', `model_reasoning_effort="${m.thinking}"`, '--json');
    const sandbox = m.readOnly ? 'read-only' : 'workspace-write';
    if (m.resumeId) args.push('-c', `sandbox_mode="${sandbox}"`);
    else args.push('-s', sandbox, '-C', m.cwd);
    if (m.readOnly) {
      const [bin, argv] = providerCommand(m, 'git', ['rev-parse', '--is-inside-work-tree']);
      const git = spawnSync(bin, argv, { cwd: m.cwdHost, encoding: 'utf8', timeout: 5000 });
      if (git.stdout?.trim() !== 'true') args.push('--skip-git-repo-check');
    }
    for (const img of m.images) args.push('-i', img);
    if (m.resumeId && m.addDirs.length) throw usageError('Codex resume does not support --add-dir');
    for (const d of m.addDirs) args.push('--add-dir', d);
    args.push('-');
  } else if (m.cli === 'agy') {
    args.push('--model', m.resolvedModel, '--mode', m.readOnly ? 'plan' : 'accept-edits', '--output-format', 'json');
    if (m.resumeId) args.push('--resume', m.resumeId);
    args.push('-p', prompt);
  } else throw new Error('Unknown provider');
  return args;
}

export function parseAgyOutput(raw) {
  let records;
  try {
    records = [JSON.parse(raw)];
  } catch {
    records = [];
    for (const line of raw.split('\n')) {
      try { records.push(JSON.parse(line)); } catch { /* CLI diagnostic line */ }
    }
  }
  const result = { nativeSessionId: null, usage: null, output: '', error: '' };
  if (!records.length) result.diagnostic = raw.trim();
  for (const e of records) {
    if (!e || typeof e !== 'object') continue;
    result.nativeSessionId = e.conversation_id || e.conversationId || e.session_id || result.nativeSessionId;
    result.usage = e.usage ?? result.usage;
    result.output = e.result || e.response || e.text || e.message || result.output;
    if (e.error) result.error = typeof e.error === 'string' ? e.error : e.error.message || 'Provider error';
  }
  return result;
}

const authError = /not logged in|please run.*login|oauth.*expired|authentication required|unauthorized|expired token/i;
function parseEvent(m, e, state, abort) {
  if (!e || typeof e !== 'object') return;
  if (m.cli === 'codex') {
    if (e.thread_id) m.nativeSessionId = e.thread_id;
    if (e.type === 'turn.completed') m.usage = e.usage;
    if (e.type === 'turn.failed' || e.type === 'error') state.failure = e.error?.message || e.message || 'Provider error';
    if (e.type === 'item.completed') {
      const item = e.item || {};
      if (item.type === 'agent_message') state.text = item.text;
      if (item.type === 'command_execution') m.commands_run.push(item.command);
      if (item.type === 'file_change') for (const change of item.changes || []) state.files.add(change.path);
    }
    return;
  }
  if (e.session_id) m.nativeSessionId = e.session_id;
  if (e.model || e.message?.model) m.actualModel = e.model || e.message.model;
  if (e.type === 'result') {
    if (e.result) state.text = e.result;
    if (e.is_error || (e.subtype && e.subtype !== 'success')) state.failure = e.result || e.subtype || 'Provider error';
    m.cost_usd = e.total_cost_usd ?? null;
    m.usage = e.usage ?? null;
  }
  const texts = [];
  for (const block of Array.isArray(e.message?.content) ? e.message.content : []) {
    if (block.type === 'text') texts.push(block.text);
    if (block.type === 'tool_use') {
      const input = block.input || {};
      if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(block.name)) {
        const file = input.file_path || input.notebook_path || input.path;
        if (file) state.files.add(file);
      }
      if (block.name === 'Bash' && input.command) m.commands_run.push(input.command);
    }
    if (block.type === 'tool_result') {
      state.errors = block.is_error ? state.errors + 1 : 0;
      m.maxConsecutiveErrorsSeen = Math.max(state.errors, m.maxConsecutiveErrorsSeen);
      if (state.errors >= m.maxConsecutiveErrors) abort('CIRCUIT_BREAKER', 'Consecutive tool error limit reached');
    }
  }
  if (texts.length) state.text = texts.join('\n');
}

async function execute(meta, prompt) {
  const state = { text: '', failure: '', files: new Set(), errors: 0 };
  Object.assign(meta, { commands_run: [], cost_usd: null, usage: null, maxConsecutiveErrorsSeen: 0,
    ndjsonLog: path.join(getLogsDir(), meta.jobId + '.ndjson'), actualModel: meta.resolvedModel });
  const stderrFile = path.join(getLogsDir(), meta.jobId + '.stderr.log');
  const log = fs.openSync(meta.ndjsonLog, 'w', 0o600);
  let errLog, timer, escalation, onInterrupt;
  try {
    errLog = fs.openSync(stderrFile, 'w', 0o600);
    const [bin, argv] = providerCommand(meta, meta.cli, providerArgs(meta, prompt));
    const child = spawn(bin, argv, { cwd: meta.cwdHost, stdio: 'pipe', windowsHide: true,
      detached: process.platform !== 'win32' });
    function kill(signal) {
      if (!child.pid) return;
      try {
        if (process.platform === 'win32') child.kill(signal);
        else process.kill(-child.pid, signal);
      } catch (err) { if (err.code !== 'ESRCH') throw err; }
    }
    function abort(status, reason) {
      if (meta.status !== 'running') return;
      meta.status = status;
      meta.statusReason = reason;
      kill('SIGTERM');
      escalation = setTimeout(() => kill('SIGKILL'), 1000);
    }
    timer = setTimeout(() => abort('TIMEOUT', 'Worker deadline exceeded'), meta.timeoutSec * 1000);
    onInterrupt = () => abort('FAILED', 'Worker interrupted');
    process.once('SIGTERM', onInterrupt);
    process.once('SIGINT', onInterrupt);
    let buffer = '', stderr = '';
    function parseLine(line) {
      let event;
      try { event = JSON.parse(line); } catch { return; }
      parseEvent(meta, event, state, abort);
    }
    child.stdout.setEncoding('utf8').on('data', chunk => {
      fs.writeSync(log, chunk);
      buffer += chunk;
      if (meta.cli === 'agy') return;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) parseLine(line);
    });
    child.stderr.setEncoding('utf8').on('data', chunk => {
      fs.writeSync(errLog, chunk);
      stderr = (stderr + chunk).slice(-8192);
    });
    child.stdin.on('error', err => { if (err.code !== 'EPIPE') state.failure = err.message; });
    child.stdin.end(meta.cli === 'agy' ? undefined : prompt);
    const code = await new Promise(finish => {
      child.once('close', finish);
      child.once('error', err => {
        state.failure = err.message;
        finish(1);
      });
    });
    let stdoutDiagnostic = '';
    if (meta.cli === 'agy') {
      const parsed = parseAgyOutput(buffer);
      meta.nativeSessionId = parsed.nativeSessionId;
      meta.usage = parsed.usage;
      state.text = parsed.output;
      if (parsed.error) state.failure = parsed.error;
      if (code !== 0) stdoutDiagnostic = parsed.diagnostic || '';
    } else if (buffer.trim()) parseLine(buffer);
    const output = typeof state.text === 'string' ? state.text.trim() : JSON.stringify(state.text);
    if (meta.status === 'running') {
      if ((code !== 0 || state.failure) && authError.test([stderr, state.failure, output, stdoutDiagnostic].join('\n'))) meta.status = 'AUTH_REQUIRED';
      else if (/^\s*(?:STATUS:\s*)?BLOCKED\b/i.test(output) ||
          /(?:^|\n)\s*(?:#{1,3}\s*)?(?:\*\*)?STATUS(?:\*\*)?\s*:?\s*\n?\s*BLOCKED\b/i.test(output)) meta.status = 'BLOCKED';
      else meta.status = code === 0 && !state.failure && output ? 'DONE' : 'FAILED';
    }
    if (!meta.statusReason && meta.status !== 'DONE') meta.statusReason = state.failure || stderr.trim() || output || stdoutDiagnostic || 'No provider result';
    meta.exitCode = meta.status === 'TIMEOUT' ? 124 : (code || (['DONE', 'BLOCKED'].includes(meta.status) ? 0 : 1));
    meta.files_touched = [...state.files];
    meta.updatedAt = new Date().toISOString();
    fs.writeFileSync(stateFile(meta.jobId, '.result.txt'), output || '', { mode: 0o600 });
    if (meta.nativeSessionId && meta.actualModel !== '<synthetic>' && !['FAILED', 'AUTH_REQUIRED'].includes(meta.status)) await register(meta);
  } catch (err) {
    Object.assign(meta, { status: 'FAILED', statusReason: err.message, exitCode: 1 });
  } finally {
    clearTimeout(timer);
    clearTimeout(escalation);
    if (onInterrupt) {
      process.off('SIGINT', onInterrupt);
      process.off('SIGTERM', onInterrupt);
    }
    fs.closeSync(log);
    if (errLog !== undefined) fs.closeSync(errLog);
    meta.updatedAt = new Date().toISOString();
    atomicJson(stateFile(meta.jobId, '.meta.json'), meta);
  }
  return resultFor(meta);
}

export function jobLogs(meta) {
  const result = stateFile(meta.jobId, '.result.txt');
  for (const file of [result, meta.ndjsonLog || path.join(getLogsDir(), meta.jobId + '.ndjson')]) {
    if (fs.existsSync(file) && fs.statSync(file).size) return fs.readFileSync(file, 'utf8');
  }
  return meta.statusReason || '';
}

function resultFor(meta) {
  const full = jobLogs(meta);
  const output = full.length <= meta.maxOutputChars ? full : full.slice(0, meta.maxOutputChars) + '\n… [see bespoke logs]';
  return { ...meta, output };
}

export async function startJob({ meta, prompt }, wait = true) {
  fs.mkdirSync(getLogsDir(), { recursive: true, mode: 0o700 });
  const file = stateFile(meta.jobId, '.meta.json');
  atomicJson(file, meta);
  if (wait) return execute(meta, prompt);
  const input = stateFile(meta.jobId, '.prompt.txt');
  fs.writeFileSync(input, prompt, { mode: 0o600 });
  try {
    const watcher = spawn(process.execPath, [here, meta.jobId], { detached: true, stdio: 'ignore', windowsHide: true,
      env: { ...process.env, BESPOKE_HOME: path.dirname(getStateDir()) } });
    await new Promise((resolve, reject) => watcher.once('error', reject).once('spawn', resolve));
    watcher.unref();
    return { ...meta, pid: watcher.pid };
  } catch (err) {
    fs.rmSync(input, { force: true });
    atomicJson(file, { ...meta, status: 'FAILED', statusReason: err.message, exitCode: 1 });
    throw err;
  }
}

export async function waitForJob(key, timeoutSec = 900) {
  const initial = findJob(key);
  const file = stateFile(initial.jobId, '.meta.json');
  const deadline = Date.now() + timeoutSec * 1000;
  let meta = initial;
  while (meta.status === 'running') {
    if (Date.now() >= deadline) return { jobId: meta.jobId, status: 'TIMEOUT', statusReason: 'Wait deadline exceeded', exitCode: 124 };
    await delay(100);
    meta = readJson(file);
  }
  return resultFor(meta);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const id = process.argv[2];
  const input = stateFile(id, '.prompt.txt');
  const meta = readJson(stateFile(id, '.meta.json'));
  try {
    const prompt = fs.readFileSync(input, 'utf8');
    fs.unlinkSync(input);
    await execute(meta, prompt);
  } catch (err) {
    atomicJson(stateFile(id, '.meta.json'), { ...meta, status: 'FAILED', statusReason: err.message, exitCode: 1 });
  }
}
