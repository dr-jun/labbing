// 0.22.0 사용성 평가(수행계획서: 첫 과업 완료와 학습 부담을 잽니다).
// 참여자가 화면의 평가 창에서 다섯 가지 첫 과업을 하면 화면이 걸린 시간 · 힌트를 본 횟수 · 과업마다의 쉬움(SEQ, 1–10)을 재고,
// 끝에 사용성 점수(0.24.0 뒤: UMUX-Lite 두 문항을 SUS로 환산, 예전: SUS 10문항)와 '사람이 확인해야 바뀐다'를 이해했는지 묻는 문항을 받습니다.
// - 이름 · 이메일 · 계정 번호는 받지 않습니다. 응답마다 새 번호를 붙이고, 남긴 말은 300자까지이며 요약에는 넣지 않습니다.
// - 공개 데모의 연구실 자료는 /tmp에 있어 다시 시작하면 사라지므로, 응답은 USABILITY_BUCKET(GCS)에 따로 남깁니다(Cloud Run 서비스 계정 권한).
//   버킷이 없으면(로컬) dataDir/usability.jsonl에 남깁니다.
import { appendFileSync, readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { check } from './domain.mjs';

// 0.24.0 뒤 고침: 대화 밖 과업 셋(일정 · 관계도 · Bot 만들기)을 더했습니다. 예전 응답(다섯 과업)도 그대로 받습니다.
// 0.24.0 뒤 고침 5: 연구실 지도(가상 실험실)에서 확인할 것이 가장 많은 방 찾기(map)를 더했습니다. 고침 6: 미션을 한 이야기로 잇습니다(고침 8부터 FBS, 그 전 Collagenase IV 소진 → 주문 → C4-2291을 쓴 R-1181 → 측정 장비가 있는 방(map) → 교정 기한 → A-0615 재현 → Figure 2B → Bot → 연구인턴). map은 4번째 단계입니다.
// 고침 9: 이야기를 '같은 실험, 다른 숫자'로 바꿨습니다(관계도 → 재현 → 방 → 교정 → 두 실험 비교 → 재고 → 주문 요청 → 실험 준비). 뒤의 셋(say · ask · bot)은 예전 응답에만 있습니다.
// 고침 13: 단계별 안내를 처음부터 펼쳐 둡니다(guide: 'open'). 안내를 연 횟수(hints)는 그 전 응답에만 있습니다.
export const TASKS = ['graph', 'rerun', 'map', 'schedule', 'diff', 'stock', 'order', 'approve', 'prep', 'bot', 'say', 'ask'];
// 이해 확인: 고침 13부터 묻지 않습니다(사용자 의견 "설문자한테 퀴즈를 왜 내?"). 예전 응답에만 있습니다. 그 전에는 order(승인해도 주문은 안 들어감)만 물었고, view(연구인턴 미션, 2026-12-10에 뺌) · run · said는 예전 응답에만 있습니다.
export const QUIZ = { order: 'none', view: 'paper', run: 'press', said: 'undo' };
// 0.24.0: 신청서의 '반복 사용 의향'과 '지불 의사'를 묻는 두 문항(고르지 않아도 됩니다).
export const REUSE = ['yes', 'maybe', 'no'];
// 고침 13: 연구실 단위(한 달)로 묻습니다. 5k–30k는 연구자 한 명 기준이던 예전 값입니다.
export const WTP = ['0', '50k', '100k', '200k', '500k', '1m', 'unsure', '5k', '10k', '20k', '30k'];
// 0.24.0 뒤 고침: 지금 연구실의 불편 네 문항(신입 교육 기간 · 시약 소진을 늦게 아는 빈도 · 재고표 고치고 구매 요청까지 걸리는 시간 · 자료 걱정으로 AI를 꺼린 적).
export const LAB = { onboard: ['lt1', '1to3', '3to6', 'gt6', 'na'], stockout: ['rare', 'month', 'week', 'week2', 'na'], reorder: ['lt5', '5to15', '15to30', 'gt30', 'na'], aiblock: ['often', 'some', 'never', 'nouse'] };
const bucket = () => String(process.env.USABILITY_BUCKET || '').trim();

// 고침 13: 쉬움(SEQ)과 사용성 두 문항(UMUX-Lite)을 1–10으로 받습니다(scale: 10). 1–7로 받은 예전 응답은 요약에서 1–10으로 펴서 셉니다.
const TOP = r => r?.scale === 10 ? 10 : 7;
const ten = (v, top) => top === 10 ? v : (v - 1) / 6 * 9 + 1;
const int = (v, lo, hi) => { const n = Number(v); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
// 보낸 응답을 정해진 모양으로만 받습니다.
export function cleanResponse(p, version) {
  check(p && typeof p === 'object', '응답 형식이 올바르지 않습니다.');
  const top = TOP(p);
  const tasks = (Array.isArray(p.tasks) ? p.tasks : []).filter(t => TASKS.includes(t?.key)).slice(0, TASKS.length).map(t => ({
    key: t.key, done: t.done === true, skipped: t.skipped === true, ms: int(Math.round(Number(t.ms)), 0, 3600000) ?? 0, hints: int(t.hints ?? NaN, 0, 50), seq: int(t.seq, 1, top)
  }));
  check(new Set(tasks.map(t => t.key)).size === tasks.length && tasks.length >= 3, '과업 기록이 모자랍니다.');
  // 사용성 점수: 지금 창은 UMUX-Lite 두 문항(1–10, 예전 1–7)을 받아 SUS 점수로 환산하고, 예전 창의 SUS 열 문항도 받습니다.
  const sus = Array.isArray(p.sus) && p.sus.length === 10 && p.sus.every(v => int(v, 1, 5) !== null) ? p.sus.map(Number) : null;
  const umux = Array.isArray(p.umux) && p.umux.length === 2 && p.umux.every(v => int(v, 1, top) !== null) ? p.umux.map(Number) : null;
  check(sus || umux, '사용성 두 문항에 모두 답해 주세요.');
  const quiz = Object.fromEntries(Object.keys(QUIZ).map(k => [k, typeof p.quiz?.[k] === 'string' ? p.quiz[k].slice(0, 20) : '']));
  const role = ['lab', 'student', 'other', ''].includes(p.role) ? p.role : '';
  const device = ['desktop', 'mobile'].includes(p.device) ? p.device : 'desktop';
  return { id: randomUUID(), at: new Date().toISOString(), version, lang: p.lang === 'en' ? 'en' : 'ko', role, device, guide: p.guide === 'open' ? 'open' : 'folded', scale: top, tasks, sus, umux, umuxScore: umux ? umuxScore(umux, top) : null, susScore: sus ? susScore(sus) : susFromUmux(umux, top), susFrom: sus ? 'sus' : 'umux', quiz, quizAsked: Object.keys(QUIZ).filter(k => quiz[k]).length, quizRight: Object.keys(QUIZ).filter(k => quiz[k] === QUIZ[k]).length, lab: Object.fromEntries(Object.entries(LAB).map(([k, opts]) => [k, opts.includes(p.lab?.[k]) ? p.lab[k] : ''])), reuse: REUSE.includes(p.reuse) ? p.reuse : '', wtp: WTP.includes(p.wtp) ? p.wtp : '', comment: String(p.comment || '').slice(0, 300) };
}
// SUS 점수: 홀수 문항은 (답 − 1), 짝수 문항은 (5 − 답)을 더해 2.5를 곱합니다(0–100).
export const susScore = a => a.reduce((s, v, i) => s + (i % 2 === 0 ? v - 1 : 5 - v), 0) * 2.5;
// UMUX-Lite: 두 문항의 (답 − 1) 합을 가장 큰 합(1–7은 12, 1–10은 18)으로 나눠 0–100으로 둡니다(원래 방법은 1–7: Lewis, Utesch, Maher 2013).
// SUS 환산: 0.65 × UMUX-Lite + 22.9(같은 논문의 회귀식). 소수 첫째 자리까지 둡니다.
export const umuxScore = (a, top = 7) => Math.round(((a[0] - 1) + (a[1] - 1)) / (2 * (top - 1)) * 1000) / 10;
export const susFromUmux = (a, top = 7) => Math.round((0.65 * umuxScore(a, top) + 22.9) * 10) / 10;

// ── 저장: GCS(Cloud Run 메타데이터 서버의 토큰) 또는 로컬 파일 ──
async function token() {
  const r = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(3000) });
  if (!r.ok) throw new Error('메타데이터 토큰을 받지 못했습니다');
  return (await r.json()).access_token;
}
const gcs = (p, init = {}) => token().then(t => fetch('https://storage.googleapis.com' + p, { ...init, headers: { Authorization: 'Bearer ' + t, ...(init.headers || {}) }, signal: AbortSignal.timeout(10000) }));

