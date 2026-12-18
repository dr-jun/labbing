// Labbing Open Core — Pluggable AI Provider Adapter & PII Masking Layer (AGPL-3.0-only).
//
// In Labbing Open Core, the app runs out of the box using deterministic server-side rules
// for lab graph queries, lineage tracing, pre-flight checks, stock/equipment updates, RBAC,
// approvals, and sandboxed analysis.
//
// To connect a custom generative or decision-model backend, pass an `adapter` object in `ai`:
//   {
//     callWriter({ system, messages, tools, toolChoice, schema, maxTokens, effort, signal, timeoutMs, what }) => Promise<Response>,
//     callJudge(state, questions, timeoutMs) => Promise<{ answers: Record<string, { noul?: number, choice?: string, score?: number }> } | null>,
//     writerLabel?: string,
//     judgeLabel?: string,
//   }
// Personal identifiers are masked via server/privacy.mjs before any external adapter call
// and restored locally when the response returns.
import { ApiError } from './domain.mjs';
import { masker, maskMessages, maskSystem, unmaskOut, countMasked } from './privacy.mjs';

export const WRITER_LABEL = 'Generative Model Adapter';
export const JUDGE_LABEL = 'Decision Model Adapter';

export const modelName = id => {
  if (!id) return 'rule';
  if (id === 'claude-code-subscription') return 'Claude Code (subscription)';
  if (id === 'codex-subscription') return 'Codex (subscription)';
  return String(id);
};

export function models(ai = {}) {
  const adapter = ai.adapter || null;
  const hasWriter = Boolean(adapter && typeof adapter.callWriter === 'function');
  const hasJudge = Boolean(adapter && typeof adapter.callJudge === 'function');
  return {
    claudeKey: hasWriter ? 'adapter' : '',
    jevKey: hasJudge ? 'adapter' : '',
    claudeModel: adapter?.writerLabel || WRITER_LABEL,
    jevModel: adapter?.judgeLabel || JUDGE_LABEL,
    adapter,
    fetch: ai.fetch || fetch,
    onUsage: ai.onUsage,
    bridge: ai.bridge,
    turn: ai.turn,
    apiKey: '',
    apiModel: WRITER_LABEL,
  };
}

export const writerName = ai => {
  const m = models(ai);
  return m.bridge ? modelName(m.bridge.model) : m.claudeKey ? modelName(m.claudeModel) : 'rule';
};

export const textOf = out => (out?.content || [])
  .filter(b => b.type === 'text' && typeof b.text === 'string')
  .map(b => b.text)
  .join('\n')
  .trim();

export async function callClaude(options, ai = {}) {
  const m = models(ai);
  if (!m.adapter || typeof m.adapter.callWriter !== 'function') {
    throw new ApiError('No generative AI adapter is configured in Labbing Open Core. Running in deterministic rule mode.', 503);
  }
  const mk = masker();
  const masked = {
    ...options,
    system: maskSystem(options.system, mk),
    messages: maskMessages(options.messages, mk),
  };
  const out = await m.adapter.callWriter(masked);
  countMasked(mk.count());
  return unmaskOut(out, mk);
}

export async function claudeJson(options, ai = {}) {
  const out = await callClaude(options, ai);
  const raw = textOf(out);
  if (!raw) throw new ApiError('Empty structured response from generative adapter.', 502);
  try {
    return { data: JSON.parse(raw), model: out.model || models(ai).claudeModel, usage: out.usage };
  } catch {
    throw new ApiError('Malformed JSON response from generative adapter.', 502);
  }
}

export const noul = (instructions, criteria) => ({ type: 'noul', instructions, ...(criteria ? { criteria } : {}) });
export const choice = (instructions, criteria) => ({ type: 'choice', instructions, criteria });

export async function askJev(state, questions, ai = {}, timeoutMs = 9000) {
  const m = models(ai);
  if (!m.adapter || typeof m.adapter.callJudge !== 'function') return null;
  const mk = masker();
  const maskedState = JSON.parse(mk.mask(JSON.stringify(state)));
  const out = await m.adapter.callJudge(maskedState, questions, timeoutMs);
  countMasked(mk.count());
  return out;
}

export const jevNoul = (r, key) => typeof r?.answers?.[key]?.noul === 'number' ? r.answers[key].noul : null;
export const jevChoice = (r, key) => typeof r?.answers?.[key]?.choice === 'string' ? r.answers[key] : null;
