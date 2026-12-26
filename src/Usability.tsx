// 0.22.0 사용성 평가 창(server/usability.mjs). 수행계획서의 '첫 과업 완료 · 학습 부담'을 잽니다.
// - 미션 열 개를 차례로 보여 주고, 화면 상태가 바뀌면(관계도에서 결과를 엶 · 분석 실행 · 방을 엶 · 두 실험 비교 답 · 재고 답 · 주문 요청 · 승인 · 실험 준비 · 새 Bot) 끝난 것으로 봅니다.
// - 미션마다 맡길 Bot의 말과 단계별 안내를 처음부터 펼쳐 보여 주고([자세히 접기]로 접음), 걸린 시간과 쉬움(SEQ, 1–10)을 남깁니다. 2026-12-10 전에는 [자세히]를 눌러야 안내가 열렸고 그 횟수(hints)를 남겼습니다.
// - 0.24.0 뒤 고침: 설문을 줄였습니다. 꼭 답할 것은 사용성 두 문항(UMUX-Lite, SUS로 환산)뿐이고,
//   응답자 유형 · 지금 연구실의 불편 · 계속 쓸지 · 지불 의사 · 남길 말은 한 장에 모아 고르지 않아도 됩니다.
// - 진행은 이 탭(sessionStorage)에만 두고, 보낼 때 이름 · 계정 없이 숫자만 보냅니다.
// - 0.24.0 뒤 고침 10: 창을 Labbing 디자인 퀘스트 창 v3.1.0 (다) 조합으로 바꿨습니다(사용자 확정 2026-12-10).
//   시작 안내 · 진행 중 · 완료는 남보라 창 하나(.qw), 미션이 열릴 때만 화면 가운데 장면(.qs-open: 왼쪽 그림 · 오른쪽 글, 보고한 사람 → 나 → 맡길 Bot)이 나옵니다.
//   일은 사람(예시 인물 최민재 · 송미경)이 교수에게 보고하고, 교수가 Bot에게 맡깁니다. 걸린 시간은 장면에서 [○○ Bot에게 맡기기]를 누른 때부터 잽니다.
// 시작: 주소에 ?eval=1(누구로 볼지 고르는 화면에서 바로 시작), 또는 안내(?) 메뉴의 '사용성 평가 참여'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointer, type ReactNode } from 'react';
import { api } from './api';
import { AGENT_NAMES, ownFace, spriteSrc } from './sprites';
import { useRoster } from './bots/store';
import type { Tab } from './Shell';
import type { ChatMsg, Workspace } from './types';
import { Coach } from './Coach';
import { ASKS, SCENES } from './Scenes';
import './usability.css';
import { EN, tr } from './i18n';

type X = { hits: string[]; bots: string[]; routine: boolean }; // bots: 내가 만든 Bot, routine: 저절로 할 일이 하나라도 켜져 있음
type Who = 'min' | 'song' | 'me';
// 보고하는 사람 둘은 예시 연구실의 예시 인물입니다(server/seed-data.mjs). '나'는 책임자 김 교수이고, 이름 · 얼굴 · 성별을 정하지 않아 뒷모습(me)으로만 보입니다.
// 인물과 첫 대사는 시작 인트로(src/intro, Labbing 디자인 H7)와 같습니다(사용자 확정 2026-12-10).
const PEOPLE: Record<Who, { name: string; role: string; face: string }> = { min: { name: '최민재', role: '박사과정', face: 'p07' }, song: { name: '송미경', role: '랩매니저', face: 'p14' }, me: { name: '김 교수', role: '연구책임자', face: 'me' } };
const TONE: Record<string, string> = { prep: '#e47f30', buy: '#1edbfa', bit: '#fbe202', check: '#df051d', onto: '#00c03b', setup: '#e22c96', aide: '#12b5a6' };
// 낱말 풀이: 번호와 약자를 처음 보는 사람도 알 수 있게 미션 창에 함께 둡니다(사용자 의견 2026-12-10 "R-1181이 뭔데?").
const Terms = ({ list }: { list: [string, string][] }) => <dl className="qw-terms">{list.map(([k, v]) => <div key={k}><dt>{nb(k)}</dt><dd>{v}</dd></div>)}</dl>;
// 글: ‘…’는 입력할 말, […]는 누를 곳입니다. {menu} · {chat}은 기기에 맞는 자리 이름으로 바꿔 보여 줍니다(place).
type Task = { // terms: 처음 보는 이름 풀이, found: 이 미션에서 알아낸 것(완료 창), why: 앞에서 알아낸 것 다음에 왜 이것을 하는지(브리핑의 '왜 해야 하나요?')
  terms: [string, string][]; found: string; why: string;
  key: string; by: 'min' | 'song'; bot: string; title: string; msg: string; goal: string; steps: string[]; report: string; low?: 'say' | 'both'; // low: 보고한 사람이 걱정하는 얼굴인 때(보고할 때만 · 끝까지)
  when?: (w: Workspace) => boolean; seen: (w: Workspace, x: X) => string[]; done: (w: Workspace, seen: Set<string>, x: X) => boolean
};
const msgs = (w: Workspace): ChatMsg[] => [...(w.chat || []), ...Object.values(w.rooms || {}).flat()];
const named = (w: Workspace, type: string, name: string) => w.onto.entities.find(e => e.type === type && e.name === name);
const hitIds = (x: X, where: string) => x.hits.filter(h => h.startsWith(where + ':')).map(h => h.slice(where.length + 1));
// 새로 온 Bot의 답 가운데 card가 맞는 것이 있는지 봅니다.
const answered = (w: Workspace, s: Set<string>, ok: (c: NonNullable<ChatMsg['card']>) => boolean) => msgs(w).some(m => !s.has(m.id) && m.role === 'agent' && !!m.card && ok(m.card));
const msgIds = (w: Workspace) => msgs(w).map(m => m.id);
// 미션 9: 이 미션을 시작한 뒤 새 실험 계획(run)이 등록되었는지
const planned = (w: Workspace, s: Set<string>) => w.onto.entities.some(e => e.type === 'run' && e.status !== 'rejected' && !s.has(e.id));
// 두 번 다 측정에 쓴 장비(Cytek Aurora)가 있는 방(가상 실험실 미션의 목표). 장비를 바로 눌러도 됩니다
const auroraRooms = (w: Workspace) => { const eq = named(w, 'equipment', 'Cytek Aurora'), out = new Set<string>(eq ? [eq.id] : []); if (eq) for (const r of w.onto.relations) if (r.from === eq.id && r.type === 'located_in') out.add(r.to); for (const e of w.onto.entities) if (e.type === 'room' && e.name.includes('유세포분석실')) out.add(e.id); return out; };

