import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolatedHome } from './fixture.mjs';
import { clampEffort, evaluateGuardrails, getSuitRoles, getSuit, decoratePrompt } from '../src/index.mjs';

const roles = getSuitRoles('full');
test('reasoning effort floors and cap', () => {
  for (const name of ['sol', 'opus']) assert.equal(clampEffort(name, roles[name], 'low').effort, 'high');
  assert.equal(clampEffort('fable', roles.fable, 'max').effort, 'high');
});
test('independence follows the active suit and verification is read-only', () => {
  const check = (suit, args) => evaluateGuardrails({ suit: getSuit(suit), roles, roleSpec: roles.sol,
    roleName: 'sol', phase: 'verify', ...args });
  for (const name of ['full', 'codex-claude']) {
    assert.equal(check(name, { implementedBy: 'astra' }).ok, false);
    assert.equal(check(name, { implementedBy: 'fable' }).effectiveReadOnly, true);
  }
  assert.equal(check('codex-only', { inferredImpl: { sessionId: 'one' }, resumeId: 'one' }).ok, false);
  assert.equal(check('codex-only', { inferredImpl: { sessionId: 'one' } }).ok, true);
});
test('prompt contains conditional UI review, direct evidence and Notion boundaries', () => {
  const prompt = (role, uiUx) => decoratePrompt({ roleName: role, roleSpec: roles[role], phase: 'verify', uiUx, rawPrompt: 'review' });
  assert.match(prompt('opus', true), /UI\/UX Direction Respect/);
  assert.doesNotMatch(prompt('opus', false), /UI\/UX Direction Respect/);
  assert.doesNotMatch(prompt('sol', true), /UI\/UX Direction Respect/);
  for (const pattern of [/source code/, /invariants/, /screenshots/, /concrete tests/]) assert.match(prompt('sol'), pattern);
  assert.match(prompt('notion'), /Use ONLY Notion MCP/);
});

test('environment-selected suits enforce cross-provider review before any execution', () => {
  const { env, root } = isolatedHome();
  const cli = fileURLToPath(new URL('../bin/bespoke.mjs', import.meta.url));
  for (const [suit, implementer, reviewer] of [
    ['gemini-codex', 'neon', 'sol'], ['gemini-claude', 'neon', 'fable'],
    ['codex-claude', 'astra', 'opus'], ['full', 'astra', 'neon'],
  ]) {
    env.BESPOKE_SUIT = suit;
    const review = role => spawnSync(process.execPath, [
      cli, 'run', '--dry-run', '--phase', 'verify', '--implemented-by', implementer, '--role', role,
    ], { env, cwd: root, encoding: 'utf8' });
    const allowed = review(reviewer);
    assert.equal(allowed.status, 0, allowed.stderr);
    const plan = JSON.parse(allowed.stdout);
    assert.equal(plan.suit, suit);
    assert.equal(plan.status, 'planned');
    assert.equal(plan.readOnly, true);
    const denied = review(implementer);
    assert.equal(denied.status, 2);
    assert.match(denied.stderr, /BLOCKED/);
  }
});
