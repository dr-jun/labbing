// 표 가져오기입니다(0.13.0). 연구실에 이미 있는 표(구성원 명부 · 시약 재고 · 장비 목록 · 과제 목록)를 던지면
// 어떤 표인지 판단하고, 열을 온톨로지의 속성에 맞추고, 행마다 넣을 수 있는지 봅니다.
// 사람은 한 건씩 누르지 않습니다. 열 대응을 한 번 확인하면 넣을 수 있는 행은 바로 넣고, 판단이 필요한 행만 이유별 묶음으로 보여 줍니다.
// 넣은 것은 지우지 않고 되돌릴 수 있습니다(새 객체는 '거절' 상태로, 바꾼 값은 이전 값으로).
import { check, uid, stamp, audit } from './domain.mjs';
import { entityKey, relationAllowed } from '../shared/schema.mjs';
import { personClass, projectClass, reagentClass, equipmentClass } from './seed-data-domains.mjs';
import { TABLES, parseTable, mapColumns, detectTable, toDate, toQuantity } from '../shared/table.mjs';
export { TABLES, parseTable, mapColumns, detectTable, toDate, toQuantity };

// 사람 판단이 필요한 묶음입니다. apply는 그 묶음을 받아들일 때 하는 일이고, 없으면 빼는 것만 됩니다.
export const HOLDS = {
  nolot: { label: 'Lot 번호가 없어요', apply: '시약 이름만 넣기' },
  badqty: { label: '수량을 읽지 못했어요', apply: '수량은 비우고 넣기' },
  baddate: { label: '날짜를 읽지 못했어요', apply: '날짜는 비우고 넣기' },
  conflict: { label: '유효기간이 기록과 달라요', apply: '표의 값으로 바꾸기' },
  noperson: { label: '담당자가 구성원에 없어요', apply: '담당 없이 넣기' }
};

const clean = attrs => Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== '' && v !== undefined && v !== null));
const liveOf = (o, type, name) => { const key = entityKey(type, name); return o.entities.find(e => e.type === type && e.key === key && e.status !== 'rejected') || null; };
const tokenOf = name => String(name).match(/\b[A-Z]{1,3}-\d{2,4}\b/)?.[0];
const sameName = (a, b) => String(a).replace(/\s*\([^)]*\)\s*$/, '').trim() === String(b).replace(/\s*\([^)]*\)\s*$/, '').trim();