// 0.24.0 뒤 고침 9: 이야기 '같은 실험, 다른 숫자'. 예시 데이터에 들어 있는 값 그대로입니다(server/seed.mjs, tests/rundiff.test.mjs).
// 논문 Figure 2B의 CD4 값은 R-1181(11/2)의 결과 A-0615에서 나왔습니다(MC903군 41.2%). 그때 얼려 둔 같은 세포를 11/9에 다시 찍은 R-1181-2는 17.8%입니다.
// 분석(다시 돌려도 같음) → 장비(두 번 다 교정 기한 안) → 시약(Anti-CD4 항체 Lot만 다름) 순서로 확인하고, 두 Lot을 나란히 찍을 준비를 합니다.
// 글은 '이걸 왜 하는지'가 이어지게 씁니다(사용자 의견 2026-12-10 "앞뒤 개연성과 핍진성을 사용자가 이해하도록"): 논문에 틀린 숫자를 실을 수 없음 → 빨리 확인할 수 있는 계산부터 → 장비 → 실험한 날의 교정 기한 → 실험 조건(Lot)
// → 단정하지 않으려면 비교 실험이 필요하고 옛 Lot이 있어야 함 → 이유를 알 때까지 같은 Lot으로 하려고 더 요청 → 연구비는 책임자가 정함 → 비교 실험 → 다음에는 먼저 알려 주게.
// Lot이 원인이라고 하지 않습니다. 기록에서 다른 것이 그것 하나라서 확인해 보는 것입니다. 글은 Labbing 디자인 시안 v3.1.0(missions.js)입니다.
// 미션 1에서 관계도 Bot에게 물을 말(입력 칸에 써 둡니다). 안내(src/Coach.tsx의 CUES.graph)와 같은 글입니다.
const ASK1 = 'TSLP 원고 Figure 2B의 41%는 어느 실험에서 나왔어?';
const TASKS: Task[] = [
  // 미션 1 · 3 · 4는 사람이 관계도 · 지도 · 일정을 뒤지지 않고, Bot에게 물으면 Bot이 온톨로지에서 찾아 알려 줍니다.
  // "최민재가 모든 실험 기록을 온톨로지에 올렸고, 내 확인 지시에 따라 온톨로지에서 봇이 검색해서 알려주는 식 … 미션도 내가 찾는 게 아니고 봇이 찾아 주는 느낌"(사용자 의견 2026-12-10).
  { key: 'graph', by: 'min', low: 'both', bot: 'onto', title: '논문 그림 2B의 41%가 어느 실험에서 나온 숫자인지 찾기', msg: '논문 그림 2B에 넣은 41%가, 얼려 둔 같은 세포로 다시 재니 18%로 나왔어요. 이대로 논문을 내도 될지 모르겠어요.',
    goal: '관계도 Bot에게 그림 2B의 41%가 어느 실험에서 나왔는지 물어보기',
    terms: [['41%와 18%', '귀 피부의 면역세포 가운데 CD4 T세포가 차지한 비율'], ['TSLP 원고', '우리 연구실이 쓰고 있는 논문. 그림 2B가 여기에 실려요']],
    why: '틀린 숫자를 논문에 실을 수는 없어요. 41%가 맞는 값인지 확인하려면, 먼저 그 숫자가 나온 실험과 분석 기록을 찾아야 해요.', found: '논문 그림의 41%는 11월 2일에 한 첫 실험(R-1181)의 분석 결과 A-0615예요.',
    // 2026-12-11: 시작하면 [관계도 Bot] 방이 열리고 물을 말이 입력 칸에 써 있습니다(ASK1, src/Dock.tsx의 labbing:ask). 사람은 [보내기]만 누릅니다.
    // 안내(src/Coach.tsx)의 단계 번호와 맞게 세 줄을 그대로 둡니다: 0 방 열기 · 1 보내기 · 2 답 보기
    steps: ['[관계도 Bot] 대화방이 열려 있어요. 닫았다면 {chat}의 [‹]를 눌러 다시 골라요.', '입력 칸에 써 둔 ‘TSLP 원고 Figure 2B의 41%는 어느 실험에서 나왔어?’를 [보내기]로 보내요.', '답에서 41%가 나온 분석 결과와 실험을 보면 끝이에요.'],
    report: '그림의 41%는 분석 결과 A-0615, 11월 2일 실험 R-1181에서 나왔어요. 온톨로지에서 이어진 기록을 따라 찾았어요.',
    // 관계도 Bot의 출처 답에 A-0615나 R-1181이 있으면 끝입니다. 예전처럼 관계도에서 직접 열어도 끝으로 봅니다.
    seen: msgIds, done: (w, s, x) => { const want = [named(w, 'result', 'A-0615')?.id, named(w, 'run', 'R-1181')?.id].filter(Boolean); return answered(w, s, c => c.kind === 'answer' && c.answer.tool === 'lineage' && c.answer.nodeIds.some(id => want.includes(id))) || hitIds(x, 'graph').some(id => want.includes(id)); } },
  { key: 'rerun', by: 'min', low: 'say', bot: 'bit', title: '41%가 나온 분석을 다시 계산해 계산 실수인지 확인하기', msg: 'A-0615는 제가 11월 초에 계산한 값이에요. 혹시 그때 제가 계산을 잘못한 건 아닐까요?',
    goal: '데이터 Bot에게 A-0615를 다시 계산하게 하고, 재현 기록 남기기',
    terms: [['A-0615', '논문 그림의 41%가 나온 분석 결과의 번호'], ['재현 기록', '같은 원자료와 같은 코드로 다시 계산했더니 같은 값이 나왔다는 기록']],
    why: '41%가 계산 실수였다면 논문 그림만 고치면 돼요. 실험을 의심하기 전에, 가장 빨리 확인할 수 있는 계산부터 다시 해 봐요. 확인한 기록을 남겨 두면 나중에 같은 의심을 되풀이하지 않아도 돼요.', found: '계산 실수는 아니에요. 같은 원자료로 다시 계산해도 41%예요.',
    steps: ['{chat}의 [‹]를 눌러 목록을 열고 [데이터 Bot]을 골라요.', '‘A-0615 재현되는지 확인해 줘’라고 보내요.', '올라온 카드의 [실행]을 눌러요. 사람이 눌러야만 돌아가고, 1분 안팎 걸려요.', '결과를 보고 [재현 기록 남기기]를 누르면 끝이에요. A-0615에 기록이 붙어요.'],
    report: '같은 원자료 · 같은 코드로 다시 계산했더니 같은 값이 나왔어요. 계산 실수는 아니에요. A-0615에 재현 기록을 붙였어요.',
    // 결과만 보고 끝내지 않고, [재현 기록 남기기]로 A-0615에 기록을 붙여야 끝입니다(사용자 의견 2026-12-10 "재현 기록 남기기 버튼이 있는데 안 써서 찜찜해").
    when: w => !!w.analysis, seen: w => (w.analyses || []).filter(a => a.saved).map(a => a.id), done: (w, s) => (w.analyses || []).some(a => !s.has(a.id) && a.ok && a.saved) },
  { key: 'map', by: 'song', bot: 'check', title: '두 실험을 잰 장비가 어디 있고, 교정은 제때 되어 있는지 보기', msg: '계산이 맞다면 장비도 봐야 해요. 장비 기준이 틀어지면 같은 세포도 다르게 나오거든요. 두 번 다 Cytek Aurora로 쟀어요.',
    goal: '점검 Bot에게 Cytek Aurora가 어디 있는지 묻고, 지도에서 상태 보기',
    terms: [['Cytek Aurora', '세포를 하나씩 세는 장비(유세포분석기)의 이름'], ['교정', '장비가 정확히 재도록 기준에 맞추는 점검']],
    why: '장비에 문제가 있었다면 41%도 18%도 믿기 어려워요. 그 장비가 어디 있고 지금 상태가 어떤지부터 봐요.', found: 'Cytek Aurora는 B204 유세포분석실에 있어요. 그런데 교정 기한이 지나 있어요.',
    steps: ['{chat}의 [‹]를 눌러 목록을 열고 [점검 Bot]을 골라요.', '‘Cytek Aurora 어디 있어?’라고 보내요.', '답 카드의 [지도에서 보기]를 누르면 끝이에요.'],
    report: 'Cytek Aurora는 B204 유세포분석실에 있어요. 그런데 장비 기록을 보니 교정 기한이 지났어요.',
    // 지도에서 그 장비나 방이 열려야 끝입니다(답 카드의 [지도에서 보기] · 지도에서 직접 눌러도 됩니다).
    seen: () => [], done: (w, _s, x) => { const rooms = auroraRooms(w); return hitIds(x, 'map').some(h => rooms.has(h.split(':')[0])); } },
  { key: 'schedule', by: 'song', bot: 'check', title: '두 실험을 한 날, 장비의 교정 기한이 지나 있었는지 확인하기', msg: '교정 기한이 지난 걸 저도 뒤늦게 알았어요. 두 실험을 한 날에도 이미 지나 있었던 걸까요?',
    goal: '점검 Bot에게 두 실험을 한 날이 교정 기한 안이었는지 물어보기',
    terms: [['교정 기한', '장비를 기준에 맞추는 점검을 다시 해야 하는 날']],
    why: '지금 기한이 지났다고 그날 잰 값까지 틀린 것은 아니에요. 두 실험을 한 날이 기한 전이었다면, 장비 탓일 가능성은 낮아요.', found: '두 실험 모두 교정 기한(11월 10일) 전에 쟀어요. 장비 탓일 가능성은 낮아요.',
    steps: ['{chat}의 [‹]를 눌러 목록을 열고 [점검 Bot]을 골라요.', '‘R-1181이랑 R-1181-2 잰 날 Cytek Aurora 교정 기한 안이었어?’라고 보내요.', '답 카드에서 두 실험이 기한 안인지 보면 끝이에요.'],
    report: '교정 기한은 11월 10일이에요. 11월 2일과 11월 9일, 두 실험 모두 기한 안에 쟀어요.',
    // 점검 Bot의 교정 기한 답이 오면 끝입니다. 예전처럼 일정에서 그 줄을 눌러도 끝으로 봅니다.
    seen: msgIds, done: (w, s, x) => { const id = named(w, 'equipment', 'Cytek Aurora')?.id; return !!id && (answered(w, s, c => c.kind === 'calib' && c.id === id) || hitIds(x, 'schedule').includes(id)); } },
  { key: 'diff', by: 'min', low: 'both', bot: 'bit', title: '41%와 18%가 나온 두 실험에서 서로 다른 조건 찾기', msg: '계산도 장비도 아니라면, 다시 할 때 제가 뭔가 다르게 한 것 같아요. 그런데 뭔지 모르겠어요.',
    goal: '데이터 Bot에게 첫 실험(R-1181)과 다시 한 실험(R-1181-2)을 비교해 달라고 하기',
    terms: [['R-1181', '11월 2일에 한 첫 실험의 번호(41%)'], ['R-1181-2', '11월 9일에 같은 세포로 다시 한 실험의 번호(18%)']],
    why: '같은 세포를 같은 장비로 쟀는데 숫자가 달라졌어요. 그렇다면 실험 조건 가운데 바뀐 것이 있을 거예요. 두 실험 기록을 나란히 놓고 찾아봐요.', found: '다른 것은 하나, 세포를 물들이는 항체의 Lot(생산 묶음)이에요. 첫 실험은 옛 Lot A04-1718, 다시 한 실험은 새 Lot A04-1796을 썼어요.',
    steps: ['{chat}의 [‹]를 눌러 목록을 열고 [데이터 Bot]을 골라요.', '‘R-1181이랑 R-1181-2 비교해 줘’라고 보내요.', '답 카드에서 ‘다른 것’ 줄을 봐요.'],
    report: '다른 것은 하나예요. 세포를 물들이는 Anti-CD4 항체의 Lot(생산 묶음)이 A04-1718에서 A04-1796으로 바뀌었어요.',
    seen: msgIds, done: (w, s) => answered(w, s, c => c.kind === 'answer' && c.answer.tool === 'diff') },
  { key: 'stock', by: 'song', bot: 'buy', title: '첫 실험에 쓴 옛 Lot 항체가 얼마나 남았는지 알아보기', msg: '같은 항체라도 Lot이 바뀌면 결과가 달라질 수 있어요. 옛 Lot으로 다시 재 보면 알 텐데, 아직 남아 있을까요?',
    goal: '구매 Bot에게 항체 Anti-CD4가 Lot별로 얼마나 남았는지 물어보기',
    terms: [['Lot', '한 번에 함께 만든 시약 묶음. 같은 시약도 Lot마다 조금 다를 수 있어요'], ['Anti-CD4', '두 실험에 쓴 항체. CD4 T세포에 붙어 색을 내요']],
    why: 'Lot이 다르다고 해서 Lot 때문이라고 단정할 수는 없어요. 같은 세포를 두 Lot으로 나란히 재 봐야 하고, 그러려면 옛 Lot이 남아 있어야 해요.', found: '옛 Lot(A04-1718)은 25회분 남았어요. 최소로 둘 75회분보다 적어요.',
    steps: ['{chat}의 [‹]를 눌러 목록을 열고 [구매 Bot]을 골라요.', '‘Anti-CD4 재고 알려 줘’라고 보내요.', 'Lot 두 개의 남은 양이 나오면 끝이에요.'],
    report: '옛 Lot A04-1718은 25회분 남았어요. 최소로 둘 75회분보다 적어요.',
    seen: msgIds, done: (w, s) => { const id = named(w, 'lot', 'Anti-CD4 APC lot A04-1718')?.id; return answered(w, s, c => c.kind === 'stock' && (!id || c.lots.includes(id))); } },
  { key: 'order', by: 'song', bot: 'buy', title: '남은 실험에 쓸 옛 Lot 항체 주문 요청을 구매 Bot에게 맡기기', msg: '25회분이면 비교 실험은 할 수 있어요. 하지만 논문에 남은 실험까지 하기에는 모자라요. 같은 Lot을 더 사 둘까요?',
    goal: '구매 Bot에게 옛 Lot(A04-1718) 주문 요청을 올리게 하기',
    terms: [['주문 요청', '사도 되는지 묻는 글. 실제 주문은 승인 뒤에 사람이 해요']],
    why: '이유를 알기 전에 항체를 새 Lot으로 바꾸면, 앞으로 나올 숫자도 견주기 어려워요. 남은 실험도 옛 Lot으로 할 수 있게 더 요청해 둬요.', found: '구매 Bot이 옛 Lot(A04-1718) 주문 요청을 올렸어요. 아직 주문된 것은 아니에요.',
    steps: ['구매 Bot 대화방의 재고 답을 봐요.', 'A04-1718 옆의 [주문 요청 만들기]를 누르면 끝이에요.'],
    report: 'A04-1718 주문 요청을 올렸어요. 제가 주문하지는 않아요. 책임자의 승인을 기다려요.',
    // 앞 미션(재고 답)에서 미리 눌렀어도 끝난 것으로 봅니다(같은 요청은 두 번 만들 수 없습니다).
    seen: w => w.onto.actions.map(a => a.id), done: (w, s) => { const id = named(w, 'lot', 'Anti-CD4 APC lot A04-1718')?.id; return w.onto.actions.some(a => a.kind === 'reorder' && a.status !== 'rejected' && (a.target === id || !s.has(a.id))); } },
  // 승인은 맡기는 일이 아닙니다: 구매 Bot이 올린 요청을 내가 정합니다(OWN).
  { key: 'approve', by: 'song', bot: 'buy', title: '구매 Bot이 올린 옛 Lot 항체 주문 요청을 연구책임자로서 승인하기', msg: '구매 Bot이 올린 주문 요청을 봤어요. 교수님이 승인해 주셔야 제가 공급사에 주문할 수 있어요.',
    goal: '승인 화면에서 옛 Lot(A04-1718) 주문 요청을 확인하고 승인하기',
    terms: [['A04-1718', '첫 실험에 쓴 항체 Anti-CD4의 옛 Lot 번호']],
    why: '연구비를 쓰는 일은 Bot도 랩매니저도 대신 정할 수 없어요. 무엇을 왜 사는지 보고, 연구책임자인 내가 정해요.', found: '옛 Lot 주문을 승인했어요. 공급사 주문은 랩매니저 송미경이 넣어요.',
    steps: ['{menu}의 [승인]을 눌러요. 여러 사람이 올린 요청이 모여 있어요.', '‘Anti-CD4 APC lot A04-1718’ 요청의 내용을 봐요.', '그 줄의 [승인]을 누르면 끝이에요.'],
    report: 'A04-1718 주문 요청을 승인하셨어요. 저도 Labbing도 대신 주문하지 않고, 송미경이 공급사에 주문해요.',
    // 앞 미션에서 요청을 건너뛰었으면 다른 요청을 승인해도 됩니다.
    seen: w => w.onto.actions.filter(a => a.status !== 'pending').map(a => a.id), done: (w, s) => w.onto.actions.some(a => ['approved', 'executed'].includes(a.status) && !s.has(a.id)) },
  { key: 'prep', by: 'min', bot: 'prep', title: '같은 세포를 옛 Lot과 새 Lot으로 나란히 재는 비교 실험 준비하기', msg: '주문이 오기 전이라도, 남은 25회분으로 비교 실험부터 하고 싶어요. 얼려 둔 같은 세포를 옛 Lot과 새 Lot으로 나란히 재 볼게요.',
    goal: '준비 Bot에게 두 Lot 비교 실험을 준비시켜 계획으로 등록하고, 개인 Bot에게 오늘 누가 나와 있는지 물어보기',
    terms: [['계획으로 등록', '실험 기록(R-번호)을 만들고 담당 연구원과 날짜를 정하는 것']],
    why: '다른 조건은 그대로 두고 Lot만 바꿔 재면, 41%와 18%의 차이가 Lot 때문인지 알 수 있어요. 계획으로 등록하면 누가 언제 할지 정해지고, 오늘 연구실에 누가 나와 있는지 보면 바로 잴 수 있을지도 알 수 있어요.', found: '두 Lot을 나란히 잴 비교 실험을 계획으로 등록했어요. 담당은 최민재이고, 오늘 출근해 유세포분석실에서 Cytek Aurora를 쓰고 있어요. 재기 전에 장비 교정부터 해야 해요.',
    steps: ['{chat}의 [‹]를 눌러 목록을 열고 [준비 Bot]을 골라요.', '‘Anti-CD4 두 Lot 비교 실험 준비해 줘’라고 보내요.', '준비 카드의 확인할 점을 보고 [계획으로 등록]을 눌러요. 담당 연구원도 함께 정해져요.', '[‹]를 눌러 목록을 열고 [개인 Bot]을 골라요.', '‘다들 출근했어?’라고 보내요. 담당 최민재가 지금 어디에 있는지 보면 끝이에요.'],
    report: '두 Lot 비교 실험을 계획으로 등록했어요. 담당은 최민재 님이고, 오늘 출근해 유세포분석실에 있어요. 측정 전에 Cytek Aurora 교정부터 해야 해요.',
    // 준비 카드만 보고 끝내지 않고, 계획으로 등록해 실험 기록과 담당이 생겨야 합니다(사용자 의견 2026-12-10 "계획으로 등록까지 하는 게 낫지 않아?").
    // 그다음 개인 Bot의 출근 현황('다들 출근했어?')까지 봐야 끝입니다(사용자 의견 2026-12-11 "이 기능도 미션에 한군데 적절히 넣으면 어떨까", 미션 9로 정함).
    seen: w => [...w.onto.entities.filter(e => e.type === 'run').map(e => e.id), ...msgIds(w)], done: (w, s) => planned(w, s) && answered(w, s, c => c.kind === 'presence') },
  { key: 'bot', by: 'song', bot: 'aide', title: '교정 기한과 모자란 시약을 매주 먼저 알려 줄 Bot 만들기', msg: '교정 기한이 지난 것도, 옛 Lot이 모자란 것도 이번 일을 겪고서야 알았어요. 매주 저 혼자 다 챙기기는 어려워요.',
    goal: '매주 월요일 아침에 점검해 줄 Bot 만들기',
    terms: [['새 Bot', '이름 · 모습 · 할 일을 정해 만드는 나만의 Bot. 내가 볼 수 있는 기록만 봐요'], ['저절로 하기', '정한 요일과 시각이 되면 Bot이 알아서 하고 답을 남기는 것']],
    why: '숫자가 달라진 뒤에 기록을 뒤지면 늦어요. 교정 기한과 모자란 시약을 매주 먼저 알려 주는 Bot이 있으면, 실험하기 전에 챙길 수 있어요.', found: '매주 월요일 아침 9시에 교정 기한과 모자란 시약을 알려 줄 Bot이 생겼어요.',
    steps: ['{make}', '맨 위에서 ‘주간 점검 지킴이’를 골라요.', '이름 · 모습 · 할 일을 봐요. 마음대로 바꿔도 돼요.', '[Bot 만들기]를 누르면 끝이에요.'],
    report: '새 Bot이 생겼어요. 정한 요일과 시각이 되면 장비 교정 기한과 모자란 시약을 먼저 알려 줘요.',
    // 저절로 할 일(정기 작업)까지 켜야 끝납니다.
    seen: (_w, x) => x.bots, done: (_w, s, x) => x.routine && x.bots.some(b => !s.has(b)) }
];
// 창에 같이 쓰는 글(시안 missions.js의 T)
const T = {
  title: '같은 세포인데 숫자가 달라졌어요', min: '교수님, 논문에 넣을 실험을 같은 세포로 한 번 더 했는데요… 결과가 다르게 나왔어요 😭',
  lead: '당신은 이 연구실의 김 교수입니다. 이유를 찾는 일을 Bot 팀에게 하나씩 맡겨 주세요.', sub: 'Labbing을 처음 쓰는 분이 얼마나 쉽게 쓰는지 재는 평가예요. 다 마치면 짧은 설문에 답해 주세요.',
  ask: '방금 미션은 얼마나 쉬웠나요?', last: '41%와 18%가 다른 이유로 남은 후보는 항체의 Lot 하나예요. 그것을 확인할 실험을 계획했고, 다음에는 먼저 알려 줄 Bot도 생겼어요. 이제 짧은 설문만 남았어요.', count: '마친 미션'
};
// 점수는 모두 1–10입니다(사용자 의견 2026-12-10 "7점 체계 좀 애매함"). 서버가 0–100으로 맞춘 뒤 SUS 점수로 환산합니다(server/usability.mjs).
const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
// 사용성 두 문항(UMUX-Lite)
const UMUX = ['Labbing은 내가 필요한 일을 할 수 있게 해 준다.', 'Labbing은 쓰기 쉽다.'];
// 지금 연구실의 불편(고르지 않아도 됩니다). 보고서 '문제 해결의 가치'를 참여자 답으로 확인합니다.
const LAB: { key: string; q: string; options: [string, string][] }[] = [
  { key: 'onboard', q: '신입이 혼자 실험 · 분석을 하기까지 보통 얼마나 걸리나요?', options: [['lt1', '1개월 이내'], ['1to3', '1~3개월'], ['3to6', '3~6개월'], ['gt6', '6개월 넘게'], ['na', '모름']] },
  { key: 'stockout', q: '시약이 떨어진 걸 실험 직전 · 도중에 아는 일은?', options: [['rare', '거의 없음'], ['month', '한 달 1~2번'], ['week', '한 주 1번쯤'], ['week2', '한 주 2번 넘게'], ['na', '모름']] },
  { key: 'aiblock', q: '미공개 자료 걱정에 AI를 연구 일에 못 쓰거나 꺼린 적은?', options: [['often', '자주'], ['some', '가끔'], ['never', '없음'], ['nouse', 'AI 안 씀']] }
];
const MORE: { key: 'role' | 'reuse' | 'wtp'; q: string; options: [string, string][] }[] = [
  { key: 'role', q: '어떤 분인가요?', options: [['lab', '연구실에서 일해요'], ['student', '학생'], ['other', '그 밖']] },
  { key: 'reuse', q: '우리 연구실에 있다면 계속 쓰시겠어요?', options: [['yes', '꼭 쓰고 싶어요'], ['maybe', '써 볼 만해요'], ['no', '안 쓸 것 같아요']] },
  // 가격은 연구실 단위로 묻습니다(목표 가격: 연구실당 연 200만 원, 한 달 약 17만 원). 예전 문항은 연구자 한 명 기준 3만 원이 가장 높아 낮은 쪽에 몰려 있었습니다(사용자 의견 2026-12-10).
  { key: 'wtp', q: '우리 연구실 전체가 쓴다면, 한 달에 얼마까지 낼 수 있나요? (연구비 포함)', options: [['0', '무료만'], ['50k', '5만 원까지'], ['100k', '10만 원까지'], ['200k', '20만 원까지'], ['500k', '50만 원까지'], ['1m', '100만 원 이상'], ['unsure', '모름']] }
];

