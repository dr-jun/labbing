// 대화 목록의 구성(0.18.0): 사람이 만든 Bot · 채널 · 폴더 · 스레드와 Bot마다의 설정(고정 · 음소거 · 숨김 …).
// 사람(계정 + 고른 구성원)마다 따로 서버에 저장하고, 서버와 화면이 같은 검사를 씁니다.
// 만든 Bot은 권한을 새로 얻지 않습니다. 말하는 사람이 볼 수 있는 것 안에서만 보고, 바꾸는 일은 카드의 단추로 사람이 확인합니다.
import { ROLE_IDS } from './bots.mjs';
import { AREAS } from './access.mjs';

export const SHAPES = ['circle', 'squircle', 'triangle', 'hexagon', 'square', 'egg', 'pentagon', 'pill', 'diamond', 'cloud', 'drop', 'bean'];
export const COLORS = ['violet', 'red', 'orange', 'yellow', 'lime', 'green', 'teal', 'sky', 'blue', 'navy', 'indigo', 'purple', 'magenta', 'pink', 'wine', 'brown', 'sand', 'gray'];
export const EYES = ['glance', 'pill', 'round', 'wide', 'level', 'calm', 'stern', 'hopeful', 'block', 'wink', 'puzzled', 'tilt', 'gentle', 'shy', 'dash', 'dot'];
export const SHAPE_LABEL = { circle: '동그라미', squircle: '둥근 네모', triangle: '세모', hexagon: '육각형', square: '네모', egg: '달걀', pentagon: '오각형', pill: '알약', diamond: '마름모', cloud: '구름', drop: '물방울', bean: '콩' };
export const COLOR_HEX = { violet: '#865cf6', red: '#ec4e3e', orange: '#f7922e', yellow: '#fac430', lime: '#98d034', green: '#4ad08a', teal: '#2ed6b0', sky: '#48beff', blue: '#3a8afc', navy: '#2c46a8', indigo: '#6068f6', purple: '#a85af8', magenta: '#de54be', pink: '#fa7ea4', wine: '#ac2e4a', brown: '#98623a', sand: '#dcbc82', gray: '#a0a6ac' };
export const COLOR_LABEL = { violet: '보라', red: '빨강', orange: '주황', yellow: '노랑', lime: '연두', green: '초록', teal: '청록', sky: '하늘', blue: '파랑', navy: '남색', indigo: '쪽빛', purple: '자주', magenta: '자홍', pink: '분홍', wine: '와인', brown: '갈색', sand: '모래', gray: '회색' };
// 위에 검은 글자를 올려야 읽히는 밝은 색
export const LIGHT_COLORS = new Set(['orange', 'yellow', 'lime', 'green', 'teal', 'sky', 'pink', 'sand', 'gray']);
// 이름에서 고르는 색(자동)
export const autoColor = name => COLORS[[...String(name)].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % COLORS.length];
// 만들기 화면에서 고르는 얼굴 열두 가지(모양마다 어울리는 눈)
export const FACES = [
  ['circle', 'pill'], ['squircle', 'tilt'], ['triangle', 'glance'], ['hexagon', 'round'], ['square', 'pill'], ['egg', 'tilt'],
  ['pentagon', 'glance'], ['pill', 'round'], ['diamond', 'glance'], ['cloud', 'round'], ['drop', 'wide'], ['bean', 'dash']
].map(([shape, eyes]) => ({ shape, eyes }));
// 역할 Bot 여덟과 개인 Bot의 기본 모습입니다. 대상 Bot(장비 · 시설 · 시약 · 사람)은 종류마다 모양이 정해져 있고 대상의 그림을 배지로 답니다.
export const LAB_LOOKS = {
  me: { shape: 'circle', color: 'teal', eyes: 'glance' }, aide: { shape: 'circle', color: 'teal', eyes: 'glance' },
  onto: { shape: 'square', color: 'blue', eyes: 'glance' }, prep: { shape: 'drop', color: 'sky', eyes: 'glance' }, check: { shape: 'hexagon', color: 'red', eyes: 'glance' },
  bit: { shape: 'squircle', color: 'indigo', eyes: 'glance' }, memo: { shape: 'pill', color: 'purple', eyes: 'glance' }, tutor: { shape: 'cloud', color: 'green', eyes: 'glance' },
  buy: { shape: 'pentagon', color: 'orange', eyes: 'glance' }, setup: { shape: 'egg', color: 'lime', eyes: 'glance' },
  person: { shape: 'egg', color: 'violet', eyes: 'glance' }, equip: { shape: 'square', color: 'gray', eyes: 'glance' }, server: { shape: 'squircle', color: 'navy', eyes: 'glance' }, room: { shape: 'triangle', color: 'sand', eyes: 'glance' }, stock: { shape: 'bean', color: 'magenta', eyes: 'glance' }
};

