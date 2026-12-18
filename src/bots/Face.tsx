// 대화방 · 화자의 얼굴입니다. 역할 · 개인 · 만든 Bot은 유리 봇, 대상 Bot은 유리 봇에 맡은 대상의 그림을 작게 붙입니다. 채널은 구성원을 겹쳐 보입니다.
import type { CSSProperties } from 'react';
import { isChannel } from '../../shared/roster.mjs';
import { Token } from '../sprites';
import type { Entity } from '../types';
import { useBx, type RoomItem } from './ctx';
import { GlassBot, type BlobMood } from './GlassBot';
import { botImage, useLook, useOfficialArt, useRoster } from './store';

type Like = Pick<Entity, 'type' | 'name'> & { attrs?: Record<string, string>; flags?: Record<string, string> };
export function GlassFace({ id, kind, target, size = 36, mood, still, title }: { id: string; kind?: string; target?: Like; size?: number; mood?: BlobMood; still?: boolean; title?: string }) {
  const look = useLook(id, kind);
  const art = useOfficialArt(id, kind);
  return <span className="bot-face" style={{ width: size, height: size }}><GlassBot look={look} size={size} mood={mood} still={still} src={botImage(id, look.image)} art={art} title={title} />{target && <span className="of"><Token e={target} size={Math.round(size * 0.5)} bare /></span>}</span>;
}
export function Face({ item, size, mood, still }: { item: RoomItem; size: number; mood?: BlobMood; still?: boolean }) {
  if (item.kind === 'channel') return <Cluster ids={item.members || []} size={size} />;
  return <GlassFace id={item.id} kind={['aide', 'equip', 'server', 'room', 'stock'].includes(item.kind) ? item.kind : undefined} target={item.target} size={size} mood={mood} still={still} title={item.name} />;
}
// 방 번호만 알 때
export function FaceOf({ id, size, still }: { id: string; size: number; still?: boolean }) {
  const { itemOf } = useBx(), item = itemOf.get(id), members = useRoster(s => s.channels.find(c => c.id === id)?.members);
  if (isChannel(id)) return <Cluster ids={members || []} size={size} />;
  return item ? <Face item={item} size={size} still={still} /> : <GlassFace id={id} size={size} still={still} />;
}
// Bot 여럿을 겹친 묶음. 넷이 넘으면 마지막 자리에 남은 수를 적습니다.
export function Cluster({ ids, size }: { ids: string[]; size: number }) {
  const shown = ids.length > 4 ? ids.slice(0, 3) : ids.slice(0, 4), more = ids.length - shown.length, n = shown.length + (more ? 1 : 0);
  return <span className={'gcluster n' + n} style={{ '--sz': size + 'px' } as CSSProperties}>{shown.map(id => <span key={id}><FaceOf id={id} size={Math.round(size * (n === 1 ? 0.8 : n === 2 ? 0.58 : 0.54))} still /></span>)}{more > 0 && <em className="gcluster-more">+{more}</em>}</span>;
}
