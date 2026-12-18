// 온톨로지를 바꾸는 작업입니다. 모든 작업은 역할을 확인하고, 감사 기록을 남기고, 한 트랜잭션 안에서 실행됩니다.
// AI가 만든 객체·관계는 '제안'으로 들어오고, 담당자가 확인해야 질의와 점검에 쓰입니다(수행계획서: 문서 추측을 확정 사실로 저장하지 않음).
import { check, textField, enumField, uid, stamp, audit } from './domain.mjs';
import { TYPES, RELATIONS, ATTRS, RUN_STATUS, QC_STATUS, SCIENCE_STATUS, INSTRUMENT_TYPES, CLASSES, relationAllowed, entityKey } from '../shared/schema.mjs';
import { personClass, reagentClass, equipmentClass, projectClass } from './seed-data-domains.mjs';
import { findIssues, downstreamForReview, dayOf } from '../shared/graph.mjs';
import { emptyOnto } from './seed.mjs';
import { ACTION_POLICY } from './policy.mjs';
import { applyImport, resolveImport, undoImport } from './import.mjs';
import { labAction } from './layout.mjs';
import { applyFloorplan } from './floorplan.mjs';
import { analysisAction } from './analysis.mjs';
import { AREAS, AREA_LABEL, ROLES, LEAD, LEVELS, LEVEL_LABEL, roleLevel, roleOf, emptyPerm, DEFAULT_ACCESS } from '../shared/access.mjs';

export const onto = w => (w.onto ||= emptyOnto());
const find = (list, id, label) => { const x = list.find(x => x.id === id); check(x, label + '을(를) 찾을 수 없습니다.', 404); return x; };
const writer = role => check(role === 'owner' || role === 'editor', '열람 권한으로는 바꿀 수 없습니다.', 403);

// 같은 객체를 찾습니다. 이름이 같거나, ID처럼 생긴 토큰(P-07, R-014, S-031, D-207, A-09)이 같으면 같은 객체로 봅니다.
const ID_TOKEN = /\b[A-Z]{1,3}-\d{2,4}\b/;
const plainRoom = n => String(n).replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+/g, '').toLowerCase();
// 읽은 것을 연구실이 쓰는 모양으로 맞춥니다: 직군 · 분류는 정해진 이름으로, 장비의 위치는 있는 방의 이름으로, 날짜는 숫자로(0.18.0).
function tidy(o, type, name, attrs) {
  const a = { ...attrs };
  if (type === 'person') { if (!CLASSES.person.includes(a.class)) a.class = a.role || a.class ? personClass(a.role || a.class) : ''; const d = String(a.since || '').match(/(\d{4})\D{0,2}(\d{1,2})(?:\D{0,2}(\d{1,2}))?/); if (d) a.since = d[1] + '-' + d[2].padStart(2, '0') + (d[3] ? '-' + d[3].padStart(2, '0') : ''); }
  if (['equipment', 'microscope', 'server'].includes(type) && a.location) { const r = o.entities.filter(e => e.type === 'room' && e.status !== 'rejected' && plainRoom(e.name) === plainRoom(a.location)); if (r.length === 1) a.location = r[0].name; }
  if (type === 'equipment' && !CLASSES.equipment.includes(a.class)) a.class = a.location ? equipmentClass(a.location) : '';
  if (type === 'reagent' && !CLASSES.reagent.includes(a.class)) a.class = reagentClass(name);
  if (type === 'project' && !CLASSES.project.includes(a.class)) a.class = a.funder ? projectClass(a.funder) : '';
  return Object.fromEntries(Object.entries(a).filter(([, v]) => v !== '' && v !== undefined && v !== null));
}
export function resolveEntity(o, type, name) {
  // 사람이 고친 이름(별칭)을 먼저 따릅니다.
  const alias = (o.corrections || []).find(c => c.kind === 'alias' && c.type === type && c.fromKey === entityKey(type, name));
  if (alias) name = alias.to;
  const key = entityKey(type, name), live = o.entities.filter(e => e.type === type && e.status !== 'rejected');
  const exact = live.find(e => e.key === key);
  if (exact) return exact;
  // 방은 호실을 빼고 불러도 같은 방으로 봅니다(하나로 좁혀질 때만).
  if (type === 'room') { const p = plainRoom(name), same = live.filter(e => plainRoom(e.name) === p); if (same.length === 1) return same[0]; }
  const token = String(name).match(ID_TOKEN)?.[0];
  return token ? live.find(e => e.name.match(ID_TOKEN)?.[0] === token) || null : null;
}