// 한 번의 가져오기를 실제로 반영합니다. only가 있으면 그 묶음의 보류 행만 다시 처리합니다(relax: 문제 값을 비우거나 표 값을 따름).
function run(w, actor, imp, { only = null, relax = false } = {}) {
  const o = w.onto, doc = o.documents.find(d => d.id === imp.docId), table = parseTable(doc.text), t = TABLES[imp.kind], map = imp.mapping;
  const src = r => ({ docId: doc.id, quote: r.text.slice(0, 600), start: r.start, end: r.end });
  const add = (type, name, attrs, r) => { const e = { id: uid(), type, name, key: entityKey(type, name), attrs: clean(attrs), status: 'confirmed', sources: [src(r)], createdAt: stamp(), createdBy: actor, confirmedBy: actor, importId: imp.id, history: [] }; o.entities.push(e); imp.created.push(e.id); return e; };
  const link = (type, from, to, r) => {
    if (!relationAllowed(type, from.type, to.type) || o.relations.some(x => x.type === type && x.from === from.id && x.to === to.id && x.status !== 'rejected')) return;
    const rel = { id: uid(), type, from: from.id, to: to.id, status: 'confirmed', sources: [src(r)], createdAt: stamp(), createdBy: actor, confirmedBy: actor, importId: imp.id }; o.relations.push(rel); imp.rels.push(rel.id);
  };
  // 이미 있는 객체의 값이 표와 다르면 표의 값으로 바꾸고 이전 값을 남깁니다. 바뀐 것이 없으면 false입니다.
  const patch = (e, attrs, r) => {
    const next = clean(attrs), diff = Object.entries(next).filter(([k, v]) => String(e.attrs?.[k] ?? '') !== String(v));
    if (!diff.length) return false;
    imp.updated.push({ id: e.id, attrs: e.attrs }); e.history.push({ at: stamp(), by: actor, attrs: e.attrs }); e.attrs = { ...e.attrs, ...Object.fromEntries(diff) };
    if (!e.sources.some(s => s.docId === doc.id)) e.sources.push(src(r));
    return true;
  };
  const person = name => name ? liveOf(o, 'person', name) : null;
  const seen = new Set(), count = v => { imp.counts[v]++; };
  const hold = (r, i, group) => { if (!only) imp.held.push({ i, group, text: r.text.slice(0, 200) }); };
  table.rows.forEach((r, i) => {
    const held = only && imp.held.find(h => h.i === i && h.group === only && !h.decided);
    if (only && !held) return;
    const v = Object.fromEntries(t.fields.map(([k]) => [k, map[k] === undefined ? '' : String(r.cells[map[k]] ?? '').trim()]));
    if (!v.name) { if (!only) count('skipped'); return; }
    const dupKey = (v.name + '|' + (v.lot || v.code || '')).toLowerCase();
    if (!only) { if (seen.has(dupKey)) { count('skipped'); return; } seen.add(dupKey); }
    const done = verdict => { if (held) { held.decided = 'apply'; imp.counts.check--; } count(verdict); };

    if (imp.kind === 'stock') {
      const q = toQuantity(v.quantity), min = toQuantity(v.minimum), exp = toDate(v.expiry);
      if (!q || !min) { if (!relax) return hold(r, i, 'badqty'); }
      if (exp === null && !relax) return hold(r, i, 'baddate');
      if (!v.lot && !relax) return hold(r, i, 'nolot');
      const reagent = liveOf(o, 'reagent', v.name) || add('reagent', v.name, { class: reagentClass(v.name) }, r);
      if (!v.lot) return done('added');
      const attrs = { quantity: q?.n ?? '', minimum: min?.n ?? '', unit: v.unit || q?.unit || '', expiry: exp || '' }, name = v.name + ' lot ' + v.lot, lot = liveOf(o, 'lot', name);
      if (!lot) { link('lot_of', add('lot', name, attrs, r), reagent, r); return done('added'); }
      // 수량은 표가 최신이라고 보고 바로 바꿉니다. 유효기간이 기록과 다르면 덮어쓰지 않고 사람에게 묻습니다.
      if (attrs.expiry && lot.attrs?.expiry && attrs.expiry !== lot.attrs.expiry && !relax) { patch(lot, { ...attrs, expiry: '' }, r); return hold(r, i, 'conflict'); }
      return done(patch(lot, attrs, r) ? 'updated' : 'same');
    }
    if (imp.kind === 'people') {
      const since = toDate(v.since) ?? (/^\d{4}-\d{2}$/.test(v.since) ? v.since : null);
      if (since === null && !relax) return hold(r, i, 'baddate');
      const attrs = { class: v.role ? personClass(v.role) : '', role: v.role, since: since || '' }, p = person(v.name);
      if (!p) { add('person', v.name, attrs, r); return done('added'); }
      return done(patch(p, attrs, r) ? 'updated' : 'same');
    }
    if (imp.kind === 'equipment') {
      const due = toDate(v.calibration_due), who = person(v.manager);
      if (due === null && !relax) return hold(r, i, 'baddate');
      if (v.manager && !who && !relax) return hold(r, i, 'noperson');
      // 위치는 연구실에 있는 방의 이름으로 맞춥니다(호실을 빼고 적어도). 그래야 지도에서 그 방에 놓입니다.
      const room = v.location && o.entities.find(x => x.type === 'room' && x.status === 'confirmed' && sameName(x.name, v.location)), location = room ? room.name : v.location;
      const attrs = { class: location ? equipmentClass(location) : '', location, calibration_due: due || '' };
      let e = liveOf(o, 'equipment', v.name) || liveOf(o, 'microscope', v.name), verdict = 'same';
      if (!e) { e = add('equipment', v.name, attrs, r); verdict = 'added'; } else if (patch(e, e.type === 'equipment' ? attrs : { location: attrs.location, calibration_due: attrs.calibration_due }, r)) verdict = 'updated';
      if (room) link('located_in', e, room, r);
      if (who) link('managed_by', e, who, r);
      return done(verdict);
    }
    if (imp.kind === 'project') {
      const who = person(v.lead);
      if (v.lead && !who && !relax) return hold(r, i, 'noperson');
      const name = v.code ? v.code + ' · ' + v.name : v.name, attrs = { class: v.funder ? projectClass(v.funder) : '', period: v.period, funder: v.funder };
      let e = liveOf(o, 'project', name) || (tokenOf(name) && o.entities.find(x => x.type === 'project' && x.status !== 'rejected' && tokenOf(x.name) === tokenOf(name))) || null, verdict = 'same';
      if (!e) { e = add('project', name, attrs, r); verdict = 'added'; } else if (patch(e, attrs, r)) verdict = 'updated';
      if (who) link('led_by', e, who, r);
      return done(verdict);
    }
  });
  if (!only) imp.counts.check = imp.held.length;
}

