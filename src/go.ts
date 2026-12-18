// 화면 어디서나 같은 길로 엽니다(고침 11): 실험노트 한 장 · 시약 사용 보고서 · 지도에서 사람 찾기 · 사람에게 말 남기기 · 점검 목록. App이 받아서 화면을 바꿉니다.
const fire = (name: string, detail?: unknown) => window.dispatchEvent(new CustomEvent('labbing:go-' + name, { detail }));
// 인물 아바타 편집기(고침 14)를 켜고 끄는 스위치. false로 두면 들어가는 단추가 모두 사라집니다.
export const FACE_ON: boolean = false;
export type TellTo = { to: string; about?: string; text?: string };
export const nav = {
  note: (id?: string, filter?: string) => fire('note', { id, filter }),
  usage: (o: { months?: number; project?: string } = {}) => fire('usage', o),
  person: (id?: string) => fire('person', id),
  // 장비 · 사람을 지도에서 짚어 보여 줍니다(점검 Bot의 '어디 있어' 답). 지도에서 사람 찾기와 같은 길입니다.
  spot: (id: string) => fire('person', id),
  // 일정 화면(점검 Bot의 교정 기한 답)
  schedule: () => fire('schedule'),
  tell: (o: TellTo) => fire('tell', o),
  // 인물 아바타 편집기(고침 14)
  face: (id: string) => fire('face', id),
  area: (o: { area?: string; sub?: string; progress?: boolean }) => fire('area', o),
  // 승인 화면(대화 속 요청 카드에서 갑니다. 승인은 이 화면 한곳에서만 합니다)
  approve: () => fire('approve')
};
// 지도가 아직 그려지지 않았을 때 찾을 사람을 잠시 들고 있습니다.
let want: string | null = null;
export const want2 = { put: (id: string | null) => { want = id; }, take: () => { const x = want; want = null; return x; } };
