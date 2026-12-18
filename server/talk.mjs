// Labbing Open Core — Bot Scope, Messenger Routing & Conversational Adapter Hook (AGPL-3.0-only).
//
// Deterministic role scoping (`narrow`), room resolution (`botOf`, `findBot`), message formatting
// (`talkMessages`, `handedMessages`), and ontology schema briefs (`ontoBrief`) are included in Open Core.
// Multi-turn LLM tool orchestration & agent handoff loops are part of Labbing Commercial / Hosted;
// self-hosters may provide `args.ai.talkAdapter(args)` to plug in their own conversational runtime.
import { TYPES, TYPE_IDS, RELATIONS } from '../shared/schema.mjs';
import { view, findIssues } from '../shared/graph.mjs';
import { scopeOnto, accessOf, AREAS } from '../shared/access.mjs';
import { ROLE_BOTS, ROLE_IDS, TARGET_BOTS, TARGET_KINDS, MY_BOT, kindOfType, stockGroup } from '../shared/bots.mjs';
import { isCustom } from '../shared/roster.mjs';
import { msg } from './chat.mjs';
import { models } from './models.mjs';

const short = (s, n) => { const t = String(s || '').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };

export const CARD_NOTE = {
  stock: 'Reagent stock update',
  equip: 'Instrument status update',
  order: 'Purchase request draft',
  tell: 'Message relay',
  analysis: 'Sandboxed analysis run',
};

function outsideProjects(g, chosen) {
  const owners = new Map();
  const put = (id, p) => { if (!owners.has(id)) owners.set(id, new Set()); owners.get(id).add(p); };
  for (const p of g.nodes.filter(n => n.type === 'project')) {
    const seen = new Set([p.id]);
    let front = [p.id];
    while (front.length) {
      const next = [];
      for (const id of front) {
        put(id, p.id);
        for (const e of g.out(id)) if (['contains', 'generates', 'analyzed_into', 'shown_in'].includes(e.type) && !seen.has(e.to)) { seen.add(e.to); next.push(e.to); }
        for (const e of g.inn(id)) if (['session_of', 'job_of', 'report_of', 'fund_of'].includes(e.type) && !seen.has(e.from)) { seen.add(e.from); next.push(e.from); }
      }
      front = next;
    }
  }
  return new Set([...owners].filter(([, set]) => ![...set].some(p => chosen.includes(p))).map(([id]) => id));
}

export function narrow(w, sc, cfg) {
  if (!sc || !cfg || (!cfg.areas && !cfg.projects && cfg.mode !== 'read')) return sc;
  const see = { ...sc.see };
  for (const a of AREAS) {
    if (cfg.areas && !cfg.areas.includes(a)) see[a] = 'none';
    if (cfg.mode === 'read' && see[a] === 'edit') see[a] = 'view';
  }
  const s = scopeOnto(w.onto, see, findIssues);
  let { onto, visible, all } = s;
  if (cfg.projects) {
    const hide = outsideProjects(view(onto), cfg.projects);
    if (hide.size) {
      const entities = onto.entities.filter(e => !hide.has(e.id));
      const keep = new Set(entities.map(e => e.id));
      const issues = onto.issuesView;
      const docs = new Set(entities.flatMap(e => (e.sources || []).map(x => x.docId)));
      const next = {
        ...onto,
        entities,
        relations: onto.relations.filter(r => keep.has(r.from) && keep.has(r.to)),
        documents: onto.documents.filter(d => docs.has(d.id) || !onto.entities.some(e => (e.sources || []).some(x => x.docId === d.id))),
        actions: onto.actions.filter(a => keep.has(a.target)),
      };
      Object.defineProperty(next, 'issuesView', { enumerable: false, value: today => (issues ? issues(today) : findIssues(w.onto, today)).filter(i => !i.nodes.length || keep.has(i.nodes[0])) });
      onto = next; visible = keep; all = false;
    }
  }
  return { ...sc, see, onto, visible, all, lead: sc.lead && cfg.mode !== 'read' && !cfg.areas && !cfg.projects, narrowed: true, ws: { ...sc.ws, onto, see } };
}

export function mergeCfg(a = {}, b = {}) {
  const both = (x, y) => x && y ? x.filter(v => y.includes(v)) : x || y;
  const areas = both(a.areas, b.areas), projects = both(a.projects, b.projects), off = [...new Set([...(a.off || []), ...(b.off || [])])];
  return { ...b, ...(areas ? { areas } : {}), ...(projects ? { projects } : {}), ...(off.length ? { off } : {}), ...(a.mode === 'read' || b.mode === 'read' ? { mode: 'read' } : a.mode || b.mode ? { mode: 'ask' } : {}) };
}

