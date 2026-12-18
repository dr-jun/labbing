// 표 읽기입니다(0.13.0). 던진 글이 표인지, 어떤 표인지(구성원 명부 · 시약 재고 · 장비 목록 · 과제 목록) 판단하고 열을 속성에 맞춥니다.
// 서버(가져오기)와 화면(열 대응을 고칠 때)이 함께 씁니다. 여기서는 읽기만 하고, 넣는 일은 server/import.mjs가 합니다.

// 표의 종류입니다. fields는 [속성, 화면 이름, 머리글에서 찾는 말]이고, 앞에 있는 것부터 맞춥니다.
export const TABLES = {
  stock: { label: '시약 재고', unit: '건', fields: [
    ['lot', 'Lot 번호', ['lot번호', 'lotno', 'lot', '로트번호', '로트', '배치번호', 'batch']],
    ['minimum', '최소 보유량', ['최소보유량', '최소보유', '안전재고', '최소수량', '최소', 'minimum', 'min']],
    ['quantity', '남은 수량', ['남은수량', '현재수량', '재고수량', '잔량', '수량', '재고', 'quantity', 'qty', 'stock']],
    ['unit', '단위', ['단위', 'unit']],
    ['expiry', '유효기간', ['유효기간', '유통기한', '사용기한', '만료일', '만료', 'expiry', 'expiration', 'exp']],
    ['name', '시약 이름', ['시약명', '시약이름', '시약', '품명', '품목', '제품명', '물품명', 'reagent', 'item', 'product', 'name', '이름']]
  ], need: ['name'], own: ['lot', 'quantity', 'expiry', 'minimum'] },
  people: { label: '구성원 명부', unit: '명', fields: [
    ['since', '합류', ['합류', '입학', '입사', '시작일', '시작', 'since', 'joined', 'start']],
    ['role', '역할', ['역할', '직위', '직급', '직군', '과정', '신분', '구분', 'role', 'position', 'title']],
    ['name', '이름', ['이름', '성명', 'name']]
  ], need: ['name'], own: ['role', 'since'] },
  equipment: { label: '장비 목록', unit: '대', fields: [
    ['calibration_due', '교정 만료일', ['교정만료일', '교정만료', '검교정', '교정', 'calibration']],
    ['location', '위치', ['위치', '장소', '설치장소', '호실', '방', 'location', 'room']],
    ['manager', '담당', ['담당자', '담당', '관리자', 'manager', 'owner']],
    ['name', '장비 이름', ['장비명', '장비이름', '장비', '기기명', '기기', '모델', 'equipment', 'instrument', 'name', '이름']]
  ], need: ['name'], own: ['calibration_due', 'location', 'manager'] },
  project: { label: '과제 목록', unit: '건', fields: [
    ['code', '과제 번호', ['과제번호', '과제코드', '번호', 'code', 'id', 'no']],
    ['funder', '지원', ['지원기관', '지원', '재원', '발주처', '전문기관', 'funder', 'agency']],
    ['period', '기간', ['연구기간', '기간', 'period']],
    ['lead', '책임자', ['연구책임자', '책임자', 'pi', 'lead']],
    ['name', '과제 이름', ['과제명', '과제이름', '과제', '연구제목', '제목', 'title', 'project', 'name', '이름']]
  ], need: ['name'], own: ['funder', 'period', 'lead', 'code'] }
};
const norm = s => String(s || '').toLowerCase().replace(/[\s_\-·./()[\]{}:：#]/g, '');

// 글을 표로 읽습니다. 탭 · 쉼표 · 세미콜론 · 세로줄(|)로 나눈 표를 받고, 줄마다 원문 위치를 남겨 근거로 씁니다.
export function parseTable(text) {
  const raw = String(text || '').replace(/^﻿/, ''), lines = [];
  let pos = 0;
  for (const line of raw.split('\n')) { const t = line.replace(/\r$/, ''); if (t.trim()) lines.push({ text: t, start: pos, end: pos + t.length }); pos += line.length + 1; }
  if (lines.length < 2) return null;
  const head = lines.slice(0, 6), count = (s, d) => s.split(d).length - 1;
  const delim = ['\t', ',', ';', '|'].map(d => ({ d, n: Math.min(...head.map(l => count(l.text, d))) })).sort((a, b) => b.n - a.n)[0];
  if (delim.n < 1) return null;
  const split = s => {
    if (delim.d === '|') return s.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(c => c.trim());
    if (delim.d !== ',') return s.split(delim.d).map(c => c.trim());
    const out = []; let cur = '', quoted = false;
    for (let i = 0; i < s.length; i++) { const c = s[i]; if (quoted) { if (c === '"' && s[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') quoted = false; else cur += c; } else if (c === '"') quoted = true; else if (c === ',') { out.push(cur.trim()); cur = ''; } else cur += c; }
    out.push(cur.trim()); return out;
  };
  const rows = lines.map(l => ({ ...l, cells: split(l.text) })).filter(r => !r.cells.every(c => /^:?-{2,}:?$/.test(c) || !c));
  const headers = rows[0].cells, body = rows.slice(1).filter(r => r.cells.some(Boolean));
  if (headers.length < 2 || !body.length || headers.some(h => h.length > 40)) return null;
  // 열 수가 머리글과 맞는 줄이 대부분이어야 표로 봅니다(글에 쉼표가 섞여 있는 경우를 걸러 냅니다).
  if (body.filter(r => r.cells.length === headers.length).length < body.length * 0.8) return null;
  return { headers, rows: body };
}

// 머리글을 보고 열을 속성에 맞춥니다. 돌려주는 값은 { 속성: 열 번호 }입니다.
export function mapColumns(kind, headers) {
  const used = new Set(), map = {};
  for (const [key, , words] of TABLES[kind].fields) {
    let best = -1, len = 0;
    headers.forEach((h, i) => { if (used.has(i)) return; const n = norm(h); for (const w of words) if (n.includes(w) && w.length > len) { best = i; len = w.length; } });
    if (best >= 0) { map[key] = best; used.add(best); }
  }
  return map;
}
// 어떤 표인지 판단합니다. 그 종류에만 있는 열(Lot · 교정 · 지원기관 등)이 많이 맞는 쪽을 고르고, 가리지 못하면 null입니다.
export function detectTable(headers) {
  const scored = Object.keys(TABLES).map(kind => {
    const map = mapColumns(kind, headers), t = TABLES[kind];
    const own = t.own.filter(k => k in map).length, ok = t.need.every(k => k in map);
    return { kind, map, score: ok ? own * 2 + Object.keys(map).length : 0, own };
  }).sort((a, b) => b.score - a.score);
  if (!scored[0].score || !scored[0].own || scored[0].score === scored[1].score) return { kind: null, map: {} };
  return { kind: scored[0].kind, map: scored[0].map };
}

// 날짜를 YYYY-MM-DD로 맞춥니다. 2026.11.30 · 2026/11/30 · 26-11-30 · 엑셀 날짜 번호(45000 안팎)를 읽습니다. 못 읽으면 null입니다.
export function toDate(v) {
  const s = String(v || '').trim();
  if (!s) return '';
  let m = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?$/) || s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (!m) { const y = s.match(/^(\d{2})[-./](\d{1,2})[-./](\d{1,2})$/); if (y) m = [0, '20' + y[1], y[2], y[3]]; }
  if (!m && /^\d{5}(\.\d+)?$/.test(s) && +s > 30000 && +s < 70000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(+s) * 86400000); m = [0, d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]; }
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}
// 수량 칸을 숫자와 단위로 나눕니다("3 vial" · "25mL" · "3개"). 못 읽으면 null입니다.
export function toQuantity(v) {
  const s = String(v || '').trim();
  if (!s) return { n: '', unit: '' };
  const m = s.replace(/,/g, '').match(/^(-?\d+(?:\.\d+)?)\s*([A-Za-z가-힣µ]*)$/);
  return m && +m[1] >= 0 ? { n: String(+m[1]), unit: m[2] } : null;
}
