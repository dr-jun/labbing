// 연결 그래프의 자리 잡기입니다(0.15.0). 방향은 언제나 왼쪽에서 오른쪽입니다.
// 가운데 객체로 들어오는 묶음(다른 것 → 이 객체)은 왼쪽 열에, 나가는 묶음(이 객체 → 다른 것)은 오른쪽 열에 놓습니다.
// 가지를 펼쳤을 때도 같습니다. 묶음의 열은 '앞 묶음의 열 ± 1'이고, 앞 묶음에서 나가는 관계면 오른쪽, 들어오는 관계면 왼쪽입니다.
// 그래서 모든 선은 왼쪽 열에서 바로 오른쪽 열로 가고, 화살표는 전부 오른쪽을 향합니다.
// 왼쪽 가지에서 나가는 것(예: 실행 → 수행한 사람)은 바깥이 아니라 안쪽 열에 놓이며, 그 자리에 이미 놓인 것이 있으면 가장 가까운 빈자리로 비켜 놓습니다.
// 화면(src/Maps.tsx)이 그리고, 시험(tests/flow.test.mjs)이 방향과 겹침을 확인합니다.

// BW · RW: 묶음과 가운데 객체의 폭, RH: 가운데 객체의 높이, GX: 열 사이, GY: 줄 사이, CLOSED · SLIM: 닫힌 줄의 높이(보통 · 촘촘),
// CROWD: 한 열에 한 번에 놓는 묶음이 이보다 많으면 촘촘한 줄로 바꿉니다(사람은 들어오는 묶음이 열일곱 가지까지 있습니다).
export const FLOW = { BW: 196, RW: 188, RH: 124, GX: 48, GY: 6, ROW: 26, CLOSED: 44, SLIM: 30, SLIM_GY: 4, HEAD: 30, MAXD: 5, OPEN_PER: 8, ALL_ROWS: 12, CROWD: 10, GAP: 12 };

// 꺾은선: (x1, y1)에서 가로로 나가 기둥(mx)에서 세로로 꺾고 (x2, y2)로 들어갑니다. 모서리는 둥글립니다. 언제나 왼쪽에서 오른쪽으로 갑니다.
export function elbow(x1, y1, mx, x2, y2) {
  const dy = y2 - y1;
  if (Math.abs(dy) < 1) return `M${x1},${y1} H${x2}`;
  const r = Math.min(8, Math.abs(dy) / 2, mx - x1, x2 - mx), sy = dy > 0 ? 1 : -1;
  return `M${x1},${y1} H${mx - r} Q${mx},${y1} ${mx},${y1 + sy * r} V${y2 - sy * r} Q${mx},${y2} ${mx + r},${y2} H${x2}`;
}
// 오른쪽을 향한 화살표 머리(끝점이 tx)
export const arrow = (tx, ty) => `M${tx},${ty} l-7,-4 v8z`;