// AI 추출 결과를 제안으로 저장합니다. 이미 있는 객체·관계는 새로 만들지 않고 근거만 덧붙입니다.
export function saveExtraction(w, actor, docId, docVersion, result) {
  const o = onto(w), doc = find(o.documents, docId, '자료');
  check(doc.version === docVersion, '구조화하는 동안 자료가 바뀌었습니다. 다시 시도해 주세요.', 409);
  const ex = { id: uid(), docId, at: stamp(), by: actor, model: result.model, dropped: result.dropped, learned: 0, conflicts: 0, created: { entities: 0, relations: 0 }, matched: { entities: 0, relations: 0 } };
  const ids = new Map();
  o.corrections ||= [];
  for (const x of result.entities) {
    const src = { docId, quote: x.quote, start: x.start, end: x.end, extractionId: ex.id };
    // 학습 순환: 사람이 전에 거절한 항목은 다시 제안하지 않습니다(NVIDIA Auto Ontology의 '인증된 수정을 온톨로지에 되돌려 넣기'를 따름).
    if (o.corrections.some(c => c.kind === 'reject' && c.type === x.type && c.key === entityKey(x.type, x.name))) { ex.learned++; continue; }
    if (o.corrections.some(c => c.kind === 'alias' && c.type === x.type && c.fromKey === entityKey(x.type, x.name))) ex.learned++;
    const hit = resolveEntity(o, x.type, x.name);
    if (hit) {
      if (!hit.sources.some(s => s.docId === docId && s.quote === x.quote)) hit.sources.push(src);
      // 상충 정보: 이미 아는 값과 다른 값이 들어오면 덮어쓰지 않고 상충으로 남깁니다.
      for (const [k, v] of Object.entries(x.attrs || {})) {
        if (v && hit.attrs?.[k] && String(hit.attrs[k]) !== String(v) && !(hit.conflicts || []).some(c => c.attr === k && c.value === String(v))) {
          (hit.conflicts ||= []).push({ attr: k, value: String(v), docId, quote: x.quote, at: stamp() }); ex.conflicts++;
        }
      }
      ids.set(x.ref, hit.id); ex.matched.entities++;
      continue;
    }
    const e = { id: uid(), type: x.type, name: x.name, key: entityKey(x.type, x.name), attrs: tidy(o, x.type, x.name, x.attrs || {}), status: 'proposed', sources: [src], createdAt: stamp(), createdBy: 'ai:' + result.model, extractionId: ex.id, history: [] };
    o.entities.push(e); ids.set(x.ref, e.id); ex.created.entities++;
    // 0.18.0: 판정 모델(Jev)이 원문과 맞지 않을 수 있다고 본 항목입니다. 확인 카드에 '다시 볼 것'으로 보입니다.
    if (result.doubt && Object.hasOwn(result.doubt, x.ref)) (ex.doubt ||= {})[e.id] = result.doubt[x.ref];
  }
  if (result.judged) ex.judged = result.judged;
  if (result.injection) ex.injection = true;
  for (const r of result.relations) {
    const from = ids.get(r.from), to = ids.get(r.to);
    if (!from || !to) continue;
    const src = { docId, quote: r.quote, start: r.start, end: r.end, extractionId: ex.id };
    const hit = o.relations.find(x => x.type === r.type && x.from === from && x.to === to && x.status !== 'rejected');
    if (hit) { if (!hit.sources.some(s => s.docId === docId && s.quote === r.quote)) hit.sources.push(src); ex.matched.relations++; continue; }
    o.relations.push({ id: uid(), type: r.type, from, to, status: 'proposed', sources: [src], createdAt: stamp(), createdBy: 'ai:' + result.model, extractionId: ex.id });
    ex.created.relations++;
  }
  doc.structured = true; o.extractions.unshift(ex);
  audit(w, actor, docId, 'AI 구조화', doc.title + ' · 새 객체 ' + ex.created.entities + ' · 새 관계 ' + ex.created.relations);
  return ex.id;
}

