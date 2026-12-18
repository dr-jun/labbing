// 실험노트(0.24.0 뒤 고침 11). ontology.labbing.app의 실험노트를 이 연구실의 기록 위로 옮긴 것입니다.
// - 노트 한 장은 실행 하나의 기록에서 계산합니다(작성자 = 실행 담당, 쓴 것 = 실행에 이어진 시료 · Lot · 장비 · 데이터 · 프로토콜 버전).
//   사람이 바꾼 것(새 초안 · 채운 글 · 서명 · 확인 · 검수 결과)만 w.notebook에 따로 둡니다. 관계도의 기록은 바꾸지 않습니다.
// - 제출하면 책임자에게 알림이 가고(w.notices), 노트 글은 자료(documents)로도 남아 Bot이 근거로 찾습니다.
// - 규칙: 작성자만 쓰고 제출함 · 확인은 다른 사람이 · 잠긴 기록은 고칠 수 없음(정정은 새 기록으로).
import { createHash } from 'node:crypto';
import { check, textField, uid, stamp, audit, ApiError } from './domain.mjs';
import { dayOf } from '../shared/graph.mjs';
import { NOTE_KEYS, NOTE_LABEL, NOTE_SECTIONS, RUBRIC, METHODS, methodOf, methodKo, ruleCheck, total } from '../shared/notebook.mjs';
import { josa, nim } from '../shared/text.mjs';
import { isLead, roleOf } from '../shared/access.mjs';
import { askJev, models, JUDGE_LABEL } from './models.mjs';
import { msg, pushChat } from './chat.mjs';
import { myAide } from '../shared/bots.mjs';

export const NOTE_ACTIONS = ['notebook.draft', 'notebook.save', 'notebook.submit', 'notebook.witness'];
const DAY = 86400000, addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
const hash = s => [...String(s)].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
const two = n => String(n).padStart(2, '0');
// 예시 연구실의 오늘은 정해진 날이므로, 서명한 때는 그 날짜에 지금 시각(한국)을 붙입니다.
const seoul = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hour12: false }), clock = () => seoul.format(new Date());
export const labNow = w => dayOf(w.onto) + ' ' + clock();
// 예시 연구실에서 아직 초안으로 둘 노트(박사과정 · 인턴으로 들어가도 바로 써 볼 수 있게)
const LATE = new Set(['R-1345', 'R-1361']);
const WET = ['시료', '시약 로트', '장비', '프로토콜 버전'], CALC = ['입력 데이터', '실행 환경', '프로토콜 버전'];