// 도구 묶음: 끄면 그 Bot이 그 일을 하지 못합니다.
export const TOOL_GROUPS = ['search', 'compute', 'team', 'action', 'files', 'memory', 'analysis'];
export const TOOL_LABEL = {
  search: ['기록 찾기', '볼 수 있는 기록을 찾고 이어진 것을 따라가요'], compute: ['점검 · 계산', '점검 · 출처 추적 · 영향 범위 · 마감 · 실험 준비를 계산해요'],
  team: ['다른 Bot과 이야기', '다른 Bot에게 묻고, 사람의 개인 Bot에게 말을 전해요'], action: ['바꾸기 제안', '재고 · 장비 상태 · 주문 요청을 카드로 올려요(누르는 것은 사람)'], files: ['파일 읽기', '이 Bot에 넣은 파일을 읽어요'], memory: ['기억하기', '대화에서 알게 된 선호와 사실을 남겨요'],
  analysis: ['원자료 분석', '격리된 실행 환경에서 돌릴 분석 코드를 카드로 올리고, 결과가 다시 나오는지 확인해요(실행은 사람이 눌러야)']
};
export const LIMITS = { bots: 30, channels: 20, folders: 20, threads: 60, members: 8, name: 30, title: 60, purpose: 1000, instructions: 3000, skills: 20, assigned: 12, when: 120, body: 1500, projects: 30,
  memory: 40, memoryText: 300, files: 8, fileChars: 100000, routines: 5, routineText: 600, imageBytes: 60000, labBytes: 3000000, rosterBytes: 120000 };
export const FILE_TYPES = ['txt', 'md', 'csv', 'tsv', 'json'];
export const EMPTY_ROSTER = { bots: [], channels: [], folders: [], threads: [], prefs: {}, skills: [], config: {} };

const BOT_ID = /^b_[a-z0-9]{4,12}$/, CHANNEL_ID = /^c_[a-z0-9]{4,12}$/, FOLDER_ID = /^f_[a-z0-9]{4,12}$/, THREAD_ID = /^t[a-z0-9]{4,12}$/, SKILL_ID = /^s_[a-z0-9]{4,12}$/, BUILTIN_ID = /^k-[a-z0-9-]{2,30}$/;
const ENTITY_ID = /^[A-Za-z0-9._-]{2,60}$/, STOCK_ID = /^stock:.{1,30}$/;
// 대화방 번호: Bot이나 채널의 번호, 스레드면 뒤에 '~스레드 번호'입니다(대상 번호에 '-'가 들어가서 '~'를 씁니다).
export const roomWith = (base, thread) => thread ? base + '~' + thread : base;
export function parseRoom(room) { const i = String(room).lastIndexOf('~t'); return i < 0 ? { base: String(room) } : { base: String(room).slice(0, i), thread: String(room).slice(i + 1) }; }
export const isChannel = id => CHANNEL_ID.test(id);
export const isCustom = id => BOT_ID.test(id);
export const newId = kind => (kind === 't' ? 't' : kind + '_') + Math.random().toString(36).slice(2, 10).padEnd(8, '0');
// 랩에 원래 있는 방(개인 Bot · 역할 Bot · 대상 Bot)의 번호 모양입니다. 대상이 보이는지는 서버의 roomOf가 다시 봅니다.
export const isLabRoom = id => id === 'me' || ROLE_IDS.includes(id) || STOCK_ID.test(id) || (ENTITY_ID.test(id) && !BOT_ID.test(id) && !CHANNEL_ID.test(id) && !FOLDER_ID.test(id) && !SKILL_ID.test(id));

