/** 봇 모양 편집 창: 그림 올리기, 유리·플랫, 모양, 눈, 색. 고르는 즉시 적용합니다. */
import './look-editor.css';
import { Pencil, Plus, RotateCcw, Shuffle, Trash2 } from './icons';
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { autoColor, COLOR_HEX as HEX, COLOR_LABEL as LABEL, COLORS, EYES, SHAPES, SHAPE_LABEL as SHAPES_KO } from '../../shared/roster.mjs';
import type { Look } from './types';
import { GlassBot } from './GlassBot';

const COLOR_HEX = HEX as Record<string, string>, COLOR_LABEL = LABEL as Record<string, string>;
export const SHAPE_LABEL = SHAPES_KO as Record<string, string>;
export const EYES_LABEL: Record<string, string> = { glance: '올려다보는 눈', pill: '또렷한 눈', round: '동그란 눈', wide: '놀란 눈', level: '담담한 눈', calm: '순한 눈', stern: '단단한 눈', hopeful: '들뜬 눈', block: '큰 눈', wink: '윙크', puzzled: '갸우뚱한 눈', tilt: '갸웃한 눈', gentle: '온화한 눈', shy: '수줍은 눈', dash: '졸린 눈', dot: '작은 눈' };
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(Math.random() * xs.length)];
const SIDE = 192;

/** 올린 그림을 정사각형으로 자르기: 끌어서 옮기고 막대로 키웁니다. */
export function Crop({ bitmap, onDone, onCancel }: { bitmap: ImageBitmap; onDone: (blob: Blob) => void; onCancel: () => void }) {
  const cv = useRef<HTMLCanvasElement>(null); const [zoom, setZoom] = useState(1); const [at, setAt] = useState({ x: 0, y: 0 }); const drag = useRef<{ x: number; y: number; ax: number; ay: number } | null>(null);
  const base = SIDE / Math.min(bitmap.width, bitmap.height); const w = bitmap.width * base * zoom; const h = bitmap.height * base * zoom;
  const clamp = (p: { x: number; y: number }) => ({ x: Math.max(-(w - SIDE) / 2, Math.min((w - SIDE) / 2, p.x)), y: Math.max(-(h - SIDE) / 2, Math.min((h - SIDE) / 2, p.y)) });
  useEffect(() => { const g = cv.current?.getContext('2d'); if (!g) return; const p = clamp(at); g.clearRect(0, 0, SIDE, SIDE); g.imageSmoothingQuality = 'high'; g.drawImage(bitmap, (SIDE - w) / 2 + p.x, (SIDE - h) / 2 + p.y, w, h); }, [zoom, at, bitmap]);
  const move = (e: PointerEvent) => { if (!drag.current) return; const r = cv.current!.getBoundingClientRect().width / SIDE; setAt(clamp({ x: drag.current.ax + (e.clientX - drag.current.x) / r, y: drag.current.ay + (e.clientY - drag.current.y) / r })); };
  const done = async () => {
    const make = (type: string, q: number) => new Promise<Blob | null>((ok) => cv.current!.toBlob(ok, type, q));
    const webp = await make('image/webp', 0.86); const blob = webp?.type === 'image/webp' ? webp : await make('image/jpeg', 0.88);
    if (blob) onDone(blob);
  };
  return (
    <div className="look-crop">
      <canvas ref={cv} width={SIDE} height={SIDE} aria-label="자를 자리" onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, ax: at.x, ay: at.y }; }} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} />
      <label>크기<input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => { setZoom(Number(e.target.value)); setAt(clamp(at)); }} /></label>
      <div className="row gap-2"><button type="button" className="btn sm" onClick={onCancel}>취소</button><button type="button" className="btn primary sm" onClick={() => void done()}>적용</button></div>
    </div>
  );
}

interface Props {
  look: Look; name: string; initial: Look;
  /** 지금 보여 줄 올린 그림 */
  src?: string;
  /** 공식 봇 캐릭터 그림(눈 포함) */
  art?: string;
  onChange: (l: Look) => void;
  onImage: (blob: Blob | null) => Promise<void> | void;
}

/** 연필을 누르면 열리는 모습과 편집 창 */
export function LookEditor({ size = 92, mood, ...p }: Props & { size?: number; mood?: 'happy' | 'idle' }) {
  const [open, setOpen] = useState(false); const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); box.current?.querySelector<HTMLElement>('.look-face')?.focus(); } };
    document.addEventListener('pointerdown', away); document.addEventListener('keydown', key, true);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key, true); };
  }, [open]);
  return (
    <div className="look" ref={box}>
      <button type="button" className="look-face" aria-label="모양 편집" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}><GlassBot look={p.look} size={size} mood={mood} src={p.src} art={p.art} title={p.name} /><i><Pencil /></i></button>
      {open && <Panel {...p} />}
    </div>
  );
}