// ───────── 관계도의 기록에서 노트를 계산 ─────────
const memo = new WeakMap();
function baseNotes(o) {
  // 서명한 때가 지금 시각에 따라 달라지므로 한 시간마다 다시 셉니다.
  const now = clock(), hour = now.slice(0, 2); if (memo.get(o)?.hour === hour) return memo.get(o).result;
  const today = dayOf(o), byId = new Map(o.entities.map(e => [e.id, e])), docs = new Map(o.documents.map(d => [d.id, d]));
  const out = new Map(), contains = new Map(), versions = new Map();
  for (const r of o.relations) {
    if (r.status !== 'confirmed') continue;
    if (r.type === 'contains') contains.set(r.to, r.from);
    if (byId.get(r.from)?.type === 'run') (out.get(r.from) || out.set(r.from, []).get(r.from)).push(r);
  }
  for (const e of o.entities) if (e.type === 'protocol_version' && e.status === 'confirmed') { const k = e.name.replace(/ v\d+$/, ''); (versions.get(k) || versions.set(k, []).get(k)).push(e); }
  for (const list of versions.values()) list.sort((a, b) => String(a.attrs.date).localeCompare(String(b.attrs.date)));
  const seniors = o.entities.filter(e => e.type === 'person' && e.status === 'confirmed' && ['교수', '박사후연구원'].includes(roleOf(e))), lead = seniors.find(isLead);
  const notes = new Map();
  for (const run of o.entities) {
    if (run.type !== 'run' || run.status !== 'confirmed') continue;
    const rel = (out.get(run.id) || []).map(r => ({ t: r.type, e: byId.get(r.to) })).filter(x => x.e && x.e.status === 'confirmed');
    const pickT = (...types) => [...new Map(rel.filter(x => types.includes(x.e.type)).map(x => [x.e.id, x.e])).values()];
    const author = rel.find(x => x.t === 'performed_by')?.e;
    if (!author) continue;
    const project = byId.get(contains.get(run.id)), doc = docs.get(run.sources[0]?.docId), protocols = pickT('protocol_version');
    const samples = pickT('sample'), lots = pickT('lot'), equipment = pickT('equipment', 'microscope', 'server'), env = pickT('environment', 'pipeline', 'reference');
    const inputs = rel.filter(x => x.t === 'inputs').map(x => x.e), datasets = rel.filter(x => x.t === 'generates').map(x => x.e);
    const calc = run.attrs.class === '계산 실행' || (!samples.length && (env.length > 0 || inputs.length > 0));
    const h = hash(run.name), seeded = !!doc?.synthetic, date = run.attrs.date || today, planned = (run.attrs.status || '계획') === '계획' || date > today;
    // 상태: 실행 중 = 초안, 검토 중 = 제출됨, 완료 = 다른 사람이 확인함, 검토 완료 = 잠김. 몇 장은 아직 초안으로 둡니다(24시간 넘은 초안도 보이게).
    const st = run.attrs.status, late = seeded && st === '검토' && !run.attrs.qc && (h % 7 === 0 || LATE.has(run.name));
    const status = st === '실행' || late ? 'draft' : st === '검토' ? 'submitted' : run.attrs.review === '검토 완료' ? 'locked' : st === '완료' ? 'witnessed' : 'draft';
    const soon = date >= addDays(today, -3), signDay = soon ? addDays(today, h % 2 ? -1 : 0) : h % 3 ? date : addDays(date, 1);
    const signClock = ' ' + (soon || h % 3 === 0 ? two(8 + h % 2) : two(17 + h % 4)) + ':' + two(h % 60);
    // 오늘 낸 것으로 나올 노트의 시각이 아직 오지 않았으면(자정~아침) 어제 낸 것으로 봅니다. 방금 낸 노트보다 앞선 때가 되지 않게 합니다.
    const signedAt = status === 'draft' ? '' : (signDay + signClock > today + ' ' + now ? addDays(today, -1) : signDay) + signClock;
    const pool = seniors.filter(p => p.id !== author.id), witness = ['witnessed', 'locked'].includes(status) ? (lead && lead.id !== author.id && h % 5 < 2 ? lead : pool[h % (pool.length || 1)]) : null;
    const wd = addDays(signDay, 1 + h % 5), witnessedAt = witness ? (wd > today ? today : wd) + ' ' + two(10 + h % 7) + ':' + two((h >>> 3) % 60) : '';
    const methods = protocols.map(p => methodKo(p.name)), title = run.name + (methods.length ? ' · ' + methods[0] + (methods.length > 1 ? ' → ' + methods.at(-1) : '') : project ? ' · ' + project.name.split(' · ').slice(1).join(' · ') : '');
    const n = {
      id: run.id, run: run.id, runName: run.name, title, date, author: author.id, authorName: author.name, project: project?.id || '', projectName: project?.name || '', calc, planned, status,
      protocols: protocols.map(p => p.id), samples: samples.map(e => e.id), lots: lots.map(e => e.id), equipment: equipment.map(e => e.id), inputs: inputs.map(e => e.id), env: env.map(e => e.id), datasets: datasets.map(e => e.id),
      drafted: !seeded || h % 10 < 7, signedAt, witness: witness?.id || '', witnessName: witness?.name || '', witnessedAt, missing: [], deviationFlag: '', group: (project?.id || '') + '|' + (methodOf(protocols[0]?.name || '') || run.name),
      ...textsOf({ run, doc, seeded, project, protocols, samples, lots, equipment, calc, status, h })
    };
    const need = calc ? { '입력 데이터': n.inputs, '실행 환경': n.env, '프로토콜 버전': n.protocols } : { '시료': n.samples, '시약 로트': n.lots, '장비': n.equipment, '프로토콜 버전': n.protocols };
    n.missing = (calc ? CALC : WET).filter(k => !need[k].length && !(k === '입력 데이터' && n.env.length));
    // 이탈 확인: 유효기간이 지난 Lot을 썼거나, 그때 이미 새 버전이 있었는데 앞 버전으로 했으면 이유가 있어야 합니다.
    const old = lots.find(l => l.attrs.expiry && l.attrs.expiry < date);
    if (old) n.deviationFlag = `유효기간이 지난 ${josa(old.name, '을/를')} 썼습니다(유효기간 ${old.attrs.expiry}). 이유가 적혀 있지 않습니다.`;
    for (const p of protocols) { const list = versions.get(p.name.replace(/ v\d+$/, '')) || [], now = list.filter(v => v.attrs.date && v.attrs.date <= date).at(-1); if (!n.deviationFlag && now && list.indexOf(now) > list.indexOf(p)) n.deviationFlag = `그때 최신은 ${now.attrs.version}인데 ${p.attrs.version}로 했습니다. 이유가 적혀 있지 않습니다.`; }
    if (!n.deviationFlag && n.deviations && !/때문|라서|어서|위해/.test(n.deviations)) n.deviationFlag = '다르게 한 이유가 적혀 있지 않습니다.';
    n.score = Math.round(ruleCheck(n).score * 100);
    notes.set(n.id, n);
  }
  const result = { notes, versions, byId };
  memo.set(o, { hour, result }); return result;
}

