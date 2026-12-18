// 던진 파일을 글로 읽습니다(0.13.0). 글 파일(txt · md · json)과 표 파일(csv · tsv · xlsx), PDF(0.22.0)를 받습니다.
// 엑셀(xlsx)은 따로 라이브러리를 쓰지 않고 브라우저 기능만으로 시트를 읽어 탭으로 나눈 표로 바꿉니다.
// 0.24.0: 엑셀은 비어 있지 않은 시트를 모두(여섯 개까지) 시트마다 따로 읽고, 한글(hwpx) · 워드(docx) 문서의 글도 읽습니다.
// 한계: 수식은 저장된 계산값으로 읽고, 병합 셀과 암호가 걸린 파일, 옛 한글 형식(hwp)은 지원하지 않습니다.

// kind: 말풍선에 보이는 파일 설명(예: 'PDF · 3쪽'). 없으면 글자 수를 보입니다.
export type Dropped = { title: string; text: string; table: boolean; kind?: string };
const TEXT = ['txt', 'md', 'json', 'csv', 'tsv'], TABLE = ['csv', 'tsv', 'xlsx'], DOCS = ['hwpx', 'docx'];
export const ACCEPT = '.txt,.md,.csv,.tsv,.json,.xlsx,.hwpx,.docx';
const ext = (name: string) => (name.match(/\.([A-Za-z0-9]+)$/)?.[1] || '').toLowerCase();

export async function readDropped(file: File): Promise<Dropped> { return (await readDroppedAll(file))[0]; }
// 파일 하나가 자료 여러 개가 될 수 있습니다(엑셀의 시트마다 하나).
export async function readDroppedAll(file: File): Promise<Dropped[]> {
  const e = ext(file.name), title = file.name.replace(/\.[^.]+$/, '') || file.name;
  if (file.size > 5 * 1024 * 1024 && !(DOCS.includes(e) && file.size <= 20 * 1024 * 1024)) throw new Error(file.name + ': 5MB보다 큰 파일은 아직 읽지 못해요.');
  if (e === 'xlsx') { const sheets = await xlsxTables(file); return sheets.map(t => ({ title: sheets.length > 1 ? title + ' · ' + t.name : title, text: t.tsv, table: true, kind: sheets.length > 1 ? '엑셀 시트 ' + t.name : undefined })); }
  if (e === 'hwpx' || e === 'docx') return [{ title, text: await docText(file, e), table: false, kind: (e === 'hwpx' ? '한글 문서' : '워드 문서') }];
  if (e === 'hwp') throw new Error(file.name + ': 옛 한글 형식(hwp)은 아직 못 읽어요. 한글에서 HWPX나 PDF로 저장해 던져 주세요.');
  if (!TEXT.includes(e)) throw new Error(file.name + ': 아직 글 · 표 · 문서 · PDF 파일만 읽어요(txt · md · csv · tsv · xlsx · json · hwpx · docx · pdf).');
  return [{ title, text: (await file.text()).replace(/^﻿/, ''), table: TABLE.includes(e) }];
}

// ── xlsx: zip 안의 XML 세 가지(공유 문자열 · 서식 · 첫 시트)만 풉니다.
type Entry = { method: number; size: number; offset: number };
function entries(buf: ArrayBuffer) {
  const v = new DataView(buf), out = new Map<string, Entry>();
  let end = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) if (v.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('엑셀 파일을 읽지 못했어요.');
  let p = v.getUint32(end + 16, true);
  const n = v.getUint16(end + 10, true), dec = new TextDecoder();
  for (let k = 0; k < n && v.getUint32(p, true) === 0x02014b50; k++) {
    const nameLen = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), comment = v.getUint16(p + 32, true);
    out.set(dec.decode(new Uint8Array(buf, p + 46, nameLen)), { method: v.getUint16(p + 10, true), size: v.getUint32(p + 20, true), offset: v.getUint32(p + 42, true) });
    p += 46 + nameLen + extra + comment;
  }
  return out;
}
async function inflate(buf: ArrayBuffer, e: Entry) {
  const v = new DataView(buf), start = e.offset + 30 + v.getUint16(e.offset + 26, true) + v.getUint16(e.offset + 28, true), raw = new Uint8Array(buf, start, e.size);
  if (e.method === 0) return new TextDecoder().decode(raw);
  if (e.method !== 8 || typeof DecompressionStream === 'undefined') throw new Error('이 브라우저에서는 엑셀 파일을 읽지 못해요. CSV로 저장해 주세요.');
  return await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
}
const xml = (text: string) => new DOMParser().parseFromString(text, 'application/xml');
const colOf = (ref: string) => [...(ref.match(/^[A-Z]+/)?.[0] || 'A')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
// 엑셀 날짜 번호(1899-12-30부터 센 날수)를 YYYY-MM-DD로 바꿉니다.
const serial = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000).toISOString().slice(0, 10);

