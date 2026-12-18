// 인물 아바타 편집기(고침 14): 시작 모습을 고르고 얼굴 · 눈 · 눈썹 · 코 · 입 · 머리 · 안경 · 옷까지 하나씩 바꿉니다.
// 고르는 칸은 모두 '지금 얼굴에 그것만 바꾼 모습'입니다. 저장하면 작은 그림으로 구워 두어, 연구실 · 대화 · 노트 어디서나 같은 얼굴이 나옵니다.
import './face.css';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import * as F from '../../shared/face.mjs';
import { api } from '../api';
import { Crop } from '../bots/LookEditor';
import { Ic } from '../icons';
import type { Workspace } from '../types';
import { bake, hasPart, lum, paint, parts, type FaceLook } from './draw';

type Opt = [id: string, label: string, g?: string];
type Box = [x: number, y: number, w: number];
const look0 = (v: unknown) => F.faceOf(v as object) as unknown as FaceLook;
const same = (a: FaceLook, b: FaceLook) => JSON.stringify(a) === JSON.stringify(b);

// ───────── 고르는 칸의 그림 ─────────
// 한 번에 하나씩 그려 화면이 멈추지 않게 합니다. 화면에서 사라진 칸은 건너뜁니다.
let line: Promise<void> = Promise.resolve();
const queue = (job: () => Promise<void>) => { line = line.then(() => new Promise<void>(ok => requestAnimationFrame(() => { job().catch(() => {}).finally(ok); }))); };
const ALL: Box = [26, 12, 972], HEAD: Box = [250, 96, 552], EYES: Box = [336, 218, 380], NOSE: Box = [396, 318, 260], MOUTH: Box = [386, 360, 280], LOW: Box = [246, 330, 560], EAR: Box = [632, 352, 270], TOP: Box = [60, 560, 904];
function Thumb({ look, box = ALL, n = 160 }: { look: FaceLook; box?: Box; n?: number }) {
  const cv = useRef<HTMLCanvasElement>(null), key = JSON.stringify(look) + box + n;
  useEffect(() => {
    let off = false;
    queue(async () => {
      if (off) return;
      const size = Math.min(512, Math.round(n * 1024 / box[2])), c = await paint(size, look), g = cv.current?.getContext('2d');
      if (off || !g) return;
      const k = size / 1024; g.clearRect(0, 0, n, n); g.imageSmoothingQuality = 'high'; g.drawImage(c, box[0] * k, box[1] * k, box[2] * k, box[2] * k, 0, 0, n, n);
    });
    return () => { off = true; };
  }, [key]);
  return <canvas ref={cv} width={n} height={n} aria-hidden="true" />;
}

// ───────── 조각 ─────────
const Sec = ({ title, tools, children }: { title?: string; tools?: ReactNode; children: ReactNode }) => <section className="fe-sec">{title && <h3>{title}{tools}</h3>}{children}</section>;
function Grid({ label, list, value, make, pick, box, wide }: { label: string; list: Opt[]; value: string; make: (id: string) => FaceLook; pick: (id: string) => void; box?: Box; wide?: boolean }) {
  return <div className={'fe-grid' + (wide ? ' wide' : '')} role="radiogroup" aria-label={label}>{list.map(([id, t]) => <button key={id} type="button" role="radio" aria-checked={value === id} className={value === id ? 'on' : ''} onClick={() => pick(id)} title={t}><Thumb look={make(id)} box={box} /><span>{t}</span></button>)}</div>;
}
function Colors({ label, list, value, pick, none, auto }: { label: string; list: string[]; value: string; pick: (c: string) => void; none?: string; auto?: string }) {
  const custom = !!value && !list.includes(value), first = none || auto;
  return (
    <div className="fe-color"><span className="fe-l">{label}</span>
      <div className="fe-dots" role="radiogroup" aria-label={label}>
        {first && <button type="button" role="radio" aria-checked={!value} className={'is-word' + (value ? '' : ' on')} onClick={() => pick('')}>{first}</button>}
        {list.filter(Boolean).map(c => <button key={c} type="button" role="radio" aria-checked={value === c} aria-label={label + ' ' + c} className={value === c ? 'on' : ''} onClick={() => pick(c)}><i style={{ background: c }} /></button>)}
        <label className={'fe-any' + (custom ? ' on' : '')} title="다른 색 고르기"><i style={custom ? { background: value } : undefined}>{!custom && <Ic name="plus" size={13} />}</i><input type="color" value={value || '#8d94a3'} onChange={e => pick(e.target.value)} aria-label={label + ' 직접 고르기'} /></label>
      </div>
    </div>
  );
}
function Slide({ label, ends, value, set }: { label: string; ends: [string, string]; value: number; set: (n: number) => void }) {
  return <div className="fe-slide"><span className="fe-l">{label}</span><small>{ends[0]}</small><input type="range" min={-10} max={10} step={1} value={value} aria-label={label} style={{ '--at': (value + 10) * 5 + '%' } as React.CSSProperties} onChange={e => set(Number(e.target.value))} onDoubleClick={() => set(0)} /><small>{ends[1]}</small></div>;
}
const Chips = ({ label, list, has, pick }: { label: string; list: Opt[]; has: (id: string) => boolean; pick: (id: string) => void }) => <div className="fe-chips" role="group" aria-label={label}>{list.map(([id, t]) => <button key={id} type="button" aria-pressed={has(id)} onClick={() => pick(id)}>{t}</button>)}</div>;

