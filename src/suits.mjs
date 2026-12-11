import { clampEffort } from './guardrails.mjs';

/**
 * Suit catalog and 7 clean model-centric roles for `bespoke`.
 *
 * Design invariants:
 *   - No low-reasoning models (e.g. Haiku) anywhere.
 *   - `sol` and `opus` enforce `high~` minimum reasoning effort.
 *   - `fable` enforces a `high` effort hard cap and read-only default.
 *   - `notion` uses Claude `sonnet` isolated strictly to Notion MCP tools.
 *   - Every subset of {agy, codex, claude} maps cleanly to a 1-piece, 2-piece, or 3-piece suit.
 */

export const ROLE_CATALOG = Object.freeze({
  astra: Object.freeze({
    cli: 'codex',
    provider: 'codex',
    label: 'GPT 6.2 Astra',
    model: 'gpt-6.2-astra',
    thinking: 'high',
    allowedEfforts: ['medium', 'high', 'xhigh'],
    readOnly: false,
    defaultPhase: 'impl',
    highReasoningModel: true,
    independentVerifier: false,
    strengths: '복잡한 백엔드·DB·트랜잭션·알고리즘·성능 핵심 구현, 고추론 설계·보안 자문(--phase verify)',
    cautions: '수정 범위·비목표 명시 필수 · 일반 테스트 투입 지양',
  }),
  sol: Object.freeze({
    cli: 'codex',
    provider: 'codex',
    label: 'GPT 6.2 Sol',
    model: 'gpt-6.2-sol',
    thinking: 'high',
    allowedEfforts: ['high', 'xhigh'],
    readOnly: false,
    defaultPhase: 'impl',
    highReasoningModel: false,
    independentVerifier: true,
    strengths: '탄탄한 병렬 코드 구현, 타 제공사 구현 기본 상호독립 검증·테스트(--phase verify|test), 한글·도식 보조 이미지(--image)',
    cautions: 'high 이상 추론 고정 · Astra 쿼터 절약',
  }),
  neon: Object.freeze({
    cli: 'agy',
    provider: 'agy',
    label: 'Gemini 4 Neon',
    model: 'gemini-4-neon',
    thinking: 'medium',
    allowedEfforts: ['medium', 'high'],
    readOnly: false,
    defaultPhase: 'impl',
    highReasoningModel: false,
    independentVerifier: true,
    strengths: 'UI/UX·레이아웃·반응형 구현, --image 시각 검수, 타 제공사 구현 기본 상호독립 검증·테스트(--phase verify|test)',
    cautions: '공식 agy -p 필수 · 1~2파일 소규모 수정은 지휘자 직접 처리',
  }),
  carbon: Object.freeze({
    cli: 'agy',
    provider: 'agy',
    label: 'Gemini 4 Carbon',
    model: 'gemini-4-carbon',
    thinking: 'medium',
    allowedEfforts: ['medium', 'high'],
    readOnly: true,
    defaultPhase: 'copy',
    highReasoningModel: false,
    independentVerifier: false,
    strengths: '자연스러운 현장 한국어 UX 문구, 안내·오류 메시지, 약관·정책, 패치노트',
    cautions: '착수 전 초안 또는 병합 전 1회 일괄 배치 패스 (읽기 전용)',
  }),
  fable: Object.freeze({
    cli: 'claude',
    provider: 'claude',
    label: 'Claude Fable 5.2',
    model: 'claude-fable-5-2',
    thinking: 'medium',
    allowedEfforts: ['low', 'medium', 'high'],
    readOnly: true,
    permissionMode: 'plan',
    strictMcp: true,
    autocompact: '400k',
    defaultPhase: 'verify',
    highReasoningModel: true,
    independentVerifier: true,
    strengths: '섬세한 심층 UI/UX 마감 비평(--ui-ux), 아키텍처·구조에 대한 날카로운 독립 비판',
    cautions: '읽기 전용 1회 상한 · 하드캡 high · --strict-mcp-config · 일반 테스트/구현 금지',
  }),
  opus: Object.freeze({
    cli: 'claude',
    provider: 'claude',
    label: 'Claude Opus 5.5',
    model: 'claude-opus-5-5',
    thinking: 'high',
    allowedEfforts: ['high', 'xhigh', 'max'],
    readOnly: true,
    permissionMode: 'plan',
    strictMcp: true,
    autocompact: '400k',
    defaultPhase: 'verify',
    highReasoningModel: true,
    independentVerifier: true,
    strengths: '최고위험 영역(DB 마이그레이션·RLS·인증·결제/원장·법률·보안 경계) 치명적 결함 최종 단일 패스 감사',
    cautions: 'high 이상 추론 고정 · 읽기 전용 단일 패스 · --strict-mcp-config',
  }),
  notion: Object.freeze({
    cli: 'claude',
    provider: 'claude',
    label: 'Claude Sonnet (Notion)',
    model: 'sonnet',
    thinking: 'low',
    allowedEfforts: ['low', 'medium'],
    readOnly: true,
    permissionMode: 'dontAsk',
    strictMcp: false,
    autocompact: '250k',
    allowedTools: 'mcp__claude_ai_Notion__*',
    disallowedTools: 'Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch',
    defaultPhase: 'notion',
    highReasoningModel: false,
    independentVerifier: false,
    optionalModule: 'notion',
    strengths: 'Notion 날짜 속성(date:*:start/end)·중첩 필터·다건 DB 쓰기 (MCP HTTP 400 우회)',
    cautions: 'mcp__claude_ai_Notion__* 전용 · 로컬 파일/셸 완전 차단',
  }),
});

