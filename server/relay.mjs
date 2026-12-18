// 사람에게 말 전하기(0.19.0). "서지안에게 용량 관리하라고 알려"처럼 말하면, 내 개인 Bot이 그 사람의 개인 Bot에게 전합니다.
// - 전한 말은 연구실에 남고(w.relays), 그 사람으로 들어가면 개인 Bot 방에 나옵니다. 그 사람이 확인 · 답 · 할 일로 받기를 누르면 보낸 사람의 방에 이어서 알려 줍니다.
// - 바깥(메일 · 메신저)으로는 아무것도 보내지 않습니다. 그 사람 대신 약속하거나 답하지도 않습니다.
// - 전하는 말에 붙는 기록은 받는 사람이 볼 수 있는 것만 보입니다.
import { check, uid, stamp, audit, textField } from './domain.mjs';
import { msg, pushChat } from './chat.mjs';
import { josa, nim } from '../shared/text.mjs';
import { entityKey } from '../shared/schema.mjs';
import { areaOfType, AREA_LABEL } from '../shared/access.mjs';
import { myAide } from '../shared/bots.mjs';

const MAX = 200;
export const RELAY_STATE = { sent: '아직 안 봄', seen: '확인함', answered: '답함', task: '할 일로 받음', done: '끝냄', canceled: '거둬들임' };
const people = w => w.onto.entities.filter(e => e.type === 'person' && e.status === 'confirmed');
const find = (w, id) => { const r = (w.relays || []).find(x => x.id === id); check(r, '전한 말을 찾을 수 없습니다.', 404); return r; };

export function addRelay(w, sc, { to, text, about = [], reply = '' }) {
  const person = people(w).find(e => e.id === to);
  check(person, '받을 사람을 찾을 수 없습니다.', 404); check(person.id !== sc.person.id, '나에게는 전할 수 없습니다.');
  const said = textField(text, '전할 말', 600), objects = about.map(id => w.onto.entities.find(e => e.id === id && e.status === 'confirmed')).filter(Boolean).slice(0, 5).map(e => ({ id: e.id, name: e.name, type: e.type }));
  const r = { id: uid(), at: stamp(), from: { id: sc.person.id, name: sc.person.name, key: sc.chatKey }, to: { id: person.id, name: person.name }, text: said, about: objects, reply: String(reply || '').slice(0, 800), state: 'sent', delivered: {}, log: [{ at: stamp(), who: sc.person.name, kind: 'sent' }] };
  (w.relays ||= []).unshift(r); w.relays.length = Math.min(w.relays.length, MAX);
  audit(w, sc.chatKey.split('~')[0], person.id, '말 전함', sc.person.name + ' → ' + person.name + ' · ' + said.slice(0, 120));
  return r;
}

// 고침 11: 누가 언제 보고 · 답하고 · 할 일로 받았는지를 시각과 함께 남깁니다(나중에 지시 사항을 확인할 때 씁니다).
const note = (r, who, kind, text = '') => (r.log ||= [{ at: r.at, who: r.from.name, kind: 'sent' }]).push({ at: stamp(), who, kind, ...(text ? { text } : {}) });

// 들어온 사람에게 온 말 가운데 아직 이 사람의 방에 놓지 않은 것을 놓습니다.
export const waiting = (w, sc) => sc ? (w.relays || []).filter(r => r.to.id === sc.person.id && r.state !== 'canceled' && !r.past && !r.delivered[sc.chatKey]) : [];
export function deliver(w, sc) {
  for (const r of waiting(w, sc).reverse()) {
    r.delivered[sc.chatKey] = stamp();
    pushChat(w, sc.chatKey, msg('agent', nim(r.from.name) + '이 전한 말이에요.\n"' + r.text + '"', { intent: 'relay', speaker: myAide(sc.person.id), from: r.from.name + ' 개인 Bot', card: { kind: 'relay', id: r.id } }));
  }
}
// 화면에 보내는 것: 내가 보냈거나 받은 말. 이어진 객체는 내가 볼 수 있는 것만.
export const relaysView = (w, sc) => (w.relays || []).filter(r => r.from.id === sc.person.id || (r.to.id === sc.person.id && r.state !== 'canceled')).slice(0, MAX).map(({ delivered, from, ...r }) => ({ ...r, from: { id: from.id, name: from.name }, about: r.about.filter(x => sc.visible.has(x.id)), mine: from.id === sc.person.id }));

// 보낸 사람의 개인 Bot 방에 알립니다. 0.21.0: 방의 화자는 그 방의 Bot이므로 보낸 사람의 개인 Bot이 알립니다(받은 사람의 말은 따옴표로 옮깁니다).
// 카드는 전한 자리에 이미 있고 그 카드의 상태가 바뀝니다. 다른 방(장비 · 서버 Bot의 방)에서 전했으면 개인 Bot 방에 처음 한 번만 붙입니다.
const back = (w, r, text) => {
  if (!r.from.key) return;
  const shown = (w.chats?.[r.from.key] || []).some(m => m.card?.kind === 'relay' && m.card.id === r.id);
  pushChat(w, r.from.key, msg('agent', text, { intent: 'relay', speaker: myAide(r.from.id), ...(shown ? {} : { card: { kind: 'relay', id: r.id } }) }));
};

