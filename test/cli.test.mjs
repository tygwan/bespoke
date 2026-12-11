import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { isolatedHome } from './fixture.mjs';
import { parseAgyOutput, providerArgs, providerCommand } from '../src/runner.mjs';

const cli = fileURLToPath(new URL('../bin/bespoke.mjs', import.meta.url));
function fixture() {
  const { root, bin, env } = isolatedHome();
  function call(args, status = 0, input) {
    const res = spawnSync(process.execPath, [cli, ...args], { cwd: root, env, input, encoding: 'utf8', timeout: 12000 });
    assert.equal(res.error, undefined);
    assert.equal(res.status, status, res.stderr + res.stdout);
    if (args.includes('--help')) return res.stdout;
    return res.stdout ? JSON.parse(res.stdout) : res.stderr;
  }
  function mock(name, script) {
    fs.writeFileSync(path.join(bin, name), '#!' + process.execPath + '\n' + script, { mode: 0o755 });
  }
  return { root, env, call, mock };
}

test('catalog, fit/use and dry-run never write outside the selected homes', () => {
  const { call, root, env } = fixture();
  assert.equal(call(['suits']).length, 7);
  assert.equal(call(['roles', '--suit', 'full', '--no-notion']).length, 6);
  const plan = call(['fit', '--suit', 'claude-only', '--dry-run']);
  assert.deepEqual(plan.targets, ['claude']);
  assert.deepEqual(fs.readdirSync(root), ['bin']);
  const mirror = path.join(root, 'mirror');
  call(['use', 'codex-only', '--mirror-home', mirror]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(env.BESPOKE_HOME, 'config.json'))).suit, 'codex-only');
  assert.equal(fs.existsSync(path.join(mirror, '.codex/AGENTS.md')), true);
  assert.equal(fs.existsSync(path.join(root, '.codex')), false);
  assert.deepEqual(call(['roles']).map(r => r.role).sort(), ['astra', 'sol']);
  const help = call(['--help']);
  assert.match(help, /uninstall \[--targets LIST\] \[--mirror-home DIR\] \[--dry-run\]/);
  assert.match(help, /send return a job ID by default\. Use --wait to wait for completion/);
  const removal = call(['uninstall', '--mirror-home', 'mirror', '--dry-run']);
  assert.ok(removal.removed.some(item => item.path === path.join(mirror, '.codex/AGENTS.md')));
  call(['uninstall']);
  assert.equal(fs.existsSync(path.join(mirror, '.codex/AGENTS.md')), false);
});

test('guardrails run before dry-run and recover implementation history after a review', () => {
  const { call, root, env } = fixture();
  const state = path.join(env.BESPOKE_HOME, 'state');
  fs.mkdirSync(state, { recursive: true });
  const impl = { sessionId: 'a', task: 'demo', role: 'astra', cli: 'codex', phase: 'impl' };
  const review = { sessionId: 'c', task: 'demo', role: 'opus', cli: 'claude', phase: 'verify' };
  fs.writeFileSync(path.join(state, 'sessions.json'), JSON.stringify({ byTask: { demo: review }, byId: { a: impl, c: review } }));
  const run = (...args) => ['run', '--dry-run', '--task', 'demo', ...args];
  for (const suit of ['full', 'codex-claude']) {
    for (const phase of ['verify', 'test']) {
      assert.match(call(run('--suit', suit, '--role', 'sol', '--phase', phase), 2), /BLOCKED/);
      const ok = call(run('--suit', suit, '--role', 'opus', '--phase', phase, '--thinking', 'low', '--ui-ux'));
      assert.equal(ok.thinking, 'high');
      assert.equal(ok.implementedBy, 'astra');
      assert.match(ok.prompt, /UI\/UX Direction Respect/);
    }
  }
  const solo = run('--suit', 'codex-only', '--role', 'sol', '--phase', 'verify');
  assert.match(call([...solo, '--resume', 'a'], 2), /BLOCKED/);
  assert.equal(call([...solo, '--allow-edits']).readOnly, true);
  const notion = call(['run', '--dry-run', '--role', 'notion']);
  assert.equal(notion.allowedTools, 'mcp__claude_ai_Notion__*');
  assert.equal(notion.permissionMode, 'dontAsk');
  const argv = providerArgs(notion, '');
  assert.equal(argv[argv.indexOf('--tools') + 1], '');
  const [rule] = JSON.parse(argv[argv.indexOf('--settings') + 1]).hooks.PreToolUse;
  const denied = new RegExp(rule.matcher);
  assert.ok(denied.test('Read') && denied.test('mcp__another_server__write'));
  assert.equal(denied.test('mcp__claude_ai_Notion__notion-fetch'), false);
  assert.equal(rule.hooks[0].command, 'exit 2');
  assert.match(call(['run', '--dry-run', '--role', 'notion', '--allowed-tools', 'Bash'], 2), /fixed MCP/);
  assert.equal(call(['run', '--dry-run', '--role', 'fable', '--suit', 'claude-only']).permissionMode, 'auto');
  assert.deepEqual(fs.readdirSync(state), ['sessions.json']);
  assert.deepEqual(fs.readdirSync(root).sort(), ['bespoke', 'bin']);
});