// 노트의 글: 실행 기록의 글에서 옮깁니다. 관찰 한 줄은 예시 연구실의 노트에만 있습니다(예시 데이터).
const after = (text, key) => text.match(new RegExp('^' + key + ':\\s*(.+)$', 'm'))?.[1].replace(/\.$/, '') || '';
function textsOf({ doc, seeded, project, protocols, samples, lots, equipment, calc, status, h, run }) {
  const text = doc?.text || '', topic = project ? project.name.split(' · ').slice(1).join(' · ') : '', ko = protocols.map(p => methodKo(p.name));
  const things = after(text, '시료').split(/,\s+(?=S-\d)/).map(x => x.replace(/^S-\d+\s*/, '')).filter(Boolean), open = status === 'draft';
  const lines = protocols.map((p, i) => `${i + 1}. ${ko[i]} ${p.attrs.version || ''}${p.attrs.change ? ' — ' + p.attrs.change.replace(/^v\d+\s*/, '') : ''}`);
  // 줄글로 쓴 노트는 문장을 나눠 그대로 옮깁니다.
  if (!/^(메모|프로토콜|시료):/m.test(text)) {
    const said = text.split(/\n/).slice(1).flatMap(l => l.split(/(?<=다\.)\s+/)).map(s => s.trim()).filter(Boolean).filter(s => !/담당 /.test(s)), res = said.filter(s => /비율|측정값|나왔다|%/.test(s) && !/염색했다/.test(s));
    const proc = said.filter(s => !res.includes(s) && /처리|염색|썼다|측정|채취/.test(s));
    return { purpose: topic ? '‘' + topic + '’ 과제의 실험입니다.' : '', procedure: proc.join('\n'), observations: open ? '' : said.filter(s => !res.includes(s) && !proc.includes(s)).join('\n'), results: res.join('\n'), conclusion: '', deviations: '' };
  }
  const head = things.length > 1 ? things.slice(0, 2).join(', ') + '의 차이를' : things.length ? josa(things[0], '을/를') : calc ? josa(after(text, '입력 데이터') || '데이터', '을/를') : '시료를';
  const purpose = `${topic ? '‘' + topic + '’ 과제의 ' + (calc ? '계산' : '실험') + '입니다. ' : ''}${head} ${josa(ko.at(-1) || '측정', '으로/로')} 봅니다.`;
  const extra = [['대상', after(text, '대상')], ['분석 순서', after(text, '분석 순서')], ['시약', lots.map(l => l.name).join(', ')], ['장비', equipment.map(e => e.name).join(', ')]].filter(x => x[1]).map(x => x[0] + ': ' + x[1]);
  const seen = [...new Set(protocols.map(p => METHODS[methodOf(p.name)]?.[1]).filter(Boolean))], memoText = after(text, '메모');
  const qc = run.attrs.qc, code = project?.name.split(' · ')[0] || '이 과제';
  // 예시 노트 몇 장에는 프로토콜과 다르게 한 것을 적어 둡니다. 세 장 가운데 한 장은 이유가 빠져 있습니다.
  const k = h % 61, dev = !seeded || calc || open ? '' : k === 3 || k === 17 ? '세척을 한 번 더 했습니다. 바탕 신호가 높았기 때문입니다.' : k === 29 ? '얼음에 두는 시간이 20분 길어졌습니다. 앞 사람의 장비 예약이 밀렸기 때문입니다.' : k === 41 ? '측정을 다음 날 오전에 했습니다.' : '';
  return {
    purpose, procedure: [...lines, ...extra].join('\n'),
    observations: open || !seeded ? '' : seen.slice(-3).join(' '),
    results: memoText ? memoText + '.' : '',
    conclusion: open ? '' : qc === '통과' ? `품질 기준을 통과했습니다. ${code} 분석에 씁니다.` : qc === '실패' ? `품질 기준을 넘지 못했습니다. ${code} 분석에서 빼고 다시 합니다.` : status === 'submitted' ? '값은 나왔고 품질 확인을 기다립니다.' : '',
    deviations: dev
  };
}

