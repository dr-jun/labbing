// 인물 아바타(고침 14): 편집기에서 만든 얼굴(고른 값 + 작은 그림)이나 올린 사진을 구성원마다 하나씩 둡니다.
// 자기 것은 누구나, 다른 사람 것은 책임자만 바꿉니다. 그림은 연구실 작업공간이 아니라 따로 있는 표(botkv)에 둡니다.
// 구성원 기록에는 그림의 주소만 적습니다(attrs.avatar). 그래서 얼굴을 그리는 모든 화면이 함께 바뀝니다.
import { check, audit } from './domain.mjs';
import { cleanFace, facePath, FACE_BYTES, isFacePath } from '../shared/face.mjs';
import { sniff } from './floorplan.mjs';

const personOf = (w, id) => w.onto.entities.find(e => e.id === id && e.type === 'person' && e.status === 'confirmed');
export const mayEditFace = (sc, access, id) => !!sc && access.role !== 'viewer' && (sc.lead || sc.person.id === id);

// 그림 보기는 누구로 볼지 고르기 전에도 됩니다(고르는 화면에 얼굴이 나옵니다).
export function faceImage({ res, w, bots, id }) {
  const img = personOf(w, id) && bots.getFace(id);
  check(img, '만든 얼굴이 없습니다.', 404);
  res.writeHead(200, { 'Content-Type': img.type, 'Cache-Control': 'private, max-age=31536000, immutable' }); res.end(img.buf);
}

export async function faceRoute({ req, res, parts, wid, w, user, sc, access, store, viewOf, body, json, limit }) {
  const id = parts[4], bots = store.bots.of(wid), person = personOf(w, id);
  check(person, '구성원을 찾을 수 없습니다.', 404);
  if (req.method === 'GET') { const f = w.faces?.[id]; return json(res, 200, { look: f?.look || null, made: !!f, may: mayEditFace(sc, access, id), base: f ? f.base || null : person.attrs?.avatar || null }); }
  check(req.method === 'POST', '지원하지 않는 요청입니다.', 405);
  check(mayEditFace(sc, access, id), '내 아바타만 바꿀 수 있어요. 다른 사람 것은 책임자가 바꿔요.', 403);
  limit({ id: user.id + ':face' }, 40);
  const p = await body(req, 400 * 1024);
  if (p.clear === true) {
    bots.dropFace(id);
    const r = store.update(wid, current => {
      const e = personOf(current, id), f = current.faces?.[id]; if (!e || !f) return;
      if (f.base) e.attrs.avatar = f.base; else delete e.attrs.avatar;
      delete current.faces[id]; audit(current, access.memberId, id, '아바타 되돌림', e.name);
    });
    return json(res, 200, { workspace: viewOf(r.workspace, user) });
  }
  check(typeof p.image === 'string' && p.image.length > 0, '저장할 그림이 없습니다.');
  const buf = Buffer.from(p.image, 'base64'), type = sniff(buf);
  check(['image/png', 'image/jpeg', 'image/webp'].includes(type), 'PNG · JPEG · WebP 그림만 받습니다.', 415);
  check(buf.length <= FACE_BYTES, '그림이 너무 큽니다.', 413);
  bots.putFace(id, type, buf);
  const r = store.update(wid, current => {
    const e = personOf(current, id); check(e, '구성원을 찾을 수 없습니다.', 404);
    current.faces ||= {}; e.attrs ||= {};
    const old = current.faces[id], base = old ? old.base : isFacePath(e.attrs.avatar) ? undefined : e.attrs.avatar;
    // 사진을 올렸으면 고른 값은 두지 않습니다.
    current.faces[id] = { look: p.look ? cleanFace(p.look) : null, base, n: Math.max(Date.now(), (old?.n || 0) + 1) };
    e.attrs.avatar = facePath(wid, id, current.faces[id].n);
    audit(current, access.memberId, id, '아바타 바꿈', e.name + (p.look ? '' : ' · 사진'));
  });
  return json(res, 200, { workspace: viewOf(r.workspace, user) });
}