// secs: shared/dossier.mjs의 sections. open · full: 펼친 묶음과 '모두 보기'를 누른 묶음의 번호.
// rootH: 가운데 객체 상자의 실제 높이(이름이 길면 두세 줄로 늘어납니다). 주지 않으면 FLOW.RH를 씁니다.
export function flowLayout(secs, open = new Set(), full = new Set(), rootH = 0) {
  const F = { ...FLOW, RH: Math.max(FLOW.RH, rootH || 0) }, pitch = F.BW + F.GX;
  const boxes = secs.map((s, i) => ({ i, s, col: null, dir: s.rel.out ? 1 : -1, x: 0, y: 0, h: 0, kids: [], cut: 0, open: false, rows: 0, slim: false }));
  // 열: 앞 묶음의 열에서 관계의 방향으로 한 칸
  const colOf = b => b.col ?? (b.col = (b.s.parent < 0 ? 0 : colOf(boxes[b.s.parent])) + b.dir);
  boxes.forEach(colOf);
  // 다섯 단까지만 펼칩니다. 그보다 깊은 연결은 가장 가까운 묶음에 '더 이어짐'으로 적어 둡니다.
  for (const b of boxes) {
    if (b.s.parent < 0) continue;
    if (b.s.depth > F.MAXD) { let p = b.s.parent; while (p >= 0 && boxes[p].s.depth > F.MAXD) p = boxes[p].s.parent; if (p >= 0) boxes[p].cut++; continue; }
    boxes[b.s.parent].kids.push(b.i);
  }
  const roots = boxes.filter(b => b.s.parent < 0);
  const size = (b, group) => {
    b.open = open.has(b.i);
    b.slim = !b.open && group.length > F.CROWD;
    b.rows = b.open ? Math.min(b.s.ids.length, full.has(b.i) ? F.ALL_ROWS : F.OPEN_PER) : 0;
    b.h = b.open ? F.HEAD + F.ROW * b.rows + (b.s.total > b.rows ? 22 : 0) + (b.cut ? 18 : 0) + 6 : b.slim ? F.SLIM : F.CLOSED;
  };
  const cy = b => b.y + (b.open ? F.HEAD / 2 + 2 : b.h / 2);
  // 열마다 이미 놓인 자리. 가운데 객체는 0열의 한가운데(y = 0이 중심)를 차지합니다.
  const taken = new Map([[0, [[-F.RH / 2, F.RH / 2]]]]);
  const free = (col, top, bottom) => !(taken.get(col) || []).some(([a, z]) => top < z + F.GAP && bottom > a - F.GAP);
  const shown = [], queue = [];
  // 한 묶음 무리(같은 앞 묶음에서 같은 방향으로 가는 것들)를 한 열에 위아래로 놓습니다. 앞 묶음의 높이에 맞추되, 겹치면 가장 가까운 빈자리로 갑니다.
  const put = (group, col, center) => {
    if (!group.length) return;
    group.forEach(b => size(b, group));
    const gap = group.length > F.CROWD ? F.SLIM_GY : F.GY, H = group.reduce((n, b) => n + b.h, 0) + gap * (group.length - 1);
    let best = null;
    const tryAt = c => { if (free(col, c - H / 2, c + H / 2) && (best === null || Math.abs(c - center) < Math.abs(best - center) - 0.5)) best = c; };
    tryAt(center);
    for (const [a, z] of taken.get(col) || []) { tryAt(z + F.GAP + H / 2); tryAt(a - F.GAP - H / 2); }
    let y = best - H / 2;
    if (!taken.has(col)) taken.set(col, []);
    taken.get(col).push([y, y + H]);
    for (const b of group) { b.y = y; y += b.h + gap; shown.push(b); if (b.open) queue.push(b); }
  };
  put(roots.filter(b => b.dir === -1), -1, 0);
  put(roots.filter(b => b.dir === 1), 1, 0);
  while (queue.length) {
    const b = queue.shift(), kids = b.kids.map(k => boxes[k]);
    put(kids.filter(k => k.dir === -1), b.col - 1, cy(b));
    put(kids.filter(k => k.dir === 1), b.col + 1, cy(b));
  }
  // 맨 위를 0으로, 맨 왼쪽 열을 0으로 옮깁니다.
  const top = Math.min(-F.RH / 2, ...shown.map(b => b.y)), bottom = Math.max(F.RH / 2, ...shown.map(b => b.y + b.h));
  const minCol = Math.min(0, ...shown.map(b => b.col)), maxCol = Math.max(0, ...shown.map(b => b.col));
  for (const b of shown) { b.y -= top; b.x = (b.col - minCol) * pitch; }
  const root = { root: true, col: 0, x: -minCol * pitch + (F.BW - F.RW) / 2, y: -top, w: F.RW };
  // 선: 앞 묶음에서 나가는 관계면 앞 묶음 → 이 묶음, 들어오는 관계면 이 묶음 → 앞 묶음. 어느 쪽이든 왼쪽 열에서 오른쪽 열로 갑니다.
  const end = b => b.root ? { x0: b.x, x1: b.x + b.w, y: b.y } : { x0: b.x, x1: b.x + F.BW, y: cy(b) };
  const links = shown.map(b => { const p = b.s.parent < 0 ? root : boxes[b.s.parent]; return b.dir === 1 ? { from: p, to: b, box: b } : { from: b, to: p, box: b }; });
  // 열 사이마다 기둥 자리를 나눕니다. 한 곳으로 모이는 선(둘 이상)은 기둥 하나를 같이 쓰고, 나머지는 나가는 쪽마다 기둥 하나를 씁니다.
  const gutters = new Map();
  for (const l of links) { const k = l.from.col; if (!gutters.has(k)) gutters.set(k, []); gutters.get(k).push(l); }
  const key = b => b.root ? 'root' : b.i;
  for (const [col, list] of gutters) {
    const into = new Map();
    for (const l of list) into.set(key(l.to), (into.get(key(l.to)) || 0) + 1);
    const lanes = new Map();
    for (const l of list) { l.fanIn = into.get(key(l.to)) > 1; const k = l.fanIn ? 't' + key(l.to) : 's' + key(l.from); if (!lanes.has(k)) lanes.set(k, { fanIn: l.fanIn, y: end(l.fanIn ? l.to : l.from).y }); l.lane = k; }
    // 나가는 기둥은 왼쪽에, 모이는 기둥은 오른쪽에 둡니다.
    const order = [...lanes].sort((a, b) => (a[1].fanIn - b[1].fanIn) || a[1].y - b[1].y).map(([k]) => k), left = (col - minCol) * pitch + F.BW;
    for (const l of list) {
      const a = end(l.from), z = end(l.to), mx = left + F.GX * (order.indexOf(l.lane) + 1) / (order.length + 1);
      l.d = elbow(a.x1, a.y, mx, z.x0, z.y);
      // 화살표는 모두 오른쪽을 향합니다. 받는 쪽 끝에 하나, 한곳으로 모이는 선에는 가지마다 기둥 앞에 하나 더 둡니다(한 점에 겹치지 않게).
      l.heads = [arrow(z.x0 - 1, z.y), ...(l.fanIn && Math.abs(a.y - z.y) >= 1 ? [arrow(mx - 4, a.y)] : [])];
    }
  }
  return { boxes, shown, links, root, W: (maxCol - minCol) * pitch + F.BW, H: bottom - top, left: roots.filter(b => b.dir === -1).length, right: roots.filter(b => b.dir === 1).length };
}
