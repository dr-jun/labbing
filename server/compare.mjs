// Labbing Open Core — Paper & Protocol Comparison Adapter Hook (AGPL-3.0-only).
//
// Automated Europe PMC retrieval and LLM condition-by-condition extraction are part of
// Labbing Commercial / Hosted editions. Self-hosters may provide `ai.compareAdapter`.
// Verbatim quote verification (`quoted`) and Markdown export (`compareMarkdown`) remain in Open Core.
import { ApiError } from './domain.mjs';

export const METHODS_MAX = 24000;
export const STATUS = { differs: 'Differs', lab_missing: 'Missing in lab records', same: 'Matches', paper_missing: 'Missing in paper' };
export const CATEGORIES = ['Animals · Samples', 'Treatment · Schedule', 'Reagents · Kits', 'Measurement · Analysis', 'Instruments', 'Other'];

const COMPAREISH = /비교|대조|차이|compare|diff/i;
const PAPERISH = /논문|paper|pmc\d+|pmid|10\.\d{4,9}\/|doi/i;

export const asksCompare = (message, attached = false) =>
  typeof message === 'string' && COMPAREISH.test(message) && (attached || PAPERISH.test(message));

export const normQ = s => String(s || '')
  .normalize('NFKC')
  .replace(/[‐-―−]/g, '-')
  .replace(/[“”″]/g, '"')
  .replace(/[‘’′]/g, "'")
  .replace(/\s+/g, ' ')
  .trim()
  .toLowerCase();

export const quoted = (quote, text) => {
  const t = normQ(text);
  const parts = normQ(quote).split(/\s*(?:\.\.\.|…)\s*/).filter(Boolean);
  return parts.length > 0 && parts.every(p => p.length >= 6 && t.includes(p));
};

export function compareMarkdown(c, today = '') {
  const head = [
    `# Paper vs. Protocol Comparison — ${c.paper?.title || 'Untitled'}`,
    today ? `_Generated ${today}_` : '',
    '',
    '| Category | Condition | Paper | Lab Record | Status |',
    '|---|---|---|---|---|',
  ].filter(Boolean);
  const rows = (c.rows || []).map(r =>
    `| ${r.category || ''} | ${r.item || ''} | ${r.paper || '—'} | ${r.lab || '—'} | ${STATUS[r.status] || r.status || ''} |`
  );
  return [...head, ...rows].join('\n') + '\n';
}

export async function compareTurn({ message, attachment, onto, ai = {}, today = '' }) {
  if (typeof ai?.compareAdapter === 'function') {
    return await ai.compareAdapter({ message, attachment, onto, today });
  }
  throw new ApiError('Automated paper-vs-protocol comparison is available in Labbing Hosted/Commercial or via a custom compareAdapter.', 501);
}