test('saved reviews with implementation history stay blocked, including legacy sessions without a phase', () => {
  const { call, env } = fixture();
  const state = path.join(env.BESPOKE_HOME, 'state');
  fs.mkdirSync(state, { recursive: true });
  const byId = {
    legacy: { sessionId: 'legacy', cli: 'codex', role: 'astra' },
    mixed: { sessionId: 'mixed', cli: 'codex', role: 'sol', phase: 'verify', hasImpl: true },
  };
  fs.writeFileSync(path.join(state, 'sessions.json'), JSON.stringify({ byId }));
  for (const resumeId of Object.keys(byId)) {
    // An explicit, different implementer passes the provider check. The resumed context must still be clean.
    const run = ['run', '--role', 'sol', '--suit', 'full', '--phase', 'verify', '--resume', resumeId, '--dry-run'];
    assert.match(call([...run, '--implemented-by', 'opus'], 2), /BLOCKED/);
    assert.match(call(run, 2), /Cross-provider/);
  }
});

const posix = { skip: process.platform === 'win32' ? 'POSIX executable fixtures' : false };
test('taskless implementation sessions cannot be resumed for independent review', posix, () => {
  const { call, mock } = fixture();
  mock('codex', `console.log(JSON.stringify({ thread_id: 'impl-id', type: 'item.completed',
    item: { type: 'agent_message', text: 'done' } }));`);
  const job = call(['run', '--suit', 'full', '--role', 'astra', '--prompt', 'implement']);
  assert.equal(job.task, null);
  assert.equal(job.status, 'DONE');
  for (const suit of ['full', 'codex-claude', 'codex-only']) {
    for (const phase of ['verify', 'test']) {
      const audit = ['--suit', suit, '--phase', phase, '--dry-run'];
      assert.match(call(['run', '--role', 'astra', '--resume', job.nativeSessionId, ...audit], 2), /BLOCKED/);
      assert.match(call(['send', '--id', job.jobId, ...audit], 2), /BLOCKED/);
    }
    assert.match(call(['run', '--role', 'astra', '--resume', 'unknown', '--suit', suit, '--phase', 'test', '--dry-run'], 2), /BLOCKED/);
  }
});