export function between(w, sc, person) {
  const other = accessOf(w.perm, person);
  const rank = { none: 0, view: 1, edit: 2 };
  const see = Object.fromEntries(AREAS.map(a => [a, rank[other[a]] < rank[sc.see[a]] ? other[a] : sc.see[a] === 'edit' ? 'view' : sc.see[a]]));
  for (const a of AREAS) if (see[a] === 'edit') see[a] = 'view';
  const s = scopeOnto(w.onto, see, findIssues);
  return { ...sc, see, onto: s.onto, visible: s.visible, all: s.all, lead: false, narrowed: true, ws: { ...sc.ws, onto: s.onto, see } };
}

export async function pickSpeaker(message, members = [], ai = {}) {
  if (!members.length) return null;
  if (typeof ai?.pickSpeakerAdapter === 'function') return await ai.pickSpeakerAdapter(message, members);
  const q = String(message || '').toLowerCase();
  const hit = members.find(m => m.name && q.includes(m.name.toLowerCase()));
  return hit || members[0];
}

export const toolsFor = (cfg, { files, remember, card = true, team = false, tell = true, analysis = false } = {}) => {
  const off = new Set(cfg?.off || []);
  const out = [];
  if (!off.has('graph')) out.push({ name: 'search_graph' }, { name: 'inspect_entity' }, { name: 'trace_lineage' });
  if (files?.length && !off.has('files')) out.push({ name: 'read_file' });
  if (remember && !off.has('memory')) out.push({ name: 'save_memory' });
  if (card && cfg?.mode !== 'read' && !off.has('action')) out.push({ name: 'propose_action' });
  if (tell && !off.has('action')) out.push({ name: 'tell_person' });
  if (team && !off.has('team')) out.push({ name: 'ask_bot' });
  if (analysis && card && cfg?.mode !== 'read' && !off.has('analysis')) out.push({ name: 'suggest_analysis' });
  return out;
};

export function historyOf(list = [], channel = false) {
  return (list || []).slice(-16).map(m => ({
    role: m.from === 'user' ? 'user' : 'assistant',
    content: channel && m.speaker?.name ? `[${m.speaker.name}] ${m.text || ''}` : String(m.text || ''),
  }));
}

