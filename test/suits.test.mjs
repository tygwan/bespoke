import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveSuitOptions } from '../src/config.mjs';
import { listSuits, getSuitRoles, selectSuitForProviders } from '../src/suits.mjs';

test('model overrides reject Haiku and keep default thinking within the role effort band', () => {
  const roles = modelOverrides => getSuitRoles('full', { modelOverrides });
  assert.throws(() => roles({ notion: 'haiku' }), /haiku/i);
  assert.throws(() => roles({ fable: { model: 'claude-HAIKU-4' } }), /haiku/i);
  for (const model of [undefined, false, 0, null, {}, [], '', '   ']) {
    assert.throws(() => roles({ sol: { model } }), /non-empty model name for sol/);
  }
  assert.equal(roles({ sol: { model: '  replacement  ' } }).sol.model, 'replacement');
  const overridden = roles({
    sol: { thinking: 'low' }, fable: { thinking: 'max' }, astra: { thinking: 'unknown' }, notion: { thinking: 'medium' },
  });
  assert.equal(overridden.sol.thinking, 'high');
  assert.equal(overridden.fable.thinking, 'high');
  assert.equal(overridden.astra.thinking, 'high');
  assert.equal(overridden.notion.thinking, 'medium');
});

test('each provider subset selects exactly one suit and its active roles', () => {
  const maps = {
    full: ['agy', 'codex', 'claude'], 'gemini-codex': ['agy', 'codex'], 'gemini-claude': ['agy', 'claude'],
    'codex-claude': ['codex', 'claude'], 'claude-only': ['claude'], 'codex-only': ['codex'], 'gemini-only': ['agy'],
  };
  assert.equal(listSuits().length, 7);
  for (const [name, providers] of Object.entries(maps)) {
    const suit = selectSuitForProviders(providers);
    assert.equal(suit.name, name);
    assert.equal(suit.piece, providers.length + '-piece');
    assert.equal(suit.independenceMode, providers.length === 1 ? 'fresh-session' : 'cross-provider');
    const roles = getSuitRoles(name);
    assert.deepEqual(new Set(Object.values(roles).map(r => r.cli)), new Set(providers));
    assert.ok(Object.values(roles).every(r => !/haiku/i.test(r.model)));
    assert.equal(roles.notion?.model, providers.includes('claude') ? 'sonnet' : undefined);
    assert.equal(getSuitRoles(name, { includeNotion: false }).notion, undefined);
  }
  assert.equal(selectSuitForProviders([]), null);
  assert.equal(getSuitRoles('claude-only').fable.readOnly, false);
  assert.equal(getSuitRoles('claude-only').fable.defaultPhase, 'impl');
  assert.equal(getSuitRoles('full').fable.readOnly, true);
});

test('per-command suit and Notion options select the same catalog as Markdown setup', () => {
  for (const { name } of listSuits()) {
    const options = resolveSuitOptions({ suit: name, 'no-notion': true }, { suit: 'full', includeNotion: true });
    assert.equal(options.suit, name);
    const expected = Object.keys(getSuitRoles(name)).filter(role => role !== 'notion');
    assert.deepEqual(Object.keys(getSuitRoles(options.suit, options)), expected);
  }
});