export function ontologyAction(w, actor, type, p = {}, role = 'viewer', writers = 1) {
  // 분류표에 없는 작업은 실행하지 않습니다(server/policy.mjs).
  check(Object.hasOwn(ACTION_POLICY, type), '분류되지 않은 작업입니다.', 400);
  writer(role);
  const o = onto(w);
  if (type === 'doc.add') {
    const doc = { id: uid(), title: textField(p.title, '자료 이름', 200), kind: enumField(p.kind || 'note', ['note', 'protocol', 'analysis', 'operations', 'sop', 'paper', 'plan'], '자료 종류'), text: textField(p.text, '자료 내용', 20000), synthetic: false, version: 1, createdAt: stamp(), authorId: actor, structured: false };
    o.documents.unshift(doc); audit(w, actor, doc.id, '자료 추가', doc.title); return doc.id;
  }
  if (type === 'review.entity' || type === 'review.relation') {
    const isEntity = type === 'review.entity', list = isEntity ? o.entities : o.relations, x = find(list, p.id, isEntity ? '객체' : '관계');
    check(x.status === 'proposed', '이미 검토한 항목입니다.', 409);
    const decision = enumField(p.decision, ['confirm', 'reject'], '검토 결과');
    if (decision === 'confirm' && !isEntity) {
      const a = find(o.entities, x.from, '객체'), b = find(o.entities, x.to, '객체');
      check(a.status === 'confirmed' && b.status === 'confirmed', '양쪽 객체를 먼저 확인해 주세요.', 409);
    }
    if (decision === 'confirm' && isEntity && p.name !== undefined) {
      const name = textField(p.name, '이름', 120);
      if (name !== x.name) {
        (o.corrections ||= []).push({ id: uid(), kind: 'alias', type: x.type, from: x.name, fromKey: entityKey(x.type, x.name), to: name, by: actor, at: stamp() });
        x.history.push({ at: stamp(), by: actor, name: x.name }); x.name = name; x.key = entityKey(x.type, name);
      }
    }
    if (decision === 'reject' && isEntity) (o.corrections ||= []).push({ id: uid(), kind: 'reject', type: x.type, name: x.name, key: entityKey(x.type, x.name), by: actor, at: stamp() });
    x.status = decision === 'confirm' ? 'confirmed' : 'rejected'; x.reviewedBy = actor; x.reviewedAt = stamp();
    if (decision === 'reject' && isEntity) for (const r of o.relations) if ((r.from === x.id || r.to === x.id) && r.status === 'proposed') { r.status = 'rejected'; r.reviewedBy = actor; r.reviewedAt = stamp(); }
    audit(w, actor, x.id, decision === 'confirm' ? '확인' : '거절', isEntity ? TYPES[x.type].label + ' ' + x.name : RELATIONS[x.type].label);
    return x.id;
  }
  if (type === 'review.extraction') {
    // 한 자료에서 나온 제안을 한 번에 확인합니다. 객체를 먼저, 관계를 나중에 확인합니다.
    const ex = find(o.extractions, p.id, '구조화 기록');
    let n = 0;
    for (const e of o.entities.filter(e => e.extractionId === ex.id && e.status === 'proposed')) { e.status = 'confirmed'; e.reviewedBy = actor; e.reviewedAt = stamp(); n++; }
    for (const r of o.relations.filter(r => r.extractionId === ex.id && r.status === 'proposed')) {
      const ok = [r.from, r.to].every(id => o.entities.find(e => e.id === id)?.status === 'confirmed');
      if (ok) { r.status = 'confirmed'; r.reviewedBy = actor; r.reviewedAt = stamp(); n++; }
    }
    audit(w, actor, ex.docId, '구조화 결과 일괄 확인', n + '건'); return ex.id;
  }
  if (type === 'entity.update') {
    const e = find(o.entities, p.id, '객체');
    check(e.status === 'confirmed', '확인된 객체만 고칠 수 있습니다.', 409);
    check((e.history.length) === p.expectedVersion, '다른 사람이 먼저 고쳤습니다. 새로 불러온 뒤 다시 시도해 주세요.', 409);
    const allowed = ATTRS[e.type] || {}, attrs = { ...e.attrs };
    for (const [k, v] of Object.entries(p.attrs || {})) {
      check(Object.hasOwn(allowed, k), '바꿀 수 없는 속성입니다.');
      attrs[k] = textField(String(v), allowed[k], 100, false);
    }
    if (e.type === 'run' && attrs.status) enumField(attrs.status, RUN_STATUS, '상태');
    e.history.push({ at: stamp(), by: actor, attrs: e.attrs }); e.attrs = attrs;
    audit(w, actor, e.id, '속성 수정', e.name); return e.id;
  }
  if (type === 'action.propose') {
    // 점검에서 나온 조치를 승인 대기로 올립니다. 조치는 서버가 다시 점검해 지금도 유효한 것만 받습니다.
    const issue = findIssues(o, dayOf(o)).find(i => i.id === p.issueId);
    check(issue?.action, '지금은 필요 없는 조치입니다. 새로 불러와 주세요.', 409);
    check(!o.actions.some(a => a.issueId === issue.id && ['pending', 'approved'].includes(a.status)), '이미 승인을 기다리는 조치입니다.', 409);
    const a = { id: uid(), issueId: issue.id, kind: issue.action.kind, label: issue.action.label, target: issue.action.target, reason: issue.title, status: 'pending', requestedBy: actor, requestedAt: stamp() };
    o.actions.unshift(a); audit(w, actor, a.target, '조치 요청', a.label); return a.id;
  }
  if (type === 'run.plan') {
    // 대화에서 만든 실험 계획을 사람이 등록합니다. 계획서를 자료로 남기고, 그 문장을 근거로 실행 객체와 관계를 만듭니다.
    const g = (id, t, label) => { if (!id) return null; const e = find(o.entities, id, label); check(e.type === t && e.status === 'confirmed', label + '이(가) 올바르지 않습니다.'); return e; };
    const project = g(p.projectId, 'project', '프로젝트'), person = g(p.personId, 'person', '담당자'), version = g(p.protocolVersionId, 'protocol_version', '프로토콜 버전'), lots = [...new Set((Array.isArray(p.lotIds) ? p.lotIds : [p.lotId]).filter(Boolean))].slice(0, 4).map(id => g(id, 'lot', '시약 로트')), eq = p.equipmentId ? (() => { const e = find(o.entities, p.equipmentId, '장비'); check(['equipment', 'microscope'].includes(e.type) && e.status === 'confirmed', '장비이(가) 올바르지 않습니다.'); return e; })() : null;
    check(project, '프로젝트가 필요합니다.');
    const runName = textField(p.runName, '실행 이름', 40), date = textField(p.date, '날짜', 10);
    check(/^\d{4}-\d{2}-\d{2}$/.test(date), '날짜는 YYYY-MM-DD 형식이어야 합니다.');
    check(!o.entities.some(e => e.type === 'run' && e.name === runName && e.status !== 'rejected'), runName + '은(는) 이미 있습니다.', 409);
    const lines = [project.name + ' 다음 실행 계획.', date + ' 실행 ' + runName + ' 계획' + (person ? ', 담당 ' + person.name : '') + '.'];
    if (version) lines.push(version.name + '로 진행한다.');
    for (const l of lots) lines.push(l.name + '을(를) 사용한다.');
    if (eq) lines.push(eq.name + '로 측정한다.');
    const doc = { id: uid(), title: '실험 계획 · ' + runName + ' · ' + date, kind: 'plan', text: lines.join('\n'), synthetic: false, version: 1, createdAt: stamp(), authorId: actor, structured: true };
    o.documents.unshift(doc);
    const src = line => { const start = doc.text.indexOf(line); return { docId: doc.id, quote: line, start, end: start + line.length }; };
    const run = { id: uid(), type: 'run', name: runName, key: entityKey('run', runName), attrs: { class: '실험 실행', date, status: '계획' }, status: 'confirmed', sources: [src(lines[1])], createdAt: stamp(), createdBy: actor, confirmedBy: actor, history: [] };
    o.entities.push(run);
    const rel = (t, from, to, line) => o.relations.push({ id: uid(), type: t, from, to, status: 'confirmed', sources: [src(line)], createdAt: stamp(), createdBy: actor, confirmedBy: actor });
    rel('contains', project.id, run.id, lines[0]);
    if (person) rel('performed_by', run.id, person.id, lines[1]);
    let i = 2;
    if (version) rel('uses', run.id, version.id, lines[i++]);
    for (const l of lots) rel('uses', run.id, l.id, lines[i++]);
    if (eq) rel('uses', run.id, eq.id, lines[i++]);
    audit(w, actor, run.id, '실험 계획 등록', runName + ' · ' + date); return run.id;
  }
  if (type === 'run.status') {
    // 상태는 계획 → 실행 → 검토 → 완료 순서로만 나아갑니다.
    const run = find(o.entities, p.id, '실행');
    check(run.type === 'run' && run.status === 'confirmed', '확인된 실행만 바꿀 수 있습니다.');
    const next = enumField(p.status, RUN_STATUS, '상태'), cur = RUN_STATUS.indexOf(run.attrs?.status || '계획');
    check(RUN_STATUS.indexOf(next) > cur, '상태는 ' + RUN_STATUS.join(' → ') + ' 순서로만 바꿀 수 있습니다.', 409);
    run.history.push({ at: stamp(), by: actor, attrs: run.attrs }); run.attrs = { ...run.attrs, status: next };
    audit(w, actor, run.id, '실행 상태 변경', run.name + ' → ' + next); return run.id;
  }
  if (type === 'entity.review') {
    // 검토 대상으로 표시된 데이터 · 결과 · 그림을 사람이 판단합니다.
    const e = find(o.entities, p.id, '객체');
    check(e.flags?.review, '검토 대상이 아닙니다.', 409);
    const verdict = enumField(p.verdict, ['유지', '재분석 필요', '제외'], '검토 결과');
    e.history.push({ at: stamp(), by: actor, flags: e.flags }); e.flags = { ...e.flags, review: '검토 완료 · ' + verdict + ' · ' + dayOf(o) };
    audit(w, actor, e.id, '검토 판단', e.name + ' → ' + verdict); return e.id;
  }
  if (type === 'run.qc' || type === 'run.science') {
    // 실행 완료 · QC · 과학적 검토는 서로 다른 상태입니다.
    const run = find(o.entities, p.id, '실행');
    check(run.type === 'run' && run.status === 'confirmed', '확인된 실행만 바꿀 수 있습니다.');
    const isQc = type === 'run.qc', value = enumField(p.value, isQc ? QC_STATUS : SCIENCE_STATUS, isQc ? 'QC' : '과학적 검토');
    run.history.push({ at: stamp(), by: actor, attrs: run.attrs }); run.attrs = { ...run.attrs, [isQc ? 'qc' : 'review']: value };
    audit(w, actor, run.id, isQc ? 'QC 기록' : '과학적 검토 기록', run.name + ' → ' + value); return run.id;
  }
  if (type === 'config.approve') {
    // 배치 에이전트가 제안한 연구실 구성을 승인합니다. 구성은 버전으로 남습니다.
    check(role === 'owner', '연구실 관리자만 구성을 승인할 수 있습니다.', 403);
    const checks = Array.isArray(p.checks) ? p.checks.filter(c => typeof c === 'string').slice(0, 20) : [];
    const modules = Array.isArray(p.modules) ? p.modules.filter(c => typeof c === 'string').slice(0, 20) : [];
    w.configs ||= [];
    const cfg = { version: w.configs.length + 1, checks, modules, approvedBy: actor, at: stamp() };
    w.configs.push(cfg); audit(w, actor, null, '배치 구성 승인', 'v' + cfg.version + ' · 점검 ' + checks.length + ' · 교육 ' + modules.length); return String(cfg.version);
  }
  if (type === 'training.set') {
    // 학습 기록: 읽음과 실제 수행 역량을 구분합니다. 독립 수행은 다른 담당자가 확인합니다(편집자가 둘 이상일 때).
    const proto = find(o.entities, p.protocolId, '프로토콜');
    const level = enumField(p.level, ['읽음', '지도 하 수행', '독립 수행'], '학습 단계');
    const member = p.memberId || actor;
    check(level !== '독립 수행' || writers < 2 || member !== actor, '독립 수행은 다른 담당자가 확인해야 합니다.', 403);
    w.training ||= {}; (w.training[member] ||= {})[proto.id] = { level, by: actor, at: stamp() };
    audit(w, actor, proto.id, '학습 기록', proto.name + ' · ' + level); return proto.id;
  }
  if (type === 'capture.apply') {
    // 말로 알린 사실을 바로 반영합니다(재고 수량 · 장비 상태). 이전 값을 남겨 되돌릴 수 있게 합니다. 돈이 드는 일은 여기서 하지 않습니다.
    const e = find(o.entities, p.id, '대상');
    check(e.status === 'confirmed', '확인된 객체만 바꿀 수 있습니다.', 409);
    const cap = { id: uid(), at: stamp(), by: actor, target: e.id, name: e.name, say: String(p.say || '').slice(0, 200), before: { attrs: e.attrs, flags: e.flags || null } };
    e.history.push({ at: stamp(), by: actor, attrs: e.attrs, flags: e.flags });
    if (e.type === 'lot') {
      const q = Number(p.quantity);
      check(Number.isFinite(q) && q >= 0 && q < 1e6, '수량이 올바르지 않습니다.');
      Object.assign(cap, { kind: 'stock', from: String(e.attrs?.quantity ?? ''), to: String(q), unit: e.attrs?.unit || '' });
      e.attrs = { ...e.attrs, quantity: String(q) };
      audit(w, actor, e.id, '말로 재고 반영', e.name + ' · ' + (cap.from || '?') + ' → ' + cap.to + ' ' + cap.unit);
    } else {
      check(INSTRUMENT_TYPES.includes(e.type), '재고와 장비 상태만 말로 바꿀 수 있습니다.');
      const state = enumField(p.state, ['down', 'ok'], '상태'), was = e.flags?.state ? '점검 필요' : '정상';
      Object.assign(cap, { kind: 'equipment', from: was, to: state === 'down' ? '점검 필요' : '정상', unit: '' });
      const { state: _s, state_note: _n, ...rest } = e.flags || {};
      e.flags = state === 'down' ? { ...rest, state: '점검 필요 · ' + dayOf(o), state_note: cap.say } : rest;
      audit(w, actor, e.id, '말로 장비 상태 반영', e.name + ' · ' + cap.from + ' → ' + cap.to);
    }
    cap.version = e.history.length;
    (w.captures ||= []).unshift(cap); w.captures.length = Math.min(w.captures.length, 100);
    return cap.id;
  }
  if (type === 'capture.undo') {
    const cap = (w.captures || []).find(c => c.id === p.id);
    check(cap, '되돌릴 기록을 찾을 수 없습니다.', 404); check(!cap.undone, '이미 되돌렸습니다.', 409);
    const e = find(o.entities, cap.target, '대상');
    check(e.history.length === cap.version, '그 뒤에 바뀐 내용이 있어 되돌릴 수 없습니다. 지금 값을 다시 말해 주세요.', 409);
    e.history.push({ at: stamp(), by: actor, attrs: e.attrs, flags: e.flags });
    e.attrs = cap.before.attrs;
    if (cap.before.flags) e.flags = cap.before.flags; else delete e.flags;
    cap.undone = stamp();
    audit(w, actor, e.id, '말로 반영한 것 되돌림', e.name + ' · ' + cap.to + ' → ' + cap.from); return cap.id;
  }
  if (type === 'purchase.request') {
    // 구매 Bot의 초안을 사람이 요청으로 올립니다. 승인 뒤 실행해도 주문을 대신 넣지 않고 '보충 요청됨'만 남깁니다.
    const lot = find(o.entities, p.lotId, '시약 로트');
    check(lot.type === 'lot' && lot.status === 'confirmed', '시약 로트가 올바르지 않습니다.');
    check(!lot.flags?.reorder, '이미 보충을 요청했습니다.', 409);
    check(!o.actions.some(a => a.target === lot.id && a.kind === 'reorder' && ['pending', 'approved'].includes(a.status)), '이미 승인을 기다리는 주문 요청입니다.', 409);
    const issue = findIssues(o, dayOf(o)).find(i => i.kind === 'lot_low' && i.action?.target === lot.id);
    const a = { id: uid(), issueId: issue?.id || 'said:' + lot.id, kind: 'reorder', label: '주문 요청', target: lot.id, reason: lot.name + ' 남은 수량 ' + (lot.attrs?.quantity ?? '?') + ' ' + (lot.attrs?.unit || ''), status: 'pending', requestedBy: actor, requestedAt: stamp() };
    o.actions.unshift(a); audit(w, actor, lot.id, '주문 요청', a.reason); return a.id;
  }
  if (type === 'perm.role' || type === 'perm.person' || type === 'perm.draft') {
    // 누가 무엇을 보는지 정합니다. 책임자만 할 수 있고(서버가 먼저 확인합니다), 책임자 자신의 권한은 줄일 수 없습니다.
    check(role === 'owner', '연구실 관리자만 권한을 바꿀 수 있습니다.', 403);
    const perm = (w.perm ||= emptyPerm()), area = enumField(p.area, AREAS, '영역');
    perm.roles ||= {}; perm.people ||= {}; perm.drafts ||= {};
    if (type === 'perm.draft') {
      if (p.on) perm.drafts[area] = true; else delete perm.drafts[area];
      audit(w, actor, null, '다듬는 중', AREA_LABEL[area] + (p.on ? ' · 켬' : ' · 끔')); return area;
    }
    if (type === 'perm.role') {
      const who = enumField(p.role, ROLES.filter(r => r !== LEAD), '직군'), level = enumField(p.level, LEVELS, '권한');
      // 기본 표와 같아지면 고친 값을 지웁니다.
      if (level === DEFAULT_ACCESS[who][area]) { if (perm.roles[who]) delete perm.roles[who][area]; } else (perm.roles[who] ||= {})[area] = level;
      audit(w, actor, null, '직군 권한 변경', who + ' · ' + AREA_LABEL[area] + ' → ' + LEVEL_LABEL[level]); return who;
    }
    const person = find(o.entities, p.personId, '구성원');
    check(person.type === 'person' && person.status === 'confirmed', '구성원이 올바르지 않습니다.');
    check(roleOf(person) !== LEAD, '책임자의 권한은 줄일 수 없습니다.', 409);
    const base = roleLevel(perm, roleOf(person), area);
    // level이 없거나 직군 값과 같으면 예외를 지웁니다(직군 값으로 되돌리기).
    if (!p.level || p.level === base) { if (perm.people[person.id]) { delete perm.people[person.id][area]; if (!Object.keys(perm.people[person.id]).length) delete perm.people[person.id]; } audit(w, actor, person.id, '사람 권한 되돌림', person.name + ' · ' + AREA_LABEL[area] + ' → 직군 값(' + LEVEL_LABEL[base] + ')'); return person.id; }
    (perm.people[person.id] ||= {})[area] = enumField(p.level, LEVELS, '권한');
    audit(w, actor, person.id, '사람 권한 변경', person.name + ' · ' + AREA_LABEL[area] + ' → ' + LEVEL_LABEL[p.level]); return person.id;
  }
  // 0.15.0 연구실 배치: 방을 놓고 · 고치고 · 치우고, 기기와 가구를 들이고, 자리를 옮기고, 되돌립니다(server/layout.mjs).
  if (type === 'lab.addroom' || type === 'lab.editroom' || type === 'lab.droproom' || type === 'lab.place' || type === 'lab.addequip' || type === 'lab.additem' || type === 'lab.dropitem' || type === 'lab.undo') return labAction(w, actor, type, p);
  // 0.17.0 도면 → 배치 초안을 한 번에 적용합니다(server/floorplan.mjs). 되돌리기는 lab.undo 한 번입니다.
  if (type === 'lab.floorplan') return applyFloorplan(w, actor, p);
  // 0.22.0 격리 분석(server/analysis.mjs). 실행 · 재현 확인은 /analysis 길이 게이트웨이의 답을 받아 여기로 넘깁니다.
  if (type === 'analysis.run' || type === 'analysis.verify' || type === 'analysis.save') return analysisAction(w, actor, type, p);
  if (type === 'import.apply') return applyImport(w, actor, p);
  if (type === 'import.resolve') return resolveImport(w, actor, p);
  if (type === 'import.undo') return undoImport(w, actor, p);
  const a = find(o.actions, p.id, '조치');
  if (type === 'action.reject') {
    check(a.status === 'pending', '대기 중인 조치만 거절할 수 있습니다.', 409);
    a.status = 'rejected'; a.decidedBy = actor; a.decidedAt = stamp(); audit(w, actor, a.target, '조치 거절', a.label); return a.id;
  }
  if (type === 'action.approve') {
    check(a.status === 'pending', '대기 중인 조치만 승인할 수 있습니다.', 409);
    // 편집 권한자가 둘 이상인 연구실에서는 요청한 사람이 스스로 승인할 수 없습니다.
    check(writers < 2 || a.requestedBy !== actor, '요청한 사람이 아닌 다른 담당자가 승인해야 합니다.', 403);
    a.status = 'approved'; a.decidedBy = actor; a.decidedAt = stamp(); audit(w, actor, a.target, '조치 승인', a.label); return a.id;
  }
  if (type === 'action.execute') {
    check(a.status === 'approved', '승인한 조치만 실행할 수 있습니다.', 409);
    const e = find(o.entities, a.target, '대상 객체');
    // 허용된 내부 동작만 합니다. 구매·외부 연락은 하지 않고, 온톨로지에 상태만 남깁니다.
    const effects = { reorder: ['reorder', '보충 요청됨'], retire: ['usage', '사용 중지'], flag_calibration: ['calibration', '교정 필요'], flag_overlap: ['schedule', '조정 필요'], order_animal: ['order', '주문 요청됨'] };
    const [key, value] = effects[a.kind] || [];
    check(key, '허용하지 않은 조치입니다.', 403);
    e.history.push({ at: stamp(), by: actor, attrs: e.attrs }); e.flags = { ...(e.flags || {}), [key]: value + ' · ' + dayOf(o) };
    // 문제 로트를 멈추면 그 로트에서 나온 데이터 · 결과 · 그림을 검토 대상으로 표시합니다. 무효 처리는 하지 않습니다.
    let reviewed = 0;
    if (a.kind === 'retire') for (const id of downstreamForReview(o, e.id)) {
      const d = o.entities.find(x => x.id === id);
      d.flags = { ...(d.flags || {}), review: '검토 필요 · 원인: ' + e.name }; reviewed++;
    }
    a.status = 'executed'; a.executedBy = actor; a.executedAt = stamp(); a.receipt = { target: e.id, flag: key, value, reviewed, externalCalls: 0 };
    audit(w, actor, e.id, '조치 실행', a.label + ' · 외부 호출 없음'); return a.id;
  }
  check(false, '지원하지 않는 작업입니다.');
}
