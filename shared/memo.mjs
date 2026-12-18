// 다시 계산하지 않기(고침 15). '굳은' 온톨로지, 곧 저장돼 있고 더는 고치지 않는 온톨로지에서 계산한 것만 기억합니다.
// 굳었다고 표시하는 곳은 server/store.mjs 하나입니다. 고치는 중인 사본(store.update 안)과 화면 쪽 온톨로지는 표시가 없어 늘 새로 계산합니다.
const settled = new WeakSet(), boxes = new WeakMap(), KEEP = 60;
export const settle = onto => { settled.add(onto); return onto; };
export const isSettled = onto => settled.has(onto);
export function memoOn(onto, key, make) {
  if (!settled.has(onto)) return make();
  let box = boxes.get(onto); if (!box) boxes.set(onto, box = new Map());
  if (box.has(key)) return box.get(key);
  const v = make(); box.set(key, v); if (box.size > KEEP) box.delete(box.keys().next().value);
  return v;
}
