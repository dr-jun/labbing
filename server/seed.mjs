// 연구실 작업공간과 체험용 합성 연구실입니다. 체험 연구실의 모든 기록은 합성 자료이며 실제 실험 결과가 아닙니다.
// 기준 정보(seed-data.mjs)에서 13개월치 문서를 먼저 만들고, 그 문장에서 객체와 관계를 뽑습니다.
// 그래서 모든 객체 · 관계에 원문 근거 문장이 붙고, 근거가 원문에 없으면 시작 단계에서 멈춥니다.
import { uid, stamp } from './domain.mjs';
import { entityKey } from '../shared/schema.mjs';
import { emptyLayout } from '../shared/lab-layout.mjs';
import { ANCHOR, DATA_START, PEOPLE, SOPS, EQUIPMENT, REAGENTS, PROTOCOLS, CAT_SOP, PROJECTS, MANUSCRIPTS, LOW_STOCK, EXPIRED_STOCK, SOON_STOCK } from './seed-data.mjs';
import { EQUIP_KIND, COMPUTE, IMAGING_RULES, personClass, projectClass, sampleClass, reagentClass, equipmentClass, PROTOCOL_CLASS, STRAINS, CELL_LINES, SERVICE_DESKS } from './seed-data-domains.mjs';
import { seedDomains } from './seed-domains.mjs';
import { applyPublic } from './seed-public.mjs';

// 밖에 공개하는 데모에서는 실제 연구 주제를 참고한 과제를 가상의 주제로 바꿉니다.
if (process.env.LABBING_PUBLIC === '1') applyPublic();

export { uid, stamp };

export function emptyOnto() {
  return { documents: [], entities: [], relations: [], extractions: [], actions: [], corrections: [] };
}

export function emptyWorkspace(name, kind = 'academic', owner = '연구 책임자') {
  return { id: uid(), name, kind, demo: false, members: [{ id: uid(), name: owner, role: '연구실 관리자', color: 'blue' }], onto: emptyOnto(), phases: [], audit: [], revision: 0 };
}

// 빈 연구실(0.18.0): 이름과 책임자 한 사람만 있는 연구실입니다. 나머지는 온보딩 안내를 따라 사람이 채웁니다.
export function blankLab({ name, pi, topic = '' }) {
  const w = emptyWorkspace(name, 'academic', pi), doc = { id: uid(), title: '연구실 시작', kind: 'operations', text: name + '의 책임자는 ' + pi + '입니다.' + (topic ? '\n연구 주제: ' + topic : ''), synthetic: false, version: 1, createdAt: stamp(), authorId: null, structured: true };
  w.blank = true; w.topic = topic; w.members = [];
  // 복도 없는 빈 판에서 시작합니다(예시 연구실의 복도를 쓰지 않게). 도면을 올리면 도면의 복도가 들어갑니다.
  w.layout = { ...emptyLayout(), halls: [] };
  const quote = name + '의 책임자는 ' + pi + '입니다.';
  w.onto.documents.push(doc);
  w.onto.entities.push({ id: uid(), type: 'person', name: pi, key: entityKey('person', pi), attrs: { class: '교수', role: '연구 책임자' }, status: 'confirmed', sources: [{ docId: doc.id, quote, start: 0, end: quote.length }], createdAt: stamp(), createdBy: 'setup', confirmedBy: 'setup', history: [] });
  return w;
}

// ── 도구 ──
const DAY = 86400000;
const t = s => Date.parse(s + 'T00:00:00Z');
const iso = ms => new Date(ms).toISOString().slice(0, 10);
const HOLIDAYS = new Set(['2025-12-25', '2026-01-01', '2026-02-16', '2026-02-17', '2026-02-18', '2026-03-02', '2026-05-05', '2026-05-25', '2026-08-17', '2026-09-24', '2026-09-25']);
const workday = ms => { const d = new Date(ms).getUTCDay(); return d !== 0 && d !== 6 && !HOLIDAYS.has(iso(ms)); };
const pad = (n, w) => String(n).padStart(w, '0');

// 정해진 난수(mulberry32). 같은 씨앗이면 언제나 같은 연구실이 나옵니다.
function rng(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let x = Math.imul(a ^ a >>> 15, 1 | a); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
}

// 숫자로 끝나는 ID 뒤 조사를 고릅니다(받침 있는 숫자: 0 1 3 6 7 8).
const batchim = id => '013678'.includes(String(id).slice(-1));
const josa = (id, a, b) => id + (batchim(id) ? a : b);
// 평가 미션 이야기(고침 9, '같은 실험, 다른 숫자'): 2B 때 얼려 둔 같은 세포를 새 항체 로트로 다시 염색해 찍은 실행이 씁니다.
const CD4 = 'Anti-CD4 APC', CD4_NEW = 'Anti-CD4 APC lot A04-1796';

// '{최소~최대:소수 자리}'를 값으로 채웁니다.
const fill = (text, r) => text.replace(/\{(-?[\d.]+)~(-?[\d.]+):(\d)\}/g, (_, lo, hi, d) => { const v = Number(lo) + r() * (Number(hi) - Number(lo)); return Number(d) ? v.toFixed(Number(d)) : Math.round(v).toLocaleString('en-US'); });