// ───────── 사람이 바꾼 것을 얹기 ─────────
function merged(w) {
  const { notes, versions, byId } = baseNotes(w.onto), over = w.notebook || {}, out = new Map();
  for (const [id, n] of notes) { const x = over[id]; if (n.planned && !x) continue; out.set(id, x ? apply(n, x) : n); }
  for (const [id, x] of Object.entries(over)) if (!out.has(id) && x.run && notes.has(x.run)) out.set(id, apply({ ...notes.get(x.run), id, ...emptyText(), signedAt: '', witness: '', witnessName: '', witnessedAt: '', deviationFlag: '', status: 'draft' }, x));
  return { notes: out, versions, byId, base: notes };
}
const emptyText = () => Object.fromEntries(NOTE_KEYS.map(k => [k, '']));
function apply(n, x) {
  const m = { ...n, ...x };
  if (x.deviations !== undefined && n.deviationFlag) m.deviationFlag = /때문|라서|어서|위해|이유/.test(x.deviations) ? '' : n.deviationFlag;
  m.score = x.ai ? Math.round(x.ai.score * 100) : Math.round(ruleCheck(m).score * 100);
  return m;
}
const gapsOf = n => [...n.missing, ...(n.deviationFlag ? ['이탈 사유'] : [])];
const isGap = n => gapsOf(n).length > 0 || n.score < RUBRIC.passAt * 100;
// 확인할 수 있는 사람: 책임자는 모두, 나머지는 실험 기록을 바꿀 수 있고 같은 과제에서 실험한 사람. 석사과정 · 연구인턴은 확인하지 않습니다.
const JUNIOR = ['석사과정', '연구인턴'];
function team(w, sc) {
  if (sc.lead) return () => true;
  if (sc.see.experiment !== 'edit' || JUNIOR.includes(roleOf(sc.person))) return () => false;
  const mine = new Set([...baseNotes(w.onto).notes.values()].filter(n => n.author === sc.person.id).map(n => n.project));
  return n => mine.has(n.project);
}
const canWitness = (n, sc, ok) => n.author !== sc.person.id && ok(n);
const todoOf = (n, sc, ok) => (n.status === 'draft' && n.author === sc.person.id) || (n.status === 'submitted' && canWitness(n, sc, ok));
const seenBy = sc => n => sc.see.experiment !== 'none' && (sc.all || sc.visible.has(n.run));
const compact = (n, sc, ok) => ({ id: n.id, run: n.run, title: n.title, date: n.date, author: n.author, authorName: n.authorName, project: n.project, projectName: n.projectName, status: n.status, score: n.score, bot: n.drafted, gaps: gapsOf(n), gap: isGap(n), todo: todoOf(n, sc, ok), signedAt: n.signedAt });

