export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }

// 온톨로지는 크므로 같은 것을 다시 받지 않습니다(0.19.0). 최근에 받은 몇 개를 꼬리표로 기억해 두고, 답에 빠져 있으면 채웁니다.
type Part = { ontoTag?: string; onto?: unknown };
const kept = new Map<string, unknown>(); let last = '';
export const ontoHead = (): Record<string, string> => last ? { 'x-onto': last } : {};
const fill = (d?: Part) => { if (!d || typeof d !== 'object' || !d.ontoTag) return; if (d.onto) { kept.delete(d.ontoTag); kept.set(d.ontoTag, d.onto); while (kept.size > 3) kept.delete(kept.keys().next().value!); } else d.onto = kept.get(d.ontoTag); last = kept.has(d.ontoTag) ? d.ontoTag : ''; };
export const fillOnto = (data: unknown) => { fill(data as Part); fill((data as { workspace?: Part })?.workspace); };

export async function api<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch('/api' + url, body === undefined ? { headers: ontoHead() } : { method: 'POST', headers: { 'Content-Type': 'application/json', ...ontoHead() }, body: JSON.stringify(body) });
  } catch { throw new ApiError('서버에 연결하지 못했습니다.', 0); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || '요청을 처리하지 못했습니다.', res.status);
  fillOnto(data);
  return data as T;
}
