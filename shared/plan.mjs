// 실험 준비입니다. 다음 실행에 쓸 프로토콜 버전·시약 로트·장비·담당자를 온톨로지에서 고르고, 확인할 점을 찾습니다.
// AI는 쓰지 않습니다. 같은 그래프면 언제나 같은 계획이 나오고, 모든 항목이 근거 객체를 가리킵니다.
import { view } from './graph.mjs';
import { josa } from './text.mjs';
import { findLots } from './capture.mjs';

const day = s => { const t = Date.parse(String(s || '').slice(0, 10)); return Number.isNaN(t) ? null : t; };
const num = s => { const n = Number(String(s ?? '').replace(/[^0-9.]/g, '')); return s == null || s === '' || Number.isNaN(n) ? null : n; };
const ver = v => num(v?.attrs?.version) ?? num(v?.name.match(/v(\d+)/i)?.[1]) ?? 0;

export function nextRunName(o) {
  // 아직 구조화하지 않은 자료에 나온 번호도 피합니다(R-016 노트가 있으면 R-017부터).
  const names = [...o.entities.filter(e => e.type === 'run' && e.status !== 'rejected').map(e => e.name), ...o.documents.map(d => d.title + '\n' + d.text)];
  const nums = names.flatMap(t => [...t.matchAll(/\bR-(\d+)\b/g)].map(m => Number(m[1]))).filter(Boolean);
  const n = (nums.length ? Math.max(...nums) : 0) + 1;
  return 'R-' + String(n).padStart(3, '0');
}

// 장비 확인: 고장 · 교정 기한 · 그날 예약
function checkEquipment(g, equipment, when, add) {
  if (equipment.flags?.state) add('block', equipment.name + '이(가) ' + equipment.flags.state + ' 상태입니다. 고친 뒤 측정해 주세요.', [equipment.id]);
  const due = day(equipment.attrs?.calibration_due);
  if (due !== null && due < day(when)) add('block', equipment.name + ' 교정 기한(' + equipment.attrs.calibration_due + ')이 지났습니다. 교정 후 측정해 주세요' + (equipment.flags?.calibration ? ' (' + equipment.flags.calibration + ')' : '') + '.', [equipment.id]);
  else add('ok', equipment.name + ' 교정 상태가 유효합니다.', [equipment.id]);
  const booked = g.inn(equipment.id).filter(e => e.type === 'reserves').map(e => g.byId.get(e.from)).filter(r => r && String(r.attrs?.start || '').startsWith(when));
  if (booked.length) add('warn', when + '에 ' + equipment.name + ' 예약 ' + booked.length + '건이 있습니다: ' + booked.map(r => r.attrs.start.slice(11) + '–' + String(r.attrs.end).slice(11)).join(', ') + '. 빈 시간에 예약해 주세요.', booked.map(r => r.id));
}