test('continue-task selects the implementation session after a cross-provider review', posix, () => {
  const { call, mock, env } = fixture();
  mock('codex', `console.log(JSON.stringify({ thread_id: 'impl-id', type: 'item.completed',
    item: { type: 'agent_message', text: 'implemented' } }));`);
  mock('claude', `console.log(JSON.stringify({ session_id: 'review-id', type: 'result', result: 'reviewed' }));`);
  const lock = path.join(env.BESPOKE_HOME, 'state', 'sessions.json.lock');
  fs.mkdirSync(lock, { recursive: true });
  const stale = new Date(Date.now() - 31_000);
  fs.utimesSync(lock, stale, stale);
  const run = (...args) => ['run', '--suit', 'full', ...args];
  const impl = call(run('--role', 'astra', '--phase', 'impl', '--task', 'parser', '--prompt', 'implement'));
  assert.equal(impl.status, 'DONE');
  assert.equal(fs.existsSync(lock), false);
  const review = call(run('--role', 'opus', '--phase', 'verify', '--task', 'parser', '--prompt', 'review'));
  assert.equal(review.status, 'DONE');
  assert.equal(call(['sessions']).byTask.parser.sessionId, review.nativeSessionId);
  for (const role of ['astra', 'sol']) {
    const plan = call(run('--role', role, '--continue-task', 'parser', '--dry-run'));
    assert.equal(plan.cli, 'codex');
    assert.equal(plan.resumeId, impl.nativeSessionId);
  }
  const followUp = call(run('--role', 'opus', '--resume', review.nativeSessionId, '--dry-run'));
  assert.equal(followUp.task, 'parser');
  assert.equal(followUp.implementedBy, 'astra');
  const copy = call(run('--role', 'astra', '--phase', 'copy', '--resume', impl.nativeSessionId, '--prompt', 'copy'));
  assert.equal(copy.task, 'parser');
  const entry = call(['sessions']).byId[impl.nativeSessionId];
  assert.equal(entry.phase, 'copy');
  assert.equal(entry.hasImpl, true);
  assert.match(call(run('--role', 'sol', '--phase', 'verify', '--task', 'parser', '--dry-run'), 2), /Cross-provider/);
});

test('spawn errors finish the job and persist FAILED even without a close event', () => {
  const { call, root, env } = fixture();
  // Exercise the error-only event sequence while still triggering a real spawn ENOENT.
  const preload = path.join(root, 'error-only.cjs');
  fs.writeFileSync(preload, `
    const { ChildProcess } = require('node:child_process');
    const emit = ChildProcess.prototype.emit;
    ChildProcess.prototype.emit = function(event, ...args) {
      if (event === 'close' && !this.pid) return false;
      return emit.call(this, event, ...args);
    };
  `);
  env.NODE_OPTIONS = '--require ' + JSON.stringify(preload);
  const job = call(['run', '--role', 'neon', '--cwd', path.join(root, 'missing'), '--prompt', 'start'], 1);
  assert.equal(job.status, 'FAILED');
  assert.equal(job.exitCode, 1);
  assert.match(job.statusReason, /ENOENT/i);
  const saved = JSON.parse(fs.readFileSync(path.join(env.BESPOKE_HOME, 'state', job.jobId + '.meta.json')));
  assert.equal(saved.status, 'FAILED');
  assert.equal(saved.exitCode, 1);
});

test('plain-text stdout from a failed Gemini launch supplies the diagnosis', posix, () => {
  const { call, root, env } = fixture();
  // Stand in for the launcher itself so no provider executable is invoked.
  const launchers = path.join(root, 'launchers');
  fs.mkdirSync(launchers);
  fs.writeFileSync(path.join(launchers, 'bash'), '#!' + process.execPath + '\n' +
    'console.log(process.env.LAUNCH_ERROR); process.exitCode = 1;', { mode: 0o755 });
  env.PATH = launchers;
  for (const [message, status] of [['Authentication required', 'AUTH_REQUIRED'], ['Could not load settings', 'FAILED']]) {
    env.LAUNCH_ERROR = message;
    const job = call(['run', '--role', 'neon', '--prompt', 'start'], 1);
    assert.equal(job.status, status);
    assert.equal(job.statusReason, message);
  }
});