type Rec = { key: string; ms: number; done: boolean; skipped: boolean; seq: number | null };
type Step = 'intro' | 'open' | 'task' | 'seq' | 'clear' | 'rate' | 'more' | 'sent';
type State = { step: Step; starting?: boolean; back?: boolean; keys: string[]; i: number; t0: number; seen: string[]; hits?: string[]; recs: Rec[]; umux: (number | null)[]; role: string; lab?: Record<string, string>; reuse?: string; wtp?: string; comment: string; result?: { sus: number; n: number; mean: number | null }; ticket?: string; raffled?: boolean };
// v3: 미션이 새 이야기로 바뀌어, 예전 진행(v1 · v2)은 이어 받지 않습니다.
const KEY = 'labbing.eval.v3', GO = 'labbing.eval.go';
const load = (): State | null => { try { const x = JSON.parse(sessionStorage.getItem(KEY) || 'null'); return x && x.step && Array.isArray(x.keys) ? x : null; } catch { return null; } };
const fresh = (w: Workspace): State => ({ step: 'intro', keys: TASKS.filter(t => !t.when || t.when(w)).map(t => t.key), i: 0, t0: 0, seen: [], hits: [], recs: [], umux: [null, null], role: '', comment: '' });
const mmss = (ms: number) => { const s = Math.max(0, Math.floor(ms / 1000)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const PROMISES = ['걸린 시간, 미션을 마쳤는지, 설문 답만 보내요. 대화 내용은 보내지 않아요.', '다 마치면 경품 추첨에 응모할 수 있어요(선택). 이름 · 휴대폰 번호는 설문 답과 따로 둬요.', '예시 데이터로 만든 연구실에서 해요. 바뀐 것은 이 체험에만 남아요.', '언제든 그만둘 수 있고, 그만두면 아무것도 보내지 않아요.'];
const wantsEval = () => new URLSearchParams(location.search).get('eval') === '1';
const dropParam = () => history.replaceState(null, '', location.pathname);


// ── 작은 조각: 사람 얼굴 · Bot 그림 · 화살표 · 시간 · 진행 표시 ──
// 걱정하는 얼굴(Labbing 디자인, 인트로의 최민재와 같은 얼굴 선)은 최민재만 있습니다. 이유를 모르는 동안에는 걱정하고, 풀리면 웃습니다.
// '나'의 얼굴은 아바타 편집기에서 바꿀 수 있습니다.
let mine = '';
const face = (who: Who, low = false) => who === 'me' && mine ? spriteSrc(mine) : spriteSrc(PEOPLE[who].face + (low && who === 'min' ? '-worried' : ''));
const Face = ({ who, size, low }: { who: Who; size: number; low?: boolean }) => <span className="pf" style={{ width: size, height: size }}><img src={face(who, low)} alt="" /></span>;
const Ex = () => <em className="ex">예시</em>;
const BotPic = ({ id }: { id: string }) => <img src={'/bots-v140/bot-' + id + '.webp'} alt="" />;
const botName = (id: string) => id === 'aide' ? '개인 Bot' : AGENT_NAMES[id]?.name || id;
const ArrowSvg = () => <svg width="34" height="18" viewBox="0 0 34 18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 9h28M23 2.5 30 9l-7 6.5" /></svg>;
// 미션 창 왼쪽 모식도(사용자 의견 2026-12-10): ① 보고한 사람이 실험 기록을 온톨로지에 올림 ② 그 사람이 나에게 보고("최민재가 나한테는 보고 안했어? 보고했잖아") ③ 내가 Bot에게 확인을 지시 ④ Bot이 온톨로지에서 검색 ⑤ Bot이 나에게 알려 줌.
// "최민재, 봇, 그리고 온톨로지를 넣어서 … 내 확인 지시에 따라 온톨로지에서 봇이 검색해서 알려주는 식의 모식도". 넓은 화면과 휴대전화의 자리가 달라 두 벌입니다.
const Tip = ({ id }: { id: string }) => <marker id={id} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M1 1l7 4-7 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></marker>;
// 넓은 화면: 그림은 제목 바로 아래부터 창 맨 아래까지 찹니다. 위 줄(최민재 · 온톨로지)은 위에, 나는 맨 아래에 두고, 늘어난 높이(d)만큼 Bot과 화살표를 그 사이에 벌립니다
// (사용자 의견 2026-12-11 "글씨 밑에 여백 너무 많음"). 화살표는 기본 그림(높이 430)의 점을 위 · 가운데 · 아래 구역에 따라 옮겨 그립니다.
const LOOP_H = 430;
const ly = (y: number, d: number) => y <= 160 ? y : y < 270 ? y + d / 2 : y >= 300 ? y + d : y + d / 2 + (y - 270) / 30 * d / 2;
const lp = (d: number, ...xy: number[]) => { const p = xy.map((v, j) => j % 2 ? Math.round(ly(v, d)) : v); return `M${p[0]} ${p[1]} C ${p[2]} ${p[3]}, ${p[4]} ${p[5]}, ${p[6]} ${p[7]}`; };
const Loop = () => {
  const ref = useRef<SVGSVGElement>(null), [d, setD] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current?.parentElement; if (!el) return;
    const fit = () => { const v = Math.max(0, Math.round(el.offsetHeight - LOOP_H)); el.style.setProperty('--d', v + 'px'); setD(v); };
    fit(); const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, []);
  return <>
  <svg ref={ref} className="qs-loop is-wide" viewBox={`0 0 360 ${LOOP_H + d}`} aria-hidden="true"><defs><Tip id="qs-ah" /></defs>
    <path className="a1" d={lp(d, 120, 66, 144, 46, 176, 44, 200, 58)} markerEnd="url(#qs-ah)" />
    <path className="a5" d={lp(d, 40, 142, 8, 240, 16, 340, 134, 368)} markerEnd="url(#qs-ah)" />
    <path className="a2" d={lp(d, 132, 318, 100, 296, 98, 236, 128, 208)} markerEnd="url(#qs-ah)" />
    <path className="a3" d={lp(d, 220, 192, 240, 182, 258, 170, 270, 152)} markerStart="url(#qs-ah)" markerEnd="url(#qs-ah)" />
    <path className="a4" d={lp(d, 232, 208, 262, 236, 260, 296, 228, 318)} markerEnd="url(#qs-ah)" /></svg>
  <svg className="qs-loop is-narrow" viewBox="0 0 340 232" aria-hidden="true"><defs><Tip id="qs-ah2" /></defs>
    <path className="a1" d="M78 36 C 94 26, 108 26, 122 34" markerEnd="url(#qs-ah2)" />
    <path className="a5" d="M50 102 C 52 150, 90 186, 140 192" markerEnd="url(#qs-ah2)" />
    <path className="a3" d="M262 36 C 246 26, 232 26, 218 34" markerStart="url(#qs-ah2)" markerEnd="url(#qs-ah2)" />
    <path className="a2" d="M204 182 C 250 172, 284 140, 290 100" markerStart="url(#qs-ah2)" markerEnd="url(#qs-ah2)" /></svg>
</>;
};
// 온톨로지 그림(Labbing 이미지 제작, 사용자 승인 2026-12-10): 가운데 4층과 양옆 DB 6개가 이어진 가로 그림. 그림 안에 글자가 없고, 이름표는 여기서 붙입니다.
const ONTO_ART = '/sprites/ontology.webp?v=1210b';
const Clock = () => <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><circle cx="8" cy="8" r="6.2" /><path d="M8 4.6V8l2.3 1.5" strokeLinecap="round" /></svg>;
const Tick = () => <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.4l2.9 2.8 6-6.4" /></svg>;
const Spark = ({ x, y, s }: { x: number; y: number; s: number }) => <svg className="qw-spark" style={{ right: x, top: y }} width={s} height={s} viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M10 0c.7 5.6 3.7 8.9 10 10-6.3 1.1-9.3 4.4-10 10-.7-5.6-3.7-8.9-10-10C6.3 8.9 9.3 5.6 10 0z" /></svg>;
// 기록 번호(A04-1796, R-1181-2)가 붙임표에서 두 줄로 갈라지지 않게 하고, ‘입력할 말’과 [누를 곳]을 표시합니다.
// 영어판에서는 숫자 뒤 조사를 함께 묶지 않습니다(묶으면 '41%와' 같은 조각이 따로 번역되어 문장이 어색해집니다).
const NB = EN ? /(Anti-CD4|[A-Z]\d*-\d+(?:-\d+)?|\d+(?:\.\d+)?%)/ : /(Anti-CD4|[A-Z]\d*-\d+(?:-\d+)?|\d+(?:\.\d+)?%[가-힣]*)/;
const nb = (t: string) => t.split(NB).map((x, j) => j % 2 ? <span key={j} className="nb">{x}</span> : <Fragment key={j}>{x}</Fragment>);
const fmt = (t: string) => t.split(/(‘[^’]+’|\[[^\]]+\])/).map((x, j) => !(j % 2) ? <Fragment key={j}>{nb(x)}</Fragment> : x[0] === '[' ? <kbd key={j}>{x.slice(1, -1)}</kbd> : <q key={j}>{nb(x.slice(1, -1))}</q>);
// 기기에 맞는 자리 이름: 글에 적은 곳과 화면의 모양이 같아야 헷갈리지 않습니다(사용자 의견 2026-12-10).
const place = (t: string) => { const m = matchMedia('(max-width: 759px)').matches; return t.replace('{menu}', m ? '아래 탭' : '왼쪽 메뉴').replace('{chat}', m ? '[대화] 탭 맨 위' : '오른쪽 대화창 맨 위').replace('{make}', m ? '[대화] 탭의 목록에서 [+]를 누르고 [새 Bot]을 골라요.' : '왼쪽 메뉴의 [Bot]을 누르고 [새 Bot]을 눌러요.'); };
// 본문에서 하는 미션(대화창을 쓰지 않음)
const side = (key: string) => ['approve', 'bot'].includes(key); // 미션 1 · 3 · 4는 대화창에서 Bot에게 묻습니다(2026-12-10)
const DEEDS = ['order', 'approve', 'prep', 'bot']; // 알아내는 것이 아니라 무엇을 하는 미션. 건너뛰면 한 것으로 쓰지 않습니다.
const OWN = 'approve'; // Bot에게 맡기지 않고 내가 정하는 미션
const CREW = ['onto', 'bit', 'check', 'buy', 'prep'];
// 창 머리: 보고한 사람 얼굴(창 왼쪽 위로 튀어나옴) · 금빛 표 · 이름 · 오른쪽 칩 · 접기
function Head({ who, low, tag, title, right, fold, onDrag }: { title?: string; onDrag?: (e: ReactPointer) => void; who: Who; low?: boolean; tag: string; right?: ReactNode; fold?: { open: boolean; toggle: () => void } }) {
  return <div className={'qw-head' + (onDrag ? ' can-drag' : '')} onPointerDown={onDrag} title={onDrag ? '끌어서 옮길 수 있어요' : undefined}><span className="qw-person"><img src={face(who, low)} alt="" /></span>
    <div className="qw-who"><span className="qw-tag"><em>{tag}</em></span><span className="qw-step"><b>{PEOPLE[who].name}</b> <span className="role">{PEOPLE[who].role}</span> <Ex /></span>{title && <b className="qw-htitle">{title}</b>}</div>
    {right}{fold && <button type="button" className="qw-x" aria-label={fold.open ? '잠시 접고 자유롭게 둘러보기' : '미션 다시 펴기'} title={fold.open ? '잠시 접고 자유롭게 둘러보기' : '미션 다시 펴기'} onClick={fold.toggle}>{fold.open ? '–' : '+'}</button>}</div>;
}
// Bot 팀에 맡긴 일: 끝낸 칸은 그 Bot 얼굴 + 금빛 체크, 지금 칸은 크게, 남은(건너뛴) 칸은 번호만. 잇는 선은 진행 표시입니다.
function Chain({ list, recs, now }: { list: Task[]; recs: Rec[]; now: number }) {
  const gaps = Math.max(1, list.length - 1), got = recs.filter(r => r.done).length;
  return <div className="qw-chain" style={{ '--q-done': (Math.min(recs.length, gaps) / gaps).toFixed(4) } as CSSProperties} aria-label={T.count + ' ' + got + ' / ' + list.length}>
    {list.map((t, j) => recs[j]?.done ? <span key={j} className={'qw-node done' + (j === now ? ' just' : '')} style={{ '--tone': TONE[t.bot] } as CSSProperties}><BotPic id={t.bot} /><b /></span>
      : j === now && !recs[j] ? <span key={j} className="qw-node now"><BotPic id={t.bot} /></span>
      : <span key={j} className={'qw-node next' + (recs[j] ? ' skip' : '')}>{j + 1}</span>)}
  </div>;
}
const Seg = ({ n, at, recs }: { n: number; at: number; recs: Rec[] }) => <div className="qs-seg"><span>{T.count}</span><ol aria-hidden="true">{Array.from({ length: n }, (_, j) => <li key={j} className={recs[j]?.done ? 'done' : recs[j] ? 'skip' : j === at ? 'now' : ''}>{j + 1}</li>)}</ol><b>{recs.filter(r => r.done).length} / {n}</b></div>;
// 미션이 열릴 때의 가운데 장면. 열리면 초점을 가져와, 대화창에 치던 글쇠가 장면 뒤로 들어가지 않게 합니다.
function Scene({ cls = '', tone, label, children }: { cls?: string; tone?: string; label: string; children: ReactNode }) { // cls의 is-win: 화면을 다 덮지 않는 큰 창
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = ref.current; if (el && !el.contains(document.activeElement)) el.focus({ preventScroll: true }); }, []);
  return <div ref={ref} tabIndex={-1} className={'qs ' + cls} style={tone ? { '--tone': tone } as CSSProperties : undefined} role="dialog" aria-modal="true" aria-label={label}><div className="qs-in">{children}</div></div>;
}
// 시작 안내 창(오른쪽 아래). 고르는 화면과 안내 메뉴가 같이 씁니다.
function Gate({ n, no, go, ready }: { n: number; no: () => void; go: () => void; ready: boolean }) {
  return (
    <aside className="qw qw-gate" style={{ '--tone': '#8f7cff' } as CSSProperties} aria-label="사용성 평가 · 시작 안내">
      <Head who="min" low tag={'오늘의 미션 ' + n + '개'} right={<span className="qw-time">15분 안쪽</span>} />
      <div className="qw-body">
        <h2 className="qw-title">{T.title}</h2>
        <p className="qw-say">“{T.min}”</p>
        <p className="qw-vs"><span>첫 실험 <b>41%</b></span><ArrowSvg /><span>다시 한 실험 <b>18%</b></span><small>면역세포(CD4 T세포) 비율<br />예시 데이터</small></p>
        <p className="qw-lead">{T.lead}</p>
        <div className="qw-cast"><p className="qw-label">일을 맡길 Bot 팀</p><ul>{CREW.map(b => <li key={b}><BotPic id={b} />{botName(b)}</li>)}</ul></div>
        <p className="qw-sub">{T.sub}</p>
        <ul className="qw-promise">{PROMISES.map(p => <li key={p}><Tick /><span>{p}</span></li>)}</ul>
        <div className="qw-foot"><button type="button" className="qw-btn" onClick={no}>안 할래요</button><button type="button" className="qw-btn go" disabled={!ready} onClick={go}>시작</button></div>
        <button type="button" className="qw-adv" onClick={() => { no(); window.dispatchEvent(new Event('labbing:advanced')); }}>이미 익숙하다면 심화 가이드(전체 기능 6가지) 보기 ›</button>
      </div>
    </aside>
  );
}

