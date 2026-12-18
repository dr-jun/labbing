// Bot 화면들이 함께 쓰는 손잡이입니다: 지금 연구실, 대화방 목록, 방 열기, 본문의 Bot 화면 열기.
import { createContext, useContext } from 'react';
import { isChannel, isCustom } from '../../shared/roster.mjs';
import type { Entity, Workspace } from '../types';
import { customContact, useRoster, type Contact } from './store';
import type { BotPage } from './types';

export type Kind = Contact['kind'];
// 대화방 하나: 방 번호는 서버와 같습니다('me', 역할 Bot의 이름, 'stock:묶음', 대상 객체의 번호, 만든 Bot 'b_…', 채널 'c_…').
export type RoomItem = { id: string; kind: Kind; name: string; sub: string; target?: Entity; tips: string[]; bad?: boolean; members?: string[] };
export type BxCtx = { w: Workspace; items: RoomItem[]; itemOf: Map<string, RoomItem>; openRoom: (id: string | null) => void; room: string | null; openBots: (p: BotPage) => void; toast: (t: string) => void };
export const Bx = createContext<BxCtx>(null as unknown as BxCtx);
export const useBx = () => useContext(Bx);
export const toContact = (x: RoomItem): Contact => ({ id: x.id, kind: x.kind, name: x.name, about: x.sub });
// 방 번호의 이름 · 설명(만든 Bot과 채널은 저장된 구성에서, 나머지는 대화방 목록에서)
export function useContact(id: string): Contact | undefined {
  const { itemOf } = useBx(), s = useRoster();
  if (isCustom(id) || isChannel(id)) return customContact(s, id);
  const x = itemOf.get(id);
  return x && toContact(x);
}