const obj = v => v && typeof v === 'object' && !Array.isArray(v) ? v : {};
const arr = v => Array.isArray(v) ? v : [];
const line = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const text = (v, max) => typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, max) : '';
const time = v => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
const uniq = list => [...new Map(list.map(x => [x.id, x])).values()];
export function cleanLook(v) {
  const o = obj(v), shape = SHAPES.find(s => s === o.shape), color = COLORS.find(c => c === o.color), eyes = EYES.find(e => e === o.eyes);
  const image = Number.isInteger(o.image) && o.image > 0 ? o.image : undefined;
  return shape && color && eyes ? { shape, color, eyes, ...(o.style === 'flat' ? { style: 'flat' } : {}), ...(o.auto === true ? { auto: true } : {}), ...(image ? { image } : {}) } : undefined;
}
// 받은 값을 정해진 모양과 한도 안으로 정리합니다. 없는 것을 가리키는 값은 버립니다.
export function cleanRoster(input) {
  const o = obj(input);
  const bots = uniq(arr(o.bots).map(obj).flatMap(b => {
    const id = String(b.id ?? ''), name = line(b.name, LIMITS.name), look = cleanLook(b.look), title = line(b.title, LIMITS.title);
    return BOT_ID.test(id) && name && look ? [{ id, name, ...(title ? { title } : {}), purpose: text(b.purpose, LIMITS.purpose), look, createdAt: time(b.createdAt) }] : [];
  })).slice(0, LIMITS.bots);
  const botIds = new Set(bots.map(b => b.id)), member = id => botIds.has(id) || (id !== 'me' && isLabRoom(id));
  const channels = uniq(arr(o.channels).map(obj).flatMap(c => {
    const id = String(c.id ?? ''), name = line(c.name, LIMITS.name), members = [...new Set(arr(c.members).map(String).filter(member))].slice(0, LIMITS.members);
    return CHANNEL_ID.test(id) && name && members.length ? [{ id, name, members, createdAt: time(c.createdAt) }] : [];
  })).slice(0, LIMITS.channels);
  const folders = uniq(arr(o.folders).map(obj).flatMap(f => {
    const id = String(f.id ?? ''), name = line(f.name, LIMITS.name);
    return FOLDER_ID.test(id) && name ? [{ id, name, ...(f.closed === true ? { closed: true } : {}) }] : [];
  })).slice(0, LIMITS.folders);
  const chanIds = new Set(channels.map(c => c.id)), owner = id => botIds.has(id) || chanIds.has(id) || isLabRoom(id);
  const threads = uniq(arr(o.threads).map(obj).flatMap(t => {
    const id = String(t.id ?? ''), bot = String(t.bot ?? '');
    return THREAD_ID.test(id) && owner(bot) ? [{ id, bot, createdAt: time(t.createdAt), ...(line(t.name, LIMITS.name) ? { name: line(t.name, LIMITS.name) } : {}) }] : [];
  })).slice(0, LIMITS.threads);
  const folderIds = new Set(folders.map(f => f.id)), prefs = {};
  for (const [id, raw] of Object.entries(obj(o.prefs)).slice(0, 400)) {
    if (!owner(id)) continue;
    const p = obj(raw), look = cleanLook(p.look), folder = folderIds.has(String(p.folder ?? '')) ? String(p.folder) : undefined;
    const next = { ...(p.pin === true ? { pin: true } : {}), ...(p.mute === true ? { mute: true } : {}), ...(p.alert === true ? { alert: true } : {}), ...(p.hide === true ? { hide: true } : {}), ...(p.unread === true ? { unread: true } : {}), ...(folder ? { folder } : {}), ...(look ? { look } : {}) };
    if (Object.keys(next).length) prefs[id] = next;
  }
  const skills = uniq(arr(o.skills).map(obj).flatMap(s => {
    const id = String(s.id ?? ''), name = line(s.name, LIMITS.name);
    return SKILL_ID.test(id) && name ? [{ id, name, when: line(s.when, LIMITS.when), body: text(s.body, LIMITS.body) }] : [];
  })).slice(0, LIMITS.skills);
  const skillIds = new Set(skills.map(s => s.id)), config = {};
  for (const [id, raw] of Object.entries(obj(o.config)).slice(0, 200)) {
    if (!botIds.has(id) && !isLabRoom(id)) continue;
    const c = obj(raw), list = (v, ok, max) => Array.isArray(v) ? [...new Set(v.map(String).filter(ok))].slice(0, max) : undefined;
    const instructions = text(c.instructions, LIMITS.instructions), tint = COLORS.find(x => x === c.tint), assigned = list(c.skills, x => BUILTIN_ID.test(x) || skillIds.has(x), LIMITS.assigned);
    // 빈 목록은 '아무것도 못 봄'이라는 뜻이라 남기고, 목록이 아니면 '모두'입니다.
    const areas = list(c.areas, x => AREAS.includes(x), AREAS.length), projects = list(c.projects, x => ENTITY_ID.test(x), LIMITS.projects), off = TOOL_GROUPS.filter(g => Array.isArray(c.off) && c.off.includes(g));
    const next = {
      ...(instructions ? { instructions } : {}), ...(c.backup === 'ask' ? { backup: 'ask' } : {}), ...(tint ? { tint } : {}), ...(assigned?.length ? { skills: assigned } : {}),
      ...(areas ? { areas } : {}), ...(projects ? { projects } : {}), ...(off.length ? { off } : {}), ...(c.mode === 'ask' || c.mode === 'read' ? { mode: c.mode } : {}),
      ...(c.length === 'short' || c.length === 'long' ? { length: c.length } : {}), ...(c.turns === 3 || c.turns === 8 ? { turns: c.turns } : {})
    };
    if (Object.keys(next).length) config[id] = next;
  }
  return { bots, channels, folders, threads, prefs, skills, config };
}
// 이 구성에 남아 있는 방인지 봅니다(지운 Bot · 채널 · 스레드의 대화를 치울 때 씁니다).
export function roomAlive(r, room) {
  const { base, thread } = parseRoom(room);
  const owned = r.bots.some(b => b.id === base) || r.channels.some(c => c.id === base) || (!BOT_ID.test(base) && !CHANNEL_ID.test(base) && isLabRoom(base));
  return owned && (!thread || r.threads.some(t => t.id === thread && t.bot === base));
}