// 표를 자료로 남기고 가져오기 제안을 만듭니다. 아직 아무것도 바꾸지 않습니다.
export function proposeImport(w, actor, title, text) {
  const o = w.onto, table = parseTable(text);
  check(table, '표로 읽지 못했습니다.');
  check(table.rows.length <= 1000, '표는 한 번에 1,000줄까지 넣을 수 있습니다.', 413);
  const found = detectTable(table.headers);
  const doc = { id: uid(), title, kind: 'operations', text, synthetic: false, version: 1, createdAt: stamp(), authorId: actor, structured: true };
  o.documents.unshift(doc);
  const imp = { id: uid(), docId: doc.id, title, at: stamp(), by: actor, state: 'proposed', kind: found.kind, mapping: found.map, headers: table.headers, total: table.rows.length, counts: { added: 0, updated: 0, same: 0, skipped: 0, check: 0 }, created: [], rels: [], updated: [], held: [] };
  (w.imports ||= []).unshift(imp); w.imports.length = Math.min(w.imports.length, 30);
  audit(w, actor, doc.id, '표 받음', title + ' · ' + table.rows.length + '줄');
  return imp;
}

const findImport = (w, id) => { const imp = (w.imports || []).find(x => x.id === id); check(imp, '가져오기 기록을 찾을 수 없습니다.', 404); return imp; };

// 열 대응을 확인받아 넣습니다. 넣을 수 있는 행은 바로 넣고, 판단이 필요한 행은 묶음으로 남깁니다.
export function applyImport(w, actor, p) {
  const imp = findImport(w, p.id);
  check(imp.state === 'proposed', '이미 처리한 표입니다.', 409);
  const kind = p.kind || imp.kind;
  check(Object.hasOwn(TABLES, kind), '어떤 표인지 골라 주세요.');
  const keys = TABLES[kind].fields.map(f => f[0]), mapping = {};
  for (const [k, i] of Object.entries(p.mapping && typeof p.mapping === 'object' ? p.mapping : imp.kind === kind ? imp.mapping : mapColumns(kind, imp.headers))) {
    if (i === null || i === '' || i === undefined) continue;
    check(keys.includes(k) && Number.isInteger(+i) && +i >= 0 && +i < imp.headers.length, '열 대응이 올바르지 않습니다.');
    mapping[k] = +i;
  }
  check(TABLES[kind].need.every(k => k in mapping), TABLES[kind].fields.find(f => f[0] === 'name')[1] + ' 열을 골라 주세요.');
  check(new Set(Object.values(mapping)).size === Object.values(mapping).length, '한 열은 한 속성에만 맞출 수 있습니다.');
  imp.kind = kind; imp.mapping = mapping;
  run(w, actor, imp);
  imp.state = 'applied'; imp.appliedAt = stamp();
  audit(w, actor, imp.docId, '표 가져오기', imp.title + ' · 새로 ' + imp.counts.added + ' · 바뀜 ' + imp.counts.updated + ' · 확인 필요 ' + imp.counts.check);
  return imp.id;
}

// 보류한 묶음을 한 번에 정합니다. decision: 'apply'(받아들임) | 'skip'(뺌)
export function resolveImport(w, actor, p) {
  const imp = findImport(w, p.id);
  check(imp.state === 'applied', '넣은 뒤에 정할 수 있습니다.', 409);
  check(Object.hasOwn(HOLDS, p.group) && imp.held.some(h => h.group === p.group && !h.decided), '정할 묶음이 없습니다.', 409);
  if (p.decision === 'apply') run(w, actor, imp, { only: p.group, relax: true });
  else { check(p.decision === 'skip', '결정 값이 올바르지 않습니다.'); for (const h of imp.held.filter(h => h.group === p.group && !h.decided)) { h.decided = 'skip'; imp.counts.check--; imp.counts.skipped++; } }
  audit(w, actor, imp.docId, '표 묶음 확인', HOLDS[p.group].label + ' · ' + (p.decision === 'apply' ? HOLDS[p.group].apply : '빼기'));
  return imp.id;
}

