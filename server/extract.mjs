// Labbing Open Core — Deterministic Record Extractor & Schema Validator (AGPL-3.0-only).
//
// Validates every proposed ontology entity and relation against shared/schema.mjs and
// requires verbatim source quotes in the original record text.
// LLM-assisted extraction & grounding confidence scoring are part of Labbing Commercial / Hosted;
// self-hosters may supply `options.extractAdapter(text, known)` returning `{ entities, relations, model }`.
import { ApiError } from './domain.mjs';
import { TYPES, TYPE_IDS, RELATIONS, RELATION_IDS, ATTRS, relationAllowed } from '../shared/schema.mjs';

const MAX_TEXT = 20000;
export const DOUBT = 0.35;

function locate(text, quote) {
  const q = String(quote || '').trim();
  if (!q || q.length > 1500) return null;
  const exact = text.indexOf(q);
  if (exact >= 0) return { start: exact, end: exact + q.length };
  const pattern = q.split(/\s+/).map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const m = new RegExp(pattern).exec(text);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

export function schema() {
  return {
    type: 'object',
    properties: {
      entities: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            ref: { type: 'string' },
            type: { type: 'string', enum: TYPE_IDS },
            name: { type: 'string' },
            attrs: { type: 'array', items: { type: 'object', properties: { key: { type: 'string' }, value: { type: 'string' } }, required: ['key', 'value'] } },
            quote: { type: 'string' },
          },
          required: ['ref', 'type', 'name', 'attrs', 'quote'],
        },
      },
      relations: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            type: { type: 'string', enum: RELATION_IDS },
            from: { type: 'string' },
            to: { type: 'string' },
            quote: { type: 'string' },
          },
          required: ['type', 'from', 'to', 'quote'],
        },
      },
    },
    required: ['entities', 'relations'],
  };
}

export function validate(text, raw) {
  if (!raw || !Array.isArray(raw.entities) || !Array.isArray(raw.relations)) {
    throw new ApiError('Invalid structured extraction payload.', 502);
  }
  let dropped = 0;
  const entities = [];
  const types = new Map();
  for (const x of raw.entities.slice(0, 80)) {
    const where = locate(text, x?.quote);
    const name = String(x?.name ?? '').trim();
    if (!TYPES[x?.type] || !name || name.length > 120 || !where || !x.ref || types.has(x.ref)) { dropped++; continue; }
    const allowed = ATTRS[x.type] || {};
    const attrs = Object.fromEntries(
      (Array.isArray(x.attrs) ? x.attrs : [])
        .filter(a => Object.hasOwn(allowed, a?.key) && String(a.value || '').trim())
        .map(a => [a.key, String(a.value).trim().slice(0, 100)])
    );
    types.set(x.ref, x.type);
    entities.push({ ref: x.ref, type: x.type, name, attrs, quote: text.slice(where.start, where.end), ...where });
  }
  const relations = [];
  for (const r of raw.relations.slice(0, 160)) {
    const where = locate(text, r?.quote);
    if (!where || !relationAllowed(r?.type, types.get(r?.from), types.get(r?.to))) { dropped++; continue; }
    relations.push({ type: r.type, from: r.from, to: r.to, quote: text.slice(where.start, where.end), ...where });
  }
  return { entities, relations, dropped };
}

export function ruleExtract(text, known = []) {
  const entities = [];
  const relations = [];
  const byRef = new Map();
  const lines = text.split('\n');
  const add = (type, name, quote, attrs = {}) => {
    const ref = type + ':' + name;
    if (!byRef.has(ref)) {
      byRef.set(ref, { ref, type, name, attrs, quote });
      entities.push(byRef.get(ref));
    }
    return ref;
  };
  const patterns = [
    ['project', /(?:프로젝트|Project)\s*(P-\d+)/gi],
    ['run', /(?:실행|Run)\s*(R-\d+(?:-\d+)?)/gi],
    ['person', /담당\s*([가-힣]{2,4})/g],
    ['sample', /(?:시료|Sample)\s*(S-\d+)/gi],
    ['sample', /(?:마우스|Mouse)\s*(M-\d+)/gi],
    ['dataset', /(D-\d{3,4})/g],
    ['result', /(?:분석 결과|Result)\s*(A-\d+)/gi],
    ['protocol_version', /([A-Z][A-Za-z ]+? protocol v\d+)/g],
    ['lot', /([A-Z][A-Za-z ]*?[A-Za-z]+ (?:I|II|III|IV|V)?\s?lot [A-Z0-9-]+)/g],
  ];
  lines.forEach(line => {
    const refs = [];
    for (const [type, re] of patterns) {
      for (const m of line.matchAll(re)) refs.push(add(type, m[1].replace(/\s+/g, ' ').trim(), line.trim()));
    }
    for (const k of known) {
      if (['equipment', 'reagent', 'person'].includes(k.type) && line.includes(k.name)) refs.push(add(k.type, k.name, line.trim()));
    }
    const of = t => refs.filter(r => byRef.get(r).type === t);
    const link = (type, from, to) => {
      if (relationAllowed(type, byRef.get(from).type, byRef.get(to).type)) relations.push({ type, from, to, quote: line.trim() });
    };
    for (const run of of('run')) {
      for (const p of of('project')) link('contains', p, run);
      for (const x of of('person')) link('performed_by', run, x);
      for (const s of of('sample')) link('uses_sample', run, s);
      for (const l of of('lot')) link('uses_lot', run, l);
      for (const e of of('equipment')) link('uses_equipment', run, e);
      for (const pv of of('protocol_version')) link('follows', run, pv);
      for (const d of of('dataset')) link('produces', run, d);
    }
    for (const a of of('result')) for (const d of of('dataset')) link('derived_from', a, d);
    for (const l of of('lot')) for (const r of of('reagent')) link('lot_of', l, r);
  });
  return { entities: entities.map(e => ({ ...e, attrs: Object.entries(e.attrs).map(([key, value]) => ({ key, value })) })), relations };
}

export async function extract(text, known = [], options = {}) {
  const clean = String(text || '').replace(/\r/g, '').trim();
  if (!clean) throw new ApiError('Document text is empty.');
  if (clean.length > MAX_TEXT) throw new ApiError(`Maximum supported text length is ${MAX_TEXT.toLocaleString()} characters.`, 413);
  if (typeof options.extractAdapter === 'function') {
    const raw = await options.extractAdapter(clean, known, schema());
    const found = validate(clean, raw);
    return { ...found, engine: 'adapter', model: raw?.model || 'custom-extractor', doubt: raw?.doubt || {}, injection: raw?.injection ?? null };
  }
  return { ...validate(clean, ruleExtract(clean, known)), engine: 'rule', model: 'rule', doubt: {}, injection: null };
}