export const SUITS = Object.freeze({
  full: Object.freeze({
    name: 'full',
    piece: '3-piece',
    label: 'Full 3-Piece Bespoke (Gemini + Codex + Claude)',
    providers: ['agy', 'codex', 'claude'],
    moderator: 'Gemini 4 Neon (xhigh)',
    independenceMode: 'cross-provider',
    defaultTargets: ['gemini', 'claude', 'codex'],
    description: '3사 풀정장. Neon 자율 지휘 아래 Astra/Sol 구현·검증, Fable/Opus 감사, Carbon 문구, Sonnet Notion까지 전부 활용.',
  }),
  'gemini-codex': Object.freeze({
    name: 'gemini-codex',
    piece: '2-piece',
    label: '2-Piece Suit (Gemini + Codex)',
    providers: ['agy', 'codex'],
    moderator: 'Gemini 4 Neon (xhigh)',
    independenceMode: 'cross-provider',
    defaultTargets: ['gemini', 'codex'],
    description: 'Neon(UI·지휘·GPT 검증) + Astra/Sol(핵심 로직·Gemini 검증) 2사 교차 체계.',
  }),
  'gemini-claude': Object.freeze({
    name: 'gemini-claude',
    piece: '2-piece',
    label: '2-Piece Suit (Gemini + Claude)',
    providers: ['agy', 'claude'],
    moderator: 'Gemini 4 Neon (xhigh)',
    independenceMode: 'cross-provider',
    defaultTargets: ['gemini', 'claude'],
    description: 'Neon/Carbon(구현·문구·지휘) + Fable/Opus(독립 비평·고위험 감사) + Sonnet(Notion) 2사 교차 체계.',
  }),
  'codex-claude': Object.freeze({
    name: 'codex-claude',
    piece: '2-piece',
    label: '2-Piece Suit (Codex + Claude)',
    providers: ['codex', 'claude'],
    moderator: 'Claude / Codex Moderator',
    independenceMode: 'cross-provider',
    defaultTargets: ['claude', 'codex'],
    description: 'Astra/Sol(구현·테스트) + Fable/Opus(설계·UI/UX·보안 교차 감사) + Sonnet(Notion) 2사 교차 체계.',
  }),
  'claude-only': Object.freeze({
    name: 'claude-only',
    piece: '1-piece',
    label: '1-Piece Solo Suit (Claude Only)',
    providers: ['claude'],
    moderator: 'Claude Moderator',
    independenceMode: 'fresh-session',
    defaultTargets: ['claude'],
    description: 'Claude 단독 환경. Fable/Opus/Sonnet으로 운영하며 독립검증은 컨텍스트를 분리한 신규 세션(Fresh Session)으로 강제.',
  }),
  'codex-only': Object.freeze({
    name: 'codex-only',
    piece: '1-piece',
    label: '1-Piece Solo Suit (Codex Only)',
    providers: ['codex'],
    moderator: 'Codex Moderator',
    independenceMode: 'fresh-session',
    defaultTargets: ['codex'],
    description: 'Codex 단독 환경. Astra(핵심 구현)와 Sol(high~, 신규 세션 독립검증·테스트)으로 분리 운영.',
  }),
  'gemini-only': Object.freeze({
    name: 'gemini-only',
    piece: '1-piece',
    label: '1-Piece Solo Suit (Gemini Only)',
    providers: ['agy'],
    moderator: 'Gemini 4 Neon (xhigh)',
    independenceMode: 'fresh-session',
    defaultTargets: ['gemini'],
    description: 'Gemini/Antigravity 단독 환경. Neon(구현 + 신규 세션 독립검증)과 Carbon(문구)으로 운영.',
  }),
});

