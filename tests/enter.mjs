// 시험 도우미: 연구실에 '누구로' 들어갈지 고릅니다(0.14.0). 고르지 않으면 연구실의 내용을 받지 못합니다.
// 기본은 책임자(교수)이고, pick으로 다른 사람을 고릅니다. 돌려주는 값은 그 사람의 눈으로 본 연구실입니다.
export async function enter(req, id, cookie, pick = p => p.class === '교수') {
  const first = (await req('/workspaces/' + id, undefined, cookie)).data;
  const who = first.personas.find(typeof pick === 'string' ? p => p.name === pick : pick);
  return (await req('/workspaces/' + id + '/persona', { personId: who.id }, cookie)).data;
}