// 목록(실험노트 화면)
export function notebookList(w, sc) {
  const all = [...merged(w).notes.values()], mine = all.filter(seenBy(sc)), ok = team(w, sc);
  const plans = [...baseNotes(w.onto).notes.values()].filter(n => n.planned && !w.notebook?.[n.id] && (n.author === sc.person.id || sc.lead)).filter(seenBy(sc)).sort((a, b) => a.date.localeCompare(b.date));
  return { entries: mine.sort((a, b) => b.date.localeCompare(a.date) || String(b.signedAt).localeCompare(String(a.signedAt)) || b.title.localeCompare(a.title)).map(n => compact(n, sc, ok)), hidden: all.length - mine.length, plans: plans.slice(0, 20).map(n => ({ id: n.id, title: n.title, date: n.date })) };
}
// 한 장
export function notebookEntry(w, sc, id) {
  const { notes, versions, byId } = merged(w), n = notes.get(id), ok = team(w, sc);
  check(n, '실험노트를 찾을 수 없습니다.', 404); check(seenBy(sc)(n), '볼 권한이 없는 실험노트입니다.', 403);
  const ref = ids => ids.map(x => byId.get(x)).filter(e => e && (sc.all || sc.visible.has(e.id))).map(e => ({ id: e.id, name: e.name, type: e.type }));
  const kin = [...notes.values()].filter(x => x.group === n.group && seenBy(sc)(x)).sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title) || a.id.length - b.id.length), at = kin.findIndex(x => x.id === n.id), from = Math.max(0, Math.min(at - 4, kin.length - 9));
  return {
    ...compact(n, sc, ok), runName: n.runName, calc: n.calc, ...Object.fromEntries(NOTE_KEYS.map(k => [k, n[k] || ''])), missing: n.missing, deviationFlag: n.deviationFlag, witness: n.witness, witnessName: n.witnessName, witnessedAt: n.witnessedAt, comment: n.comment || '', ai: n.ai || null, rule: ruleCheck(n),
    refs: { samples: ref(n.samples), lots: ref(n.lots), equipment: ref(n.equipment), inputs: ref(n.inputs), env: ref(n.env), datasets: ref(n.datasets) },
    protocols: n.protocols.map(x => byId.get(x)).filter(Boolean).map(p => { const list = versions.get(p.name.replace(/ v\d+$/, '')) || [p]; return { id: p.id, name: p.name.replace(/ v\d+$/, ''), ko: methodKo(p.name), version: p.attrs.version || '', latest: list.at(-1).attrs.version || '', versions: list.map(v => ({ id: v.id, version: v.attrs.version || '', date: v.attrs.date || '', change: String(v.attrs.change || '').replace(/^v\d+\s*/, '') })) }; }),
    kin: kin.slice(from, from + 9).map(x => ({ id: x.id, title: x.title, date: x.date, status: x.status, authorName: x.authorName })), kinTotal: kin.length,
    mine: n.author === sc.person.id, canWitness: canWitness(n, sc, ok)
  };
}