export async function xlsxToTsv(file: File) { return (await xlsxTables(file))[0].tsv; }
// 통합 문서에 적힌 순서대로 시트를 읽습니다. 빈 시트(머리글과 한 줄이 안 되는 것)는 건너뜁니다.
export async function xlsxTables(file: File): Promise<{ name: string; tsv: string }[]> {
  const buf = await file.arrayBuffer(), zip = entries(buf);
  const read = async (name: string) => { const e = zip.get(name); return e ? xml(await inflate(buf, e)) : null; };
  const book = await read('xl/workbook.xml'), rels = await read('xl/_rels/workbook.xml.rels'), target = new Map<string, string>();
  for (const r of rels?.getElementsByTagName('Relationship') || []) { const t = (r.getAttribute('Target') || '').replace(/^\/?(xl\/)?/, ''); target.set(r.getAttribute('Id') || '', 'xl/' + t); }
  let sheets = [...(book?.getElementsByTagName('sheet') || [])].map(s => ({ name: s.getAttribute('name') || '시트', path: target.get(s.getAttribute('r:id') || [...s.attributes].find(a => /(^|:)id$/.test(a.name) && a.name !== 'sheetId')?.value || '') || '' })).filter(s => zip.has(s.path));
  if (!sheets.length) sheets = [...zip.keys()].filter(k => /^xl\/worksheets\/[^/]+\.xml$/.test(k)).sort().map((path, i) => ({ name: '시트' + (i + 1), path }));
  if (!sheets.length) throw new Error(file.name + ': 시트를 찾지 못했어요.');
  const shared = [...((await read('xl/sharedStrings.xml'))?.getElementsByTagName('si') || [])].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent || '').join(''));
  // 날짜 서식이 걸린 칸을 가려냅니다(내장 서식 번호 14~22 · 45~47, 또는 y · m · d가 들어간 사용자 서식).
  const styles = await read('xl/styles.xml'), custom = new Map<string, string>();
  for (const f of styles?.getElementsByTagName('numFmt') || []) custom.set(f.getAttribute('numFmtId') || '', f.getAttribute('formatCode') || '');
  const xfs = [...(styles?.getElementsByTagName('cellXfs')[0]?.getElementsByTagName('xf') || [])].map(x => { const id = Number(x.getAttribute('numFmtId')), code = custom.get(String(id)) || ''; return (id >= 14 && id <= 22) || (id >= 45 && id <= 47) || /[ymd]/i.test(code.replace(/"[^"]*"|\[[^\]]*\]/g, '')); });
  const out: { name: string; tsv: string }[] = [];
  for (const sh of sheets) {
    if (out.length >= 6) break;
    const sheet = await read(sh.path); if (!sheet) continue;
    const tsv = sheetTsv(sheet, shared, xfs); if (tsv) out.push({ name: sh.name, tsv });
  }
  if (!out.length) throw new Error(file.name + ': 시트가 모두 비어 있어요.');
  return out;
}
function sheetTsv(sheet: Document, shared: string[], xfs: boolean[]) {
  const lines: string[] = [];
  for (const row of sheet.getElementsByTagName('row')) {
    const cells: string[] = [];
    for (const c of row.getElementsByTagName('c')) {
      const t = c.getAttribute('t'), raw = c.getElementsByTagName('v')[0]?.textContent ?? '', i = colOf(c.getAttribute('r') || '');
      let val = t === 's' ? shared[Number(raw)] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent || '').join('') : t === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE') : raw;
      if ((!t || t === 'n') && raw && xfs[Number(c.getAttribute('s') || -1)] && Number(raw) > 1 && Number(raw) < 100000) val = serial(Number(raw));
      cells[i] = val.replace(/[\t\r\n]+/g, ' ').trim();
    }
    const line = Array.from(cells, x => x ?? '');
    if (line.some(Boolean)) lines.push(line.join('\t'));
  }
  if (lines.length < 2) return '';
  // 줄마다 칸 수를 머리글에 맞춥니다(뒤쪽 빈 칸이 빠진 줄을 채웁니다).
  const width = lines[0].split('\t').length;
  return lines.map(l => { const c = l.split('\t'); while (c.length < width) c.push(''); return c.join('\t'); }).join('\n');
}

// ── 한글(hwpx) · 워드(docx): zip 안의 본문 XML에서 문단마다 글을 꺼냅니다. 표의 칸은 탭으로 잇습니다.
export async function docText(file: File, e: string) {
  const buf = await file.arrayBuffer(), zip = entries(buf);
  const parts = e === 'hwpx' ? [...zip.keys()].filter(k => /^Contents\/section\d+\.xml$/i.test(k)).sort((a, b) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0])) : ['word/document.xml'].filter(k => zip.has(k));
  if (!parts.length) throw new Error(file.name + ': 문서 본문을 찾지 못했어요.');
  const lines: string[] = [];
  for (const k of parts) {
    const doc = xml(await inflate(buf, zip.get(k)!));
    // 표의 줄(tr)은 칸(tc)마다 탭으로 잇고, 표 밖의 문단은 한 줄씩 씁니다.
    const walk = (node: Element) => {
      for (const ch of [...node.children]) {
        const n = ch.localName;
        if (n === 'tr') { lines.push([...ch.children].filter(c => c.localName === 'tc').map(c => textIn(c)).join('\t')); continue; }
        if (n === 'p') { const t = textIn(ch); if (t) lines.push(t); continue; }
        walk(ch);
      }
    };
    walk(doc.documentElement);
  }
  const text = lines.map(l => l.replace(/[ \u00a0]+/g, ' ').trim()).filter(Boolean).join('\n');
  if (!text) throw new Error(file.name + ': 문서에 글이 없어요.');
  return text.length > PDF_MAX ? text.slice(0, PDF_MAX) : text;
}
// 글자(t) · 탭 · 줄바꿈만 모읍니다(한글: hp:t, 워드: w:t · w:tab · w:br).
function textIn(el: Element): string {
  let out = '';
  const go = (n: Element) => { for (const c of [...n.children]) { const k = c.localName; if (k === 't') out += c.textContent || ''; else if (k === 'tab') out += '\t'; else if (k === 'br' || k === 'lineBreak') out += ' '; else if (k === 'p' && out) { out += ' '; go(c); } else go(c); } };
  go(el);
  return out.trim();
}