// 가져오기를 되돌립니다. 새로 만든 객체 · 관계는 지우지 않고 거절 상태로 돌리고, 바꾼 값은 이전 값으로 돌립니다.
export function undoImport(w, actor, p) {
  const imp = findImport(w, p.id), o = w.onto;
  check(imp.state === 'applied', '되돌릴 수 있는 상태가 아닙니다.', 409);
  for (const id of imp.created) { const e = o.entities.find(x => x.id === id); if (e && e.status === 'confirmed') { e.status = 'rejected'; e.reviewedBy = actor; e.reviewedAt = stamp(); } }
  for (const id of imp.rels) { const r = o.relations.find(x => x.id === id); if (r) { r.status = 'rejected'; r.reviewedBy = actor; r.reviewedAt = stamp(); } }
  for (const u of [...imp.updated].reverse()) { const e = o.entities.find(x => x.id === u.id); if (e) { e.history.push({ at: stamp(), by: actor, attrs: e.attrs }); e.attrs = u.attrs; } }
  imp.state = 'undone'; imp.undoneAt = stamp();
  audit(w, actor, imp.docId, '표 가져오기 되돌림', imp.title);
  return imp.id;
}

// 화면에 보내는 가져오기 요약입니다. 원문은 보내지 않고 머리글 · 앞의 세 줄 · 묶음만 보냅니다.
export function importView(w, imp) {
  const doc = w.onto.documents.find(d => d.id === imp.docId), table = doc && parseTable(doc.text);
  const groups = Object.keys(HOLDS).map(group => { const rows = imp.held.filter(h => h.group === group); return rows.length ? { group, label: HOLDS[group].label, apply: HOLDS[group].apply, n: rows.length, open: rows.filter(h => !h.decided).length, decided: rows.every(h => h.decided) ? rows[0].decided : '', rows: rows.slice(0, 4).map(h => h.text) } : null; }).filter(Boolean);
  return { id: imp.id, title: imp.title, state: imp.state, kind: imp.kind, kindLabel: imp.kind ? TABLES[imp.kind].label : '', unit: imp.kind ? TABLES[imp.kind].unit : '건', headers: imp.headers, mapping: imp.mapping, total: imp.total, sample: (table?.rows || []).slice(0, 3).map(r => r.cells), counts: imp.counts, groups };
}

// 체험용 예시 표입니다(합성). 파일이 없어도 "예시 재고표 넣어 줘"로 표 가져오기를 해 볼 수 있습니다.
// 일부러 섞어 둔 것: 이미 있는 로트의 수량 변경, 새 시약, Lot 번호가 없는 줄, 읽을 수 없는 날짜, 기록과 다른 유효기간.
export const SAMPLE_TABLE = { title: '시약 재고표 2026-11 (예시)', text: [
  '시약명,Lot 번호,남은 수량,단위,최소 보유량,유효기간',
  'Anti-CD3 BUV395,A03-3847,150,test,125,2027-02-19',
  'Anti-CD8 PE-Cy7,A08-2654,125,test,100,2027-08-08',
  'Anti-KLRG1 BV605,AKL-2328,75,test,75,2027-10-07',
  'Zombie NIR 생존 염색 키트,ZN-7135,5,kit,2,2027-11-16',
  'DNase I,DN-5295,3,vial,2,2027-09-21',
  'Liberase TL,LB-5475,8,vial,3,2027-08-22',
  'Anti-CD64 PE,A64-1002,100,test,50,2027-10-31',
  'Anti-F4/80 BV785,AF8-2210,100,test,50,2027-09-30',
  'Anti-Siglec-F PE-CF594,ASF-3301,50,test,25,2027-08-31',
  'ACK 용해 버퍼,ACK-0911,400,mL,200,2028-01-31',
  'EDTA 0.5M,ED-7720,250,mL,100,2028-06-30',
  'Percoll,PC-4410,2,vial,1,2027-12-31',
  'Anti-CD19 BV650,A19-5120,100,test,50,2027-11-30',
  'Anti-NK1.1 PE-Cy5,ANK-6230,100,test,50,2027-07-31',
  'Fixable Viability eFluor 780,FV-8801,3,kit,1,2027-05-31',
  'HBSS,,6,개,2,2027-12-31',
  'PBS 10X,,4,개,2,2028-03-31',
  'Anti-CD44 BV785,A44-7745,75,test,50,다음 달',
  'DAPI,DA-6081,6,vial,3,2026-12-31',
  'Anti-CD62L FITC,A62-3090,100,test,50,2027-06-30'
].join('\n') };