test('BLOCKED must start the output or appear in a STATUS section', posix, () => {
  const { call, mock, env } = fixture();
  mock('claude', `console.log(JSON.stringify({ type: 'result', result: process.env.REVIEW_TEXT }));`);
  for (const [body, status] of [
    ['Summary of a previous run:\nBLOCKED: missing input\nNow resolved.', 'DONE'],
    ['  STATUS: BLOCKED\nMissing input.', 'BLOCKED'],
    ['Review\n### STATUS\nBLOCKED\nMissing input.', 'BLOCKED'],
    ['Review\n**STATUS**: BLOCKED', 'BLOCKED'],
  ]) {
    env.REVIEW_TEXT = body;
    assert.equal(call(['run', '--role', 'opus', '--prompt', 'review']).status, status);
  }
});

test('stream-json watcher collects telemetry, classifies failures and stops stuck workers', posix, () => {
  const { call, mock, env } = fixture();
  mock('claude', `
    const input = require('node:fs').readFileSync(0, 'utf8');
    const emit = e => console.log(JSON.stringify(e));
    if (input.includes('SLEEP')) setInterval(() => {}, 10000);
    else if (input.includes('AUTH')) emit({type:'result', is_error:true, result:'Not logged in', session_id:'bad'});
    else if (input.includes('ERRORS')) {
      emit({type:'user',message:{content:[{type:'tool_result',is_error:true},{type:'tool_result',is_error:true}]}});
      setInterval(() => {}, 10000);
    } else {
      emit({type:'assistant',message:{model:'fixture',content:[
        {type:'tool_use',name:'Edit',input:{file_path:'foo'}},{type:'tool_use',name:'Bash',input:{command:'pwd'}}]}});
      emit({type:'result',session_id:'native-claude',total_cost_usd:0.01,usage:{output_tokens:8},
        result:input.includes('DENIED') ? 'BLOCKED: missing input' : '완료되었습니다'});
    }
  `);
  const run = (...args) => ['run', '--role', 'fable', '--suit', 'claude-only', ...args];
  const done = call(run('--task', 'demo', '--stdin', '--max-output-chars', '2'), 0, '검사');
  assert.equal(done.status, 'DONE');
  assert.match(done.output, /^완료/);
  assert.equal(done.cost_usd, 0.01);
  assert.equal(done.usage.output_tokens, 8);
  assert.deepEqual(done.files_touched, ['foo']);
  assert.deepEqual(done.commands_run, ['pwd']);
  assert.equal(call(['inspect', '--session', 'demo']).output, '완료되었습니다');
  assert.equal(call(['sessions']).byTask.demo.phase, 'impl');
  assert.ok(call(['ls']).some(e => e.jobId === done.jobId));
  assert.equal(call(run('--prompt', 'AUTH'), 1).status, 'AUTH_REQUIRED');
  assert.equal(call(['sessions']).byId.bad, undefined);
  assert.equal(call(run('--prompt', 'DENIED')).status, 'BLOCKED');
  assert.equal(call(run('--prompt', 'ERRORS', '--max-consecutive-errors', '2'), 1).status, 'CIRCUIT_BREAKER');
  assert.equal(call(run('--prompt', 'SLEEP', '--timeout', '0.4'), 124).status, 'TIMEOUT');
  assert.ok(fs.existsSync(path.join(env.BESPOKE_HOME, 'state/logs', done.jobId + '.ndjson')));
});