// ── PDF(0.22.0): 브라우저에서 글만 뽑아 보냅니다(pdf.js, 처음 쓸 때만 불러옵니다). 파일 자체는 서버로 보내지 않습니다.
// 글이 거의 없는 PDF(도면 · 스캔본)는 null을 돌려주고, 부르는 쪽이 도면으로 받습니다. 0.24.0: 논문 비교를 위해 60,000자까지 보내고, 기록으로 읽을 때는 서버가 앞 20,000자만 씁니다.
export const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
export const PDF_MAX = 60000;
const PLAN_NAME = /(도면|평면도|배치도|floor\s*plan|layout|blueprint)/i;
export async function readPdf(file: File): Promise<Dropped | null> {
  if (file.size > 20 * 1024 * 1024) throw new Error(file.name + ': 20MB보다 큰 PDF는 아직 읽지 못해요.');
  if (PLAN_NAME.test(file.name)) return null;
  const { text, pages, cut } = await pdfText(file);
  if (text.replace(/\s/g, '').length < 200) return null;
  return { title: (file.name.replace(/\.pdf$/i, '') || file.name) + (cut ? ' (앞 ' + PDF_MAX.toLocaleString() + '자)' : ''), text, table: false, kind: 'PDF · ' + pages + '쪽' + (cut ? ' · 앞부분' : '') };
}
export async function pdfText(file: File): Promise<{ text: string; pages: number; cut: boolean }> {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  let doc;
  try { doc = await task.promise; }
  catch (x) { throw new Error(file.name + ((x as Error)?.name === 'PasswordException' ? ': 암호가 걸린 PDF는 읽지 못해요.' : ': PDF를 읽지 못했어요.')); }
  const parts: string[] = [];
  let size = 0;
  try {
    for (let i = 1; i <= doc.numPages && size <= PDF_MAX; i++) {
      const tc = await (await doc.getPage(i)).getTextContent(), lines: string[] = [];
      // 같은 줄의 조각은 이어 붙이고, 줄 끝(hasEOL)에서 나눕니다.
      let line = '';
      for (const it of tc.items) { if (!('str' in it)) continue; line += it.str; if (it.hasEOL) { lines.push(line); line = ''; } }
      if (line) lines.push(line);
      const t = lines.map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
      if (t) { parts.push(t); size += t.length; }
    }
  } finally { await task.destroy(); }
  const all = parts.join('\n\n').trim(), cut = all.length > PDF_MAX;
  return { text: cut ? all.slice(0, PDF_MAX) : all, pages: doc.numPages, cut };
}