// ───────── 알림 ─────────
// 책임자에게 가는 것: 새로 제출된 노트. 작성자에게 가는 것: 내 노트를 확인했다는 소식. 위쪽 바의 종이 보여 줍니다.
export function notebookNews(w, sc) {
  const rev = createHash('sha1').update(JSON.stringify(w.notebook || {})).digest('hex').slice(0, 10);   // 화면이 목록을 다시 받을지 정합니다
  if (sc.see.experiment === 'none') return { todo: 0, rev, news: [] };
  const { notes } = merged(w), today = dayOf(w.onto), list = [], ok = team(w, sc);
  let todo = 0;
  for (const n of notes.values()) {
    if (!seenBy(sc)(n)) continue;
    if (todoOf(n, sc, ok)) todo++;
    if (sc.lead && n.status === 'submitted' && n.author !== sc.person.id && n.signedAt >= addDays(today, -1)) list.push({ key: n.id + ':s', id: n.id, kind: 'submitted', title: n.title, by: n.author, byName: n.authorName, at: n.signedAt, text: n.results || n.observations });
    if (n.author === sc.person.id && w.notebook?.[n.id]?.witnessedAt) list.push({ key: n.id + ':w', id: n.id, kind: 'witnessed', title: n.title, by: n.witness, byName: n.witnessName, at: n.witnessedAt, text: n.comment || '' });
  }
  return { todo, rev, news: list.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12) };
}
// 새로 낸 노트는 그 사람으로 들어왔을 때 개인 Bot이 방에서도 알려 줍니다(전한 말과 같은 길, server/relay.mjs의 deliver).
const mailFor = (w, sc) => (w.notices || []).filter(x => !x.done?.[sc.chatKey] && (x.to === 'lead' ? sc.lead && x.by !== sc.person.id : x.to === sc.person.id));
export const noticesWaiting = (w, sc) => sc ? mailFor(w, sc) : [];
export function deliverNotices(w, sc) {
  for (const x of mailFor(w, sc).reverse()) { (x.done ||= {})[sc.chatKey] = stamp(); pushChat(w, sc.chatKey, msg('agent', x.text, { intent: 'notebook', speaker: myAide(sc.person.id), from: x.byName, card: { kind: 'note', id: x.note } })); }
}
const notify = (w, x) => { (w.notices ||= []).unshift({ id: uid(), at: stamp(), done: {}, ...x }); w.notices.length = Math.min(w.notices.length, 120); };