const TABS: [string, string][] = [['start', '시작'], ['head', '얼굴'], ['eye', '눈'], ['brow', '눈썹'], ['nose', '코'], ['mouth', '입'], ['hair', '머리'], ['glass', '안경'], ['sun', '선글라스'], ['cheek', '볼 · 점'], ['beard', '수염'], ['hat', '모자'], ['ear', '귀걸이'], ['wear', '옷'], ['back', '배경'], ['photo', '사진']];
const sortBy = (g: string) => (a: Opt, b: Opt) => { const r = (o: Opt) => o[2] === g ? 0 : o[2] === 'n' ? 1 : 2; return r(a) - r(b); };

type Got = { look: object | null; made: boolean; may: boolean; base: string | null };
export function FaceEditor({ w, id, setW, toast, close }: { w: Workspace; id: string; setW: (w: Workspace) => void; toast: (t: string) => void; close: () => void }) {
  const who = w.personas.find(p => p.id === id), mine = id === w.persona.id;
  const [got, setGot] = useState<Got | null>(null), [fail, setFail] = useState('');
  useEffect(() => { let off = false; Promise.all([parts(), api<Got>('/workspaces/' + w.id + '/faces/' + id + '/look')]).then(([, g]) => { if (!off) setGot(g); }, e => { if (!off) setFail((e as Error).message); }); return () => { off = true; }; }, [id]);
  return createPortal(
    <div className="fe-bg">
      <section className="fe" role="dialog" aria-modal="true" aria-label="아바타 꾸미기">
        {got ? <Body key={id} {...{ w, id, got, setW, toast, close }} name={who?.name || ''} avatar={who?.avatar || ''} mine={mine} /> : <div className="fe-wait">{fail || '아바타를 불러오고 있어요.'}<button type="button" className="ghost sm" onClick={close}>닫기</button></div>}
      </section>
    </div>, document.body);
}

