import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { isolatedHome } from './fixture.mjs';
import { installSuit, uninstallSuit, resolveTargetPaths, getBackupsDir } from '../src/index.mjs';

const { root, env } = isolatedHome();
Object.assign(process.env, { HOME: root, USERPROFILE: root, BESPOKE_HOME: env.BESPOKE_HOME });
test('installation, refit and uninstall preserve user bytes and unmanaged skills', () => {
  const targets = ['claude', 'gemini'];
  const dirs = resolveTargetPaths(root);
  const note = '  사용자 기록\r\n\r\n끝 공백  ';
  for (const t of targets) {
    fs.mkdirSync(path.join(dirs[t].skillsDir, 'handoff'), { recursive: true });
    fs.writeFileSync(path.join(dirs[t].skillsDir, 'handoff', 'SKILL.md'), 'custom');
    fs.writeFileSync(dirs[t].instructionFile, note);
  }
  const opts = { suitName: 'full', targets, homeDir: root };
  installSuit(opts);
  const first = targets.map(t => fs.readFileSync(dirs[t].instructionFile, 'utf8'));
  assert.equal(fs.readdirSync(getBackupsDir()).length, 2);
  for (const f of fs.readdirSync(getBackupsDir())) assert.equal(fs.readFileSync(path.join(getBackupsDir(), f), 'utf8'), note);
  installSuit(opts);
  for (const [i, t] of targets.entries()) {
    const body = fs.readFileSync(dirs[t].instructionFile, 'utf8');
    assert.equal(body, first[i]);
    assert.ok(body.includes(note));
    assert.equal(body.match(/<!-- bespoke:start/g).length, 1);
    const skill = fs.readFileSync(path.join(dirs[t].skillsDir, 'bespoke-orchestrator/SKILL.md'), 'utf8');
    assert.doesNotMatch(skill, /{{\w+}}/);
  }
  installSuit({ ...opts, suitName: 'claude-only' });
  uninstallSuit({ targets, homeDir: root, dryRun: true });
  assert.match(fs.readFileSync(dirs.claude.instructionFile, 'utf8'), /suit=claude-only/);
  uninstallSuit({ targets, homeDir: root });
  for (const t of targets) {
    assert.equal(fs.readFileSync(dirs[t].instructionFile, 'utf8'), note);
    assert.deepEqual(fs.readdirSync(dirs[t].skillsDir), ['handoff']);
    assert.equal(fs.readFileSync(path.join(dirs[t].skillsDir, 'handoff/SKILL.md'), 'utf8'), 'custom');
  }
});