export function relayAction(w, sc, actor, type, p = {}) {
  if (type === 'relay.send') return addRelay(w, sc, { to: p.to, text: p.text, about: Array.isArray(p.about) ? p.about.filter(x => typeof x === 'string' && sc.visible.has(x)) : [] }).id;
  const r = find(w, p.id), mine = r.from.id === sc.person.id, theirs = r.to.id === sc.person.id;
  check(mine || theirs, '볼 권한이 없는 말입니다.', 403); check(r.state !== 'canceled', '거둬들인 말입니다.', 409);
  if (type === 'relay.cancel') { check(mine, '보낸 사람만 거둘 수 있습니다.', 403); check(r.state === 'sent', '이미 확인한 말은 거둘 수 없습니다.', 409); r.state = 'canceled'; note(r, r.from.name, 'canceled'); return r.id; }
  if (type === 'relay.ack') { check(theirs, '받은 사람만 할 수 있습니다.', 403); if (r.state === 'sent') { r.state = 'seen'; r.seenAt = stamp(); note(r, r.to.name, 'seen'); back(w, r, nim(r.to.name) + '이 확인했어요.'); } return r.id; }
  if (type === 'relay.answer') { check(theirs, '받은 사람만 할 수 있습니다.', 403); r.answer = textField(p.text, '답', 600); r.state = ['task', 'done'].includes(r.state) ? r.state : 'answered'; r.seenAt ||= stamp(); note(r, r.to.name, 'answered', r.answer); back(w, r, nim(r.to.name) + '의 답이에요.\n"' + r.answer + '"'); return r.id; }
  if (type === 'relay.task') {
    check(!r.task, '이미 할 일로 적었습니다.', 409);
    // 받은 말을 자기 할 일로 받는 것은 누구나 할 수 있습니다(자기에게만 생기는 일). 남의 할 일로 적는 것은 그 영역을 바꿀 수 있는 사람만 합니다. 원문은 전한 말 그대로 남깁니다.
    const area = areaOfType('action_item');
    check(theirs || sc.see[area] === 'edit', josa(AREA_LABEL[area], '을/를') + ' 바꿀 권한이 없어 할 일로 적지 못합니다.', 403);
    const due = /^\d{4}-\d{2}-\d{2}$/.test(p.due || '') ? p.due : '', o = w.onto, head = r.text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s/)[0].replace(/[.!?]$/, ''), name = '요청 · ' + (head.length > 48 ? head.slice(0, 48).replace(/\s\S*$/, '') + '…' : head) + ' (' + r.from.name + ')';
    const line = nim(r.from.name) + '이 ' + nim(r.to.name) + '에게 전한 말: ' + r.text.replace(/\n/g, ' ') + (due ? ' 기한 ' + due : ''), doc = { id: uid(), title: '전한 말 · ' + r.from.name + ' → ' + r.to.name + ' · ' + r.at.slice(0, 10), kind: 'operations', text: line, synthetic: false, version: 1, createdAt: stamp(), authorId: actor, structured: true }, src = { docId: doc.id, quote: line, start: 0, end: line.length };
    o.documents.unshift(doc);
    const e = { id: uid(), type: 'action_item', name, key: entityKey('action_item', name), attrs: { status: '열림', ...(due ? { due } : {}) }, status: 'confirmed', sources: [src], createdAt: stamp(), createdBy: actor, confirmedBy: actor, history: [] };
    o.entities.push(e);
    const link = (t, to) => o.relations.push({ id: uid(), type: t, from: e.id, to, status: 'confirmed', sources: [src], createdAt: stamp(), createdBy: actor, confirmedBy: actor });
    link('managed_by', r.to.id); for (const x of r.about) if (['project', 'manuscript', 'figure', 'literature', 'run', 'abstract'].includes(x.type)) link('covers', x.id);
    r.task = e.id; r.due = due; r.state = 'task'; r.seenAt ||= theirs ? stamp() : undefined; note(r, sc.person.name, 'task', due ? '기한 ' + due : '');
    audit(w, actor, e.id, '할 일로 적음', name);
    if (theirs) back(w, r, nim(r.to.name) + '이 할 일로 받았어요.' + (due ? ' 기한은 ' + due + '이에요.' : ''));
    return r.id;
  }
  if (type === 'relay.done') {
    check(theirs, '받은 사람만 할 수 있습니다.', 403); check(r.state === 'task', '할 일로 받은 말만 끝낼 수 있습니다.', 409);
    const e = w.onto.entities.find(x => x.id === r.task); check(e, '할 일을 찾을 수 없습니다.', 404);
    e.history.push({ at: stamp(), by: actor, attrs: { ...e.attrs } }); e.attrs = { ...e.attrs, status: '완료' }; r.state = 'done'; note(r, r.to.name, 'done');
    audit(w, actor, e.id, '할 일 끝냄', e.name); back(w, r, nim(r.to.name) + '이 끝냈어요.');
    return r.id;
  }
  check(false, '지원하지 않는 작업입니다.');
}