// ───────── 바꾸는 일 ─────────
const textsIn = (p, o = {}) => Object.fromEntries(NOTE_KEYS.filter(k => typeof p[k] === 'string').map(k => [k, textField(p[k], NOTE_SECTIONS.find(s => s.key === k).label, 2000, false)]));
export function notebookAction(w, sc, actor, type, p = {}) {
  check(sc.see.experiment !== 'none', '실험노트를 볼 권한이 없습니다.', 403);
  const { notes, base } = merged(w), over = (w.notebook ||= {});
  if (type === 'notebook.draft') {
    const b = base.get(p.run) || base.get(notes.get(p.run)?.run);
    check(b, '초안을 만들 실험을 골라 주세요.', 404); check(seenBy(sc)(b), '볼 수 없는 실험입니다.', 403);
    check(b.author === sc.person.id || sc.see.experiment === 'edit', '내 실험이거나 실험 기록을 바꿀 수 있는 사람만 초안을 만들 수 있습니다.', 403);
    const today = dayOf(w.onto), note = textField(p.observations || '', '관찰', 2000, false), first = b.planned && !over[b.id];
    const n = first ? 1 : [...notes.values()].filter(x => x.run === b.run).length + 1, id = first ? b.id : 'nb-' + uid().slice(0, 12);
    over[id] = { run: b.run, status: 'draft', date: today, author: sc.person.id, authorName: sc.person.name, drafted: true, purpose: b.purpose, procedure: b.procedure, observations: note, results: '', conclusion: '', deviations: '', deviationFlag: '', title: first ? b.title : b.runName + ' · ' + n + '번째 기록', madeAt: labNow(w), signedAt: '', witness: '', witnessName: '', witnessedAt: '' };
    audit(w, actor, b.run, '실험노트 초안', over[id].title + ' · ' + sc.person.name);
    return id;
  }
  const n = notes.get(p.id);
  check(n, '실험노트를 찾을 수 없습니다.', 404); check(seenBy(sc)(n), '볼 권한이 없는 실험노트입니다.', 403);
  check(n.status !== 'locked', '잠긴 기록은 고칠 수 없습니다. 정정은 새 기록으로 덧붙여 주세요.', 409);
  if (type === 'notebook.save' || type === 'notebook.submit') {
    check(n.author === sc.person.id, '작성자만 쓸 수 있습니다.', 403); check(n.status === 'draft', '이미 제출한 노트입니다.', 409);
    const x = over[n.id] = { ...(over[n.id] || {}), ...textsIn(p) };
    delete x.ai;
    if (type === 'notebook.save') { audit(w, actor, n.run, '실험노트 씀', n.title); return n.id; }
    const now = merged(w).notes.get(n.id);
    check(now.observations.trim() || now.results.trim(), '관찰이나 결과를 한 줄이라도 적고 제출해 주세요.');
    Object.assign(x, { status: 'submitted', signedAt: labNow(w) });
    // 노트 글을 자료로 남깁니다. Bot이 이 글을 찾아 근거로 보여 줍니다.
    const at = dayOf(w.onto), text = [n.title + ', 작성 ' + n.authorName + ', ' + at, ...NOTE_SECTIONS.map(s => now[s.key] ? s.label + ': ' + now[s.key] : '').filter(Boolean)].join('\n');
    const doc = { id: uid(), title: '실험노트 · ' + n.title + ' · ' + at, kind: 'note', text, synthetic: false, version: 1, createdAt: stamp(), authorId: actor, structured: true }, run = w.onto.entities.find(e => e.id === n.run), quote = text.split('\n')[0];
    w.onto.documents.unshift(doc); run?.sources.push({ docId: doc.id, quote, start: 0, end: quote.length });
    x.doc = doc.id;
    audit(w, actor, n.run, '실험노트 제출', n.title + ' · ' + n.authorName);
    notify(w, { to: 'lead', note: n.id, by: n.author, byName: n.authorName, text: josa(nim(n.authorName), '이/가') + ' 실험노트를 냈어요.\n' + n.title + '\n읽고 확인하면 잠깁니다.' });
    return n.id;
  }
  if (type === 'notebook.witness') {
    check(n.author !== sc.person.id, '작성자가 아닌 사람이 확인해야 합니다.', 403);
    check(canWitness(n, sc, team(w, sc)), '책임자나 같은 과제에서 실험하는 사람만 확인할 수 있습니다.', 403); check(['submitted', 'witnessed'].includes(n.status), '제출된 노트만 확인할 수 있습니다.', 409);
    const comment = textField(p.comment || '', '의견', 400, false);
    over[n.id] = { ...(over[n.id] || {}), status: 'locked', witness: sc.person.id, witnessName: sc.person.name, witnessedAt: labNow(w), comment };
    audit(w, actor, n.run, '실험노트 확인 · 잠금', n.title + ' · ' + sc.person.name);
    notify(w, { to: n.author, note: n.id, by: sc.person.id, byName: sc.person.name, text: josa(nim(sc.person.name), '이/가') + ' 내 실험노트를 확인하고 잠갔어요.\n' + n.title + (comment ? '\n"' + comment + '"' : '') });
    return n.id;
  }
  throw new ApiError('지원하지 않는 작업입니다.');
}

// ───────── 검수: 판정 모델이 세 질문을 단계로 답하고, 못 하면 규칙으로 셉니다 ─────────
export async function judgeNote(entry, ai) {
  const rule = ruleCheck({ ...entry, protocols: entry.protocols });
  if (typeof ai?.judgeNoteAdapter === 'function') {
    const at = Date.now();
    const out = await ai.judgeNoteAdapter(entry, rule);
    if (out) return { ...out, ms: Date.now() - at };
  }
  return { ...rule, ms: 0 };
}
export function saveJudge(w, sc, id, out) {
  const n = merged(w).notes.get(id); check(n, '실험노트를 찾을 수 없습니다.', 404);
  if (n.status === 'locked') return false;      // 잠긴 노트의 점수는 화면에만 보입니다
  (w.notebook ||= {})[id] = { ...(w.notebook[id] || {}), ai: { ...out, at: labNow(w) } };
  return true;
}
export const noteTitle = (w, id) => merged(w).notes.get(id)?.title || '';
export { NOTE_LABEL };
