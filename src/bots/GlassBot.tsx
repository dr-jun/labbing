/**
 * 유리 봇. 봇마다 모양과 색이 다른 유리 조각에 눈이 박혀 있습니다.
 * 유리 몸은 역할 Bot 그림(bots-v140)과 같은 결로 만든 그림(public/bots-art-v1.0.0, 만드는 법은 onto-reui/tools/glass-bots/make_art_bots.py), 플랫 몸은 같은 윤곽을 한 색으로 칠한 것이고,
 * 눈은 여기서 그려 깜빡이고 기분을 나타냅니다. src 를 주면 사람이 올린 그림을 대신 보여 줍니다.
 */
import './glass-bot.css';
import { memo, type CSSProperties } from 'react';
import { COLOR_HEX } from '../../shared/roster.mjs';
import { SHAPE_PATH } from './shapes.gen';
import type { Look } from './types';

export type BlobMood = 'idle' | 'listening' | 'judging' | 'writing' | 'acting' | 'waiting' | 'blocked' | 'happy' | 'sleeping';

/** 눈의 중심(그림 안 좌표 0~100)과 크기 배율: 모양의 무게중심에 맞춥니다. */
const AT: Record<string, [number, number, number]> = {
  circle: [50, 50, 1], squircle: [50, 50, 1], triangle: [50, 59, 0.82], hexagon: [50, 50, 1], square: [50, 50, 1], egg: [50, 50, 1],
  pentagon: [50, 51, 0.95], pill: [50, 50, 0.9], diamond: [50, 50, 0.92], cloud: [50, 51, 0.92], drop: [50, 57, 0.92], bean: [51, 53, 0.82],
};
/** 눈 두 개: [중심에서 x, y, 폭, 높이, 기울기] */
const EYE: Record<string, [number, number, number, number, number][]> = {
  glance: [[-4.5, -3.5, 6.6, 14.2, -13], [9.5, -5.8, 6.2, 13.4, -13]],
  pill: [[-9, 0, 6.6, 15, 0], [9, 0, 6.6, 15, 0]],
  round: [[-10, 1, 13, 13, 0], [10, 1, 13, 13, 0]],
  wide: [[-9.5, 5, 9, 12.5, 16], [9.5, 5, 9, 12.5, -16]],
  level: [[-10, -2, 9, 4.6, 6], [10, -2, 9, 4.6, -6]],
  calm: [[-10, -4, 11, 4.6, 12], [10, -4, 11, 4.6, -12]],
  stern: [[-9.5, -1, 11, 4.8, 28], [9.5, -1, 11, 4.8, -28]],
  hopeful: [[-9, 6, 5.6, 13, -24], [9, 6, 5.6, 13, 24]],
  block: [[-10, 9, 11, 16, 0], [10, 9, 11, 16, 0]],
  wink: [[-6, 0, 6.4, 14, 0], [11, -2, 8, 4.6, -4]],
  puzzled: [[-10, -2, 5.6, 14, -4], [8, 2, 9.5, 4.8, 18]],
  tilt: [[-6, 4, 6.6, 14.5, -14], [11, 2.5, 6.4, 13.5, -14]],
  gentle: [[-9, 1, 9, 4.6, 10], [9, 1, 9, 4.6, -10]],
  shy: [[-12, 9, 4.8, 9, -12], [0, 8, 4.8, 9, -12]],
  dash: [[-10, 2, 12, 5.2, 0], [10, 2, 12, 5.2, 0]],
  dot: [[-9, 4, 5.4, 5.4, 0], [9, 2, 5.4, 5.4, 0]],
};

export const GlassBot = memo(function GlassBot({ look, size = 36, mood = 'idle', eyes = true, title, still, src, art }: { look: Look; size?: number; mood?: BlobMood; eyes?: boolean; title?: string; still?: boolean; src?: string; art?: string }) {
  const [cx, cy, k] = AT[look.shape] || AT.circle;
  const list = EYE[look.eyes] || EYE.pill;
  return (
    <span className={`gbot mood-${mood}${still || size < 28 ? ' still' : ''}`} style={{ '--sz': `${size}px` } as CSSProperties} title={title} role="img" aria-label={title ?? '봇'}>
      {mood !== 'idle' && size >= 22 && <span className="gbot-ring" />}
      <span className="gbot-body">
        {src ? <img className="gbot-photo" src={src} alt="" draggable={false} decoding="async" />
          : art ? <img className="gbot-art" src={art} alt="" draggable={false} decoding="async" />
          : look.style === 'flat'
          ? <svg viewBox="0 0 100 100" aria-hidden><path d={SHAPE_PATH[look.shape]} fill={(COLOR_HEX as Record<string, string>)[look.color]} /></svg>
          : <img src={`/bots-art-v1.0.0/${look.shape}-${look.color}.webp`} alt="" draggable={false} decoding="async" />}
        {!src && !art && eyes && size >= 14 && (
          <svg viewBox="0 0 100 100" aria-hidden>
            <g className="gbot-face" transform={`translate(${cx} ${cy}) scale(${k})`}>
              {list.map(([x, y, w, h, r], i) => (
                <g key={i} transform={`translate(${x} ${y}) rotate(${r})`}>
                  <rect className="gbot-eye-sh" x={-w / 2} y={-h / 2 + 1.6} width={w} height={h} rx={Math.min(w, h) / 2} />
                  <rect className="gbot-eye" x={-w / 2} y={-h / 2} width={w} height={h} rx={Math.min(w, h) / 2} />
                </g>
              ))}
            </g>
          </svg>
        )}
      </span>
    </span>
  );
});
