import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { masker, maskMessages, unmaskOut } from '../server/privacy.mjs';
import { callClaude, askJev, noul, models } from '../server/models.mjs';
import { extract, validate, schema } from '../server/extract.mjs';
import { asksCompare, quoted, compareMarkdown, compareTurn } from '../server/compare.mjs';
import { readImage as readOcr } from '../server/ocr.mjs';
import { sniff, normalizeReading, readImage as readFloorplan, SAMPLE_READ } from '../server/floorplan.mjs';
import { talk, narrow, toolsFor, botOf } from '../server/talk.mjs';
import { planDraft, CELL_M } from '../shared/floorplan.mjs';
import { seedWorkspace } from '../server/seed.mjs';
import { ensureLayout } from '../server/layout.mjs';
import { scopeFor } from '../server/scope.mjs';
import { view } from '../shared/graph.mjs';

test('Open Core PII masking redacts personal identifiers before adapter calls and restores locally', async () => {
  let seenByAdapter = '';
  const adapter = {
    async callWriter(opts) {
      seenByAdapter = JSON.stringify(opts.messages);
      return { content: [{ type: 'text', text: 'Noted: ' + opts.messages[0].content }], model: 'mock-adapter' };
    },
  };
  const out = await callClaude(
    { messages: [{ role: 'user', content: 'Email test.researcher@example.org or 010-2222-3333 about lot A04-1718 and run R-1181.' }] },
    { adapter }
  );
  assert.doesNotMatch(seenByAdapter, /test\.researcher@example\.org/);
  assert.doesNotMatch(seenByAdapter, /010-2222-3333/);
  assert.match(seenByAdapter, /A04-1718/);
  assert.match(seenByAdapter, /R-1181/);
  assert.match(out.content[0].text, /test\.researcher@example\.org/);
  assert.match(out.content[0].text, /010-2222-3333/);
});

test('Open Core models layer degrades gracefully to deterministic rule mode without external adapters', async () => {
  assert.equal(models({}).claudeKey, '');
  assert.equal(models({}).jevKey, '');
  assert.equal(await askJev({ x: 1 }, { q: noul('test') }, {}), null);
  await assert.rejects(() => callClaude({ messages: [{ role: 'user', content: 'hi' }] }, {}), { status: 503 });
});

test('Open Core deterministic rule extraction & verbatim quote validation', async () => {
  const s = schema();
  assert.ok(s.properties.entities && s.properties.relations);
  const text = 'Project P-01 Run R-1181 Sample S-100 Data D-1181 Result A-0615';
  const res = await extract(text, []);
  assert.equal(res.engine, 'rule');
  assert.ok(res.entities.some(e => e.type === 'run' && e.name === 'R-1181'));
  assert.ok(res.entities.some(e => e.type === 'dataset' && e.name === 'D-1181'));
  // Verbatim quote check drops fabricated quotes
  const checked = validate(text, {
    entities: [{ ref: 'e1', type: 'run', name: 'R-9999', attrs: [], quote: 'not present in record' }],
    relations: [],
  });
  assert.equal(checked.entities.length, 0);
  assert.equal(checked.dropped, 1);
});

test('Open Core deterministic floorplan layout solver validates sample floorplan against truth', () => {
  const w = seedWorkspace('Test Lab');
  const L = ensureLayout(w);
  const sample = JSON.parse(readFileSync(SAMPLE_READ, 'utf8'));
  const normalized = normalizeReading(sample.reading);
  const draft = planDraft(normalized, w.onto.entities, L);
  assert.equal(draft.counts.rooms, 16);
  assert.equal(draft.counts.equip, 43);
  const truth = JSON.parse(readFileSync('art/floorplan/sample-truth.json', 'utf8'));
  let same = 0, total = 0;
  for (const r of draft.groups.sure.filter(x => x.kind === 'equip')) {
    const sp = draft.layout.spots[r.id];
    const t = truth.symbols.find(x => x.category === 'equipment' && x.label === r.label);
    if (!sp || !t) continue;
    const room = truth.rooms.find(x => t.x >= x.x && t.x < x.x + x.w && t.y >= x.y && t.y < x.y + x.h);
    total++;
    if (Math.floor((t.x + t.w / 2 - room.x) / CELL_M) === sp.x && Math.floor((t.y + t.h / 2 - room.y) / CELL_M) === sp.y) same++;
  }
  assert.ok(total >= 30 && same / total >= 0.9);
  assert.equal(sniff(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])), 'image/png');
});

test('Open Core commercial extension hooks return clean 501/fallback and support custom adapters', async () => {
  await assert.rejects(() => readOcr(Buffer.from('x'), 'image/png', {}), { status: 501 });
  const ocrOut = await readOcr(Buffer.from('x'), 'image/png', { ocrAdapter: async () => ({ text: 'Lot A04-1718', model: 'local-ocr' }) });
  assert.equal(ocrOut.text, 'Lot A04-1718');

  await assert.rejects(() => readFloorplan({ data: Buffer.from('x'), mime: 'image/png', ai: {} }), { status: 501 });
  await assert.rejects(() => compareTurn({ message: 'compare paper PMC123', onto: { entities: [], relations: [] }, ai: {} }), { status: 501 });
  assert.equal(asksCompare('Compare paper PMC13705079 with our protocol'), true);
  assert.equal(quoted('MC903 ear skin model', 'We used the MC903 ear skin model for 14 days.'), true);
  assert.match(compareMarkdown({ paper: { title: 'Test Paper' }, rows: [{ category: 'Reagents', item: 'Antibody', paper: 'Clone A', lab: 'Clone B', status: 'differs' }] }), /Test Paper/);

  const w = seedWorkspace('Test Lab');
  const lead = w.onto.entities.find(e => e.type === 'person' && e.attrs?.role?.includes('교수')) || w.onto.entities.find(e => e.type === 'person');
  w.viewAs = { u1: lead.id };
  const sc = scopeFor(w, 'u1', 'owner');
  const narrowed = narrow(w, sc, { areas: ['people'] });
  assert.equal(narrowed.see.people, 'edit');
  assert.equal(narrowed.see.grant, 'none');
  assert.ok(toolsFor({}, { analysis: true }).some(t => t.name === 'suggest_analysis'));
  assert.equal(botOf('onto', view(sc.onto), []).id, 'onto');
  const tRes = await talk({ lang: 'en', ai: {} });
  assert.equal(tRes.model, 'rule');
  assert.match(tRes.text, /Open Core/);
});
