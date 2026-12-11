import fs from 'node:fs';
import os from 'node:os';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { getBackupsDir, PACKAGE_ROOT, resolveTargetPaths } from './config.mjs';
import { getSuit, getSuitRoles } from './suits.mjs';

export const MARKER_START_PREFIX = '<!-- bespoke:start';
export const MARKER_END = '<!-- bespoke:end -->';

function loadCoreFile(relPath) {
  return fs.readFileSync(path.join(PACKAGE_ROOT, relPath), 'utf8').trim();
}

export function renderRoleTable(roles) {
  const header = [
    '| Role (`--role`) | CLI / Model | Effort 대역 | 기본 권한 | 잘 다루는 영역 (강점) | 운영 기준 · 주의 |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  const rows = Object.entries(roles).map(([name, r]) => {
    const effortRange =
      r.allowedEfforts.length === 1
        ? `\`${r.thinking}\``
        : `\`${r.thinking}\` (\`${r.allowedEfforts[0]}\`~\`${r.allowedEfforts[r.allowedEfforts.length - 1]}\`)`;
    const perm =
      name === 'notion'
        ? '`dontAsk` (Notion MCP 전용)'
        : r.readOnly
          ? '읽기 전용'
          : '쓰기 (`--phase verify` 시 자동 읽기 전용)';
    return `| **\`${name}\`** | \`${r.cli}\` / \`${r.model}\` | ${effortRange} | ${perm} | ${r.strengths} | ${r.cautions} |`;
  });
  return [...header, ...rows].join('\n');
}

export function renderInstructionMarkdown({ suitName, includeNotion = true, modelOverrides = {}, targetName = 'gemini' }) {
  const suit = getSuit(suitName);
  if (!suit) throw new Error(`Unknown suit "${suitName}"`);
  const roles = getSuitRoles(suitName, { includeNotion, modelOverrides });
  const constitution = loadCoreFile('core/constitution.md');
  const roleTable = renderRoleTable(roles);

  const independenceNote =
    suit.independenceMode === 'cross-provider'
      ? '구현 제공사와 **다른 제공사 워커**로 상호독립검증 수행 (`bespoke run --phase verify|test --implemented-by <implRole>`).'
      : '단독 제공사 수트이므로 구현 세션과 컨텍스트가 분리된 **신규 독립 세션(Fresh Session)**으로 검증 수행.';

  const lines = [
    `<!-- bespoke:start suit=${suit.name} piece=${suit.piece} target=${targetName} -->`,
    `# Bespoke Agent Harness — \`${suit.name}\` (${suit.piece})`,
    '',
    `> **착장 수트**: ${suit.label} · **지휘자**: ${suit.moderator} · **독립검증 방식**: ${independenceNote}`,
    '',
    constitution,
    '',
    `## 2. 활성 모델 강점 지도 (\`${suit.name}\` 수트 · 실행: \`bespoke run\`)`,
    '',
    roleTable,
    '',
    '## 3. 컨텍스트 위생 & 번들 스킬',
    '',
    '- **0-토큰 감시**: 크론/LLM 폴링 금지 (`bespoke`의 `stream-json` 감시자·서킷 브레이커·`--autocompact` 및 비동기 완료 알림 사용).',
    '- **브라우저 확인**: 구조화 도구(`navigate_page`, `resize_page`, `take_snapshot`, `take_screenshot`, `click`, `fill`) 우선 사용, 변경 성격에 맞는 시각 확인 방식을 지휘자가 유연 선택.',
    '- **번들 스킬**: `bespoke-orchestrator` (수트별 역할 라우팅·실행), `recover-context` (`/rc`, 3축 컨텍스트 감사), `handoff` (`/handoff`, ≤80줄 인계서).',
    '- **수트 전환**: `bespoke fit` (환경 자동 맞춤) · `bespoke use <suit>` (수동 갈아입기) · `bespoke roles` (활성 역할 조회).',
    MARKER_END,
  ];

  return lines.join('\n') + '\n';
}

