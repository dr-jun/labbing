// 시약을 누가 · 언제 · 어느 과제에서 썼는지 실행 기록에서 셉니다(0.24.0 뒤 고침 11).
// - 쓴 횟수는 '그 시약의 Lot을 쓴 실행 수'입니다. 쓴 양(mL · 장)은 기록에 없으므로 세지 않습니다.
// - 유효기간 알림: 재고가 남은 Lot의 유효기간이 SOON_DAYS일 안이면 미리 알리고, 마지막으로 쓴 사람을 함께 보여 줍니다.
export const SOON_DAYS = 7;
const DAY = 86400000, iso = v => String(v || '').slice(0, 10);
export const daysLeft = (date, today) => /^\d{4}-\d{2}-\d{2}/.test(String(date)) ? Math.round((Date.parse(iso(date) + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / DAY) : null;
export const isSoon = (lot, today) => { const d = daysLeft(lot.attrs?.expiry, today); return d !== null && d >= 0 && d <= SOON_DAYS && Number(lot.attrs?.quantity ?? 1) > 0 && !lot.flags?.usage; };

// 이 Lot을 쓴 실행들(새것부터). g는 graph.mjs의 view()입니다. 아직 하지 않은 계획은 ahead로 따로 둡니다.
export function usesOf(g, lotId, today) {
  const runs = g.inn(lotId).filter(e => e.type === 'uses').map(e => g.byId.get(e.from)).filter(r => r?.type === 'run');
  const who = r => g.byId.get(g.out(r.id).find(e => e.type === 'performed_by')?.to);
  const row = r => ({ run: { id: r.id, name: r.name }, date: iso(r.attrs?.date), person: who(r) ? { id: who(r).id, name: who(r).name } : null });
  const ahead = runs.filter(r => r.attrs?.status === '계획' || iso(r.attrs?.date) > today).map(row).sort((a, b) => a.date.localeCompare(b.date));
  return { done: runs.filter(r => r.attrs?.status !== '계획' && iso(r.attrs?.date) <= today).map(row).sort((a, b) => b.date.localeCompare(a.date) || b.run.name.localeCompare(a.run.name)), ahead };
}
// 유효기간이 가까운 Lot의 한 줄: "마지막으로 쓴 사람 강태윤(11/5, R-1358)"
const md = d => Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10));
export const lastLine = u => u.done[0] ? '마지막으로 쓴 사람은 ' + (u.done[0].person?.name || '기록 없음') + '(' + md(u.done[0].date) + ', ' + u.done[0].run.name + ')' : '쓴 기록이 없어요';

// 월별 · 과제별 시약 사용 정리. months는 거꾸로 셀 달 수입니다(0이면 전체).
export function usageReport(g, today, { months = 6, project = null } = {}) {
  const reagentOf = new Map(), lots = g.nodes.filter(n => n.type === 'lot');
  for (const l of lots) reagentOf.set(l.id, g.byId.get(g.out(l.id).find(e => e.type === 'lot_of')?.to));
  const projectOf = r => g.byId.get(g.inn(r.id).find(e => e.type === 'contains')?.from);
  const monthKeys = []; { let [y, m] = today.split('-').map(Number); const first = months || 24; for (let i = 0; i < first; i++) { monthKeys.unshift(y + '-' + String(m).padStart(2, '0')); if (--m === 0) { m = 12; y--; } } }
  const rows = new Map(), projects = new Map(), from = monthKeys[0] + '-01';
  for (const r of g.nodes) if (r.type === 'reagent') rows.set(r.id, { id: r.id, name: r.name, cls: r.attrs?.class || '', total: 0, months: {}, projects: {}, last: null, stock: 0, unit: '', lots: 0, soon: null });
  for (const l of lots) { const row = rows.get(reagentOf.get(l.id)?.id), q = Number(l.attrs?.quantity); if (!row) continue; row.unit ||= l.attrs?.unit || ''; if (q > 0 && !l.flags?.usage) { row.stock += q; row.lots++; row.unit = l.attrs?.unit || row.unit; const d = daysLeft(l.attrs?.expiry, today); if (d !== null && (row.soon === null || d < row.soon)) row.soon = d; } }
  let runs = 0;
  for (const r of g.nodes) {
    if (r.type !== 'run' || r.attrs?.status === '계획' || iso(r.attrs?.date) > today) continue;
    const used = [...new Set(g.out(r.id).filter(e => e.type === 'uses' && reagentOf.has(e.to)).map(e => reagentOf.get(e.to)?.id).filter(Boolean))];
    if (!used.length) continue;
    const p = projectOf(r), date = iso(r.attrs?.date), who = g.byId.get(g.out(r.id).find(e => e.type === 'performed_by')?.to);
    // 마지막으로 쓴 때는 기간과 상관없이 봅니다.
    for (const id of used) { const row = rows.get(id); if (row && (!project || p?.id === project) && (!row.last || date > row.last.date)) row.last = { date, person: who ? { id: who.id, name: who.name } : null, run: { id: r.id, name: r.name } }; }
    if (date < from || (project && p?.id !== project)) continue;
    runs++;
    const k = date.slice(0, 7), pid = p?.id || '';
    const pr = projects.get(pid) || projects.set(pid, { id: pid, name: p?.name || '과제 없음', total: 0, months: {}, reagents: {}, detail: {} }).get(pid);
    for (const id of used) { const row = rows.get(id); if (!row) continue; row.total++; row.months[k] = (row.months[k] || 0) + 1; row.projects[pid] = (row.projects[pid] || 0) + 1; pr.total++; pr.months[k] = (pr.months[k] || 0) + 1; pr.reagents[id] = (pr.reagents[id] || 0) + 1; (pr.detail[id] ||= {})[k] = (pr.detail[id][k] || 0) + 1; }
  }
  const all = [...rows.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const since = x => x.last ? daysLeft(today, x.last.date) : null;
  // 잘 안 쓰는 시약: 재고가 남아 있는데 기간 안에 두 번 이하로 썼거나 석 달 넘게 쓰지 않은 것입니다.
  const rare = all.filter(x => x.lots > 0 && (x.total <= 2 || (since(x) ?? 999) > 90)).sort((a, b) => a.total - b.total || String(a.last?.date || '').localeCompare(String(b.last?.date || ''))).map(x => x.id);
  return { today, months: monthKeys, from, runs, reagents: all.length, used: all.filter(x => x.total > 0).length, rows: all, often: all.filter(x => x.total > 0).slice(0, 10).map(x => x.id), rare, projects: [...projects.values()].sort((a, b) => b.total - a.total), project: project ? g.byId.get(project)?.name || '' : '' };
}
// 표 파일(CSV)과 글(마크다운)
const cell = v => /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
export function usageCsv(r) {
  const head = ['시약', '분류', '과제', ...r.months, '합계', '마지막 사용일', '마지막 사용자', '마지막 실행', '남은 재고', '단위'], lines = [head];
  for (const x of r.rows) lines.push([x.name, x.cls, '전체', ...r.months.map(m => x.months[m] || 0), x.total, x.last?.date || '', x.last?.person?.name || '', x.last?.run.name || '', x.stock, x.unit]);
  for (const p of r.projects) for (const [id, n] of Object.entries(p.reagents).sort((a, b) => b[1] - a[1])) { const x = r.rows.find(y => y.id === id); lines.push([x.name, x.cls, p.name, ...r.months.map(m => p.detail[id]?.[m] || 0), n, '', '', '', '', '']); }
  return '﻿' + lines.map(l => l.map(cell).join(',')).join('\r\n');
}
export const monthLabel = k => Number(k.slice(5)) + '월';
