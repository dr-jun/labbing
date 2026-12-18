// 대화방 목록을 만듭니다: 개인 Bot, 역할 Bot, 만든 Bot, 채널, 그리고 대상마다 하나씩인 Bot(사람 · 장비 · 방 · 시약 묶음).
// 대상 Bot은 온톨로지에서 계산하므로 보이는 것만 있고, 만든 Bot과 채널은 저장된 구성에서 옵니다.
import { useMemo } from 'react';
import { MY_BOT } from '../../shared/bots.mjs';
import { fitTips, knowsIn } from '../../shared/setup.mjs';
import { statusOf } from '../sprites';
import type { Entity, Workspace } from '../types';
import type { Kind, RoomItem } from './ctx';
import { useRoster } from './store';
import { BOT_TEMPLATES } from './templates';

type Role = { id: string; name: string; does: string; tips: string[] };
type BotRow = { id: string; name: string; target?: string; group?: string; members?: string[] };
export type BotList = { roles: Role[]; groups: { kind: string; label: string; does: string; bots: BotRow[] }[]; total: number };
// 시약 Bot에게는 그 묶음의 재고를 묻는 말로 시작합니다.
const STOCK_SAY: Record<string, string> = { '항체': '항체', '효소 · 단백질': '효소', '키트 · 패널': '키트', '화합물 · 염색 시약': '화합물', '배지 · 기타': '배지' };

export function useRoomItems(w: Workspace, bots: BotList, byId: Map<string, Entity>): RoomItem[] {
  const custom = useRoster(s => s.bots), channels = useRoster(s => s.channels);
  return useMemo(() => {
    const knows = knowsIn(w.onto) as (k: string) => boolean, tips = (list: string[]) => w.demo ? list : fitTips(list, knows) as string[];
    const out: RoomItem[] = [{ id: 'me', kind: 'me', name: MY_BOT, sub: '말하면 받아 정리하고, 필요하면 넘겨요', target: byId.get(w.persona.id), tips: [...(w.lead ? ['다들 출근했어?'] : []), '지금 점검할 문제 있어?', '다가오는 마감 알려 줘'] }];
    for (const b of custom) out.push({ id: b.id, kind: 'custom', name: b.name, sub: b.title || b.purpose, tips: tips(customTips(b.name)) });
    for (const c of channels) out.push({ id: c.id, kind: 'channel', name: c.name, sub: 'Bot ' + c.members.length + '개', members: c.members, tips: [] });
    // 시작 안내 Bot은 새 연구실을 채울 때만 씁니다(예시 연구실에서는 빼 둡니다).
    for (const r of bots.roles) if (!(w.demo && r.id === 'setup')) out.push({ id: r.id, kind: 'role', name: r.name, sub: r.does, tips: tips(r.tips) });
    for (const grp of bots.groups) for (const b of grp.bots) {
      if (grp.kind === 'stock') {
        const lots = (b.members || []).map(id => byId.get(id)).filter((x): x is Entity => x?.type === 'lot'), n = lots.filter(l => ['warn', 'bad'].includes(statusOf(l).level)).length;
        out.push({ id: b.id, kind: 'stock', name: b.name, sub: '시약 ' + ((b.members || []).length - lots.length) + '종' + (n ? ' · 확인할 Lot ' + n : ''), tips: [(STOCK_SAY[b.group || ''] || '시약') + ' 재고 알려 줘'] });
        continue;
      }
      const e = b.target ? byId.get(b.target) : undefined;
      if (!e || e.id === w.persona.id) continue;          // 내 기록의 Bot은 곧 개인 Bot입니다
      const s = statusOf(e), kind = grp.kind as Kind;
      out.push(kind === 'aide' ? { id: e.id, kind, name: b.name, sub: e.attrs.role || '', target: e, tips: ['최근에 뭐 했어?', '지금 맡은 과제가 뭐야?', '내일 랩미팅 10시라고 전해 줘'] }
        : kind === 'room' ? { id: e.id, kind, name: b.name, sub: e.attrs.use || '', target: e, tips: ['여기 뭐가 있어?', '문제 있어?'] }
        : { id: e.id, kind, name: b.name, sub: [s.label, e.attrs.location].filter(Boolean).join(' · '), target: e, tips: kind === 'server' ? (/스토리지|데이터 서버/.test(e.attrs.kind || '') ? ['용량 얼마나 찼어?', '백업은 잘 되고 있어?'] : ['요즘 어떤 작업이 돌았어?', '보증은 언제까지야?']) : ['요즘 누가 썼어?', '문제 있어?'], bad: s.level === 'bad' });
    }
    return out;
  }, [bots, byId, w.persona.id, w.onto, w.demo, w.blank, custom, channels]);
}
// 추천에서 만든 Bot에게 처음 건네 볼 말
const TIPS: Record<string, string[]> = { watch: ['이번 주에 챙길 장비 교정과 시약을 급한 순서로 정리해 줘'], meeting: ['이번 랩미팅 안건 다섯 개만 추려 줘'], newcomer: ['처음 왔는데 뭐부터 하면 돼?'], weekly: ['이번 주 정리해 줘'], protocol: ['가장 최근에 바뀐 프로토콜 검토해 줘'], trouble: ['최근에 QC 실패한 실험이 있어?'], stock: ['곧 못 쓰게 될 시약 알려 줘'], figure: ['출처가 끊긴 그림이 있어?'], finder: ['가장 최근에 나온 데이터 세 개 찾아 줘'], grant: ['다가오는 보고 마감부터 거꾸로 할 일 짜 줘'], stats: ['표본 단위가 걱정되는 결과가 있어?'], rehearsal: ['이번에 발표할 내용을 말할게'], reader: ['우리 과제와 관련된 논문이 기록에 있어?'] };
const customTips = (name: string) => TIPS[BOT_TEMPLATES.find(t => t.name === name)?.id || ''] || ['무엇을 도와줄 수 있어?'];