export function renderOrchestratorSkill({ suitName, includeNotion = true, modelOverrides = {} }) {
  const suit = getSuit(suitName);
  if (!suit) throw new Error(`Unknown suit "${suitName}"`);
  const roles = getSuitRoles(suitName, { includeNotion, modelOverrides });
  const roleTable = renderRoleTable(roles);
  const template = loadCoreFile('core/templates/skill-orchestrator.md');

  return (
    template
      .replaceAll('{{SUIT_NAME}}', suit.name)
      .replaceAll('{{SUIT_PIECE}}', suit.piece)
      .replaceAll('{{SUIT_LABEL}}', suit.label)
      .replaceAll('{{MODERATOR}}', suit.moderator)
      .replaceAll('{{INDEPENDENCE_MODE}}', suit.independenceMode)
      .replaceAll('{{ROLE_TABLE}}', roleTable)
      .replaceAll('{{ROLE_LIST}}', Object.keys(roles).join(', ')) + '\n'
  );
}

export function upsertFencedBlock(existingContent, newBlock) {
  const range = markerRange(existingContent);
  if (range) {
    return existingContent.slice(0, range.start) + newBlock.trimEnd() + existingContent.slice(range.end);
  }
  // The block owns one following newline. This also preserves notes with no final newline.
  return newBlock.trimEnd() + '\n' + existingContent;
}

function markerRange(content) {
  const start = content.match(/<!-- bespoke:start[^>]*-->/);
  if (!start) return null;
  const end = content.indexOf(MARKER_END, start.index + start[0].length);
  if (end < 0) throw new Error('Incomplete bespoke marker block');
  return { start: start.index, end: end + MARKER_END.length };
}

export function removeFencedBlock(existingContent) {
  const range = markerRange(existingContent);
  if (!range) return { changed: false, content: existingContent };
  const after = existingContent.slice(range.end).replace(/^\r?\n/, '');
  return { changed: true, content: existingContent.slice(0, range.start) + after };
}

function backupFileIfUnmanaged(filePath, backupsDir) {
  if (!fs.existsSync(filePath)) return null;
  const content = fs.readFileSync(filePath, 'utf8');
  if (content.includes(MARKER_START_PREFIX)) return null;
  fs.mkdirSync(backupsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeName = `${stamp}-${path.basename(path.dirname(filePath))}-${path.basename(filePath)}`;
  const dest = path.join(backupsDir, safeName);
  fs.copyFileSync(filePath, dest);
  return dest;
}

// Only manage files in skill directories created by Bespoke.
const ownerFile = '.bespoke-files.json';
const digest = data => createHash('sha256').update(data).digest('hex');

function skillFiles(name, rendered) {
  if (name === 'bespoke-orchestrator') return {
    'SKILL.md': rendered,
    'references/role-prompts.md': fs.readFileSync(path.join(PACKAGE_ROOT, 'core/templates/role-prompts.md')),
  };
  const files = name === 'handoff' ? ['SKILL.md'] : ['SKILL.md', 'scripts/extract-transcript.mjs'];
  return Object.fromEntries(files.map(file => [file, fs.readFileSync(path.join(PACKAGE_ROOT, 'skills', name, file))]));
}

function manageSkill(dir, files, dryRun, uninstall = false) {
  const manifest = path.join(dir, ownerFile);
  const exists = fs.existsSync(dir);
  if (exists && !fs.existsSync(manifest)) return 'preserved';
  const owned = exists ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
  if (dryRun) return uninstall ? 'remove' : 'install';
  if (uninstall && !exists) return 'absent';
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    const dest = path.join(dir, name);
    if (fs.existsSync(dest) && digest(fs.readFileSync(dest)) !== owned[name]) continue;
    if (uninstall) {
      fs.rmSync(dest, { force: true });
      const parent = path.dirname(dest);
      if (parent !== dir && fs.existsSync(parent) && !fs.readdirSync(parent).length) fs.rmdirSync(parent);
    } else {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, data);
      owned[name] = digest(data);
    }
  }
  if (uninstall) {
    fs.unlinkSync(manifest);
    if (!fs.readdirSync(dir).length) fs.rmdirSync(dir);
    return 'removed';
  }
  fs.writeFileSync(manifest, JSON.stringify(owned));
  return 'installed';
}

