// 프로젝트별 기간 · 단계 · 담당자 · 마감 체크인(2026-12-22).
// - 저장은 w.phases(워크스페이스 본체, store.light로 빠르게 저장)에 두고, 조회 시 권한(sc.visible)에 맞는 과제 것만 보냅니다.
// - 수정 · 추가 · 삭제는 '연구 과제(project)' 영역을 바꿀 수 있는 사람(또는 책임자)만 합니다.
// - 대화로 단계 추가 · 기간 연장 · 완료 처리 · 담당자 변경 · 마감 확인 조회도 규칙으로 바로 처리합니다.
import { check, textField, enumField, uid, stamp, audit } from './domain.mjs';
import { PHASE_STATUS, parseIso, addDays, addMonths, duePhases, phaseDaysLeft, spanLabel } from '../shared/phases.mjs';
import { dayOf, view } from '../shared/graph.mjs';
import { nim } from '../shared/text.mjs';

export const PHASE_ACTIONS = ['phase.add', 'phase.update', 'phase.delete'];
const canEdit = sc => !!(sc && (sc.lead || sc.see?.project === 'edit'));

// 화면으로 보낼 단계 목록: 이 사람이 볼 수 있는 과제의 단계만 추리고, 과제명 · 담당자 이름/얼굴을 붙여 보냅니다.
export function phasesView(w, sc) {
  const list = Array.isArray(w.phases) ? w.phases : [];
  if (!list.length) return [];
  const g = view(sc.onto);
  return list
    .filter(p => p && g.byId.has(p.projectId))
    .map(p => {
      const proj = g.byId.get(p.projectId);
      const owner = p.ownerId ? g.byId.get(p.ownerId) : null;
      const code = proj?.name?.split(' · ')[0] || '';
      return {
        ...p,
        projectName: proj?.name || p.projectName || '',
        projectCode: code,
        ownerName: owner?.name || p.ownerName || '',
        ownerAvatar: owner?.attrs?.avatar || ''
      };
    })
    .sort((a, b) => String(a.start).localeCompare(String(b.start)) || String(a.end).localeCompare(String(b.end)) || String(a.title).localeCompare(String(b.title)));
}

