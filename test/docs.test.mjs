import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ROLE_CATALOG, getSuitRoles, listSuits } from '../src/suits.mjs';

const root = new URL('../', import.meta.url);
const read = name => fs.readFileSync(new URL(name, root), 'utf8');
const suits = listSuits();

test('every suit has exactly one Markdown prescription', () => {
  const files = fs.readdirSync(new URL('suits/', root)).filter(file => file.endsWith('.md'));
  assert.deepEqual(files.sort(), suits.map(suit => suit.name + '.md').sort());
});

for (const suit of suits) {
  test(suit.name + ' documents its actual moderator, independence and active role specifications', () => {
    const doc = read('suits/' + suit.name + '.md');
    assert.ok(doc.includes(suit.moderator));
    assert.ok(doc.includes(suit.independenceMode));
    if (suit.piece === '1-piece') assert.doesNotMatch(doc, /\bbespoke(?:\.mjs)?["']?\s+run\b/i);
    const roles = getSuitRoles(suit.name);
    const rows = doc.split('\n').filter(line => line.startsWith('| `'))
      .map(line => line.split('|').slice(1, -1).map(cell => cell.trim().replaceAll('`', '')));
    assert.deepEqual(rows.map(([role]) => role).sort(), Object.keys(roles).sort());
    for (const [role, model, thinking, allowed, phase, access] of rows) {
      const spec = roles[role];
      assert.equal(model, spec.model, role);
      assert.equal(thinking, spec.thinking, role);
      assert.deepEqual(allowed.split(', '), spec.allowedEfforts, role);
      assert.equal(phase, spec.defaultPhase, role);
      assert.equal(access, role === 'notion' ? '로컬 접근 금지' : spec.readOnly ? '읽기 전용' : '쓰기 가능', role);
    }
    for (const [role, spec] of Object.entries(ROLE_CATALOG)) {
      if (!roles[role]) {
        assert.doesNotMatch(doc, new RegExp('\\b(?:' + role + '|' + spec.model.replaceAll('.', '\\.') + ')\\b', 'i'));
      }
    }
  });
}

test('setup and overview link every suit', () => {
  for (const name of ['SETUP.md', 'README.md']) {
    const doc = read(name);
    for (const suit of suits) assert.ok(doc.includes('(suits/' + suit.name + '.md)'), name + ': ' + suit.name);
  }
});

function* markdownFiles(directory) {
  for (const entry of fs.readdirSync(new URL(directory, root), { withFileTypes: true })) {
    const name = directory + '/' + entry.name;
    if (entry.isDirectory()) yield* markdownFiles(name);
    else if (entry.name.endsWith('.md')) yield name;
  }
}

test('shipped guides, suits and skill references use portable paths and current commands', () => {
  for (const name of ['SETUP.md', 'README.md', ...markdownFiles('suits'), ...markdownFiles('skills'), ...markdownFiles('core')]) {
    const doc = read(name);
    assert.doesNotMatch(doc, /\bbespoke(?:\.mjs)?["']?\s+(?:fit|use|uninstall)\b|\bnpm\s+run\s+fit\b/i, name);
    assert.doesNotMatch(doc, /--(?:targets|mirror-home|replace)\b/, name);
    assert.doesNotMatch(doc, /x8333|taegwan-dev|yetamin|v24\.14\.0/i, name);
  }
});

test('bundled skills are discoverable and the orchestrator brief travels with the skill', () => {
  for (const name of ['bespoke-orchestrator', 'handoff', 'recover-context']) {
    const doc = read('skills/' + name + '/SKILL.md');
    const frontmatter = /^---\r?\n([\s\S]+?)\r?\n---\r?\n/.exec(doc);
    assert.ok(frontmatter, name);
    assert.match(frontmatter[1], new RegExp('^name: ' + name + '$', 'm'));
    assert.match(frontmatter[1], /^description:[ \t]+\S.+$/m);
  }
  const reference = 'references/role-prompts.md';
  assert.ok(read('skills/bespoke-orchestrator/SKILL.md').includes('(' + reference + ')'));
  assert.ok(read('skills/bespoke-orchestrator/' + reference).trim());
});