// 처음부터 있는 스킬(되풀이하는 일의 순서)입니다. 사람이 적은 스킬과 함께 Bot에 맡깁니다.
export const BUILTIN_SKILLS = [
  { id: 'k-next-run', name: '다음 실험 준비', when: '다음 실험이나 예약을 준비해 달라고 할 때', body: '1. 과제와 날짜를 확인한다(없으면 묻는다)\n2. 실험 준비 계산을 불러 프로토콜 버전 · 시약 재고 · 장비 교정 · 담당자를 본다\n3. 막힌 것과 확인할 것을 먼저, 준비된 것은 한 줄로 말한다\n4. 등록은 준비 카드의 단추로 사람이 한다' },
  { id: 'k-result-check', name: '결과 믿을 만한지 보기', when: '그림이나 결과를 논문 · 발표에 쓰기 전', body: '1. 출처 추적으로 실행 · 시료 · 프로토콜 · 로트 · 코드 버전을 모은다\n2. 빠진 근거(코드 버전 없음, 버전 다름, 재현 없음)를 먼저 말한다\n3. 같은 로트 · 장비를 쓴 다른 결과에 문제가 있었는지 본다\n4. 판단은 사람에게 묻는다' },
  { id: 'k-weekly', name: '주간 정리', when: '이번 주 한 일과 다음 주 할 일을 정리할 때', body: '1. 최근 7일의 실행 · 데이터 · 결과를 사람별로 묶는다\n2. 다가오는 마감과 예약을 날짜순으로 적는다\n3. 막힌 것(재고 · 교정 · 승인)을 따로 적는다\n4. 사람이 정할 것을 마지막에 한 줄로 적는다' },
  { id: 'k-stock', name: '재고 훑기', when: '주문하기 전에 재고를 볼 때', body: '1. 부족한 것과 유효기간이 지난 것을 나눈다\n2. 앞으로 14일 안의 실험에 쓰일 것을 먼저 적는다\n3. 같은 시약의 다른 로트가 남아 있으면 함께 말한다\n4. 주문 요청은 카드로 올리고 사람이 누르게 한다' },
  { id: 'k-handover', name: '인수인계', when: '사람이 자리를 비우거나 떠날 때', body: '1. 그 사람의 과제 · 진행 중 실행 · 시료 · 데이터 · 예약을 모은다\n2. 끝나지 않은 일과 다음에 할 일을 나눈다\n3. 넘겨받을 사람이 정해지지 않은 것을 표시한다' },
  { id: 'k-newcomer', name: '신입 길잡이', when: '처음 온 사람이 절차나 장비를 물을 때', body: '1. 쓰는 프로토콜의 최신 버전을 먼저 말한다\n2. 지난 실행에서 자주 틀린 점을 덧붙인다\n3. 물어볼 사람(최근에 많이 한 사람)을 알려 준다\n4. 안전 규정은 기록에 있는 것만 말한다' }
];
export function skillTexts(roster, cfg) {
  return (cfg?.skills || []).flatMap(id => { const s = roster.skills.find(x => x.id === id) || BUILTIN_SKILLS.find(x => x.id === id); return s ? [{ name: s.name, when: s.when, body: s.body }] : []; });
}

// ── 루틴(정한 때에 Bot에게 보내는 말) ──
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;
export const validTime = t => typeof t === 'string' && TIME.test(t);
export function validZone(z) { if (typeof z !== 'string' || z.length > 60) return false; try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch { return false; } }
function offsetMin(utc, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(utc)).map(x => [x.type, Number(x.value)]));
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(utc / 60000) * 60000) / 60000);
}
// from보다 뒤의 첫 실행 시각입니다. days는 0(일)~6(토), 그 지역의 벽시계 기준입니다.
export function nextRun(r, from) {
  const m = TIME.exec(r.time);
  if (!m || !r.days.length) return undefined;
  const local = new Date(from + offsetMin(from, r.tz) * 60000);
  for (let d = 0; d <= 8; d++) {
    const wall = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + d, Number(m[1]), Number(m[2]));
    if (!r.days.includes(new Date(wall).getUTCDay())) continue;
    let at = wall - offsetMin(wall, r.tz) * 60000;
    at = wall - offsetMin(at, r.tz) * 60000;
    if (at > from) return at;
  }
  return undefined;
}