export function phaseAction(w, sc, actor, type, p = {}) {
  check(sc, '누구로 볼지 먼저 골라 주세요.', 409);
  check(canEdit(sc), '연구 과제 영역을 바꿀 권한이 없어요.', 403);
  const o = w.onto, today = dayOf(o);
  const list = (w.phases ||= []);
  const findEnt = (id, want, label) => {
    const e = o.entities.find(x => x.id === id && x.type === want && x.status === 'confirmed');
    check(e, label + '을(를) 찾을 수 없습니다.', 404);
    return e;
  };
  if (type === 'phase.add') {
    const project = findEnt(p.projectId, 'project', '프로젝트');
    const owner = p.ownerId ? findEnt(p.ownerId, 'person', '담당자') : null;
    const title = textField(p.title, '단계 이름', 80);
    const start = textField(p.start, '시작일', 10);
    const end = textField(p.end, '종료일', 10);
    check(parseIso(start) !== null && parseIso(end) !== null, '날짜는 YYYY-MM-DD 형식이어야 합니다.');
    check(end >= start, '종료일은 시작일보다 빠를 수 없어요.');
    const status = p.status ? enumField(p.status, PHASE_STATUS, '상태') : (start <= today ? '진행 중' : '예정');
    const note = p.note ? textField(p.note, '메모', 200, false) : '';
    const item = {
      id: uid(),
      projectId: project.id,
      title,
      start,
      end,
      ownerId: owner?.id || '',
      status,
      note,
      createdAt: stamp(),
      createdBy: sc.person.name,
      updatedAt: stamp(),
      history: []
    };
    list.push(item);
    audit(w, actor, project.id, '프로젝트 단계 추가', `${project.name.split(' · ')[0]} · ${title} (${start}~${end}${owner ? ' · ' + owner.name : ''})`);
    return item.id;
  }
  if (type === 'phase.update') {
    const item = list.find(x => x.id === p.id);
    check(item, '프로젝트 단계를 찾을 수 없습니다.', 404);
    const project = p.projectId ? findEnt(p.projectId, 'project', '프로젝트') : o.entities.find(x => x.id === item.projectId);
    const oldStart = item.start, oldEnd = item.end;
    if (p.projectId !== undefined) item.projectId = project.id;
    if (p.title !== undefined) item.title = textField(p.title, '단계 이름', 80);
    if (p.ownerId !== undefined) item.ownerId = p.ownerId ? findEnt(p.ownerId, 'person', '담당자').id : '';
    if (p.status !== undefined) item.status = enumField(p.status, PHASE_STATUS, '상태');
    if (p.note !== undefined) item.note = textField(String(p.note), '메모', 200, false);
    let nextStart = p.start !== undefined ? textField(p.start, '시작일', 10) : item.start;
    let nextEnd = p.end !== undefined ? textField(p.end, '종료일', 10) : item.end;
    if (p.extendDays) {
      const n = Number(p.extendDays);
      check(Number.isFinite(n) && n >= 1 && n <= 365, '연장 일수가 올바르지 않아요.');
      const base = item.end < today ? today : item.end;
      nextEnd = addDays(base, Math.round(n));
    } else if (p.extendMonths) {
      const n = Number(p.extendMonths);
      check(Number.isFinite(n) && n >= 1 && n <= 24, '연장 개월 수가 올바르지 않아요.');
      const base = item.end < today ? today : item.end;
      nextEnd = addMonths(base, Math.round(n));
    }
    check(parseIso(nextStart) !== null && parseIso(nextEnd) !== null, '날짜는 YYYY-MM-DD 형식이어야 합니다.');
    check(nextEnd >= nextStart, '종료일은 시작일보다 빠를 수 없어요.');
    if (nextStart !== oldStart || nextEnd !== oldEnd) {
      (item.history ||= []).unshift({ at: stamp(), by: sc.person.name, from: `${oldStart}~${oldEnd}`, to: `${nextStart}~${nextEnd}` });
      item.history = item.history.slice(0, 12);
    }
    item.start = nextStart;
    item.end = nextEnd;
    item.updatedAt = stamp();
    audit(w, actor, item.projectId, '프로젝트 단계 수정', `${item.title} · ${item.status} (${item.start}~${item.end})`);
    return item.id;
  }
  if (type === 'phase.delete') {
    const idx = list.findIndex(x => x.id === p.id);
    check(idx >= 0, '프로젝트 단계를 찾을 수 없습니다.', 404);
    const [removed] = list.splice(idx, 1);
    audit(w, actor, removed.projectId, '프로젝트 단계 삭제', removed.title);
    return removed.id;
  }
  check(false, '지원하지 않는 프로젝트 단계 작업입니다.', 400);
}