// 누구로 볼지 고르는 화면에서 시작합니다(?eval=1). [시작]을 누르면 교수로 들어가 첫 미션이 바로 열립니다.
type Pick = { id: string; class: string; name: string };
const leadOf = (personas: Pick[]) => personas.find(p => p.class === '교수');
const arm = () => { sessionStorage.removeItem(KEY); sessionStorage.setItem(GO, '1'); dropParam(); };
// 시작 인트로의 [미션 시작]은 안내 창 없이 첫 미션을 열고, 나머지 단추는 미션을 열지 않습니다(src/App.tsx).
export const evalStart = arm, evalDrop = () => { if (wantsEval()) dropParam(); };
// 안내가 떠 있을 때(주소에 ?eval=1이 남아 있을 때) 고르는 화면에서 책임자 카드를 누르면 [시작]과 같게 시작합니다.
export const evalPick = (personas: Pick[], id: string | null) => { if (wantsEval() && id && leadOf(personas)?.id === id) arm(); };
export function EvalGate({ personas, enter }: { personas: Pick[]; enter: (id: string) => void }) {
  const [on, setOn] = useState(wantsEval);
  if (!on) return null;
  const lead = leadOf(personas);
  return <Gate n={TASKS.length} no={() => { dropParam(); setOn(false); }} go={() => { arm(); setOn(false); if (lead) enter(lead.id); }} ready={!!lead} />;
}