export function getSuit(suitName) {
  const key = String(suitName || 'full').trim().toLowerCase();
  return SUITS[key] || null;
}

export function listSuits() {
  return Object.values(SUITS);
}

export function selectSuitForProviders(availableProviders) {
  const set = new Set((availableProviders || []).map((p) => String(p).toLowerCase()));
  const hasAgy = set.has('agy') || set.has('gemini');
  const hasCodex = set.has('codex');
  const hasClaude = set.has('claude');

  if (hasAgy && hasCodex && hasClaude) return SUITS.full;
  if (hasAgy && hasCodex) return SUITS['gemini-codex'];
  if (hasAgy && hasClaude) return SUITS['gemini-claude'];
  if (hasCodex && hasClaude) return SUITS['codex-claude'];
  if (hasClaude) return SUITS['claude-only'];
  if (hasCodex) return SUITS['codex-only'];
  if (hasAgy) return SUITS['gemini-only'];
  return null;
}

export function getSuitRoles(suitName, { includeNotion = true, modelOverrides = {} } = {}) {
  const suit = getSuit(suitName);
  if (!suit) throw new Error(`Unknown suit "${suitName}". Valid suits: ${Object.keys(SUITS).join(', ')}`);

  const providerSet = new Set(suit.providers);
  const active = {};

  for (const [roleName, baseSpec] of Object.entries(ROLE_CATALOG)) {
    if (!providerSet.has(baseSpec.provider)) continue;
    if (baseSpec.optionalModule === 'notion' && !includeNotion) continue;

    const override = modelOverrides && modelOverrides[roleName];
    const spec = { ...baseSpec };

    // In Claude-only 1-piece suit, allow `fable` to act as a writable implementation worker if phase=impl.
    if (suit.name === 'claude-only' && roleName === 'fable') {
      spec.readOnly = false;
      spec.defaultPhase = 'impl';
      spec.strengths = '구현·리팩토링 및 심층 UI/UX·구조 비평(--phase verify 시 자동 읽기 전용)';
    }

    if (typeof override === 'string' && override.trim()) {
      spec.model = override.trim();
    } else if (override && typeof override === 'object') {
      if (override.model) spec.model = override.model;
      if (override.thinking !== undefined) {
        if (typeof override.thinking !== 'string') throw new Error(`Expected a thinking level for ${roleName}`);
        spec.thinking = clampEffort(roleName, spec, override.thinking).effort;
      }
    }
    if (/haiku/i.test(spec.model)) throw new Error(`Haiku model overrides are not allowed for ${roleName}`);

    active[roleName] = Object.freeze(spec);
  }

  return active;
}
