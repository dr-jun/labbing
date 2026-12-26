// 프로젝트 단계(구간 · 담당자 · 마감 체크인) 공통 계산입니다(2026-12-22).
// Asana식 멀티월 프로젝트 단계를 온톨로지의 과제(project) · 실험(run) · 담당자(person)와 연결합니다.
const DAY = 86400000;

export const PHASE_STATUS = ['예정', '진행 중', '완료'];
export const PHASE_SOON_DAYS = 7;

export const parseIso = s => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  const d = new Date(ms);
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? ms : null;
};

export const toIso = ms => new Date(ms).toISOString().slice(0, 10);

export const addDays = (iso, days) => {
  const t = parseIso(iso);
  return t === null ? iso : toIso(t + days * DAY);
};

export const addMonths = (iso, months) => {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  const y = +m[1], mo = +m[2] - 1 + months, d = +m[3];
  const lastDay = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return toIso(Date.UTC(y, mo, Math.min(d, lastDay)));
};

export const phaseDaysLeft = (endIso, todayIso) => {
  const e = parseIso(endIso), t = parseIso(todayIso);
  if (e === null || t === null) return null;
  return Math.round((e - t) / DAY);
};

// 마감 임박(7일 이내) 또는 마감 지난 미완료 단계를 가장 급한 순으로 돌려줍니다.
export const duePhases = (phases, todayIso, soonDays = PHASE_SOON_DAYS) => {
  return (phases || [])
    .filter(p => p && p.status !== '완료')
    .map(p => ({ ...p, left: phaseDaysLeft(p.end, todayIso) }))
    .filter(p => p.left !== null && p.left <= soonDays)
    .sort((a, b) => a.left - b.left || String(a.end).localeCompare(String(b.end)));
};

// 구간 길이를 읽기 쉬운 말로 적습니다(예: 약 3개월 · 약 4주 · 10일).
export const spanLabel = (startIso, endIso) => {
  const s = parseIso(startIso), e = parseIso(endIso);
  if (s === null || e === null || e < s) return '';
  const days = Math.round((e - s) / DAY) + 1;
  if (days >= 45) return '약 ' + Math.max(2, Math.round(days / 30)) + '개월';
  if (days >= 25) return '약 1개월';
  if (days >= 14) return '약 ' + Math.round(days / 7) + '주';
  return days + '일';
};

// 단계가 속한 과제의 실제 실험(run) 진행률을 온톨로지에서 셉니다.
export const linkedRunsForPhase = (g, phase) => {
  if (!g || !phase?.projectId) return { total: 0, done: 0, doing: 0, plan: 0, inSpan: 0 };
  const runs = g.out(phase.projectId)
    .filter(r => r.type === 'contains')
    .map(r => g.byId.get(r.to))
    .filter(e => e?.type === 'run');
  const inSpan = runs.filter(r => {
    const d = String(r.attrs?.date || '').slice(0, 10);
    return d && d >= phase.start && d <= phase.end;
  });
  const base = inSpan.length ? inSpan : runs;
  return {
    total: runs.length,
    inSpan: inSpan.length,
    done: base.filter(r => r.attrs?.status === '완료').length,
    doing: base.filter(r => ['실행', '검토'].includes(r.attrs?.status)).length,
    plan: base.filter(r => !r.attrs?.status || r.attrs.status === '계획').length
  };
};
