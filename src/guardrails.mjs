export const VALID_PHASES = new Set(['impl', 'verify', 'test', 'copy', 'notion']);
export const EFFORT_RANK = Object.freeze({ low: 0, medium: 1, high: 2, xhigh: 3, max: 4 });

export function resolveAgyModel(baseModel, thinking) {
  if (/(?:low|medium|high|xhigh)$/.test(baseModel)) return baseModel;
  const t = thinking || 'medium';
  return `${baseModel}-${t}`;
}

export function clampEffort(roleName, roleSpec, requested) {
  const notes = [];
  const raw = (requested || roleSpec.thinking || 'medium').toLowerCase();
  const allowed = roleSpec.allowedEfforts || ['low', 'medium', 'high'];
  if (allowed.includes(raw)) {
    return { effort: raw, guardrailNotes: notes };
  }

  const reqRank = EFFORT_RANK[raw];
  const minAllowed = allowed[0];
  const maxAllowed = allowed[allowed.length - 1];
  let clamped = roleSpec.thinking;

  if (reqRank !== undefined) {
    if (reqRank > EFFORT_RANK[maxAllowed]) {
      clamped = maxAllowed;
      notes.push(`effort "${raw}" exceeded hard cap for ${roleName} (${roleSpec.model}); clamped to "${clamped}"`);
    } else if (reqRank < EFFORT_RANK[minAllowed]) {
      clamped = minAllowed;
      notes.push(`effort "${raw}" below minimum band for ${roleName} (${roleSpec.model}); adjusted to "${clamped}"`);
    } else {
      clamped = roleSpec.thinking;
      notes.push(`effort "${raw}" unsupported for ${roleName}; normalized to "${clamped}"`);
    }
  } else {
    notes.push(`unknown effort "${raw}" for ${roleName}; defaulted to "${clamped}"`);
  }

  return { effort: clamped, guardrailNotes: notes };
}

export function resolveProvider(spec, roles = {}) {
  if (!spec) return null;
  const raw = String(spec).trim().toLowerCase();
  if (!raw) return null;
  if (roles[raw]) return roles[raw].cli;
  if (['codex', 'openai', 'gpt', 'astra', 'sol', 'gpt-6.2-astra', 'gpt-6.2-sol'].includes(raw)) return 'codex';
  if (['agy', 'gemini', 'neon', 'carbon', 'moderator', '4-neon', 'gemini-4-neon', 'gemini-4-carbon'].includes(raw)) {
    return 'agy';
  }
  if (['claude', 'anthropic', 'fable', 'opus', 'sonnet', 'notion', 'claude-fable-5-2', 'claude-opus-5-5'].includes(raw)) {
    return 'claude';
  }
  return null;
}

/**
 * Structural guardrails ("Hard on structure, soft on judgment"):
 *   - Hard: valid phase, effort band clamping, read-only on verify, cross-provider (2/3-piece)
 *           or fresh-session (1-piece) verification independence.
 *   - Soft: moderator autonomously decides when high-reasoning models participate in verify/test.
 */
export function evaluateGuardrails({
  suit,
  roleName,
  roleSpec,
  roles,
  phase,
  implementedBy,
  inferredImpl,
  resumeId,
  guardrailNotes = [],
}) {
  if (!VALID_PHASES.has(phase)) {
    return {
      ok: false,
      error: `Invalid --phase "${phase}". Valid phases: ${Array.from(VALID_PHASES).join(', ')}`,
    };
  }

  // Soft audit note only: moderator autonomously decides when high-reasoning is warranted.
  if (roleSpec.highReasoningModel && (phase === 'test' || phase === 'verify')) {
    guardrailNotes.push(`soft_note_high_reasoning_selected (${roleName}/${phase})`);
  }

  if (phase !== 'verify' && phase !== 'test') {
    return { ok: true, effectiveReadOnly: Boolean(roleSpec.readOnly) };
  }

  const mode = suit?.independenceMode || 'cross-provider';

  if (mode === 'fresh-session') {
    // 1-piece solo suit: enforce clean fresh-context independent verification (no resuming impl session).
    if (resumeId && inferredImpl && resumeId === inferredImpl.sessionId) {
      return {
        ok: false,
        error:
          `[Bespoke Guardrail BLOCKED] 1-piece suit "${suit.name}" requires fresh-session independent ${phase}. ` +
          `Do not reuse implementation session "${resumeId}"; start a fresh verification session instead.`,
      };
    }
    if (implementedBy && !resolveProvider(implementedBy, roles)) {
      return {
        ok: false,
        error: `Unknown --implemented-by "${implementedBy}". Provide a valid role (${Object.keys(roles).join(', ')}) or provider (codex, agy, claude).`,
      };
    }
    guardrailNotes.push(`fresh_session_independent_${phase} (suit=${suit.name})`);
  } else {
    // 2-piece / 3-piece suit: enforce cross-provider independent verification.
    const implSource = implementedBy || (inferredImpl ? `${inferredImpl.role || inferredImpl.cli}[from-task]` : null);
    const implProvider = implementedBy
      ? resolveProvider(implementedBy, roles)
      : (inferredImpl ? resolveProvider(inferredImpl.cli || inferredImpl.role, roles) : null);

    if (implementedBy && !implProvider) {
      return {
        ok: false,
        error: `Unknown --implemented-by "${implementedBy}". Provide a valid role (${Object.keys(roles).join(', ')}) or provider (codex, agy, claude).`,
      };
    }

    if (implProvider) {
      if (implProvider === roleSpec.cli) {
        const alternatives = Object.entries(roles)
          .filter(([, r]) => r.independentVerifier && r.cli !== implProvider)
          .map(([name]) => name);
        const altMsg = alternatives.length > 0 ? alternatives.join(', ') : 'a role from another provider';
        return {
          ok: false,
          error:
            `[Bespoke Guardrail BLOCKED] Cross-provider independent inspection violated in suit "${suit?.name || 'custom'}": ` +
            `implementer "${implSource}" (${implProvider}) and ${phase} worker "${roleName}" (${roleSpec.cli}) share the same provider.\n` +
            `Use a cross-provider independent worker instead: ${altMsg}.`,
        };
      }
      guardrailNotes.push(`cross_provider_verified (impl=${implSource}[${implProvider}] -> ${roleName}[${roleSpec.cli}])`);
    } else {
      guardrailNotes.push('implemented_by_unspecified (standalone audit/test)');
    }
  }

  return {
    ok: true,
    effectiveReadOnly: Boolean(roleSpec.readOnly || phase === 'verify'),
  };
}