export function planRun(o, { projectId, personId, date, today } = {}) {
  const g = view(o), get = id => g.byId.get(id), outs = (id, t) => g.out(id).filter(e => e.type === t).map(e => get(e.to)).filter(Boolean);
  const projects = g.nodes.filter(n => n.type === 'project');
  const runsOf = p => outs(p.id, 'contains').filter(r => r.type === 'run' && !r.attrs?.repeat_of).sort((a, b) => (day(a.attrs?.date) ?? 0) - (day(b.attrs?.date) ?? 0));   // 앞 실험을 다시 찍은 것은 다음 실험의 기준으로 삼지 않습니다(고침 9)
  const project = (projectId && get(projectId)?.type === 'project' ? get(projectId) : null) || projects.sort((a, b) => runsOf(b).length - runsOf(a).length)[0];
  if (!project) return null;
  const runs = runsOf(project), last = runs[runs.length - 1];
  const checks = [], add = (level, text, nodes = []) => checks.push({ level, text, nodes });
  const when = date || today;

  // 프로토콜: 이 프로젝트가 쓴 프로토콜의 가장 최신 버전
  // 직전 실행과 같은 실험 유형으로 준비합니다(직전 실행의 첫 프로토콜이 기준).
  const usedVersions = (last ? outs(last.id, 'uses') : runs.flatMap(r => outs(r.id, 'uses'))).filter(x => x.type === 'protocol_version');
  const protocol = usedVersions.map(v => outs(v.id, 'version_of')[0]).find(Boolean);
  const versions = protocol ? g.inn(protocol.id).filter(e => e.type === 'version_of').map(e => get(e.from)).filter(Boolean) : usedVersions;
  const version = [...versions].sort((a, b) => ver(b) - ver(a))[0] || null;
  if (version) {
    add('ok', josa(version.name, '으로/로') + ' 진행합니다' + (version.attrs?.change ? ' (' + version.attrs.change + ')' : '') + '.', [version.id]);
    // 이 프로토콜의 다른 버전을 쓴 최근 실행(60일 이내)만 알립니다. 오래된 버전 차이까지 다 올리지 않습니다.
    const sibs = new Set(versions.map(v => v.id)), recent = runs.filter(r => (day(when) - (day(r.attrs?.date) ?? 0)) / 86400000 <= 60);
    const older = recent.filter(r => outs(r.id, 'uses').some(x => sibs.has(x.id) && x.id !== version.id));
    const same = recent.filter(r => outs(r.id, 'uses').some(x => x.id === version.id));
    if (older.length) add('warn', older.slice(-3).map(r => r.name).join('·') + (older.length > 3 ? ' 등 ' + older.length + '건은' : '은(는)') + ' 이전 버전이라 직접 비교하기 어렵습니다. 비교 기준은 ' + (same.slice(-2).map(r => r.name).join('·') || '이번 실행') + '입니다.', [...older.slice(-3).map(r => r.id), ...same.slice(-2).map(r => r.id)]);
  } else add('block', '이 프로젝트에 연결된 프로토콜 버전이 없습니다. 프로토콜을 먼저 기록해 주세요.', [project.id]);

  // 시약 로트: 이 프로젝트가 쓴 시약마다 쓸 수 있는 로트를 고릅니다.
  const reagents = [...new Map((last ? [last] : runs).flatMap(r => outs(r.id, 'uses').filter(x => x.type === 'lot')).map(l => outs(l.id, 'lot_of')[0]).filter(Boolean).map(r => [r.id, r])).values()];
  let lot = null;
  for (const reagent of reagents) {
    const lots = g.inn(reagent.id).filter(e => e.type === 'lot_of').map(e => get(e.from)).filter(Boolean);
    const state = l => {
      const exp = day(l.attrs?.expiry), q = num(l.attrs?.quantity), min = num(l.attrs?.minimum);
      if (l.flags?.usage || (exp !== null && exp < day(when))) return 'expired';
      if (q !== null && q <= 0) return 'empty';
      if (q !== null && min !== null && q < min) return 'low';
      return 'ok';
    };
    const ranked = lots.map(l => ({ l, s: state(l) })).sort((a, b) => ['ok', 'low', 'empty', 'expired'].indexOf(a.s) - ['ok', 'low', 'empty', 'expired'].indexOf(b.s));
    const pick = ranked[0];
    for (const { l, s } of ranked) if (s === 'expired') add('ok', josa(l.name, '은/는') + ' 유효기간이 지나 제외했습니다.', [l.id]);
    if (!pick || pick.s === 'expired' || pick.s === 'empty') { add('block', reagent.name + '에 쓸 수 있는 로트가 없습니다. 주문이 필요합니다.', [reagent.id]); continue; }
    lot ||= pick.l;
    if (pick.s === 'low') add('warn', josa(pick.l.name, '을/를') + ' 씁니다. 남은 수량 ' + pick.l.attrs.quantity + ' ' + (pick.l.attrs.unit || '') + '로 최소 보유량보다 적습니다' + (pick.l.flags?.reorder ? ' (' + pick.l.flags.reorder + ')' : ' — 보충 요청이 필요합니다') + '.', [pick.l.id]);
    else add('ok', josa(pick.l.name, '을/를') + ' 씁니다.', [pick.l.id]);
  }

  // 장비: 교정 상태와 그날 예약
  const equipment = [...new Map((last ? [last] : runs).flatMap(r => outs(r.id, 'uses').filter(x => ['equipment', 'microscope'].includes(x.type))).map(e => [e.id, e])).values()][0] || null;
  if (equipment) checkEquipment(g, equipment, when, add);

  // 담당자와 시료 기원
  const person = (personId && get(personId)?.type === 'person' ? get(personId) : null) || (last && outs(last.id, 'performed_by')[0]) || null;
  const origin = last ? outs(last.id, 'processes').flatMap(s => outs(s.id, 'derived_from'))[0] : null;
  if (origin) add('ok', '이전 시료는 ' + origin.name + '에서 나왔습니다. 새 시료도 기원을 함께 기록해 주세요.', [origin.id]);

  return {
    runName: nextRunName(o), date: when, project: { id: project.id, name: project.name }, person: person && { id: person.id, name: person.name },
    protocolVersion: version && { id: version.id, name: version.name }, lot: lot && { id: lot.id, name: lot.name }, equipment: equipment && { id: equipment.id, name: equipment.name },
    compareWith: last && { id: last.id, name: last.name }, checks, ready: !checks.some(c => c.level === 'block')
  };
}