export function createUsability(dataDir) {
  const file = path.join(dataDir, 'usability.jsonl');
  let cache = { at: 0, list: null };
  async function save(r) {
    cache = { at: 0, list: null };
    if (!bucket()) { appendFileSync(file, JSON.stringify(r) + '\n'); return 'local'; }
    const name = 'responses/' + r.at.slice(0, 10) + '/' + r.id + '.json';
    const res = await gcs('/upload/storage/v1/b/' + encodeURIComponent(bucket()) + '/o?uploadType=media&name=' + encodeURIComponent(name), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) });
    if (!res.ok) throw new Error('응답을 저장하지 못했습니다(' + res.status + ')');
    return 'gcs';
  }
  async function all() {
    if (cache.list && Date.now() - cache.at < 60000) return cache.list;
    let list = [];
    if (!bucket()) list = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
    else {
      let pageToken = '';
      do {
        const r = await gcs('/storage/v1/b/' + encodeURIComponent(bucket()) + '/o?prefix=responses/&fields=items(name),nextPageToken' + (pageToken ? '&pageToken=' + pageToken : ''));
        const j = await r.json(); pageToken = j.nextPageToken || '';
        const got = await Promise.all((j.items || []).map(it => gcs('/storage/v1/b/' + encodeURIComponent(bucket()) + '/o/' + encodeURIComponent(it.name) + '?alt=media').then(x => x.ok ? x.json() : null).catch(() => null)));
        list.push(...got.filter(Boolean));
      } while (pageToken && list.length < 2000);
    }
    cache = { at: Date.now(), list };
    return list;
  }
  // 0.24.0 뒤 고침 4: 경품 추첨 응모(고르기). 설문을 보낸 사람에게만 한 번 쓰는 응모권을 주고,
  // 이름 · 휴대폰 번호는 설문 답과 따로(raffle/) 남깁니다. 응모권 · 응답 번호는 함께 남기지 않아 둘을 이을 수 없습니다.
  const tickets = new Map();
  function ticket() {
    const now = Date.now();
    for (const [k, t] of tickets) if (t < now) tickets.delete(k);
    const id = randomUUID(); tickets.set(id, now + 3 * 3600000); return id;
  }
  async function raffle(p) {
    const e = cleanRaffle(p);
    check(tickets.has(e.ticket) && tickets.get(e.ticket) >= Date.now(), '응모 시간이 지났어요. 설문을 보낸 화면에서 바로 응모해 주세요.', 410);
    tickets.delete(e.ticket);
    const r = { id: randomUUID(), at: new Date().toISOString(), name: e.name, phone: e.phone };
    if (!bucket()) { appendFileSync(path.join(dataDir, 'raffle.jsonl'), JSON.stringify(r) + '\n'); return 'local'; }
    const name = 'raffle/' + r.at.slice(0, 10) + '/' + r.id + '.json';
    const res = await gcs('/upload/storage/v1/b/' + encodeURIComponent(bucket()) + '/o?uploadType=media&name=' + encodeURIComponent(name), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) });
    if (!res.ok) throw new Error('응모를 저장하지 못했습니다(' + res.status + ')');
    return 'gcs';
  }
  return { save, all, summary: async () => summarize(await all()), ticket, raffle };
}