// ───────── 대화(Bot)로 단계 조회 · 추가 · 연장 · 완료 · 담당자 변경 ─────────
const monthBounds = (todayIso, m1, m2) => {
  const baseY = Number(String(todayIso).slice(0, 4)), baseM = Number(String(todayIso).slice(5, 7));
  const y1 = m1 < baseM - 6 ? baseY + 1 : baseY;
  const y2 = m2 < m1 ? y1 + 1 : y1;
  const start = `${y1}-${String(m1).padStart(2, '0')}-01`;
  const lastDay = new Date(Date.UTC(y2, m2, 0)).getUTCDate();
  const end = `${y2}-${String(m2).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  return { start, end };
};

const pickProject = (q, projects) => {
  const byCode = projects.find(p => new RegExp(p.name.split(' · ')[0] + '(?!\\d)', 'i').test(q));
  if (byCode) return byCode;
  const ql = q.toLowerCase();
  const tokens = projects.map(p => ({ p, words: p.name.split(/[\s·,–-]+/).filter(w => w.length >= 2 && !/^P-\d+$/.test(w)) }));
  const scored = tokens.map(({ p, words }) => ({ p, n: words.filter(w => ql.includes(w.toLowerCase())).length })).filter(x => x.n > 0).sort((a, b) => b.n - a.n);
  return scored[0]?.p || null;
};

const pickPhase = (q, phases) => {
  const ql = q.toLowerCase();
  const scored = phases.map(ph => {
    const words = ph.title.split(/[\s·,()/-]+/).filter(w => w.length >= 2);
    const exact = ql.includes(ph.title.toLowerCase()) ? 10 : 0;
    const hit = words.filter(w => ql.includes(w.toLowerCase())).length;
    return { ph, score: exact + hit };
  }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
  return scored[0]?.ph || null;
};

export function readPhase(message, g, phases, todayIso) {
  const q = String(message || '').trim();
  if (!q || !/(단계|구간|마일스톤|일정\s*(연장|미뤄|늘려|재설정)|기간\s*(연장|미뤄|늘려|재설정|다시))/.test(q)) return null;
  if (/(에게|한테|께)\s*[^?]*?(알려|전해|전달|말해)/.test(q)) return null;
  const projects = g.nodes.filter(n => n.type === 'project');
  const people = g.nodes.filter(n => n.type === 'person');
  const proj = pickProject(q, projects);
  const who = people.find(p => q.includes(p.name)) || null;
  const matched = pickPhase(q, phases);

  // ① 단계 추가: "TSLP 과제 '세포주 검증' 단계 11월~1월, 담당 최민재로 잡아 줘"
  if (/(추가|잡아|만들어|등록|설정|넣어)/.test(q) && !/(다시\s*설정|연장|미뤄|늘려|변경|바꿔)/.test(q)) {
    const quoted = q.match(/['‘"“]([^'’"”]{2,60})['’"”]/)?.[1]?.trim();
    const before = !quoted ? q.match(/(?:과제|프로젝트)\s+(.{2,30}?)\s*단계/)?.[1]?.trim() : '';
    const title = quoted || before;
    const isoRange = q.match(/(\d{4}-\d{2}-\d{2})\s*[~–-]\s*(\d{4}-\d{2}-\d{2})/);
    const mRange = !isoRange ? q.match(/(\d{1,2})\s*월\s*[~–-]\s*(\d{1,2})\s*월/) : null;
    const durM = !isoRange && !mRange ? q.match(/(\d{1,2})\s*(개월|달)/) : null;
    let start = todayIso, end = addMonths(todayIso, 2);
    if (isoRange) { start = isoRange[1]; end = isoRange[2]; }
    else if (mRange) ({ start, end } = monthBounds(todayIso, Number(mRange[1]), Number(mRange[2])));
    else if (durM) end = addMonths(todayIso, Math.min(12, Math.max(1, Number(durM[1]))));
    if (title && proj) return { intent: 'phase', op: 'add', projectId: proj.id, title, start, end, ownerId: who?.id || '' };
  }

  // ② 기간 연장 / 재설정: "CD4 T세포 재현 검증 단계 2주 연장해 줘" / "1개월 미뤄 줘" / "11월 30일까지로 바꿔 줘"
  if (matched && /(연장|미뤄|미루|늘려|재설정|다시\s*설정|바꿔|변경)/.test(q)) {
    const wks = q.match(/(\d{1,2})\s*주/);
    const mos = q.match(/(\d{1,2})\s*(개월|달)/);
    const days = q.match(/(\d{1,3})\s*일/);
    const iso = q.match(/(\d{4}-\d{2}-\d{2})/);
    const md = !iso ? q.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/) : null;
    if (wks) return { intent: 'phase', op: 'update', id: matched.id, extendDays: Number(wks[1]) * 7 };
    if (mos) return { intent: 'phase', op: 'update', id: matched.id, extendMonths: Number(mos[1]) };
    if (days && !md) return { intent: 'phase', op: 'update', id: matched.id, extendDays: Number(days[1]) };
    if (iso) return { intent: 'phase', op: 'update', id: matched.id, end: iso[1] };
    if (md) {
      const y = Number(todayIso.slice(0, 4)) + (Number(md[1]) < Number(todayIso.slice(5, 7)) - 6 ? 1 : 0);
      return { intent: 'phase', op: 'update', id: matched.id, end: `${y}-${String(Number(md[1])).padStart(2, '0')}-${String(Number(md[2])).padStart(2, '0')}` };
    }
    if (who && /(담당|책임)/.test(q)) return { intent: 'phase', op: 'update', id: matched.id, ownerId: who.id };
  }

  // ③ 완료 처리: "세포 검증 단계 완료 처리해 줘" / "귀 두께 단계 끝났어"
  if (matched && /(완료|끝났|끝냈|마쳤|마침)/.test(q) && !/(안\s*끝|못\s*끝|\?|까|나요)/.test(q)) {
    return { intent: 'phase', op: 'update', id: matched.id, status: '완료' };
  }

  // ④ 조회: "마감 다가오는 단계 알려 줘" / "프로젝트 단계 보여 줘" / "TSLP 과제 단계 알려 줘"
  if (/(알려|보여|목록|현황|뭐|어떻|있어|있나|확인|마감|임박)/.test(q)) {
    const dueOnly = /(마감|임박|다가오|끝나가|지난|밀린)/.test(q);
    return { intent: 'phase', op: 'list', projectId: proj?.id || null, dueOnly };
  }
  return null;
}

export function phaseTurn(w, sc, actor, routed, todayIso) {
  const list = phasesView(w, sc);
  if (routed.op === 'list') {
    const base = routed.projectId ? list.filter(p => p.projectId === routed.projectId) : list;
    const rows = routed.dueOnly ? duePhases(base, todayIso) : base;
    if (!rows.length) {
      return { text: routed.dueOnly ? '일주일 안에 마감되거나 기한이 지난 프로젝트 단계는 없어요.' : '등록된 프로젝트 단계가 아직 없어요. 일정 탭의 [프로젝트 단계]에서 바로 추가할 수 있어요.' };
    }
    const lines = rows.slice(0, 8).map(p => {
      const left = phaseDaysLeft(p.end, todayIso);
      const dueTxt = p.status === '완료' ? '완료' : left !== null && left < 0 ? `${Math.abs(left)}일 지남` : left === 0 ? '오늘 마감' : left !== null && left <= 7 ? `${left}일 남음` : p.status;
      return `• [${p.projectCode || '과제'}] ${p.title} (${p.start} ~ ${p.end}, ${spanLabel(p.start, p.end)}${p.ownerName ? ' · 담당 ' + p.ownerName : ''}) — ${dueTxt}`;
    });
    const head = routed.dueOnly
      ? `마감이 다가오거나 지난 단계가 ${rows.length}건 있어요. 일정 탭에서 바로 완료하거나 기간을 연장할 수 있어요.`
      : `현재 프로젝트 단계는 ${rows.length}건이에요.`;
    return { text: head + '\n' + lines.join('\n'), suggestions: ['다가오는 마감 알려 줘'] };
  }
  if (!canEdit(sc)) {
    return { text: '연구 과제 영역을 바꿀 권한이 없어 프로젝트 단계를 수정하지 못했어요. 일정 탭에서 열람만 가능해요.' };
  }
  if (routed.op === 'add') {
    const id = phaseAction(w, sc, actor, 'phase.add', routed);
    const created = phasesView(w, sc).find(x => x.id === id);
    return { text: `[${created.projectCode}] '${created.title}' 단계를 등록했어요.\n• 기간: ${created.start} ~ ${created.end} (${spanLabel(created.start, created.end)})\n• 담당: ${created.ownerName || '미지정'} · 상태: ${created.status}\n일정 탭의 달력과 [프로젝트 단계]에서 바로 확인할 수 있어요.` };
  }
  if (routed.op === 'update') {
    const before = list.find(x => x.id === routed.id);
    phaseAction(w, sc, actor, 'phase.update', routed);
    const after = phasesView(w, sc).find(x => x.id === routed.id);
    if (routed.status === '완료') return { text: `[${after.projectCode}] '${after.title}' 단계를 완료로 바꿨어요.` };
    if (routed.ownerId) return { text: `[${after.projectCode}] '${after.title}' 단계 담당자를 ${nim(after.ownerName)}으로 바꿨어요.` };
    return { text: `[${after.projectCode}] '${after.title}' 단계 기간을 ${before.end}에서 ${after.end}까지로 다시 설정했어요(${after.start} ~ ${after.end}).` };
  }
  return { text: '일정 탭의 [프로젝트 단계]에서 기간과 담당자를 바로 설정할 수 있어요.' };
}