const skillNames = ['bespoke-orchestrator', 'handoff', 'recover-context'];

export function installSuit({
  suitName,
  includeNotion = true,
  modelOverrides = {},
  targets = null,
  homeDir = os.homedir(),
  dryRun = false,
  replaceUnmanaged = false,
  backupsDir = getBackupsDir(),
}) {
  const suit = getSuit(suitName);
  if (!suit) throw new Error(`Unknown suit "${suitName}"`);

  const allTargets = resolveTargetPaths(homeDir);
  const chosenTargets = (targets && targets.length > 0 ? targets : suit.defaultTargets)
    .map((t) => String(t).trim().toLowerCase())
    .filter((t) => allTargets[t]);

  const actions = [];
  const skillMd = renderOrchestratorSkill({ suitName, includeNotion, modelOverrides });
  for (const targetKey of chosenTargets) {
    const t = allTargets[targetKey];
    const block = renderInstructionMarkdown({
      suitName,
      includeNotion,
      modelOverrides,
      targetName: targetKey,
    });

    let backupPath = null;
    if (!dryRun) {
      fs.mkdirSync(path.dirname(t.instructionFile), { recursive: true });
      backupPath = backupFileIfUnmanaged(t.instructionFile, backupsDir);
      const existing = fs.existsSync(t.instructionFile) ? fs.readFileSync(t.instructionFile, 'utf8') : '';
      const nextContent =
        replaceUnmanaged && !existing.includes(MARKER_START_PREFIX) ? block : upsertFencedBlock(existing, block);
      fs.writeFileSync(t.instructionFile, nextContent, 'utf8');
    }
    actions.push({
      target: targetKey,
      type: 'instruction',
      path: t.instructionFile,
      backupPath,
      dryRun,
    });

    for (const skill of skillNames) {
      const dir = path.join(t.skillsDir, skill);
      const action = manageSkill(dir, skillFiles(skill, skillMd), dryRun);
      actions.push({ target: targetKey, type: 'skill', skill, path: dir, action, dryRun });
    }
  }

  return {
    suit: suit.name,
    piece: suit.piece,
    targets: chosenTargets,
    dryRun,
    actions,
  };
}

export function uninstallSuit({ targets = ['gemini', 'claude', 'codex'], homeDir = os.homedir(), dryRun = false } = {}) {
  const allTargets = resolveTargetPaths(homeDir);
  const chosenTargets = targets.map((t) => String(t).trim().toLowerCase()).filter((t) => allTargets[t]);
  const removed = [];

  for (const targetKey of chosenTargets) {
    const t = allTargets[targetKey];
    if (fs.existsSync(t.instructionFile)) {
      const existing = fs.readFileSync(t.instructionFile, 'utf8');
      const res = removeFencedBlock(existing);
      if (res.changed) {
        if (!dryRun) {
          if (res.content.length) {
            fs.writeFileSync(t.instructionFile, res.content, 'utf8');
          } else {
            fs.unlinkSync(t.instructionFile);
          }
        }
        removed.push({ target: targetKey, type: 'instruction-block', path: t.instructionFile, dryRun });
      }
    }

    for (const skill of skillNames) {
      const dir = path.join(t.skillsDir, skill);
      if (!fs.existsSync(dir)) continue;
      const action = manageSkill(dir, skillFiles(skill, ''), dryRun, true);
      if (action !== 'preserved') removed.push({ target: targetKey, type: 'skill', path: dir, dryRun });
    }
  }

  return { targets: chosenTargets, dryRun, removed };
}