export function Usability({ w, enter, go, newBlank, toast }: { w: Workspace; enter: (id: string | null) => void; go: (t: Tab) => void; newBlank: () => void; toast: (t: string) => void }) {
  const [s, setS] = useState<State | null>(load), [open, setOpen] = useState(true), [now, setNow] = useState(Date.now()), [at, setAt] = useState(0), [away, setAway] = useState(false), [sending, setSending] = useState(false), [noRaffle, setNoRaffle] = useState(false);
  mine = w.personas.find(p => p.name === PEOPLE.me.name)?.avatar || '';
  const bots = useRoster(r => r.bots).map(b => b.id), routine = useRoster(r => r.routineAt) != null;
  const put = (next: State | null) => { setS(next); if (next) sessionStorage.setItem(KEY, JSON.stringify(next)); else sessionStorage.removeItem(KEY); };
  // 시작: 고르는 화면의 [시작](EvalGate), ?eval=1, 또는 안내 메뉴 · 찾기 창의 '초보자 가이드'
  useEffect(() => {
    const start = () => { setNoRaffle(false); put(fresh(w)); setOpen(true); };
    const onAdv = () => setS(prev => prev && (prev.step === 'intro' || prev.step === 'sent') ? null : prev);
    if (sessionStorage.getItem(GO)) { sessionStorage.removeItem(GO); setNoRaffle(false); put({ ...fresh(w), starting: true }); }
    else if (wantsEval() && !load()) { start(); dropParam(); }
    window.addEventListener('labbing:eval', start);
    window.addEventListener('labbing:advanced', onAdv);
    // 지도 · 일정 · 관계도에서 무엇을 열었는지 받습니다(미션이 진행 중일 때만 남깁니다).
    const seen = (e: Event) => { const h = String((e as CustomEvent<string>).detail || ''); setS(prev => { if (!prev || prev.step !== 'task' || !h) return prev; const next = { ...prev, hits: [...(prev.hits || []), h].slice(-40) }; sessionStorage.setItem(KEY, JSON.stringify(next)); return next; }); };
    window.addEventListener('labbing:seen', seen);
    return () => { window.removeEventListener('labbing:eval', start); window.removeEventListener('labbing:advanced', onAdv); window.removeEventListener('labbing:seen', seen); };
  }, []);
  const list = useMemo(() => (s?.keys || []).map(k => TASKS.find(t => t.key === k)).filter((t): t is Task => !!t), [s?.keys]);
  const task = s && s.step !== 'intro' ? list[s.i] : undefined;
  const ctx = (st: State): X => ({ hits: st.hits || [], bots, routine });
  // 미션을 시작합니다(시간을 재기 시작). 미션 1은 [관계도 Bot] 방을 열고 물을 말을 입력 칸에 써 둡니다(2026-12-11, 시작한 사람의 절반이 첫 질문 전에 떠남).
  const launch = (st: State) => {
    const t = list[st.i]; if (!t) return;
    const t0 = Date.now(); setNow(t0); put({ ...st, step: 'task', back: false, starting: false, t0, seen: t.seen(w, ctx(st)), hits: [] }); setAt(0); setAway(side(t.key) && (innerHeight < 920 || innerWidth < 1340)); setOpen(true);
    if (t.key === 'graph') window.dispatchEvent(new CustomEvent('labbing:ask', { detail: { room: 'onto', text: tr(ASK1) } }));
  };
  useEffect(() => { if (s?.step !== 'task') return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [s?.step]);
  // 화면 상태가 바뀌면 미션이 끝났는지 봅니다. 끝나면 같은 창에 '미션 완료' 도장이 찍힙니다.
  useEffect(() => {
    if (!s || s.step !== 'task' || !task) return;
    if (task.done(w, new Set(s.seen), ctx(s))) { put({ ...s, step: 'seq', recs: [...s.recs, { key: task.key, ms: Date.now() - s.t0, done: true, skipped: false, seq: null }] }); setOpen(true); }
  }, [w, s?.step, s?.i, s?.hits?.length, bots.length, routine]);
  // 책임자(교수)로 바꾼 뒤 첫 미션을 엽니다(바꾸면 화면이 새로 그려지므로, 바뀐 화면에서 시작합니다).
  // 2026-12-11: 시작 인트로의 [미션 시작] · 시작 안내의 [시작]에서 오면 미션 1 설명 창을 건너뛰고 바로 미션을 엽니다. 같은 이야기(41% → 18%)를 방금 보고 왔고,
  // [미션 시작]을 두 번 누르게 되던 자리입니다. 설명은 미션 창의 [‹ 미션 설명]으로 볼 수 있습니다.
  useEffect(() => { if (s?.step === 'intro' && s.starting && w.persona.class === '교수') launch({ ...s, i: 0 }); }, [w.persona.id, s?.starting]);
  // 휴대전화에서는 미션 창이 위쪽에 떠 있어서, 그 높이만큼 대화창과 본문을 내려 가려지는 곳이 없게 합니다(usability.css의 --quest-h).
  const tracking = s?.step === 'task' || s?.step === 'seq';
  useEffect(() => { if (s?.step === 'task' && task && side(task.key) && matchMedia('(min-width: 760px) and (max-width: 1179px)').matches) window.dispatchEvent(new Event('labbing:undock')); }, [s?.step, s?.i]);
  // 새 Bot을 만들면 그 Bot의 대화가 열리므로, 결과 창은 대화창을 비켜 왼쪽에 둡니다.
  useEffect(() => { if (s?.step === 'seq' && task?.key === 'bot') setAway(false); }, [s?.step]);
  useEffect(() => {
    const root = document.documentElement.style, el = document.querySelector<HTMLElement>('aside.qw:not(.qw-gate)');
    if (!tracking || !el) { root.removeProperty('--quest-h'); return; }
    const ro = new ResizeObserver(() => root.setProperty('--quest-h', el.offsetHeight + 16 + 'px')); ro.observe(el);
    return () => { ro.disconnect(); root.removeProperty('--quest-h'); };
  }, [tracking, s?.step, s?.i, open]);
  // 미션 창의 자리(데스크톱): 왼쪽 메뉴 아래 빈자리가 기본입니다. 거기서 누를 곳을 가리면 오른쪽 대화창 위로 비켜납니다(대화창을 쓰지 않는 미션만). 머리를 끌어 옮길 수도 있고, 옮긴 자리는 이어집니다.
  const asideSpot = tracking && away ? 'side' : '';
  useEffect(() => { const d = document.documentElement.dataset; if (asideSpot) d.quest = asideSpot; else delete d.quest; return () => { delete d.quest; }; }, [asideSpot]);
  const [pos, setPosState] = useState<{ x: number; y: number } | null>(() => { try { return JSON.parse(sessionStorage.getItem('labbing.eval.pos') || 'null'); } catch { return null; } });
  const setPos = (p: { x: number; y: number } | null) => { setPosState(p); if (p) sessionStorage.setItem('labbing.eval.pos', JSON.stringify(p)); else sessionStorage.removeItem('labbing.eval.pos'); };
  const moved: CSSProperties = pos && !matchMedia('(max-width: 759px)').matches ? { left: `min(${pos.x}px, calc(100vw - 408px))`, top: `min(${pos.y}px, calc(100vh - 90px))`, right: 'auto', bottom: 'auto' } : {};
  const drag = (e: ReactPointer) => {
    if (e.button || matchMedia('(max-width: 759px)').matches || (e.target as HTMLElement).closest('button')) return;
    const el = e.currentTarget.closest('aside')!, r = el.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top; e.preventDefault();
    const move = (v: PointerEvent) => setPos({ x: Math.round(Math.max(8, Math.min(innerWidth - r.width - 8, v.clientX - dx))), y: Math.round(Math.max(54, Math.min(innerHeight - r.height - 8, v.clientY - dy))) });
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  };
  // 미션 창은 하나입니다: 큰 창(시작 · 완료) ↔ 작은 창(하는 동안). 바뀔 때 앞 창의 자리에서 커지거나 작아집니다.
  const from = useRef<DOMRect | null>(null), win = () => document.querySelector<HTMLElement>('.qs.is-win .qs-in, aside.qw:not(.qw-gate)');
  const morph = () => { from.current = win()?.getBoundingClientRect() ?? null; };
  useLayoutEffect(() => {
    const a = from.current, el = win(); from.current = null;
    if (!a || !el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.style.animation = 'none'; const b = el.getBoundingClientRect();
    el.animate([{ transformOrigin: '0 0', transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transformOrigin: '0 0', transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.3, .9, .3, 1)' });
    [...el.children].forEach(c => c.animate([{ opacity: 0 }, { opacity: 0, offset: .45 }, { opacity: 1 }], { duration: 520 }));
  }, [s?.step, s?.i]);
  // 마지막 할 일을 하면(seq) 방금 연 화면을 잠깐 보여 준 뒤 곧바로 '미션 완료!' 큰 창으로 커집니다. 쉬움 점수는 그 창에서 줍니다
  // (사용자 의견 2026-12-11 "미션 끝나는 마지막 액션 하면 바로 여기로 오고, 여기서 별점도 주는 걸로 하자").
  useEffect(() => { if (!s || s.step !== 'seq') return; const t = setTimeout(() => { morph(); put({ ...s, step: 'clear' }); }, 900); return () => clearTimeout(t); }, [s?.step, s?.i]);
  if (!s) return null;
  const n = s.keys.length;
  // 걸린 시간은 큰 창을 읽고 [미션 시작]을 누른 때부터 잽니다.
  const begin = () => { if (!task) return; morph(); if (s.back) { put({ ...s, step: 'task', back: false }); return; } launch(s); };
  const next = (st: State) => { morph(); put(st.i + 1 < n ? { ...st, step: 'open', i: st.i + 1 } : { ...st, step: 'rate' }); };
  const finishToBrowse = (msg = '이제 연구실의 모든 메뉴와 Bot을 자유롭게 살펴볼 수 있어요.') => { put(null); go('lab'); toast(msg); };
  const quit = () => {
    const doneCount = s.recs.filter(r => r.done).length;
    if (doneCount === 0 || confirm(tr('미션을 마치고 자유롭게 살펴볼까요? 지금까지 진행한 미션 기록은 보내지 않아요.'))) {
      put(null);
      toast('자유 살펴보기 모드예요. 미션 없이 모든 메뉴와 Bot을 찬찬히 볼 수 있어요.');
    }
  };
  const skip = () => task && next({ ...s, recs: [...s.recs, { key: task.key, ms: Date.now() - s.t0, done: false, skipped: true, seq: null }] });
  const send = async () => {
    setSending(true);
    try {
      const r = await api<{ sus: number; ticket?: string; summary: { n: number; sus: { mean: number | null } } }>('/usability', { tasks: s.recs, guide: 'open', scale: 10, umux: s.umux, role: s.role, lab: s.lab || {}, reuse: s.reuse || '', wtp: s.wtp || '', comment: s.comment, lang: EN ? 'en' : 'ko', device: matchMedia('(max-width: 759px)').matches ? 'mobile' : 'desktop' });
      put({ ...s, step: 'sent', result: { sus: r.sus, n: r.summary.n, mean: r.summary.sus.mean }, ticket: r.ticket });
    } catch (x) { toast((x as Error).message); } finally { setSending(false); }
  };

  if (s.step === 'intro') return s.starting ? null : <Gate n={n} ready={w.personas.some(p => p.class === '교수')} no={() => put(null)} go={() => { const lead = w.personas.find(p => p.class === '교수'); if (lead && w.persona.id !== lead.id) { put({ ...s, starting: true }); enter(lead.id); } else { morph(); launch({ ...s, i: 0 }); } }} />;

  // 미션이 열릴 때(큰 창): 보고한 사람 · 온톨로지 · 맡길 Bot · 나(모식도, Loop). 아직 맡긴 것이 아니라 미션을 시작하는 것이라, 단추는 [미션 시작]입니다(사용자 의견 2026-12-10).
  // 왼쪽은 그림(모식도), 오른쪽은 글이고 가운데 맞춤입니다. 글은 앞뒤가 이어지게 ① 지금까지(앞 미션에서 알아낸 것) ② 누가 나에게 무엇을 보고했나
  // ③ 왜 해야 하나 ④ 그래서 내가 할 일 순서입니다. 이유를 먼저 읽고 할 일로 이어집니다(사용자 의견 2026-12-10 "이걸 왜 하는지? 이 미션을 왜 하는 건지? 사용자가 이해할 수 있도록").
  // Bot의 말은 넣지 않습니다. 보고한 사람과 나란히 두면 둘이 대화하는 것처럼 보이고, 브리핑에는 미션이 무엇인지만 있으면 됩니다(사용자 의견 2026-12-10
  // "최민재는 나에게 보고하는거고 내가 봇에게 맡기는건데", "봇의 대답은 브리핑에 필요가 없는거같아 … 미션 브리핑의 본질에 충실해줘"). Bot에게 할 말은 시작한 뒤 안내가 써 줍니다.
  // "내 뒷모습은 창의 맨 아래에 있으면 '나'라는 느낌이 잘 들 것 같고 … 좌측에 인물들 화살표 주고받는 그림, 우측에 정보들"(사용자 의견 2026-12-10).
  // 왼쪽 그림은 미션마다 다릅니다(src/Scenes.tsx). 관계 모식도는 미션 1에서 한 번만 보여 줍니다.
  const meBack = <figure className="me">{ownFace(mine) ? <Face who="me" size={96} /> : <img src={spriteSrc('me-back')} alt="" />}<figcaption><b>나 · {PEOPLE.me.name}</b> <Ex /></figcaption></figure>;
  if (s.step === 'open' && task) return (
    <Scene key={'open' + s.i} cls="qs-open is-win" tone={TONE[task.bot]} label={'미션 ' + (s.i + 1) + ' 시작'}>
      <div className="qs-head"><p className="qs-tag">미션 {s.i + 1} / {n}</p><h2 className="qs-title">{task.title}</h2></div>
      <div className="qs-stage"><p className="qs-ask">{ASKS[task.key]}</p>{SCENES[task.key] ? SCENES[task.key]({ me: meBack, song: face('song') }) : <div className="qs-cast">
        <Loop />
        <figure className="who"><Face who={task.by} size={76} low={!!task.low} /><figcaption><b>{PEOPLE[task.by].name}</b> <span className="role">{PEOPLE[task.by].role}</span> <Ex /></figcaption></figure>
        <figure className="onto"><span className="qs-onto"><img src={ONTO_ART} alt="" /></span><figcaption><b>온톨로지</b> <span className="role">모든 실험 기록</span></figcaption></figure>
        <figure className="bot"><span className="qs-botimg"><BotPic id={task.bot} /></span><figcaption><b>{botName(task.bot)}</b></figcaption></figure>
        {meBack}
        <span className="qs-lab l1">기록 올림</span><span className="qs-lab l5">보고</span><span className="qs-lab l2">맡김</span><span className="qs-lab l3">검색</span><span className="qs-lab l4">알려 줌</span><span className="qs-lab l24">맡김 · 알려 줌</span>
      </div>}</div>
      <div className="qs-info">
        {s.i > 0 && list[s.i - 1] && <p className="qs-prev"><b className="qs-k">지금까지</b>{s.recs[s.i - 1]?.skipped && DEEDS.includes(list[s.i - 1].key) ? '앞 미션은 건너뛰었어요.' : nb(list[s.i - 1].found)}</p>}
        <div className="qs-line is-by"><p className="qs-who"><Face who={task.by} size={28} low={!!task.low} /><b>{PEOPLE[task.by].name} → 나</b><span>보고</span></p><p className="qs-q">“{nb(task.msg)}”</p></div>
        <div className="qs-line is-why"><p className="qs-who"><b>왜 해야 하나요?</b></p><p className="qs-why">{nb(task.why)}</p></div>
        <div className="qs-line is-do"><p className="qs-who"><b>그래서 내가 할 일</b></p><p className="qs-q">{nb(task.goal)}</p></div>
        <Terms list={task.terms} />
        <div className="qs-go"><button type="button" className="qs-btn" autoFocus onClick={begin}>{s.back ? '이어서 하기' : '미션 시작'}</button></div>
        <button type="button" className="qs-exit" onClick={quit}>미션 닫고 자유롭게 살펴보기</button>
        {s.back ? <p className="qs-note">하던 자리로 돌아가요.</p> : s.i === 0 && <p className="qs-note">시작하면 누를 곳을 화면에 하나씩 표시해 드려요.<br />{n}개 · 15분 안쪽 · 언제든 접거나 자유 살펴보기로 바꿀 수 있어요.</p>}
        <Seg n={n} at={s.i} recs={s.recs} />
      </div>
    </Scene>
  );
  // 마지막 할 일을 하면 작은 창이 커지며 바로 '미션 완료!'가 뜨고, 쉬움 점수도 여기서 줍니다. 점수를 골라야 다음 미션으로 갑니다.
  if (s.step === 'clear' && task) { const after = list[s.i + 1], rec = s.recs.at(-1), score = rec?.seq ?? null; return (
    <Scene key={'clear' + s.i} cls="qs-clear is-win" tone={TONE[task.bot]} label={'미션 ' + (s.i + 1) + ' 완료'}>
      <p className="qs-tag">미션 {s.i + 1} / {n}</p>
      <h2 className="qs-title"><Spark x={-34} y={-6} s={24} /><Spark x={-18} y={30} s={13} />미션 완료!</h2>
      <p className="qs-took">{task.title}{rec && <span><Clock /> {mmss(rec.ms)}</span>}</p>
      <div className="qs-link"><span className="qs-botimg sm"><BotPic id={task.bot} /></span><p><em>{DEEDS.includes(task.key) ? '한 일' : '알아낸 것'}</em>{nb(task.found)}</p></div>
      <div className="qs-rate"><p>{T.ask}</p>
        <div className="qw-scale" role="group" aria-label="쉬움 1–10">{TEN.map(v => <button type="button" key={v} className={score === v ? 'on' : ''} aria-pressed={score === v} onClick={() => put({ ...s, recs: s.recs.map((r, j) => j === s.recs.length - 1 ? { ...r, seq: v } : r) })}>{v}</button>)}</div>
        <p className="qw-ends"><span>매우 어려움</span><span>매우 쉬움</span></p></div>
      {after ? <div className="qs-link is-next"><Face who={after.by} size={48} low={!!after.low} /><p><em>다음 미션</em>{nb(after.title)}</p></div> : <p className="qs-took is-last">{T.last}</p>}
      <Chain list={list} recs={s.recs} now={s.i} />
      <div className="qs-go"><button type="button" className="qs-btn" disabled={score === null} onClick={() => next(s)}>{score === null ? '쉬움 점수를 먼저 골라 주세요' : after ? '다음 미션 보기' : '설문으로 가기'}</button></div>
      {after ? <button type="button" className="qs-exit" onClick={quit}>여기서 마치고 자유롭게 살펴보기</button>
        : <div className="qs-after-acts">
            <button type="button" className="qs-sub-btn" onClick={() => finishToBrowse()}>설문 없이 연구실 자유 살펴보기</button>
            <button type="button" className="qs-sub-btn" onClick={() => { put(null); newBlank(); }}>우리 랩 만들기</button>
          </div>}
    </Scene>
  ); }

  if ((s.step === 'task' || s.step === 'seq') && task) {
    const over = s.step === 'seq', ms = over ? s.recs.at(-1)!.ms : now - s.t0, got = s.recs.filter(r => r.done).length, tone = { '--tone': TONE[task.bot] } as CSSProperties;
    // 미션 9는 계획을 등록한 뒤 안내가 개인 Bot(출근 현황)으로 넘어갑니다.
    const coachKey = task.key === 'prep' && planned(w, new Set(s.seen)) ? 'prep:roll' : task.key;
    // 진행 중: 왼쪽 아래 남보라 창. 마지막 할 일을 한 뒤(seq)에는 잠깐 그대로 멈춰 있다가 '미션 완료!' 큰 창으로 커집니다.
    return (
      <><i className="qs-fade" aria-hidden="true" />{open && !over && <Coach key={coachKey} task={coachKey} onStep={setAt} onCover={() => { setPos(null); setAway(v => !v); }} />}
      <aside className={'qw land' + (open ? '' : ' is-folded') + (away ? ' is-away' : '') + (pos ? ' is-moved' : '')} style={{ ...tone, ...moved }} aria-label={'미션 ' + (s.i + 1) + ' / ' + n}>
        <Head onDrag={drag} title={task.title} who={task.by} low={!!task.low} tag={'미션 ' + (s.i + 1) + ' / ' + n} right={<span className="qw-time"><Clock /> {mmss(ms)}</span>} fold={{ open, toggle: () => setOpen(!open) }} />
        {!open && <div className="qw-mini-row">
          <div className="qw-mini"><em>자유 살펴보기 중</em> <span>{task.title}</span></div>
          <div className="qw-mini-acts">
            <button type="button" className="qw-btn go" onClick={() => setOpen(true)}>미션 이어하기</button>
            <button type="button" className="qw-btn" disabled={over} onClick={quit}>미션 끝내기</button>
          </div>
        </div>}
        <div className="qw-body">
          <h2 className="qw-title">{task.title}</h2>
          <p className="qw-say">“{nb(task.msg)}”</p>
          <div className="qw-goal">
            <div className="qw-assign"><span className="qw-bot"><BotPic id={task.bot} /></span><div><p className="qw-label">{task.key === OWN ? '요청한 Bot' : '맡길 Bot'}</p><b>{botName(task.bot)}</b></div></div>
          </div>
          <ol className="qc-steps">{task.steps.map((t, j) => <li key={t} className={j < at ? 'past' : j === at ? 'now' : ''} aria-current={j === at ? 'step' : undefined}><i aria-hidden="true">{j < at ? '✓' : j + 1}</i><span>{fmt(place(t))}</span></li>)}</ol>
          <Terms list={task.terms} />
          <p className="qw-label qw-cnt">{T.count}<span>{got} / {n}</span></p>
          <Chain list={list} recs={s.recs} now={s.i} />
          <div className="qw-foot">
            <button type="button" className="qw-quit" disabled={over} onClick={quit}>자유 살펴보기</button>
            <button type="button" className="qw-btn" disabled={over} onClick={() => setOpen(false)} title="안내를 잠시 끄고 화면을 찬찬히 봐요">잠시 접기</button>
            <button type="button" className="qw-btn" disabled={over} onClick={() => { morph(); put({ ...s, step: 'open', back: true }); }}>‹ 설명</button>
            <button type="button" className="qw-btn" disabled={over} onClick={skip}>건너뛰기</button>
          </div>
        </div>
      </aside></>
    );
  }

  const radio = (name: string, options: [string, string][], value: string | undefined, set: (v: string) => void) => <div className="ev-chips" role="radiogroup">{options.map(([v, label]) => <label key={v} className={value === v ? 'on' : ''}><input type="radio" name={name} checked={value === v} onChange={() => set(v)} />{label}</label>)}</div>;
  return (
    <Scene cls="qs-survey" label="사용성 평가 설문">
      <section className="ev">
      <div className="ev-head"><b>{s.step === 'sent' ? '고맙습니다' : s.step === 'rate' ? '미션을 다 마쳤어요' : '조금만 더 알려 주세요'}</b><span>{s.step === 'rate' ? '설문 1 / 2' : s.step === 'more' ? '설문 2 / 2' : ''}</span></div>
      {s.step === 'rate' && <div className="ev-body ev-scroll">
        <p>써 본 느낌에 가장 가까운 것을 골라 주세요.</p>
        <ol className="ev-sus">{UMUX.map((q, j) => <li key={j}><span>{q}</span><div className="ev-scale" role="group" aria-label={q}>{TEN.map(v => <button type="button" key={v} className={s.umux[j] === v ? 'on' : ''} aria-pressed={s.umux[j] === v} onClick={() => put({ ...s, umux: s.umux.map((x, k) => k === j ? v : x) })}>{v}</button>)}</div><p className="ev-ends"><span>전혀 아니다</span><span>매우 그렇다</span></p></li>)}</ol>
        <div className="ev-foot"><button type="button" className="link" onClick={() => finishToBrowse()}>설문 건너뛰고 살펴보기</button><button type="button" className="primary sm" disabled={s.umux.some(v => v === null)} onClick={() => put({ ...s, step: 'more' })}>다음</button></div>
      </div>}
      {s.step === 'more' && <div className="ev-body ev-scroll">
        <p className="ev-sub">아래는 모두 고르지 않아도 돼요. 바로 [보내기]를 눌러도 돼요. {PROMISES[0]}</p>
        {MORE.slice(0, 1).map(q => <fieldset key={q.key} className="ev-q"><legend>{q.q}</legend>{radio('m-' + q.key, q.options, s[q.key], v => put({ ...s, [q.key]: v }))}</fieldset>)}
        {LAB.map(q => <fieldset key={q.key} className="ev-q"><legend>{q.q}</legend>{radio('l-' + q.key, q.options, s.lab?.[q.key], v => put({ ...s, lab: { ...(s.lab || {}), [q.key]: v } }))}</fieldset>)}
        {MORE.slice(1).map(q => <fieldset key={q.key} className="ev-q"><legend>{q.q}</legend>{radio('m-' + q.key, q.options, s[q.key], v => put({ ...s, [q.key]: v }))}</fieldset>)}
        <label className="ev-note">남기고 싶은 말(300자, 이름 · 연락처는 적지 마세요)<textarea maxLength={300} value={s.comment} onChange={e => put({ ...s, comment: e.target.value })} rows={2} /></label>
        <div className="ev-foot"><button type="button" className="link" onClick={() => finishToBrowse()}>설문 건너뛰고 살펴보기</button><button type="button" className="primary sm" disabled={sending} onClick={send}>{sending ? '보내는 중…' : '보내기'}</button></div>
      </div>}
      {s.step === 'sent' && s.result && <div className="ev-body ev-scroll">
        <p>보내 주신 답의 사용성 점수(SUS 환산)는 {s.result.sus}점이에요. 지금까지 {s.result.n}명이 참여했고 평균은 {s.result.mean ?? '—'}점이에요.</p>
        {s.raffled ? <p className="ev-hint"><b>응모했어요</b> 당첨되면 남긴 번호로 연락드려요.</p>
          : s.ticket && !noRaffle ? <Raffle ticket={s.ticket} toast={toast} done={() => put({ ...s, raffled: true, ticket: undefined })} close={() => setNoRaffle(true)} />
          : null}
        {(!s.ticket || noRaffle || s.raffled) && <div className="ev-next">
          <p className="ev-next-title">이제 연구실의 모든 기능을 자유롭게 살펴볼 수 있어요</p>
          <p className="ev-next-sub">3D 가상 실험실, 일정, 승인, 실험노트, 관계도, Bot 만들기, 권한 표, 시약 보고서까지 모두 제한 없이 열어 볼 수 있어요.</p>
          <div className="ev-next-btns">
            <button type="button" className="primary sm" onClick={() => finishToBrowse()}>연구실 자유 살펴보기</button>
            <button type="button" className="ghost sm" onClick={() => { put(null); window.dispatchEvent(new Event('labbing:advanced')); }}>심화 가이드 (6가지 기능)</button>
            <button type="button" className="ghost sm" onClick={() => { put(null); newBlank(); }}>우리 랩 만들기</button>
          </div>
        </div>}
      </div>}
      </section>
    </Scene>
  );
}

// 0.24.0 뒤 고침 4: 설문을 보낸 뒤 경품 추첨 응모(고르기). 이름 · 휴대폰 번호는 서버가 설문 답과 따로 남깁니다(server/usability.mjs).
function Raffle({ ticket, toast, done, close }: { ticket: string; toast: (t: string) => void; done: () => void; close: () => void }) {
  const [name, setName] = useState(''), [phone, setPhone] = useState(''), [agree, setAgree] = useState(false), [busy, setBusy] = useState(false);
  const digits = phone.replace(/\D/g, ''), ok = name.trim().length >= 2 && /^01[016789]\d{7,8}$/.test(digits) && agree;
  const go = async () => {
    setBusy(true);
    try { await api('/usability/raffle', { ticket, name, phone: digits, agree }); done(); } catch (x) { toast((x as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="ev-raffle">
      <p className="ev-title">경품 추첨 응모 <span className="ev-sub">선택</span></p>
      <label className="ev-note">이름<input value={name} maxLength={20} autoComplete="name" onChange={e => setName(e.target.value)} /></label>
      <label className="ev-note">휴대폰 번호<input value={phone} maxLength={13} inputMode="tel" autoComplete="tel" placeholder="010-0000-0000" onChange={e => setPhone(e.target.value)} /></label>
      <ul className="ev-list">
        <li>받는 곳 · 쓰는 곳: Labbing 팀, 경품 추첨과 당첨 연락에만 써요.</li>
        <li>받는 것: 이름, 휴대폰 번호. 설문 답과 따로 저장해 서로 잇지 않아요.</li>
        <li>두는 기간: 추첨과 경품 발송이 끝나면 바로 지워요(늦어도 2027년 1월 31일).</li>
        <li>동의하지 않아도 돼요. 그러면 응모만 안 되고, 보낸 설문 답은 그대로예요.</li>
      </ul>
      <label className="ev-agree"><input type="checkbox" checked={agree} onChange={e => setAgree(e.target.checked)} />개인정보 수집 · 이용에 동의해요</label>
      <div className="ev-foot"><button type="button" className="ghost sm" onClick={close}>응모 안 할래요</button><button type="button" className="primary sm" disabled={!ok || busy} onClick={go}>{busy ? '보내는 중…' : '응모하기'}</button></div>
    </div>
  );
}