// 응모: 동의 · 이름(2–20자) · 휴대폰 번호(010 등 10–11자리)만 받습니다.
export function cleanRaffle(p) {
  check(p && typeof p === 'object', '응모 형식이 올바르지 않습니다.');
  check(p.agree === true, '개인정보 수집 · 이용에 동의해야 응모할 수 있어요.');
  const name = String(p.name || '').replace(/\s+/g, ' ').trim(), phone = String(p.phone || '').replace(/\D/g, '');
  check(name.length >= 2 && name.length <= 20 && !/\d/.test(name), '이름을 2~20자로 적어 주세요.');
  check(/^01[016789]\d{7,8}$/.test(phone), '휴대폰 번호를 010-0000-0000처럼 적어 주세요.');
  return { ticket: String(p.ticket || ''), name, phone };
}

// 요약: 사람마다의 기록과 남긴 말은 넣지 않고 모은 수만 보냅니다.
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
const sd = a => { if (a.length < 2) return null; const m = mean(a); return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1)); };
const r1 = v => v === null ? null : Math.round(v * 10) / 10;
// SUS 점수의 형용사 등급(Bangor, Kortum, Miller 2009)
const grade = s => s === null ? '' : s >= 85.5 ? '최상(Excellent)' : s >= 72.6 ? '좋음(Good)' : s >= 52 ? '보통(OK)' : s >= 39.2 ? '나쁨(Poor)' : '매우 나쁨';
export function summarize(list) {
  const n = list.length, sus = list.map(r => r.susScore).filter(v => typeof v === 'number');
  const tasks = Object.fromEntries(TASKS.map(k => {
    const xs = list.map(r => { const t = r.tasks.find(t => t.key === k); return t && { ...t, seq: t.seq ? ten(t.seq, TOP(r)) : null }; }).filter(Boolean), done = xs.filter(t => t.done);
    return [k, { tried: xs.length, done: done.length, rate: xs.length ? r1(done.length / xs.length * 100) : null, medianSec: r1(median(done.map(t => t.ms / 1000))), seq: r1(mean(xs.map(t => t.seq).filter(Boolean))), hints: r1(mean(xs.map(t => t.hints).filter(v => typeof v === 'number'))) }];
  }));
  const susMean = r1(mean(sus));
  return {
    n, from: list.map(r => r.at).sort()[0] || null, to: list.map(r => r.at).sort().at(-1) || null,
    sus: { mean: susMean, sd: r1(sd(sus)), median: r1(median(sus)), grade: grade(susMean) },
    tasks, quiz: Object.fromEntries(Object.keys(QUIZ).map(k => { const asked = list.filter(r => r.quiz?.[k]); return [k, asked.length ? r1(asked.filter(r => r.quiz[k] === QUIZ[k]).length / asked.length * 100) : null]; })),
    quizAsked: Object.fromEntries(Object.keys(QUIZ).map(k => [k, list.filter(r => r.quiz?.[k]).length])),
    umux: { n: list.filter(r => typeof r.umuxScore === 'number').length, mean: r1(mean(list.map(r => r.umuxScore).filter(v => typeof v === 'number'))) }, susFrom: { sus: list.filter(r => r.susFrom !== 'umux').length, umux: list.filter(r => r.susFrom === 'umux').length },
    // 안내를 처음부터 펼쳐 둔 응답(open)과 눌러야 열리던 응답(folded, 2026-12-10까지)은 걸린 시간 · 쉬움을 견줄 때 나눠 봅니다.
    guides: { open: list.filter(r => r.guide === 'open').length, folded: list.filter(r => r.guide !== 'open').length },
    devices: { desktop: list.filter(r => r.device === 'desktop').length, mobile: list.filter(r => r.device === 'mobile').length },
    roles: Object.fromEntries(['lab', 'student', 'other', ''].map(k => [k || 'none', list.filter(r => (r.role || '') === k).length])),
    reuse: Object.fromEntries([...REUSE, ''].map(k => [k || 'none', list.filter(r => (r.reuse || '') === k).length])),
    wtp: Object.fromEntries([...WTP, ''].map(k => [k || 'none', list.filter(r => (r.wtp || '') === k).length])),
    lab: Object.fromEntries(Object.entries(LAB).map(([q, opts]) => [q, Object.fromEntries([...opts, ''].map(k => [k || 'none', list.filter(r => (r.lab?.[q] || '') === k).length]))])),
    versions: [...new Set(list.map(r => r.version))]
  };
}