// 한 시약의 두 Lot을 같은 시료로 나란히 비교할 실험을 준비해 달라는 말인지 봅니다. 맞으면 그 시약의 번호를 줍니다.
export function asksLotCheck(message, g) {
  if (!/준비|계획|하고 싶|해 보자|해보자/.test(message) || !/비교|나란히|견주/.test(message) || !/lot|로트|새\s*것|항체/i.test(message)) return null;
  const f = findLots(message, g), ids = [...new Set([...f.reagents.map(r => r.id), ...f.lots.map(l => g.out(l.id).find(e => e.type === 'lot_of')?.to)].filter(Boolean))];
  return ids.length === 1 ? ids[0] : null;
}

// 두 Lot 비교(고침 9): 결과가 달라졌는데 다른 것이 시약 Lot 하나일 때, 같은 시료를 둘로 나눠 두 Lot으로 나란히 처리해 봅니다.
// 새 Lot을 처음 쓴 실행의 시료 · 절차 · 장비를 그대로 두어, Lot만 다르게 합니다.
export function planLotCheck(o, { reagentId, date, today } = {}) {
  const g = view(o), get = id => g.byId.get(id), outs = (id, t) => g.out(id).filter(e => e.type === t).map(e => get(e.to)).filter(Boolean);
  const reagent = get(reagentId), when = date || today, short = l => l.name.split(' lot ')[1] || l.name;
  if (reagent?.type !== 'reagent') return null;
  const used = l => g.inn(l.id).filter(e => e.type === 'uses').map(e => get(e.from)).filter(r => r?.type === 'run').sort((a, b) => String(b.attrs?.date || '').localeCompare(String(a.attrs?.date || '')));
  const live = g.inn(reagent.id).filter(e => e.type === 'lot_of').map(e => get(e.from)).filter(l => l && num(l.attrs?.quantity) > 0 && !l.flags?.usage && !(day(l.attrs?.expiry) !== null && day(l.attrs.expiry) < day(when)))
    .map(l => ({ l, runs: used(l) })).filter(x => x.runs.length).sort((a, b) => a.runs.length - b.runs.length);
  if (live.length < 2) return null;
  // 새 Lot: 가장 적게 쓴 것, 옛 Lot: 가장 많이 쓴 것
  const fresh = live[0], old = live.at(-1), ref = fresh.runs[0], uses = outs(ref.id, 'uses');
  const sample = outs(ref.id, 'processes')[0] || null, version = uses.find(x => x.type === 'protocol_version') || null, equipment = uses.find(x => ['equipment', 'microscope'].includes(x.type)) || null;
  const person = outs(ref.id, 'performed_by')[0] || null, project = g.inn(ref.id).filter(e => e.type === 'contains').map(e => get(e.from)).find(x => x?.type === 'project') || null;
  if (!project) return null;
  const checks = [], add = (level, text, nodes = []) => checks.push({ level, text, nodes });
  add('ok', (sample ? '같은 시료 ' + josa(sample.name, '을/를') : '같은 시료를') + ' 둘로 나눠 lot ' + short(old.l) + '과 lot ' + short(fresh.l) + '로 나란히 처리합니다.', [old.l.id, fresh.l.id, ...(sample ? [sample.id] : [])]);
  add('ok', [version?.name, equipment?.name, '분석 코드'].filter(Boolean).join(' · ') + '는 ' + ref.name + ' 그대로 둡니다. 그래야 Lot만 비교됩니다.', [ref.id]);
  for (const { l } of [old, fresh]) {
    const q = num(l.attrs?.quantity), min = num(l.attrs?.minimum);
    // 이미 올린 주문 요청(승인 대기 · 승인)이 있으면 다시 요청하라고 하지 않습니다.
    const asked = (o.actions || []).find(a => a.target === l.id && a.kind === 'reorder' && ['pending', 'approved'].includes(a.status));
    if (min !== null && q < min) add('warn', 'lot ' + short(l) + ' 남은 수량 ' + l.attrs.quantity + ' ' + (l.attrs.unit || '') + '로 최소 보유량(' + l.attrs.minimum + ')보다 적습니다' + (asked ? '. 주문 요청은 ' + (asked.status === 'approved' ? '승인됐어요' : '승인을 기다리고 있어요') : l.flags?.reorder ? ' (' + l.flags.reorder + ')' : '. 비교에 먼저 쓰고 보충을 요청해 주세요') + '.', [l.id]);
  }
  if (equipment) checkEquipment(g, equipment, when, add);
  return {
    title: reagent.name + ' 두 Lot 비교 실험', runName: nextRunName(o), date: when, project: { id: project.id, name: project.name }, person: person && { id: person.id, name: person.name },
    protocolVersion: version && { id: version.id, name: version.name }, lot: { id: old.l.id, name: old.l.name }, lots: [old.l, fresh.l].map(l => ({ id: l.id, name: l.name })), equipment: equipment && { id: equipment.id, name: equipment.name },
    compareWith: { id: ref.id, name: ref.name }, checks, ready: !checks.some(c => c.level === 'block')
  };
}