export function findBot(ref, g, roster = { bots: [] }, ent) {
  const e = ent?.(ref);
  const byEntity = x => {
    const kind = kindOfType(x.type);
    if (!kind) return null;
    return TARGET_BOTS[kind].group ? botOf(kind + ':' + stockGroup(x, g), g, roster) : botOf(x.id, g, roster);
  };
  if (e) return byEntity(e);
  const norm = v => String(v).toLowerCase().replace(/[\s"'「」@]/g, '');
  const q = norm(ref);
  if (!q) return null;
  const role = ROLE_IDS.find(id => id === q || norm(ROLE_BOTS[id].name) === q || norm(ROLE_BOTS[id].name.replace(' Bot', '')) === q);
  if (role) return botOf(role, g, roster);
  const mine = (roster?.bots || []).find(b => norm(b.name) === q);
  if (mine) return botOf(mine.id, g, roster);
  const bare = q.replace(/(개인)?bot$/, '').replace(/님$/, '');
  for (const n of g.nodes) {
    const kind = kindOfType(n.type);
    if (!kind || TARGET_BOTS[kind].group) continue;
    if (norm(TARGET_BOTS[kind].nameOf(n)) === q || norm(n.name) === bare || norm(n.name.replace(/\s*\([^)]*\)\s*$/, '')) === bare) return botOf(n.id, g, roster);
  }
  for (const n of g.nodes) if (n.type === 'reagent') {
    const group = stockGroup(n, g);
    if (norm(TARGET_BOTS.stock.nameOf(group)) === q || norm(group) === bare.replace(/시약$/, '') || norm(n.name) === bare) return botOf('stock:' + group, g, roster);
  }
  return null;
}

export function botOf(roomId, g, roster = { bots: [] }) {
  if (!roomId || roomId === 'me') return { id: 'me', name: MY_BOT, does: TARGET_BOTS.aide.does };
  if (isCustom(roomId)) {
    const b = (roster?.bots || []).find(x => x.id === roomId);
    return b && { id: b.id, name: b.name, does: b.title || short(b.purpose, 60), custom: b };
  }
  if (Object.hasOwn(ROLE_BOTS, roomId)) return { id: roomId, name: ROLE_BOTS[roomId].name, does: ROLE_BOTS[roomId].does };
  if (roomId.startsWith('stock:')) return { id: roomId, name: TARGET_BOTS.stock.nameOf(roomId.slice(6)), does: TARGET_BOTS.stock.does, bot: 'stock' };
  const e = g.byId.get(roomId), kind = e && TARGET_KINDS.find(k => TARGET_BOTS[k].types.includes(e.type));
  return kind ? { id: roomId, name: TARGET_BOTS[kind].nameOf(e), does: e.name + ' · ' + TARGET_BOTS[kind].does, bot: kind, target: e.id } : null;
}

export const speakerOf = (bot, personId) =>
  bot.custom ? { kind: 'custom', id: bot.id, name: bot.name }
    : bot.id === 'me' ? { kind: 'bot', bot: 'aide', id: 'me', name: MY_BOT, target: personId }
      : bot.bot ? { kind: 'bot', bot: bot.bot, id: bot.id, name: bot.name, ...(bot.target ? { target: bot.target } : {}) }
        : { kind: 'agent', id: bot.id, name: bot.name };

export async function talk(args) {
  if (typeof args?.ai?.talkAdapter === 'function') {
    return await args.ai.talkAdapter(args);
  }
  const hasModel = Boolean(models(args?.ai).claudeKey);
  const text = args?.lang === 'en'
    ? 'Labbing Open Core handles deterministic lab queries, lineage tracing, pre-flight checks, stock/equipment updates, and sandboxed analysis out of the box. Free-form multi-turn AI chat is provided by the Labbing Hosted/Commercial edition or a custom talkAdapter.'
    : 'Labbing 오픈 코어는 규칙 기반 조회·출처 추적·점검·재고/장비 변경·격리 분석을 기본 제공합니다. 자유 대화형 다단계 AI 오케스트레이션은 상용/호스팅 판 또는 사용자 정의 talkAdapter를 연결해 사용할 수 있습니다.';
  return {
    text,
    cards: [],
    refs: [],
    looked: [],
    exchanges: [],
    relays: [],
    model: hasModel ? 'adapter' : 'rule',
    failed: false,
  };
}

export function talkMessages(out, bot, personId, message, cfg, relayIds = [], { inline = true } = {}) {
  const speaker = speakerOf(bot, personId);
  const base = { intent: 'talk', speaker };
  const said = !inline ? [] : (out.exchanges || []).flatMap(x => [
    msg('agent', x.question, { intent: 'bots', router: out.model, speaker: speakerOf(x.from, personId), to: x.to.name }),
    msg('agent', x.answer, { intent: 'bots', router: out.model, speaker: speakerOf(x.to, personId), to: x.from.name, refs: x.refs?.length ? x.refs : undefined, card: x.relay !== undefined && relayIds[x.relay] ? { kind: 'relay', id: relayIds[x.relay] } : undefined }),
  ]);
  if (out.failed) {
    return [...said, msg('agent', 'Deterministic rule mode active. Try a structured lab query below.', { ...base, router: 'rule', suggestions: ['Any issues to check right now?', 'Where is Cytek Aurora?'] })];
  }
  const shown = new Set(!inline ? [] : (out.exchanges || []).map(x => x.relay).filter(x => x !== undefined));
  const own = relayIds.filter((id, i) => id && !shown.has(i)).map(id => ({ kind: 'relay', id }));
  const [first, ...rest] = [...own, ...(out.cards || [])];
  const handoffs = inline ? [] : [...new Map((out.exchanges || []).filter(x => x.relay === undefined).map(x => [x.to.id, { room: x.to.id === personId ? 'me' : x.to.id, name: x.to.name, ...(x.to.bot ? { kind: x.to.bot } : {}) }])).values()];
  return [
    ...said,
    msg('agent', out.text, {
      ...base,
      router: out.model || 'rule',
      refs: out.refs?.length ? out.refs : undefined,
      looked: out.looked?.length ? [...new Set(out.looked)].slice(0, 6) : undefined,
      card: first,
      handoffs: handoffs.length ? handoffs : undefined,
    }),
    ...rest.map(card => msg('agent', card.kind === 'tell' ? 'Relay this message too?' : 'Additional proposed action.', { ...base, router: out.model || 'rule', card })),
  ];
}

export function handedMessages(x, personId, model) {
  const to = speakerOf(x.to, personId);
  const [first, ...rest] = x.cards || [];
  return [
    msg('agent', x.question, { intent: 'bots', router: model, speaker: speakerOf(x.from, personId), to: x.to.name }),
    msg('agent', x.answer, { intent: 'talk', router: model, speaker: to, refs: x.refs?.length ? x.refs : undefined, looked: x.looked?.length ? [...new Set(x.looked)].slice(0, 6) : undefined, card: first }),
    ...rest.map(card => msg('agent', card.kind === 'tell' ? 'Relay this message too?' : 'Additional proposed action.', { ...base, router: model, card })),
  ];
}

export function ontoBrief(sc) {
  const ok = t => TYPES[t] && sc.see[TYPES[t].cat] !== 'none';
  const name = t => TYPES[t].label;
  const counts = new Map();
  for (const e of sc.onto.entities) if (e.status === 'confirmed') counts.set(e.type, (counts.get(e.type) || 0) + 1);
  const types = TYPE_IDS.filter(ok).map(t => `${name(t)}(${t}${counts.get(t) ? ', ' + counts.get(t) : ''})`).join(', ');
  const rels = Object.values(RELATIONS).map(r => {
    const f = r.from.filter(ok), t = r.to.filter(ok);
    return f.length && t.length ? `${f.map(name).join('·')} —${r.label}→ ${t.map(name).join('·')}` : '';
  }).filter(Boolean).join('\n');
  return `## Types\n${types}\n## Relations\n${rels}`;
}
