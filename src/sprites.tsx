// 객체 토큰과 얼굴입니다. 종류마다 실물을 닮은 3D 그림(public/sprites)을 쓰고, 그 위에 실제 상태를 얹습니다.
// 그림은 장식이 아니라 표지입니다: 병 옆의 막대는 남은 재고, 장비의 점은 교정 상태, 실행의 점은 진행 상태입니다.
import { TYPES } from '../shared/schema.mjs';
import { statusAt } from '../shared/status.mjs';
import { faceSrc, isFacePath } from '../shared/face.mjs';
import { ROLE_BOTS, FACE_FALLBACK } from '../shared/bots.mjs';
import { GlassFace } from './bots/Face';
import type { Entity } from './types';

// 사람을 뺀 모든 종류에 그림이 있습니다(public/sprites/<종류>.webp).
const hasSprite = (type: string) => type !== 'person' && type in TYPES;
const hash = (s: string) => [...s].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
// 연구실의 '오늘'. 예시 연구실은 서버가 내려 준 기준일을 씁니다(App이 연구실을 받을 때 setToday로 맞춥니다).
let fixedDay = '';
export const setToday = (d?: string) => { fixedDay = d || ''; };
export const today = () => fixedDay || new Date().toLocaleDateString('sv-SE');

type Like = Pick<Entity, 'type' | 'name'> & { attrs?: Record<string, string>; flags?: Record<string, string> };

// 객체에 맞는 그림 이름. 시드가 정해 준 번호가 있으면 그것을, 없으면 종류와 이름으로 고릅니다.
export function spriteOf(e: Like) {
  if (e.type === 'person') return e.attrs?.avatar || 'p' + String(hash(e.name) % 18 + 1).padStart(2, '0');
  // 장비 · 현미경 · 서버 · 스토리지는 한 대씩 생김새가 다릅니다(시드가 정해 준 그림).
  if (['equipment', 'microscope', 'server', 'storage'].includes(e.type)) return e.attrs?.sprite || e.type;
  // 로트는 담긴 형태에 따라 병(용액 · 가루)과 바이알(항체 · 키트)로 나눕니다.
  if (e.type === 'lot') return ['mL', 'g', 'mg', 'sachet'].includes(e.attrs?.unit || '') ? 'reagent' : 'lot';
  if (e.type === 'sample') { const k = e.attrs?.kind || ''; return /마우스/.test(k) ? 'mouse' : /공여자/.test(k) ? 'donor' : /배치/.test(k) ? 'cell' : 'sample'; }
  return hasSprite(e.type) ? e.type : 'document';
}
// 그림 주소. 사람은 편집기에서 만든 얼굴(서버의 그림)일 수 있습니다.
export const spriteSrc = (sprite?: string) => faceSrc(sprite);
export const ownFace = (sprite?: string) => isFacePath(sprite) ? 'is-own' : undefined;
export const typeSprite = (type: string) => type === 'person' ? 'p05' : hasSprite(type) ? type : 'document';

// 상태의 셈은 shared/status.mjs에 있습니다(Bot의 답과 같은 셈).
const at = statusAt as unknown as (e: Like, today: string) => { level: 'ok' | 'warn' | 'bad' | ''; label: string; fill?: number };
export const statusOf = (e: Like) => at(e, today());

export function Token({ e, size = 32, bare = false }: { e: Like; size?: number; bare?: boolean }) {
  const s = bare ? { level: '' as const, label: '', fill: undefined } : statusOf(e);
  return (
    <span className={'token' + (e.type === 'person' ? ' is-person' : '')} style={{ width: size, height: size }} title={e.name + (s.label ? ' · ' + s.label : '')}>
      <img className={ownFace(spriteOf(e))} src={spriteSrc(spriteOf(e))} alt="" loading="lazy" width={size} height={size} />
      {s.fill !== undefined && size >= 28 && <span className={'lvl ' + s.level}><i style={{ height: Math.round(s.fill * 100) + '%' }} /></span>}
      {s.level && s.fill === undefined && <i className={'st ' + s.level} />}
    </span>
  );
}

export const TypeIcon = ({ type, size = 20 }: { type: string; size?: number }) => <img className="type-icon" src={`/sprites/${typeSprite(type)}.webp`} alt="" width={size} height={size} loading="lazy" />;

// Bot의 이름과 얼굴입니다(0.13.0). 정의는 shared/bots.mjs 한 곳에 있고, 서버와 같은 것을 씁니다.
// 역할 Bot은 캐릭터가 하나씩이고, 대상 Bot은 종류마다 캐릭터가 하나입니다(같은 종류의 여러 Bot은 이름표와 대상 그림으로 구분합니다).
export const AGENT_NAMES = ROLE_BOTS as Record<string, { name: string; does: string; tips: string[] }>;
const FALLBACK = FACE_FALLBACK as Record<string, string>;
// 예전 판(0.11.0까지)에 남은 대화의 화자 이름은 지금의 역할 Bot으로 옮겨 보여 줍니다.
const OLD_AGENT: Record<string, string> = { manager: 'check', analyst: 'bit', deployer: 'onto' };
export const agentId = (id: string) => AGENT_NAMES[id] || FALLBACK[id] ? id : OLD_AGENT[id] || 'check';
// 0.18.0: Bot의 얼굴은 유리 봇입니다(모양과 색은 Bot마다 다르고, 사람이 바꿀 수 있습니다: src/bots).
export function AgentFace({ id, size = 36 }: { id: string; size?: number }) { return <GlassFace id={agentId(id)} size={size} title={AGENT_NAMES[agentId(id)]?.name} />; }
// 대상 Bot의 얼굴: 종류의 유리 봇에, 맡은 대상의 그림을 작게 붙입니다. 내 창구(개인 Bot)에는 내 얼굴이 붙습니다.
export function BotFace({ bot, target, size = 36, id }: { bot: string; target?: Like & { id?: string }; size?: number; id?: string }) {
  return <GlassFace id={id || (bot === 'aide' ? 'me' : target?.id || bot)} kind={bot === 'aide' && (!id || id === 'me') ? undefined : bot} target={target} size={size} />;
}