export function seedLab() {
  const w = emptyWorkspace('피부 면역 연구실 · 예시', 'academic', '데모 연구 책임자');
  w.demo = true;
  w.onto.today = ANCHOR;   // 예시 연구실의 '오늘'은 기록이 멈춘 날로 고정합니다.
  const o = w.onto, actor = w.members[0].id, r = rng(20261112);
  const pick = list => list[Math.floor(r() * list.length)];
  const byKey = new Map(), relSeen = new Set();

  const addDoc = (title, kind, lines, date = '2026-11-10', structured = true) => {
    const doc = { id: uid(), title, kind, text: lines.join('\n'), synthetic: true, version: 1, createdAt: date + 'T09:00:00.000Z', authorId: actor, structured };
    o.documents.push(doc); return doc;
  };
  const src = (doc, quote) => {
    const start = doc.text.indexOf(quote);
    if (start < 0) throw new Error('예시 근거 문장이 원문에 없습니다: ' + quote + ' @ ' + doc.title);
    return { docId: doc.id, quote, start, end: start + quote.length };
  };
  const ent = (type, name, attrs, doc, quote) => {
    const key = entityKey(type, name), hit = byKey.get(key);
    if (hit) { if (hit.sources.length < 3) hit.sources.push(src(doc, quote)); return hit.id; }
    const e = { id: uid(), type, name, key, attrs: attrs || {}, status: 'confirmed', sources: [src(doc, quote)], createdAt: doc.createdAt, createdBy: 'seed', confirmedBy: actor, history: [] };
    byKey.set(key, e); o.entities.push(e); return e.id;
  };
  const id = (type, name) => { const e = byKey.get(entityKey(type, name)); if (!e) throw new Error('없는 객체: ' + type + ' ' + name); return e.id; };
  // 이미 있는 객체에 다른 문서에서 알게 된 속성을 보탭니다.
  const patch = (type, name, attrs, doc, quote) => { const e = byKey.get(entityKey(type, name)); if (!e) throw new Error('없는 객체: ' + type + ' ' + name); Object.assign(e.attrs, attrs); if (doc && e.sources.length < 3) e.sources.push(src(doc, quote)); return e.id; };
  // 장비 이름으로 종류(장비 · 현미경 · 서버)를 찾습니다.
  const eqKind = n => EQUIP_KIND[n] || 'equipment';
  const eqId = n => id(eqKind(n), n);
  const rel = (type, from, to, doc, quote) => {
    const k = type + '|' + from + '|' + to;
    if (relSeen.has(k)) return; relSeen.add(k);
    o.relations.push({ id: uid(), type, from, to, status: 'confirmed', sources: [src(doc, quote)], createdAt: doc.createdAt, createdBy: 'seed', confirmedBy: actor });
  };

  // 1) 구성원 명부
  const roster = addDoc('연구실 구성원 명부 · 2026년 하반기', 'operations', PEOPLE.map(([n, role, since]) => `${n} — ${role}, ${since} 합류.`));
  // avatar · sprite는 화면에 쓸 그림 번호입니다(public/sprites). 기록에서 뽑은 값이 아니라 표시용입니다.
  // 책임자는 체험하는 '나'입니다. 이름 · 얼굴 · 성별을 정하지 않고 「김 교수」와 뒷모습(me)으로만 보입니다(사용자 결정 2026-12-10).
  PEOPLE.forEach(([n, role, since], i) => ent('person', n, { class: personClass(role), role, since, avatar: i ? 'p' + pad(i + 1, 2) : 'me' }, roster, `${n} — ${role}, ${since} 합류.`));
  const person = Object.fromEntries(PEOPLE.map(p => [p[0], { name: p[0], since: p[2], kind: p[3] }]));

  // 2) 표준 운영 절차
  const sopDoc = addDoc('표준 운영 절차 목록', 'sop', SOPS.map(([no, name, who]) => `${no} ${name}. 담당 ${who}.`));
  const sopName = {};
  for (const [no, name, who] of SOPS) {
    sopName[no] = no + ' ' + name;
    const s = ent('sop', sopName[no], {}, sopDoc, `${no} ${name}`);
    rel('managed_by', s, id('person', who), sopDoc, `${no} ${name}. 담당 ${who}.`);
  }

  // 3) 장비
  // 현미경과 서버는 영상실 · 서버실 대장에서 따로 등록합니다(seed-domains.mjs). 그림 번호는 원래 순서를 지킵니다.
  const eqDoc = addDoc('장비 목록과 교정 현황 · 2026-11-10', 'operations', EQUIPMENT.filter(x => !EQUIP_KIND[x[0]]).map(([n, loc, who, due]) => `${n} — 위치 ${loc}, 담당 ${who}${due ? ', 교정 만료일 ' + due : ''}.`));
  for (const [k, [n, loc, who, due]] of EQUIPMENT.entries()) {
    if (EQUIP_KIND[n]) continue;
    const line = `${n} — 위치 ${loc}, 담당 ${who}${due ? ', 교정 만료일 ' + due : ''}.`;
    const e = ent('equipment', n, { class: equipmentClass(loc), location: loc, ...(due ? { calibration_due: due } : {}), sprite: 'e' + pad(k + 1, 2) }, eqDoc, line);
    rel('managed_by', e, id('person', who), eqDoc, `${n} — 위치 ${loc}, 담당 ${who}`);
  }

  // 4) 프로토콜과 버전. 버전 날짜는 정해진 난수로 흩되, 이야기에 쓰는 세 가지는 날짜를 정해 둡니다.
  const FIXED = { 'Skin digestion protocol': ['2025-02-10', '2026-08-20', '2026-10-05'], 'Single-cell library protocol': ['2024-09-02', '2026-10-01'], 'TSLP ELISA protocol': ['2025-01-20', '2026-10-20'] };
  const HUMAN = new Set(['Human biopsy processing protocol', 'PBMC isolation protocol', 'Synovial fluid cell isolation protocol', 'Fixed RNA profiling protocol']);
  const versions = {};      // 프로토콜 이름 → [{ name, date }]
  const proto = Object.fromEntries(PROTOCOLS.map(p => [p.name, p]));
  for (const p of PROTOCOLS) {
    const texts = [p.base, ...p.changes];
    const dates = FIXED[p.name] || [iso(t('2024-03-04') + Math.floor(r() * 540) * DAY), ...p.changes.map(() => iso(t('2025-11-17') + Math.floor(r() * 300) * DAY)).sort()];
    const lines = texts.map((x, i) => `${p.name} v${i + 1} (${dates[i]}): ${x}.`);
    const sop = HUMAN.has(p.name) ? 'SOP-04' : CAT_SOP[p.cat];
    if (sop) lines.push(`적용 절차: ${sopName[sop]}.`);
    const doc = addDoc(p.name + ' 변경 기록', 'protocol', lines, dates[dates.length - 1]);
    const pid = ent('protocol', p.name, { class: PROTOCOL_CLASS[p.cat] }, doc, p.name);
    versions[p.name] = texts.map((x, i) => {
      const name = `${p.name} v${i + 1}`;
      const v = ent('protocol_version', name, { version: 'v' + (i + 1), date: dates[i], change: 'v' + (i + 1) + ' ' + x }, doc, lines[i]);
      rel('version_of', v, pid, doc, name);
      return { name, date: dates[i], id: v };
    });
    if (sop) rel('follows', versions[p.name].at(-1).id, id('sop', sopName[sop]), doc, `적용 절차: ${sopName[sop]}.`);
  }
  const versionAt = (name, date) => { const vs = versions[name]; return [...vs].reverse().find(v => v.date <= date) || vs[0]; };

  // 5) 시약과 로트. 로트마다 쓰는 기간이 있어, 실행은 그 날짜에 쓰던 로트를 고릅니다.
  const lots = {};          // 시약 → [{ name, from, to }]
  const invLines = [];
  for (const [name, unit, prefix] of REAGENTS) {
    if (name === 'Collagenase IV') {
      lots[name] = [{ name: 'Collagenase IV lot C4-2105', from: '2025-10-01', to: '2026-03-31' }, { name: 'Collagenase IV lot C4-2264', from: '2026-04-01', to: '2026-10-04' }, { name: 'Collagenase IV lot C4-2310', from: '2026-10-05', to: '2027-12-31' }, { name: 'Collagenase IV lot C4-2291', from: '9999', to: '0' }];
      invLines.push(['Collagenase IV lot C4-2105 남은 수량 0 vial(소진).', name, lots[name][0].name, { quantity: '0', unit }], ['Collagenase IV lot C4-2264 남은 수량 0 vial(소진).', name, lots[name][1].name, { quantity: '0', unit }],
        ['Collagenase IV lot C4-2310 남은 수량 1 vial, 최소 보유량 2 vial.', name, lots[name][2].name, { quantity: '1', minimum: '2', unit }], ['Collagenase IV lot C4-2291 남은 수량 1 vial, 유효기간 2026-09-30.', name, lots[name][3].name, { quantity: '1', unit, expiry: '2026-09-30' }]);
      continue;
    }
    const k = 2 + Math.floor(r() * 2), base = 1000 + Math.floor(r() * 7000), span = (t('2026-12-31') - t('2025-10-01')) / k;
    lots[name] = Array.from({ length: k }, (_, i) => ({ name: `${name} lot ${prefix}-${base + i * (17 + Math.floor(r() * 60))}`, from: iso(t('2025-10-01') + Math.round(span * i)), to: i === k - 1 ? '2027-12-31' : iso(t('2025-10-01') + Math.round(span * (i + 1)) - DAY) }));
    lots[name].forEach((l, i) => {
      const last = i === k - 1, min = 2 + Math.floor(r() * 4), big = unit === 'test' || unit === 'mL' ? 25 : 1;
      if (last) {
        const q = LOW_STOCK.includes(name) ? Math.max(1, min - 1 - Math.floor(r() * 2)) * big : (min + 1 + Math.floor(r() * 6)) * big, late = iso(t('2027-01-31') + Math.floor(r() * 300) * DAY), exp = SOON_STOCK[name] || late;
        invLines.push([`${l.name} 남은 수량 ${q} ${unit}, 최소 보유량 ${min * big} ${unit}, 유효기간 ${exp}.`, name, l.name, { quantity: String(q), minimum: String(min * big), unit, expiry: exp }]);
      } else if (i === k - 2 && EXPIRED_STOCK[name]) {
        invLines.push([`${l.name} 남은 수량 ${big} ${unit}, 유효기간 ${EXPIRED_STOCK[name]}.`, name, l.name, { quantity: String(big), unit, expiry: EXPIRED_STOCK[name] }]);
      } else invLines.push([`${l.name} 남은 수량 0 ${unit}(소진).`, name, l.name, { quantity: '0', unit }]);
    });
  }
  // 0.24.0 뒤 고침 9(사용자 2026-12-10): 새로 들어온 Anti-CD4 항체 로트입니다. 2B 때 얼려 둔 세포를 다시 찍은 실행(R-1181-2)만 썼습니다.
  // 날짜로 고르는 로트(lotAt)에는 걸리지 않게 기간을 비워 두고, 맨 끝에 붙여 다른 시약의 난수 순서와 재고 문서 묶음은 그대로 둡니다.
  lots[CD4].push({ name: CD4_NEW, from: '9999', to: '0' });
  invLines.push([`${CD4_NEW} 남은 수량 100 test, 유효기간 2027-09-30. 2026-11-05 입고.`, CD4, CD4_NEW, { quantity: '100', unit: 'test', expiry: '2027-09-30' }]);
  for (let i = 0; i < invLines.length; i += 45) {
    const part = invLines.slice(i, i + 45);
    const doc = addDoc(`재고 현황 ${Math.floor(i / 45) + 1} · 2026-11-10`, 'operations', ['구매 · 입고 담당 권소연.', ...part.map(x => x[0])]);
    for (const [line, reagent, lot, attrs] of part) {
      const rid = ent('reagent', reagent, { class: reagentClass(reagent) }, doc, reagent), lid = ent('lot', lot, attrs, doc, line);
      rel('lot_of', lid, rid, doc, lot);
    }
  }
  const lotAt = (reagent, date) => (lots[reagent] || []).find(l => l.from <= date && date <= l.to);

  // 6) 과제 목록
  const projLine = p => `${p.id}: ${p.title}. 책임 ${p.lead}, 참여 ${p.members.join(', ')}. 기간 ${p.start}~${p.end || '진행 중'}, 지원 ${p.funder}. 정산 담당 노은정.`;
  const projDoc = addDoc('연구 과제 목록 · 2026년 하반기', 'operations', PROJECTS.map(projLine));
  const projName = {};
  for (const p of PROJECTS) {
    projName[p.id] = `${p.id} · ${p.title}`;
    const e = ent('project', projName[p.id], { class: projectClass(p.funder), period: `${p.start}~${p.end || '진행 중'}`, funder: p.funder }, projDoc, `${p.id}: ${p.title}`);
    rel('led_by', e, id('person', p.lead), projDoc, `${p.id}: ${p.title}. 책임 ${p.lead}`);
    for (const m of p.members) rel('participates', id('person', m), e, projDoc, `${p.id}: ${p.title}. 책임 ${p.lead}, 참여 ${p.members.join(', ')}`);
    rel('managed_by', e, id('person', '노은정'), projDoc, projLine(p));
  }

  // 6-1) 새 영역의 자산(현미경 · 촬영 설정 · 서버 · 스토리지 · 파이프라인 · 환경 · 참조 · 윤리 승인 · 지원기관)을 실행보다 먼저 등록합니다.
  const dom = seedDomains({ o, r, pick, addDoc, ent, rel, id, patch, pad, iso, t, DAY, person, projName, josa, eqDoc, lots });
  dom.assets();

  // 7) 실행 일정. 과제마다 활동 기간 안의 평일에 실행을 흩습니다.
  const END = '2026-11-10';
  const plan = [];
  for (const p of PROJECTS) {
    const from = Math.max(t(p.start + '-03'), t(DATA_START)), to = Math.min(p.end ? t(p.end + '-28') : t(END), t(END));
    for (let i = 0; i < p.n; i++) {
      let d; do { d = from + Math.floor(r() * ((to - from) / DAY + 1)) * DAY; } while (!workday(d) || (p.id === 'P-07' && d >= t('2026-09-25')));
      plan.push({ p, date: iso(d), seq: r() });
    }
  }
  // 이야기 실행의 날짜(show)는 11월 앞쪽으로 모읍니다(사용자 2026-12-11: 첫 실험 · 다시 한 실험 · 교정 기한이 11월 달력 한 화면에 보이게).
  // 번호(R-1181 · D- · S- · A-)가 바뀌지 않게, 줄 세우는 날짜(date)는 예전 그대로 둡니다.
  plan.push({ p: PROJECTS.find(x => x.id === 'P-07'), date: '2026-10-02', show: '2026-11-02', seq: 0, story: 'a' }, { p: PROJECTS.find(x => x.id === 'P-07'), date: '2026-10-09', show: '2026-11-04', seq: 0, story: 'b' });
  plan.sort((a, b) => a.date.localeCompare(b.date) || a.seq - b.seq);
  // 다가오는 계획(상태: 계획). 장비 예약과 이어집니다.
  const upcoming = ['P-12', 'P-11', 'P-06', 'P-04', 'P-03', 'P-01', 'P-09', 'P-19', 'P-14', 'P-10', 'P-21', 'P-18'].map((pid, i) => ({ p: PROJECTS.find(x => x.id === pid), date: ['2026-11-13', '2026-11-16', '2026-11-17', '2026-11-18', '2026-11-18', '2026-11-19', '2026-11-19', '2026-11-20', '2026-11-23', '2026-11-24', '2026-11-24', '2026-11-25'][i], planned: true }));

  let nRun = 0, nSample = 0, nMouse = 0, nDonor = 0, nBatch = 0, nData = 0, nResult = 0, nJob = 0;
  const produced = {};      // 과제 → 만든 데이터 [{ name, date }]
  const runs = [];          // 이후 분석 · 회의 · 그림에 쓰는 실행 요약
  const story = {};
  const subjectId = kind => kind.includes('공여자') ? 'H-' + pad(++nDonor, 3) : kind.includes('배치') ? 'C-' + pad(++nBatch, 3) : 'M-' + pad(++nMouse, 4);
  const people = (p, date, dry) => {
    const pool = [p.lead, ...p.members].filter(n => person[n].since <= date.slice(0, 7) && person[n].kind !== 'admin');
    const fit = pool.filter(n => dry ? ['dry', 'pi'].includes(person[n].kind) : person[n].kind !== 'dry');
    const use = fit.length ? fit : pool.length ? pool : [p.lead];
    return r() < 0.45 && use.includes(p.lead) ? p.lead : pick(use);
  };
  const status = date => {
    const age = (t(ANCHOR) - t(date)) / DAY;
    if (age > 30) return { status: '완료', qc: r() < 0.04 ? '실패' : '통과', review: '검토 완료' };
    if (age > 12) return { status: '완료', qc: '통과' };
    if (age > 5) return { status: '검토', ...(r() < 0.5 ? { qc: '통과' } : {}) };
    return { status: r() < 0.5 ? '검토' : '실행' };
  };

  const makeRun = (item) => {
    const { p, date } = item, name = 'R-' + pad(++nRun, 4);
    produced[p.id] ||= [];
    const inputsFrom = [...(produced[p.id] || []), ...(p.from ? produced[p.from] || [] : [])];
    // 계산 분석은 앞서 만든 데이터가 있어야 합니다. 없으면 실험 유형으로 돌립니다.
    let tpl = pick(p.templates);
    if (tpl.dry && !tpl.root && !inputsFrom.length) tpl = p.templates.find(x => !x.dry || x.root) || tpl;
    const who = people(p, date, tpl.dry), st = item.planned ? { status: '계획' } : status(date);
    const intern = person[who].kind === 'intern', skipProto = !item.planned && intern && r() < 0.15;
    const vers = skipProto ? [] : tpl.p.map(n => versionAt(n, date));
    const reagents = [...new Set(tpl.p.flatMap(n => proto[n].re))].sort(() => r() - 0.5).slice(0, 3);
    const lotList = reagents.map(x => lotAt(x, date)).filter(Boolean);
    // 서버는 '장비'로 적지 않고 계산 작업 기록으로 남깁니다.
    const eqs = [...new Set([...(tpl.eq || []), ...tpl.p.flatMap(n => proto[n].eq)])].filter(n => eqKind(n) !== 'server').slice(0, 3);
    const comp = tpl.dry && tpl.a && !item.planned ? COMPUTE[tpl.a[0]] : null;
    const rule = !tpl.dry && (tpl.p.some(n => /imaging|scanning/i.test(n)) || tpl.p.includes('Oil Red O staining protocol')) ? IMAGING_RULES.find(x => tpl.p.includes(x[0])) : null;
    const lines = [`프로젝트 ${p.id}. ${date} 실행 ${name}, 담당 ${who}.${item.planned ? ' 상태: 계획.' : ''}`];
    let subject = null, samples = [], data = null, inputs = [];
    if (!item.planned) {
      if (tpl.dry) {
        if (!tpl.root) { inputs = [...new Set([pick(inputsFrom), pick(inputsFrom)].map(x => x.name))]; lines.push(`입력 데이터: ${inputs.join(', ')}.`); }
      } else {
        const kind = pick(tpl.s), pair = pick(tpl.t);
        subject = { name: subjectId(kind), kind };
        samples = pair.map(k => ({ name: 'S-' + pad(++nSample, 4), kind: k }));
        lines.push(`대상: ${kind} ${subject.name}.`, `시료: ${samples.map(s => s.name + ' ' + s.kind).join(', ')}.`);
      }
    }
    if (vers.length) lines.push(`프로토콜: ${vers.map(v => v.name).join(', ')}.`); else if (!item.planned) lines.push('프로토콜 버전을 적지 않음(구두 지시로 진행).');
    if (lotList.length) lines.push(`로트: ${lotList.map(l => l.name).join(', ')}.`);
    if (eqs.length) lines.push(`장비: ${eqs.join(', ')}.`);
    // 계산 실행: 그날 쓰던 파이프라인 · 환경 · 참조 데이터와 스케줄러 작업을 적습니다. 가끔 첫 작업이 실패해 다시 돌립니다.
    let compute = null, pubs = [];
    if (comp) {
      const at = list => [...list].reverse().find(x => x[0] <= date)?.[1] || list[0][1];
      const env = at(comp.env), ref = comp.ref ? at(comp.ref) : null, jobs = [];
      const hours = () => (comp.hours[0] + r() * (comp.hours[1] - comp.hours[0])).toFixed(1);
      const stuck = st.status === '실행' && r() < 0.5;                       // 아직 실패한 채로 남은 실행
      if (stuck || r() < 0.09) jobs.push({ name: 'J-' + pad(++nJob, 5), node: pick(comp.nodes), hours: (0.1 + r() * 0.9).toFixed(1), status: '실패', why: pick(['메모리 부족', '시간 제한 초과', '입력 파일 경로 오류']) });
      if (!stuck) jobs.push({ name: 'J-' + pad(++nJob, 5), node: pick(comp.nodes), hours: hours(), status: '성공' });
      for (const j of jobs) j.text = `${j.name}(${j.node}, ${j.hours}시간, ${j.status}${j.why ? ' — ' + j.why : ''})`;
      lines.push(`분석 순서: ${comp.pipe}. 환경: ${env}.${ref ? ' 참조: ' + ref + '.' : ''}`, `작업: ${jobs.map(j => j.text).join(', ')}.`);
      compute = { pipe: comp.pipe, env, ref, jobs, gpu: !!comp.gpu };
      if (tpl.p.includes('GEO dataset curation protocol')) { pubs = [...new Set([pick(dom.publics), pick(dom.publics)])]; lines.push(`공개 데이터: ${pubs.join(', ')}.`); }
    }
    let memo = '', volume = '';
    if (!item.planned) {
      data = 'D-' + pad(++nData, 4);
      memo = fill(tpl.r, r);
      volume = tpl.dry ? '/data/proj 과제 볼륨' : rule ? '/data/imaging 이미지 볼륨' : '/data/raw 원자료 볼륨';
      lines.push(`${tpl.dry ? '산출 데이터' : '원자료'}: ${data}.`, `저장 위치: ${volume}.`, `메모: ${memo}.`);
    }
    const doc = addDoc(`${name} ${tpl.dry ? '분석 실행 기록' : '연구노트'} · ${date}`, tpl.dry ? 'analysis' : 'note', lines, date);
    const run = ent('run', name, { class: tpl.dry ? '계산 실행' : '실험 실행', date, ...st }, doc, `${date} 실행 ${name}`);
    rel('contains', id('project', projName[p.id]), run, doc, `프로젝트 ${p.id}. ${date} 실행 ${name}`);
    rel('performed_by', run, id('person', who), doc, `실행 ${name}, 담당 ${who}`);
    if (subject) {
      const sj = ent('sample', subject.name, { class: sampleClass(subject.kind), kind: subject.kind }, doc, `${subject.kind} ${subject.name}`);
      // 대상의 계통 · 세포주: 종류 이름에 계통 이름이 들어 있습니다(예: 'Tcrd 결손 마우스').
      const line = /마우스/.test(subject.kind) ? STRAINS.find(x => subject.kind.includes(x[4])) : CELL_LINES.find(x => subject.kind.includes(x[4]));
      if (line) rel('of_line', sj, id(/마우스/.test(subject.kind) ? 'strain' : 'cell_line', line[0]), doc, `대상: ${subject.kind} ${subject.name}.`);
      for (const s of samples) { const sid = ent('sample', s.name, { class: '조직 · 유래 시료', kind: s.kind }, doc, `${s.name} ${s.kind}`); rel('processes', run, sid, doc, `${s.name} ${s.kind}`); rel('derived_from', sid, sj, doc, `대상: ${subject.kind} ${subject.name}.`); }
    }
    for (const v of vers) rel('uses', run, v.id, doc, v.name);
    for (const l of lotList) rel('uses', run, id('lot', l.name), doc, l.name);
    for (const e of eqs) rel('uses', run, eqId(e), doc, e);
    if (compute) {
      rel('uses', run, id('pipeline', compute.pipe), doc, `분석 순서: ${compute.pipe}`); rel('uses', run, id('environment', compute.env), doc, `환경: ${compute.env}`);
      if (compute.ref) rel('uses', run, id('reference', compute.ref), doc, `참조: ${compute.ref}`);
      for (const j of compute.jobs) {
        const jid = ent('job', j.name, { date, status: j.status, hours: j.hours + '시간', ...(compute.gpu && /gpu|DGX/.test(j.node) ? { gpu_hours: j.hours + '시간' } : {}) }, doc, j.text);
        rel('job_of', jid, run, doc, j.text); rel('runs_on', jid, id('server', j.node), doc, j.text);
      }
      for (const x of pubs) rel('inputs', run, id('public_dataset', x), doc, x);
    }
    for (const d of inputs) rel('inputs', run, id('dataset', d), doc, d);
    if (data) { const did = ent('dataset', data, {}, doc, `${tpl.dry ? '산출 데이터' : '원자료'}: ${data}`); rel('generates', run, did, doc, `${tpl.dry ? '산출 데이터' : '원자료'}: ${data}`); rel('stored_on', did, id('storage', volume), doc, `저장 위치: ${volume}.`); produced[p.id].push({ name: data, date }); }
    runs.push({ name, date, p, tpl, who, st, data, memo, eqs, sig: tpl.p[0] + '|' + vers.map(v => v.name).join('|'), planned: !!item.planned, samples: samples.map(x => x.name), imaging: rule, compute });
    return runs.at(-1);
  };

  // 이야기 실행 두 건(P-07): 프로토콜 버전이 바뀐 앞뒤로 측정했고, 첫 실행은 유효기간이 지난 로트를 썼습니다.
  const storyRun = (it) => {
    const item = { ...it, date: it.show || it.date };
    const name = 'R-' + pad(++nRun, 4), a = item.story === 'a', data = 'D-' + pad(++nData, 4), sample = 'S-' + pad(++nSample, 4);
    if (a) story.mouse = 'M-' + pad(++nMouse, 4);
    const who = a ? '최민재' : '박지민', v = a ? 'Skin digestion protocol v2' : 'Skin digestion protocol v3', lot = a ? 'Collagenase IV lot C4-2291' : 'Collagenase IV lot C4-2310';
    // 첫 실행의 염색: 다시 찍은 실행(R-1181-2)과 견줄 수 있게 패널과 Anti-CD4 로트를 적습니다(고침 9).
    const panel = versionAt('T cell staining panel protocol', item.date).name, lotCd4 = lotAt(CD4, item.date).name;
    const lines = a ? [
      '프로젝트 P-07: 아토피 피부염 모델에서 TSLP 반응 비교', `${item.date} 실행 ${name}, 담당 ${who}.`, `C57BL/6 마우스 ${story.mouse}의 귀 피부에서 시료 ${josa(sample, '을', '를')} 채취했다.`,
      `${v}에 따라 ${lot}로 37°C 30분 처리했다.`, `Cytek Aurora로 측정했고 원자료는 ${data} 폴더에 저장했다.`,
      `${panel}로 염색했다. Anti-CD4는 ${lotCd4}을 썼다.`, `남은 세포는 얼려 두었다.`
    ] : [
      `프로젝트 P-07 후속. ${item.date} 실행 ${name}, 담당 ${who}.`, `같은 마우스 ${story.mouse}의 반대쪽 귀에서 시료 ${josa(sample, '을', '를')} 채취했다.`,
      `${v}에 따라 ${lot}으로 45분 처리했다.`, `Cytek Aurora로 측정, 원자료 ${data}.`, `이번 결과는 ${josa(story.runA, '과', '와')} 비교할 예정.`
    ];
    const doc = addDoc(`${name} 연구노트 · ${item.date}`, 'note', lines, item.date);
    const run = ent('run', name, a ? { class: '실험 실행', date: item.date, status: '완료', qc: '통과' } : { class: '실험 실행', date: item.date, status: '검토' }, doc, `${item.date} 실행 ${name}`);
    rel('contains', id('project', projName['P-07']), run, doc, a ? '프로젝트 P-07: 아토피 피부염 모델에서 TSLP 반응 비교' : `프로젝트 P-07 후속. ${item.date} 실행 ${name}`);
    rel('performed_by', run, id('person', who), doc, `${item.date} 실행 ${name}, 담당 ${who}.`);
    const mouse = ent('sample', story.mouse, { class: '동물 개체', kind: 'C57BL/6 마우스' }, doc, a ? `C57BL/6 마우스 ${story.mouse}` : `같은 마우스 ${story.mouse}`);
    if (a) rel('of_line', mouse, id('strain', 'C57BL/6J 야생형'), doc, `C57BL/6 마우스 ${story.mouse}`);
    const sid = ent('sample', sample, { class: '조직 · 유래 시료', kind: a ? '귀 피부' : '반대쪽 귀 피부' }, doc, lines[a ? 2 : 1]);
    rel('processes', run, sid, doc, lines[a ? 2 : 1]); rel('derived_from', sid, mouse, doc, lines[a ? 2 : 1]);
    rel('uses', run, id('protocol_version', v), doc, v); rel('uses', run, id('lot', lot), doc, lot); if (a) { rel('uses', run, id('protocol_version', panel), doc, panel); rel('uses', run, id('lot', lotCd4), doc, lotCd4); } rel('uses', run, eqId('Cytek Aurora'), doc, 'Cytek Aurora');
    const did = ent('dataset', data, {}, doc, a ? `원자료는 ${data} 폴더에 저장했다` : `원자료 ${data}`);
    rel('generates', run, did, doc, lines[a ? 4 : 3]);
    Object.assign(story, a ? { runA: name, sampleA: sample, dataA: data } : { runB: name, sampleB: sample, dataB: data });
    runs.push({ name, date: item.date, p: item.p, tpl: item.p.templates[0], who, st: { status: a ? '완료' : '검토' }, data, memo: '', eqs: ['Cytek Aurora'], sig: 'story-' + item.story, story: item.story });
  };
  for (const item of plan) item.story ? storyRun(item) : makeRun(item);

  // 아직 구조화하지 않은 새 기록(P-07 3차). 체험할 때 대화로 구조화해 봅니다.
  const pend = { run: 'R-' + pad(++nRun, 4), mouse: 'M-' + pad(++nMouse, 4), sample: 'S-' + pad(++nSample, 4), data: 'D-' + pad(++nData, 4) };
  const pendingText = [`프로젝트 P-07 3차. 2026-11-10 실행 ${pend.run}, 담당 최민재.`, `마우스 ${pend.mouse}의 귀 피부에서 시료 ${josa(pend.sample, '을', '를')} 채취했다.`,
    'Skin digestion protocol v3에 따라 Collagenase IV lot C4-2310으로 45분 처리했다.', `Cytek Aurora로 측정했고 원자료는 ${pend.data}에 저장했다.`];
  const planned = upcoming.map(makeRun);

  // 평가 미션 이야기(고침 9): 2B 실행(R-1181) 때 얼려 둔 같은 세포를 일주일 뒤 다시 염색해 찍은 실행입니다. 번호는 -2를 붙여 다른 실행의 번호를 건드리지 않습니다.
  // 소화는 다시 하지 않았고, 염색 패널 · 장비 · 분석 코드는 같고, Anti-CD4 항체만 새 로트입니다.
  const again = { date: '2026-11-09', run: story.runA + '-2', data: story.dataA + '-2' };
  {
    const panel = versionAt('T cell staining panel protocol', again.date).name, who = '최민재';
    const lines = [`프로젝트 P-07 재측정. ${again.date} 실행 ${again.run}, 담당 ${who}.`, `${story.runA} 때 얼려 둔 같은 세포(시료 ${story.sampleA})를 녹여 다시 염색했다.`,
      `${panel}로 염색했다. Anti-CD4는 새로 들어온 ${CD4_NEW}을 썼다.`, `Cytek Aurora로 측정했고 원자료는 ${again.data} 폴더에 저장했다.`, `CD4+ 비율이 ${story.runA}보다 낮게 나왔다. 원인 확인 필요.`];
    const doc = addDoc(`${again.run} 연구노트 · ${again.date}`, 'note', lines, again.date);
    const run = ent('run', again.run, { class: '실험 실행', date: again.date, status: '완료', repeat_of: story.runA }, doc, `${again.date} 실행 ${again.run}`);
    rel('contains', id('project', projName['P-07']), run, doc, lines[0]); rel('performed_by', run, id('person', who), doc, lines[0]);
    rel('processes', run, id('sample', story.sampleA), doc, lines[1]); rel('uses', run, id('protocol_version', panel), doc, panel);
    rel('uses', run, id('lot', CD4_NEW), doc, CD4_NEW); rel('uses', run, eqId('Cytek Aurora'), doc, 'Cytek Aurora');
    rel('generates', run, ent('dataset', again.data, {}, doc, lines[3]), doc, lines[3]);
    story.runA2 = again.run; story.dataA2 = again.data;
  }

  // 8) 분석 결과. 완료한 실행의 절반쯤에 분석 노트가 있고, 일부는 코드 버전을 남기지 않았습니다.
  const commits = {};       // 저장소 → [{ hash, date }]
  const hash = () => Array.from({ length: 7 }, () => '0123456789abcdef'[Math.floor(r() * 16)]).join('');
  const commitAt = (repo, date) => {
    commits[repo] ||= ['2025-09-01', '2026-02-10', '2026-07-01'].map(d => ({ hash: hash(), date: d }));
    return [...commits[repo]].reverse().find(c => c.date <= date) || commits[repo][0];
  };
  commits['flow-gating'] = [{ hash: hash(), date: '2025-09-01' }, { hash: hash(), date: '2026-02-10' }, { hash: '3f9a1c2', date: '2026-07-01' }];
  const results = [];       // { name, run, what, code, sig }
  const addResult = (run, what, code, lines, attrs = {}) => {
    const name = 'A-' + pad(++nResult, 4);
    const text = lines ? lines(name) : [`분석 결과 ${name}: ${run.data}의 ${what} 분석.`, code ? `코드: ${code.repo} 저장소 커밋 ${code.hash}.` : '코드 버전은 기록하지 않음(수동 계산).'];
    const doc = addDoc(`분석 노트 · ${name}`, 'analysis', text, run.date);
    const a = ent('result', name, attrs, doc, text[0].split('\n')[0]);
    rel('analyzed_into', id('dataset', run.data), a, doc, text[0].split('\n')[0]);
    if (code) { const c = ent('code_version', `${code.repo} ${code.hash}`, { commit: code.hash }, doc, `${code.repo} 저장소 커밋 ${code.hash}`); rel('reproduced_by', a, c, doc, `${code.repo} 저장소 커밋 ${code.hash}`); rel('version_of', c, id('repository', code.repo), doc, `${code.repo} 저장소 커밋 ${code.hash}`); }
    results.push({ name, run, what, code, sig: run.sig }); return name;
  };
  for (const run of runs) {
    if (run.planned || !run.data) continue;
    if (run.story) {
      const a = run.story === 'a';
      story[a ? 'resultA' : 'resultB'] = addResult(run, 'CD4+ T 세포 비율', a ? { repo: 'flow-gating', hash: '3f9a1c2' } : null,
        n => [a ? `분석 결과 ${n}: ${run.data}의 CD4+ T 세포 비율 분석. MC903군 평균 41.2%. 코드 flow-gating 저장소 커밋 3f9a1c2로 실행.` : `분석 결과 ${n}: ${run.data}의 CD4+ T 세포 비율 분석. 코드 버전은 기록하지 않음.`], a ? { value: 'MC903군 CD4+ 41.2%' } : {});
      continue;
    }
    if (!run.tpl.a || run.st.status !== '완료' || run.st.qc === '실패' || r() > 0.58) continue;
    const [repo, what] = run.tpl.a;
    addResult(run, what, r() < 0.035 ? null : { repo, hash: commitAt(repo, run.date).hash });
  }
  // 출처를 모르는 외부 데이터의 분석 결과(점검에서 드러납니다).
  for (const [d, what, date] of [['D-9101', '공동연구 기관에서 받은 유세포 데이터의 T 세포 비율', '2026-06-18'], ['D-9102', '외부 시퀀싱 업체가 보낸 계수 행렬의 품질', '2026-09-03']]) {
    const name = 'A-' + pad(++nResult, 4), line = `분석 결과 ${name}: ${d}의 ${what} 분석. 어느 실행에서 나온 데이터인지 적지 않음.`;
    const doc = addDoc(`분석 노트 · ${name}`, 'analysis', [line], date);
    const a = ent('result', name, {}, doc, line), did = ent('dataset', d, {}, doc, d);
    rel('analyzed_into', did, a, doc, line);
  }

  // 평가 미션 이야기(고침 9): 다시 찍은 실행의 결과입니다. 같은 분석 코드(flow-gating 3f9a1c2)로 냈습니다. 2B의 값(MC903군 41.2%)은 분석 서버가 skin-flow 원자료로 계산하는 값과 같습니다.
  {
    const name = story.resultA + '-2', code = 'flow-gating 3f9a1c2', line = `분석 결과 ${name}: ${story.dataA2}의 CD4+ T 세포 비율 분석. MC903군 평균 17.8%. 코드 flow-gating 저장소 커밋 3f9a1c2로 실행.`;
    const doc = addDoc(`분석 노트 · ${name}`, 'analysis', [line, `${story.resultA}(41.2%)보다 낮다.`], again.date);
    const res = ent('result', name, { value: 'MC903군 CD4+ 17.8%' }, doc, line);
    rel('analyzed_into', id('dataset', story.dataA2), res, doc, line); rel('reproduced_by', res, id('code_version', code), doc, line);
    story.resultA2 = name;
  }

  // 9) 원고 초안과 그림. 한 그림은 같은 조건의 결과끼리 묶되, 두 그림은 프로토콜 버전이 섞여 있습니다.
  const figures = [];        // 원고 관리표 · 발표 · 계획서가 이어 쓰는 그림 목록
  const figure = (ms, label, picks, doc) => {
    const name = `${ms} Figure ${label}`, line = doc.text.split('\n').find(l => l.startsWith(name + ':'));
    const f = ent('figure', name, {}, doc, line);
    for (const x of picks) rel('shown_in', id('result', x.name), f, doc, line);
    figures.push({ ms, label, name, picks });
  };
  for (const [ms, pid, labels] of MANUSCRIPTS) {
    const mine = results.filter(x => x.run.p.id === pid && !x.run.story), groups = new Map();
    for (const x of mine) { if (!groups.has(x.sig)) groups.set(x.sig, []); groups.get(x.sig).push(x); }
    const sets = [...groups.values()].filter(g => g.length >= 2).sort((a, b) => b.length - a.length);
    const lines = [], figs = [];
    labels.forEach((label, i) => {
      let picks = sets.length ? sets[i % sets.length].slice(i, i + 2 + (i % 2)) : mine.slice(i * 2, i * 2 + 2);
      if (picks.length < 2 && sets.length) picks = sets[i % sets.length].slice(0, 2);
      // 일부러 버전이 섞인 그림: 같은 실험 유형이지만 프로토콜 버전이 다른 두 결과
      if (ms === '기억 T 세포 원고' && label === '1D') {
        const first = mine.find(x => x.sig.startsWith('DNFB')), other = first && mine.find(x => x.sig.startsWith('DNFB') && x.sig !== first.sig);
        if (first && other) picks = [first, other];
      }
      if (!picks.length) return;
      lines.push(`${ms} Figure ${label}: ${picks.map(x => x.name).join(', ')}의 ${picks[0].what}.`); figs.push([label, picks]);
    });
    if (ms === 'TSLP 원고') {
      const pa = results.find(x => x.name === story.resultA), pb = results.find(x => x.name === story.resultB);
      lines.unshift(`TSLP 원고 Figure 2B: ${story.resultA}, ${story.resultB}의 CD4+ T 세포 비율 비교.`); figs.unshift(['2B', [pa, pb]]);
      story.figure = 'TSLP 원고 Figure 2B';
    }
    if (!lines.length) continue;
    const doc = addDoc(`원고 초안 · ${ms}`, 'paper', lines, '2026-11-06');
    for (const [label, picks] of figs) figure(ms, label, picks, doc);
  }

  // 10) 주간 랩미팅 · 발표 · 강의, 촬영 세션, 원고 · 정부과제 · 학회 기록은 seed-domains.mjs가 만듭니다(실행 · 결과 · 그림을 이어받습니다).
  dom.records({ runs, results, figures, planned });

  // 11) 장비 예약. 다가오는 계획과 이어지고, 두 군데는 시간이 겹칩니다.
  const bookings = [['Cytek Aurora', '최민재', '2026-11-12', '09:00', '12:00'], ['Cytek Aurora', '박지민', '2026-11-12', '11:00', '13:00']];
  const slots = [['09:00', '12:00'], ['13:00', '16:00'], ['14:00', '17:00'], ['10:00', '12:00']];
  for (const x of planned) for (const e of x.eqs.filter(n => EQUIPMENT.find(q => q[0] === n)?.[3]).slice(0, 1)) { const [a, b] = slots[bookings.length % slots.length]; bookings.push([e, x.who, x.date, a, b]); }
  bookings.push(['Leica SP8', '이수아', '2026-11-18', '13:00', '17:00'], ['Leica SP8', '강태윤', '2026-11-18', '16:00', '18:00'], ['QuantStudio 5', '최민재', '2026-11-13', '14:00', '16:00']);
  const seenBook = new Set(), bookLines = [];
  for (const [e, who, d, a, b] of bookings) { const k = e + who + d + a; if (!seenBook.has(k)) { seenBook.add(k); bookLines.push([`${e} 예약: ${who} ${d} ${a}–${b}.`, e, who, d, a, b]); } }
  const resDoc = addDoc('장비 예약 현황 · 2026-11-12', 'operations', bookLines.map(x => x[0]), '2026-11-11');
  const resNames = new Set();
  for (const [line, e, who, d, a, b] of bookLines) {
    let name = `${e} 예약 · ${who} ${Number(d.slice(5, 7))}/${Number(d.slice(8))}`; if (resNames.has(name)) name += ' ' + a; resNames.add(name);
    const rid = ent('reservation', name, { start: `${d} ${a}`, end: `${d} ${b}` }, resDoc, line);
    rel('reserves', rid, eqId(e), resDoc, line); rel('reserved_by', rid, id('person', who), resDoc, line);
  }

  // 12) 구조화 전 기록과 이야기 안내값
  o.documents.unshift({ id: uid(), title: `${pend.run} 연구노트 · 2026-11-10`, kind: 'note', text: pendingText.join('\n'), synthetic: true, version: 1, createdAt: stamp(), authorId: actor, structured: false });
  w.story = { ...story, pending: pend, project: projName['P-07'], lotExpired: 'Collagenase IV lot C4-2291', lotLow: 'Collagenase IV lot C4-2310', protocol: 'Skin digestion protocol', nextRun: 'R-' + pad(nRun + 1, 4) };
  // 0.23.0 장비 수리 · 점검 연락처: 장비마다 고장 나면 누구에게 연락하는지(업체 · 기사 · 전화 · 메일, 모두 가상). 연구실 쪽 담당은 managed_by 그대로입니다.
  const fixable = o.entities.filter(e => (e.type === 'equipment' || e.type === 'microscope') && e.status === 'confirmed');
  const deskOf = e => SERVICE_DESKS[e.type === 'microscope' ? 'microscope' : e.attrs?.class] || SERVICE_DESKS['공용 · 핵심시설'];
  const fixLines = fixable.map(e => { const [company, person, phone, email] = deskOf(e); return [e, `${e.name} 수리 · 점검: ${company}, ${person} ${phone}, ${email}.`, { service_company: company, service_person: person, service_phone: phone, service_email: email }]; });
  const fixDoc = addDoc('장비 수리 · 점검 연락처 · 2026-11-10', 'operations', fixLines.map(x => x[1]));
  for (const [e, line, attrs] of fixLines) patch(e.type, e.name, attrs, fixDoc, line);
  // 권한의 처음 상태입니다(0.14.0). 직군의 기본 표를 따르되, 사람마다 준 예외 두 가지를 넣어 둡니다:
  // 랩매니저는 구매 · 연구비를 바꿀 수 있고, 지도 하에 실험하는 인턴 한 사람은 실험 기록을 남길 수 있습니다.
  const pid = name => o.entities.find(e => e.type === 'person' && e.name === name)?.id;
  w.perm = { roles: {}, people: { [pid('송미경')]: { finance: 'edit' }, [pid('홍지후')]: { experiment: 'edit' } }, drafts: {} };
  // 0.24.0 고침 11: 구성원끼리 남긴 말의 예시. 보고 · 답한 시각까지 남은 모습을 보여 줍니다(past: 이미 지난 말이라 다시 전하지 않습니다).
  // 시각은 연구실의 벽시계입니다. 시간대를 붙이지 않아 어디에서 열어도 같은 때로 보입니다.
  const ref = (type, name) => { const e = o.entities.find(x => x.type === type && x.name === name); return e && { id: e.id, name: e.name, type: e.type }; };
  const said = (at, from, to, text, about, more = {}) => ({ id: uid(), at, from: { id: pid(from), name: from }, to: { id: pid(to), name: to }, text, about: about.filter(Boolean), reply: '', state: 'sent', delivered: {}, past: true, ...more, log: [{ at, who: from, kind: 'sent' }, ...(more.log || [])] });
  const seen = (at, who) => ({ at, who, kind: 'seen' }), answered = (at, who, text) => ({ at, who, kind: 'answered', text });
  const a1 = '네, 오늘 오후에 두 칸을 채워서 내겠습니다.', a2 = '견적을 요청해 뒀어요. 받으면 바로 알려 드릴게요.', a3 = '좋아요. 끝나면 정우람 박사와 먼저 맞춰 보고 랩미팅에서 같이 봅시다.';
  w.relays = [
    said('2026-11-12T09:12:00', '김 교수', '이수아', '11월 18일 R-1382에 쓰려는 항체 Lot이 11월 15일에 끝나요. 실험 전에 새 Lot으로 바꿔 주세요.', [ref('run', 'R-1382'), ref('lot', 'Anti-CD207 AF488 lot A27-3817')], { state: 'seen', seenAt: '2026-11-12T09:20:00', log: [seen('2026-11-12T09:20:00', '이수아')] }),
    said('2026-11-11T18:05:00', '서지안', '김 교수', 'R-1374 분석이 아직 돌고 있습니다. 끝나면 결과를 어느 분과 먼저 볼까요?', [ref('run', 'R-1374')], { state: 'answered', seenAt: '2026-11-11T18:31:00', answer: a3, log: [seen('2026-11-11T18:31:00', '김 교수'), answered('2026-11-11T18:33:00', '김 교수', a3)] }),
    said('2026-11-11T10:20:00', '김 교수', '권소연', 'GM-CSF가 11월 17일이면 유효기간이 끝나요. 새 Lot 견적부터 받아 주세요.', [ref('lot', 'GM-CSF 재조합 단백질 lot GM-6365')], { state: 'answered', seenAt: '2026-11-11T10:31:00', answer: a2, log: [seen('2026-11-11T10:31:00', '권소연'), answered('2026-11-11T11:04:00', '권소연', a2)] }),
    said('2026-11-10T17:42:00', '김 교수', '박지민', 'R-1345 노트에 관찰과 결론이 비어 있어요. 적어서 내 주면 확인할게요.', [ref('run', 'R-1345')], { state: 'answered', seenAt: '2026-11-11T09:05:00', answer: a1, log: [seen('2026-11-11T09:05:00', '박지민'), answered('2026-11-11T09:07:00', '박지민', a1)] })
  ];
  // 고침 13: 승인 화면의 예시 요청 셋. 요청한 사람의 이름(who)을 함께 둡니다(체험하는 사람이 올린 요청에는 없습니다).
  const ask = (at, who, kind, label, e, reason, issueId) => { if (e) o.actions.push({ id: uid(), issueId: issueId || 'said:' + e.id, kind, label, target: e.id, reason, who, status: 'pending', requestedBy: actor, requestedAt: at }); };
  const ent1 = (type, name) => o.entities.find(x => x.type === type && x.name === name), trypsin = o.entities.find(x => x.type === 'lot' && x.name.startsWith('Trypsin-EDTA lot') && x.attrs?.expiry === SOON_STOCK['Trypsin-EDTA']), strain = ent1('strain', 'C57BL/6J 야생형');
  ask('2026-11-11T16:20:00', '송미경', 'flag_calibration', '교정 요청', ent1('equipment', 'Cytek Aurora'), '교정 기한이 11월 10일에 지났어요.');
  ask('2026-11-11T11:05:00', '권소연', 'reorder', '주문 요청', trypsin, '유효기간이 11월 14일에 끝나요.');
  ask('2026-11-10T15:40:00', '임현우', 'order_animal', '마우스 주문 요청', strain, '수컷 8주령 12마리, 11월 24일 입고 희망.');
  // 2026-12-22 프로젝트별 멀티월 단계 · 담당자 · 마감 체크인 예시(기준일 2026-11-12).
  // P-07(3일 남음)과 P-02(2일 지남)가 마감 체크인 카드에 바로 떠서 완료 · 기간 재설정 흐름을 체험할 수 있습니다.
  const projId = code => o.entities.find(x => x.type === 'project' && x.name.startsWith(code + ' ·'))?.id;
  const mkPhase = (code, title, start, end, ownerName, status, note = '') => {
    const projectId = projId(code), ownerId = pid(ownerName) || '';
    return projectId ? { id: uid(), projectId, title, start, end, ownerId, status, note, createdAt: '2026-09-01T09:00:00Z', createdBy: '김 교수', updatedAt: '2026-11-10T09:00:00Z', history: [] } : null;
  };
  w.phases = [
    mkPhase('P-07', 'MC903 모델 구축 · 1차 유세포 측정', '2026-09-01', '2026-11-05', '최민재', '완료', '초기 코호트 측정(R-1181) 완료'),
    mkPhase('P-07', 'CD4 T세포 재현 검증 · Lot 비교', '2026-10-15', '2026-11-15', '최민재', '진행 중', 'Anti-CD4 두 Lot 비교 실험 · Figure 2B 수치 확인'),
    mkPhase('P-07', 'TSLP 원고 Figure 확정 · 투고 준비', '2026-11-16', '2027-01-31', '김 교수', '예정', '보충 자료 및 Methods 최종 점검'),
    mkPhase('P-02', '귀 두께 · TEWL 측정 프로토콜 표준화', '2026-08-01', '2026-11-10', '송미경', '진행 중', '장비 교정 기준 및 측정자 간 편차 확인'),
    mkPhase('P-02', '표준화 SOP 등록 · 신입 교육', '2026-11-15', '2027-01-15', '송미경', '예정', '신입 연구원 실습 체크리스트 포함'),
    mkPhase('P-06', '아토피 병변 피부 단일세포 라이브러리 제작', '2026-09-15', '2026-12-20', '박지민', '진행 중', '환자 시료 배치 1~3 전처리'),
    mkPhase('P-06', '세포 군집 분석 · 공간 전사체 통합', '2026-12-21', '2027-03-31', '서지안', '예정', '통합 아틀라스 및 주석 검증'),
    mkPhase('P-12', '항-TSLP 항체 용량별 비임상 효능 시험', '2026-10-01', '2026-12-31', '정우람', '진행 중', '저·중·고용량 군별 피부염 지표 비교'),
    mkPhase('P-12', '산학 중간 보고서 · 특허 명세서 초안', '2027-01-01', '2027-03-15', '김 교수', '예정', '공동연구 파트너 검토 회의 예정')
  ].filter(Boolean);
  return w;
}

// 저장소가 비어 있을 때 넣는 체험 연구실입니다(store.mjs가 부릅니다).
export function seedWorkspace() { return seedLab(); }