test('Codex JSON, background spawn, wait and send round-trip in non-Git directory', posix, () => {
  const { call, mock } = fixture();
  mock('codex', `
    const fs = require('node:fs');
    const args = process.argv.slice(2);
    if (args[0] === 'login') { console.log('Logged in'); process.exit(0); }
    const prompt = fs.readFileSync(0, 'utf8');
    if (!prompt.includes('read-only analysis') || !args.includes('--skip-git-repo-check') || !args.includes('--json')) process.exit(3);
    const emit = e => console.log(JSON.stringify(e));
    emit({type:'thread.started',thread_id:'native-codex'});
    emit({type:'item.completed',item:{type:'file_change',changes:[{path:'example'}]}});
    emit({type:'item.completed',item:{type:'command_execution',command:'git diff'}});
    emit({type:'item.completed',item:{type:'agent_message',text:args.includes('resume') ? 'resumed' : 'first'}});
    emit({type:'turn.completed',usage:{input_tokens:19}});
  `);
  assert.equal(call(['doctor']).auth.codex, 'authenticated');
  assert.equal(call(['fit', '--dry-run']).suit, 'codex-only');
  const job = call(['spawn', '--role', 'sol', '--suit', 'full', '--phase', 'verify', '--task', 'demo', '--add-dir', '.', '--prompt', 'review']);
  assert.equal(job.status, 'running');
  const result = call(['wait', '--id', job.jobId]);
  assert.equal(result.output, 'first');
  assert.deepEqual(result.files_touched, ['example']);
  assert.deepEqual(result.commands_run, ['git diff']);
  assert.equal(result.usage.input_tokens, 19);
  assert.equal(result.addDirs.length, 1);
  const send = ['send', '--id', job.jobId, '--thinking', 'xhigh'];
  const plan = call([...send, '--dry-run']);
  assert.equal(plan.thinking, 'xhigh');
  assert.deepEqual(plan.addDirs, []);
  assert.equal(call([...send, '--prompt', 'follow up', '--wait']).output, 'resumed');
  assert.equal(call(['sessions', '--cwd', '.']).byId['native-codex'].phase, 'verify');
});

test('official agy prompt is a single literal argument', () => {
  const prompt = 'a\n"$HOME"';
  const args = providerArgs({ cli: 'agy', resolvedModel: 'fixture', readOnly: true, resumeId: 'abc' }, prompt);
  assert.deepEqual(args, ['--model', 'fixture', '--mode', 'plan', '--output-format', 'json', '--resume', 'abc', '-p', prompt]);
});

test('agy JSON/NDJSON and Windows WSL argv can be verified without a provider', () => {
  const obj = { conversation_id: 'agy-session', response: '해결', usage: { output_tokens: 2 } };
  const parsed = parseAgyOutput(JSON.stringify(obj, null, 2));
  assert.equal(parsed.output, '해결');
  assert.equal(parsed.nativeSessionId, 'agy-session');
  assert.deepEqual(parsed.usage, obj.usage);
  assert.deepEqual(parseAgyOutput('diagnostic\n{"conversationId":"agy-session"}\n' + JSON.stringify(obj)), parsed);
  const meta = { executionMode: 'wsl', wslDistro: 'Example', cwd: '/work/tree with spaces' };
  const args = ['-p', 'literal "$@"'];
  const [exe, argv] = providerCommand(meta, 'agy', args, 'win32');
  assert.equal(exe, 'wsl.exe');
  assert.deepEqual(argv.slice(0, 5), ['-d', 'Example', '--cd', meta.cwd, '--exec']);
  assert.deepEqual(argv.slice(-3), ['agy', ...args]);
  for (const platform of ['linux', 'darwin']) assert.equal(providerCommand(meta, 'agy', args, platform)[0], 'bash');
});

test('recover-context extracts local transcript evidence for a handoff', () => {
  const { root, env } = fixture();
  const extractor = fileURLToPath(new URL('../skills/recover-context/scripts/extract-transcript.mjs', import.meta.url));
  const input = path.join(root, 'events.jsonl');
  const out = path.join(root, 'rc.md');
  const rows = [{ type: 'USER_INPUT', content: '<USER_REQUEST>Preserve spaces</USER_REQUEST>' },
    { type: 'PLANNER_RESPONSE', input_tokens: 10, tool_calls: [
      { name: 'run_command', args: { CommandLine: 'bespoke run --role sol' } },
    ] }];
  fs.writeFileSync(input, rows.map(row => JSON.stringify(row)).join('\n'));
  const res = spawnSync(process.execPath, [extractor, '--transcript', input, '--out', out], { env, cwd: root, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  const metrics = JSON.parse(res.stdout);
  assert.equal(metrics.workerRunsCount, 1);
  assert.equal(metrics.latestContextTokens, 10);
  assert.match(fs.readFileSync(out, 'utf8'), /Preserve spaces/);
});