function Body({ w, id, got, setW, toast, close, name, avatar, mine }: { w: Workspace; id: string; got: Got; setW: (w: Workspace) => void; toast: (t: string) => void; close: () => void; name: string; avatar: string; mine: boolean }) {
  const first = useMemo(() => got.look ? look0(got.look) : F.nearFace(got.base || avatar) as unknown as FaceLook, []);
  const [l, setL] = useState(first), [past, setPast] = useState<FaceLook[]>([]), [calm, setCalm] = useState(first);
  const [tab, setTab] = useState('start'), [photo, setPhoto] = useState<{ blob: Blob; url: string } | null>(null), [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [busy, setBusy] = useState(false), [note, setNote] = useState(''), [asking, setAsking] = useState(false), [seed, setSeed] = useState(1), [set, setSet] = useState(first.g);
  const big = useRef<HTMLCanvasElement>(null), small = [useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null)], mark = useRef(0), body = useRef<HTMLDivElement>(null), file = useRef<HTMLInputElement>(null);
  const changed = !!photo || !same(l, first);

  // 바꾸기. 막대를 끄는 동안의 여러 값은 되돌리기 한 번으로 묶습니다.
  const put = (next: FaceLook) => { const now = Date.now(); if (now - mark.current > 500) setPast(p => [...p.slice(-40), l]); mark.current = now; setL(next); setAsking(false); if (photo) { URL.revokeObjectURL(photo.url); setPhoto(null); } };
  const up = (patch: Partial<FaceLook>) => put({ ...l, ...patch });
  const pickOne = (next: FaceLook) => { mark.current = 0; put(next); };
  const undo = () => { const p = past[past.length - 1]; if (!p) return; setPast(past.slice(0, -1)); setL(p); mark.current = 0; };
  const mix = () => { pickOne(F.shuffleFace(l.g, Math.random, hasPart) as unknown as FaceLook); };

  // 미리보기는 바로, 고르는 칸은 손을 멈춘 뒤에 다시 그립니다.
  useEffect(() => { const t = setTimeout(() => setCalm(l), 160); return () => clearTimeout(t); }, [l]);
  useEffect(() => {
    let off = false;
    paint(640, l).then(c => { if (off) return; for (const [cv, n] of [[big.current, 640], ...small.map(s => [s.current, s.current?.width || 0])] as [HTMLCanvasElement | null, number][]) { const g = cv?.getContext('2d'); if (!g) continue; g.clearRect(0, 0, n, n); g.imageSmoothingQuality = 'high'; if (n === 640) g.drawImage(c, 0, 0); else g.drawImage(c, CUT[0] * 0.625, CUT[1] * 0.625, CUT[2] * 0.625, CUT[2] * 0.625, 0, 0, n, n); } setNote(''); }, e => { if (!off) setNote((e as Error).message); });
    return () => { off = true; };
  }, [l, photo]);
  useEffect(() => { body.current?.scrollTo(0, 0); }, [tab]);

  const leave = () => { if (changed && !asking) setAsking(true); else close(); };
  useEffect(() => { const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); leave(); } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } }; document.addEventListener('keydown', key, true); return () => document.removeEventListener('keydown', key, true); });

  const send = async (data: object, said: string) => {
    if (busy) return; setBusy(true); setNote('');
    try { const r = await api<{ workspace: Workspace }>('/workspaces/' + w.id + '/faces/' + id, data); setW(r.workspace); toast(said); close(); }
    catch (e) { setNote((e as Error).message); setBusy(false); }
  };
  const b64 = async (b: Blob) => { const u = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); };
  const save = async () => { try { const blob = photo?.blob || await bake(l, F.FACE_BYTES, CUT); await send({ look: photo ? null : l, image: await b64(blob) }, mine ? '내 아바타를 바꿨어요.' : name + ' 님의 아바타를 바꿨어요.'); } catch (e) { setNote((e as Error).message); } };
  const choose = async (f?: File) => {
    setNote(''); if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { setNote('PNG, JPEG, GIF, WebP 그림만 받아요.'); return; }
    if (f.size > 12_000_000) { setNote('12MB 이하 그림을 골라 주세요.'); return; }
    try { setBitmap(await createImageBitmap(f)); } catch { setNote('읽을 수 없는 그림이에요.'); }
  };

  const c = calm, vary = (patch: object) => ({ ...c, ...patch }) as FaceLook, bare = { hat: 'none' };
  const only = (group: string, list: Opt[]) => list.filter(x => hasPart(group, x[0]));
  const random = useMemo(() => { let s = seed * 7919 + 13; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; return Array.from({ length: 8 }, () => F.shuffleFace(l.g, rnd, hasPart) as unknown as FaceLook); }, [seed, l.g]);
  const starts = (F.STARTS as Record<string, object[]>)[l.g].map(x => look0({ ...F.BLANK, ...x, g: l.g }));
  const hairs = only('hair', F.HAIRS as Opt[]), hairSet = set === 'all' ? [...hairs].sort(sortBy(l.g)) : hairs.filter(h => h[2] === set || (set !== 'n' && h[2] === 'n')).sort(sortBy(set));
  const noGlass = c.glass.startsWith('sun-') ? 'none' : c.glass, clothes = only('wear', F.WEARS as Opt[]), two = ['coat', 'blazer'].includes(l.wear);
  const browC = l.browC || '', reset = (...k: (keyof FaceLook)[]) => k.some(x => l[x] !== 0) && <button type="button" className="fe-re" onClick={() => up(Object.fromEntries(k.map(x => [x, 0])))}>처음 값</button>;

  const panel = () => {
    switch (tab) {
      case 'start': return <>
        <Sec title="어떤 쪽에서 시작할까요"><div className="fe-seg" role="radiogroup" aria-label="시작 모습">{F.GENDERS.map(([k, t]) => <button key={k} type="button" role="radio" aria-checked={l.g === k} className={l.g === k ? 'on' : ''} onClick={() => { up({ g: k }); setSet(k); }}>{t}</button>)}</div><p className="fe-p">시작할 얼굴과 섞기에만 써요. 머리 · 수염 · 귀걸이까지 무엇이든 골라 쓸 수 있어요.</p></Sec>
        <Sec title="시작 모습"><div className="fe-grid big">{starts.map((x, i) => <button key={l.g + i} type="button" aria-label={'시작 모습 ' + (i + 1)} className={same(x, l) ? 'on' : ''} onClick={() => pickOne(x)}><Thumb look={x} n={200} /></button>)}</div></Sec>
        <Sec title="섞어 본 얼굴" tools={<button type="button" className="fe-re" onClick={() => setSeed(seed + 1)}><Ic name="again" size={14} />다른 얼굴</button>}><div className="fe-grid big">{random.map((x, i) => <button key={l.g + seed + i} type="button" aria-label={'섞은 얼굴 ' + (i + 1)} className={same(x, l) ? 'on' : ''} onClick={() => pickOne(x)}><Thumb look={x} n={200} /></button>)}</div></Sec>
      </>;
      case 'head': return <>
        {only('head', F.HEADS as Opt[]).length > 1 && <Sec title="얼굴 모양"><Grid label="얼굴 모양" list={only('head', F.HEADS as Opt[])} value={l.head} make={k => vary({ head: k, ...bare })} pick={k => up({ head: k })} box={HEAD} wide /></Sec>}
        <Sec title="피부"><Colors label="피부색" list={F.SKINS} value={l.skin} pick={v => up({ skin: v || F.SKINS[2] })} /></Sec>
      </>;
      case 'eye': return <>
        <Sec title="눈 모양"><Grid label="눈 모양" list={F.EYES as Opt[]} value={l.eye} make={k => vary({ eye: k, glass: 'none', ...bare })} pick={k => up({ eye: k })} box={EYES} /></Sec>
        <Sec title="눈 색"><Colors label="눈동자" list={F.EYE_COLORS} value={l.eyeC} pick={v => up({ eyeC: v })} /><Colors label="눈화장" list={[...F.BLUSH_COLORS, '#8b6fd0', '#3f72b8', '#8a5a3a']} value={l.shadeC} pick={v => up({ shadeC: v })} none="없음" /></Sec>
        <Sec title="속눈썹 · 쌍꺼풀"><Chips label="속눈썹" list={F.LASHES as Opt[]} has={k => l.lash === k} pick={k => up({ lash: k })} /><Chips label="쌍꺼풀" list={[['lid', '쌍꺼풀']]} has={() => l.lid} pick={() => up({ lid: !l.lid })} /></Sec>
        <Sec title="크기와 자리" tools={reset('eyeS', 'eyeW', 'eyeX', 'eyeY', 'eyeR')}><Slide label="크기" ends={['작게', '크게']} value={l.eyeS} set={n => up({ eyeS: n })} /><Slide label="너비" ends={['좁게', '넓게']} value={l.eyeW} set={n => up({ eyeW: n })} /><Slide label="사이" ends={['가깝게', '멀게']} value={l.eyeX} set={n => up({ eyeX: n })} /><Slide label="높이" ends={['위로', '아래로']} value={l.eyeY} set={n => up({ eyeY: n })} /><Slide label="기울기" ends={['처지게', '올라가게']} value={l.eyeR} set={n => up({ eyeR: n })} /></Sec>
      </>;
      case 'brow': return <>
        <Sec title="눈썹 모양"><Grid label="눈썹 모양" list={F.BROWS as Opt[]} value={l.brow} make={k => vary({ brow: k, glass: 'none', ...bare })} pick={k => up({ brow: k })} box={EYES} /></Sec>
        <Sec title="눈썹 색"><Colors label="색" list={F.HAIR_COLORS} value={browC} pick={v => up({ browC: v })} auto="머리색대로" /></Sec>
        <Sec title="굵기와 자리" tools={reset('browW', 'browY', 'browR')}><Slide label="굵기" ends={['가늘게', '굵게']} value={l.browW} set={n => up({ browW: n })} /><Slide label="높이" ends={['아래로', '위로']} value={l.browY} set={n => up({ browY: n })} /><Slide label="기울기" ends={['처지게', '올라가게']} value={l.browR} set={n => up({ browR: n })} /></Sec>
      </>;
      case 'nose': return <>
        <Sec title="코 모양"><Grid label="코 모양" list={F.NOSES as Opt[]} value={l.nose} make={k => vary({ nose: k, glass: 'none', ...bare })} pick={k => up({ nose: k })} box={NOSE} /></Sec>
        <Sec title="크기와 자리" tools={reset('noseS', 'noseY')}><Slide label="크기" ends={['작게', '크게']} value={l.noseS} set={n => up({ noseS: n })} /><Slide label="높이" ends={['위로', '아래로']} value={l.noseY} set={n => up({ noseY: n })} /></Sec>
      </>;
      case 'mouth': return <>
        <Sec title="입 모양"><Grid label="입 모양" list={F.MOUTHS as Opt[]} value={l.mouth} make={k => vary({ mouth: k, ...(c.hat === 'mask' ? bare : {}) })} pick={k => up({ mouth: k })} box={MOUTH} /></Sec>
        <Sec title="입술 색"><Colors label="색" list={F.LIP_COLORS} value={l.mouthC} pick={v => up({ mouthC: v })} /></Sec>
        <Sec title="크기와 자리" tools={reset('mouthS', 'mouthY')}><Slide label="크기" ends={['작게', '크게']} value={l.mouthS} set={n => up({ mouthS: n })} /><Slide label="높이" ends={['위로', '아래로']} value={l.mouthY} set={n => up({ mouthY: n })} /></Sec>
      </>;
      case 'hair': return <>
        <Sec title="머리 모양" tools={<span className="fe-seg sm" role="radiogroup" aria-label="머리 모양 추리기">{[...F.GENDERS, ['all', '전체 ' + hairs.length]].map(([k, t]) => <button key={k} type="button" role="radio" aria-checked={set === k} className={set === k ? 'on' : ''} onClick={() => setSet(k)}>{t}</button>)}</span>}><Grid label="머리 모양" list={[...hairSet, ['none', '민머리']]} value={l.hair} make={k => vary({ hair: k, ...bare })} pick={k => up({ hair: k })} /></Sec>
        <Sec title="머리 색"><Colors label="색" list={F.HAIR_COLORS} value={l.hairC} pick={v => up({ hairC: v })} /><Colors label="끝 색" list={F.HAIR_COLORS} value={l.tipC} pick={v => up({ tipC: v })} none="한 가지 색" /></Sec>
        <Sec title="방향과 높이" tools={reset('hairY')}><Chips label="방향" list={[['flip', '좌우 바꾸기']]} has={() => l.flip} pick={() => up({ flip: !l.flip })} /><Slide label="높이" ends={['아래로', '위로']} value={l.hairY} set={n => up({ hairY: n })} /></Sec>
      </>;
      case 'glass': case 'sun': { const sun = tab === 'sun', list = sun ? only('sunglasses', F.SUNGLASSES as Opt[]).map(([k, t]) => ['sun-' + k, t] as Opt) : only('glasses', F.GLASSES as Opt[]), on = sun ? (l.glass.startsWith('sun-') ? l.glass : 'none') : noGlass, lens = l.glass.startsWith('sun-');
        return <>
          <Sec title={sun ? '선글라스' : '안경'}><Grid label={sun ? '선글라스' : '안경'} list={[['none', '안 씀'], ...list]} value={l.glass === 'none' ? 'none' : on === 'none' ? '' : l.glass} make={k => vary({ glass: k, ...bare })} pick={k => up({ glass: k })} box={HEAD} /></Sec>
          <Sec title="색"><Colors label="테" list={F.FRAME_COLORS} value={l.frameC} pick={v => up({ frameC: v })} />{sun && <Colors label="알" list={F.LENS_COLORS} value={l.lensC} pick={v => up({ lensC: v, ...(lens ? {} : list[0] ? { glass: list[0][0] } : {}) })} />}</Sec>
          <Sec title="크기와 자리" tools={reset('glassS', 'glassY', 'lensA')}>{sun && <Slide label="알 진하기" ends={['비치게', '짙게']} value={l.lensA} set={n => up({ lensA: n })} />}<Slide label="크기" ends={['작게', '크게']} value={l.glassS} set={n => up({ glassS: n })} /><Slide label="높이" ends={['내려 쓰기', '올려 쓰기']} value={l.glassY} set={n => up({ glassY: n })} /></Sec>
        </>; }
      case 'cheek': return <>
        <Sec title="볼터치"><Grid label="볼터치" list={F.CHEEKS as Opt[]} value={l.cheek} make={k => vary({ cheek: k, ...bare })} pick={k => up({ cheek: k })} box={HEAD} /><Colors label="색" list={F.BLUSH_COLORS} value={l.cheekC} pick={v => up({ cheekC: v })} /><Slide label="진하기" ends={['옅게', '진하게']} value={l.cheekA} set={n => up({ cheekA: n })} /></Sec>
        <Sec title="점 · 주근깨 · 주름"><p className="fe-p">여러 개를 함께 고를 수 있어요.</p><Chips label="점 · 주근깨 · 주름" list={F.MARKS as Opt[]} has={k => l.marks.includes(k)} pick={k => up({ marks: l.marks.includes(k) ? l.marks.filter(x => x !== k) : [...l.marks, k] })} /></Sec>
      </>;
      case 'beard': return <>
        <Sec title="수염"><Grid label="수염" list={F.BEARDS as Opt[]} value={l.beard} make={k => vary({ beard: k, ...(c.hat === 'mask' ? bare : {}) })} pick={k => up({ beard: k })} box={LOW} /></Sec>
        <Sec title="수염 색"><Colors label="색" list={F.HAIR_COLORS} value={l.beardC} pick={v => up({ beardC: v })} auto="머리색대로" /></Sec>
      </>;
      case 'hat': return <>
        <Sec title="모자 · 머리에 쓰는 것"><Grid label="모자" list={[['none', '안 씀'], ...only('hat', F.HATS as Opt[])]} value={l.hat} make={k => vary({ hat: k })} pick={k => up({ hat: k })} /></Sec>
        <Sec title="색"><Colors label="색" list={F.CLOTH_COLORS} value={l.hatC} pick={v => up({ hatC: v })} /></Sec>
      </>;
      case 'ear': return <>
        <Sec title="귀걸이"><Grid label="귀걸이" list={F.EARRINGS as Opt[]} value={l.ear} make={k => vary({ ear: k, hair: 'none', ...bare })} pick={k => up({ ear: k })} box={EAR} /></Sec>
        <Sec title="색"><Colors label="색" list={F.METAL_COLORS} value={l.earC} pick={v => up({ earC: v })} />{['long-straight', 'long-wavy', 'kim-leaf', 'chin-bob', 'bob-bangs', 'curly-mid', 'long-bangs', 'afro'].includes(l.hair) && l.ear !== 'none' && <p className="fe-p">지금 머리 모양은 귀를 덮어서 귀걸이가 가려질 수 있어요.</p>}</Sec>
      </>;
      case 'wear': return <>
        <Sec title="옷"><Grid label="옷" list={clothes} value={l.wear} make={k => vary({ wear: k })} pick={k => up({ wear: k })} /></Sec>
        <Sec title="색"><Colors label={two ? '겉옷' : '옷'} list={F.CLOTH_COLORS} value={l.wearC} pick={v => up({ wearC: v })} /><Colors label={two ? '안에 입은 옷' : '무늬 · 안쪽'} list={F.CLOTH_COLORS} value={l.innerC} pick={v => up({ innerC: v })} /></Sec>
        <Sec title="무늬"><Grid label="무늬" list={F.PATTERNS as Opt[]} value={l.pattern} make={k => vary({ pattern: k })} pick={k => up({ pattern: k })} box={TOP} /></Sec>
        <Sec title="가슴에 다는 것"><Grid label="가슴에 다는 것" list={F.PINS as Opt[]} value={l.pin} make={k => vary({ pin: k })} pick={k => up({ pin: k })} box={TOP} /></Sec>
      </>;
      case 'back': return <Sec title="배경"><Colors label="색" list={F.BACKS} value={l.back} pick={v => up({ back: v })} none="화면 색대로" /><p className="fe-p">화면 색대로 두면 밝게 볼 때와 어둡게 볼 때 바탕이 함께 바뀌어요.</p></Sec>;
      case 'photo': return <Sec title="사진이나 그림 올리기">
        {bitmap ? <Crop bitmap={bitmap} onCancel={() => setBitmap(null)} onDone={b => { setBitmap(null); if (b.size > F.FACE_BYTES) { setNote('그림이 너무 커요. 다른 그림을 골라 주세요.'); return; } setPhoto({ blob: b, url: URL.createObjectURL(b) }); }} />
          : <button type="button" className="fe-up" onClick={() => file.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); void choose(e.dataTransfer.files[0]); }}><i>{photo ? <img src={photo.url} alt="" /> : <Ic name="plus" size={20} />}</i><span><b>{photo ? '다른 그림 고르기' : '그림 고르기'}</b><small>PNG · JPEG · GIF · WebP, 정사각형으로 잘라요</small></span></button>}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={e => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
        <p className="fe-p">연구실 사람들에게 보이는 그림이에요. {w.demo && '체험 연구실은 나만 보고, 하루 뒤 지워져요.'}</p>
      </Sec>;
    }
  };

  const dark = l.back && lum(l.back) < 0.35;
  return <>
    <header className="fe-top"><div><h2>{mine ? '내 아바타 꾸미기' : name + ' 님의 아바타 꾸미기'}</h2></div><button type="button" className="ps-x" onClick={leave} aria-label="닫기"><Ic name="x" size={18} /></button></header>
    <div className="fe-main">
      <div className="fe-view">
        <div className={'fe-face' + (dark ? ' is-dark' : '')}>{photo && <img src={photo.url} alt="올린 그림" />}<canvas ref={big} width={640} height={640} role="img" aria-label="지금 아바타" hidden={!!photo} /></div>
        <div className="fe-act"><button type="button" className="ghost sm" onClick={mix}><Ic name="spark" size={16} />섞기</button><button type="button" className="ghost sm" onClick={undo} disabled={!past.length} title="방금 바꾼 것을 되돌려요"><Ic name="again" size={16} />되돌리기</button></div>
        <div className="fe-mini" aria-hidden="true"><span>화면에서는</span>{[56, 36, 24].map((n, i) => <i key={n} style={{ width: n, height: n }}>{photo ? <img src={photo.url} alt="" /> : <canvas ref={small[i]} width={n * 2} height={n * 2} />}</i>)}</div>
        {got.made && <button type="button" className="link fe-base" disabled={busy} onClick={() => void send({ clear: true }, '처음 얼굴로 되돌렸어요.')}>처음 얼굴로 되돌리기</button>}
      </div>
      <div className="fe-edit">
        <nav className="fe-tabs" role="tablist" aria-label="꾸밀 곳">{TABS.map(([k, t]) => <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={e => { setTab(k); e.currentTarget.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); }}>{t}</button>)}</nav>
        <div className="fe-body" ref={body} role="tabpanel">{panel()}</div>
      </div>
    </div>
    <footer className="fe-foot">
      {asking ? <><p>저장하지 않고 닫을까요? 바꾼 것이 사라져요.</p><button type="button" className="ghost" onClick={close}>그냥 닫기</button><button type="button" className="primary" onClick={() => setAsking(false)}>계속 꾸미기</button></>
        : <><p className={note ? 'err' : ''} role="status">{note}</p><button type="button" className="ghost" onClick={leave} disabled={busy}>취소</button><button type="button" className="primary" onClick={() => void save()} disabled={busy || !!bitmap}>{busy ? '저장하는 중' : '저장'}</button></>}
    </footer>
  </>;
}
// 저장할 때 자르는 자리: 어깨가 아래 끝에 닿게
const CUT: Box = [26, 20, 972];