function Section({ title, tools, children }: { title: string; tools?: ReactNode; children: ReactNode }) { return <section><h3>{title}{tools}</h3>{children}</section>; }

function Panel({ look, name, initial, src, onChange, onImage }: Props) {
  const file = useRef<HTMLInputElement>(null); const [bitmap, setBitmap] = useState<ImageBitmap | null>(null); const [note, setNote] = useState('');
  // 그림을 쓰던 중에 모양·눈·색을 고르면 그림을 내리고 봇 모습으로 돌아갑니다.
  const set = (patch: Partial<Look>) => { const { image, ...rest } = look; if (image || src) void onImage(null); onChange({ ...rest, ...patch }); };
  const choose = async (f?: File) => {
    setNote(''); if (!f) return;
    if (!/^image\/(png|jpeg|gif|webp)$/.test(f.type)) { setNote('PNG, JPEG, GIF, WebP 그림만 받아요.'); return; }
    if (f.size > 10_000_000) { setNote('10MB 이하 그림을 골라 주세요.'); return; }
    try { setBitmap(await createImageBitmap(f)); } catch { setNote('읽을 수 없는 그림이에요.'); }
  };
  const save = async (blob: Blob) => { setBitmap(null); try { await onImage(blob); } catch (e) { setNote((e as Error).message); } };
  const auto = !!look.auto;
  return (
    <div className="look-pop" role="dialog" aria-label="모양 편집">
      <Section title="이미지">
        {bitmap ? <Crop bitmap={bitmap} onCancel={() => setBitmap(null)} onDone={(b) => void save(b)} /> : (
          <div className="look-up-row">
            <button type="button" className="look-up" onClick={() => file.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); void choose(e.dataTransfer.files[0]); }}><i>{src ? <img src={src} alt="" /> : <Plus />}</i><span><b>{src ? '다른 이미지 올리기' : '이미지 업로드'}</b><small>PNG, JPEG, GIF 또는 WebP · 정사각형 자르기</small></span></button>
            {src && <button type="button" className="btn ghost icon sm" aria-label="이미지 지우기" title="이미지 지우기" onClick={() => void Promise.resolve(onImage(null)).then(() => onChange((({ image: _i, ...l }) => l)(look)))}><Trash2 /></button>}
          </div>
        )}
        <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
        {note && <p className="look-note">{note}</p>}
      </Section>
      <Section title="모양" tools={<><span className="look-seg" role="radiogroup" aria-label="질감">{([[undefined, '유리'], ['flat', '플랫']] as const).map(([k, t]) => <button key={t} type="button" role="radio" aria-checked={look.style === k} className={look.style === k ? 'on' : ''} onClick={() => set({ style: k })}>{t}</button>)}</span>
        <button type="button" className="btn ghost icon sm" title="처음 모습으로" aria-label="처음 모습으로" onClick={() => { if (look.image || src) void onImage(null); onChange((({ image: _i, ...l }) => l)(initial)); }}><RotateCcw /></button>
        <button type="button" className="btn ghost icon sm" title="섞기" aria-label="섞기" onClick={() => set({ shape: pick(SHAPES), eyes: pick(EYES), color: pick(COLORS), auto: undefined })}><Shuffle /></button></>}>
        <div className="look-grid six" role="radiogroup" aria-label="모양">{SHAPES.map((s) => <button key={s} type="button" role="radio" aria-checked={look.shape === s} aria-label={SHAPE_LABEL[s]} title={SHAPE_LABEL[s]} className={look.shape === s ? 'on' : ''} onClick={() => set({ shape: s })}><GlassBot still look={{ ...look, shape: s }} size={32} title={SHAPE_LABEL[s]} /></button>)}</div>
      </Section>
      <Section title="눈">
        <div className="look-grid four" role="radiogroup" aria-label="눈">{EYES.map((k) => <button key={k} type="button" role="radio" aria-checked={look.eyes === k} aria-label={EYES_LABEL[k]} title={EYES_LABEL[k]} className={look.eyes === k ? 'on' : ''} onClick={() => set({ eyes: k })}><GlassBot still look={{ ...look, eyes: k }} size={38} title={EYES_LABEL[k]} /></button>)}</div>
      </Section>
      <Section title="색상">
        <div className="look-colors" role="radiogroup" aria-label="색">
          <button type="button" role="radio" aria-checked={auto} aria-label="자동" title="이름에서 고른 색" className={auto ? 'on' : ''} onClick={() => set({ auto: true, color: autoColor(name) })}><i className="auto">A</i></button>
          {COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={!auto && look.color === c} aria-label={COLOR_LABEL[c]} title={COLOR_LABEL[c]} className={!auto && look.color === c ? 'on' : ''} onClick={() => set({ color: c, auto: undefined })}><i style={{ background: COLOR_HEX[c] }} /></button>)}
        </div>
      </Section>
    </div>
  );
}
