// 다가오는 마감과 행사를 온톨로지에서 모읍니다. 대화("다가오는 마감 알려 줘")와 일정 화면이 같은 기준을 씁니다.
// 마감은 아직 끝내지 않은 것만 올립니다. 끝낸 마감은 일정이 아니라 기록입니다.
import { view } from './graph.mjs';
import { usesOf, lastLine } from './usage.mjs';

const DAY = 86400000;
const ms = v => { const m = String(v ?? '').match(/(\d{4})-(\d{2})-(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null; };

export function agenda(onto, today, days = 45, g = view(onto)) {
  const now = ms(today), items = [];
  const ins = (id, rel, type) => g.inn(id).filter(e => e.type === rel).map(e => g.byId.get(e.from)).filter(n => n && (!type || n.type === type));
  const outs = (id, rel) => g.out(id).filter(e => e.type === rel).map(e => g.byId.get(e.to)).filter(Boolean);
  const add = (kind, e, title, sub, date, end) => { const t = ms(date); if (t === null || now === null) return; const left = Math.round((t - now) / DAY); if (left < (kind === 'deadline' ? -30 : 0) || left > days) return; items.push({ kind, id: e.id, type: e.type, title, sub, date: String(date).slice(0, 10), end: end || null, left }); };
  for (const e of g.nodes) {
    const a = e.attrs || {};
    switch (e.type) {
      case 'proposal': if (['작성 중', '준비'].includes(a.status)) add('deadline', e, e.name.split(' · ')[0] + ' 계획서 접수 마감', a.status + (a.progress ? ' · 작성 ' + a.progress : '') + ' · 책임 ' + outs(e.id, 'led_by').map(x => x.name).join(', '), a.due); break;
      case 'grant_report': if (a.status !== '제출 완료') add('deadline', e, e.name + ' 마감', a.status + ' · 작성 ' + outs(e.id, 'authored_by').map(x => x.name).join(', '), a.due); break;
      case 'manuscript': if (a.due) add('deadline', e, e.name + (a.status === '수정 중' ? ' 수정본 기한' : a.status === '투고 준비' ? ' 투고 기한' : ' 기한'), a.status, a.due); break;
      case 'abstract': if (['작성 중', '미제출'].includes(a.status)) add('deadline', e, outs(e.id, 'submitted_to').map(x => x.name).join('') + ' 초록 마감', e.name + ' · ' + a.status, a.due); break;
      case 'ethics': add('deadline', e, e.name + ' 승인 만료', '적용 과제 ' + ins(e.id, 'approved_under', 'project').length + '개', a.expiry); break;
      case 'evaluation': if (a.result === '예정') add('deadline', e, e.name, a.kind + ' 평가', a.date); break;
      case 'conference': {
        const open = ins(e.id, 'attends', 'registration').filter(x => x.attrs?.status === '미등록');
        if (open.length) add('deadline', e, e.name + ' 사전등록 마감', '미등록 ' + open.flatMap(x => outs(x.id, 'attendee').map(p => p.name)).join(', '), a.early_due);
        add('event', e, e.name, a.place + ' · ' + a.start + '~' + a.end + ' · 발표 ' + ins(e.id, 'presented_at').length + '건', a.start, a.end);
        break;
      }
      case 'lab_meeting': add('event', e, '랩미팅', ins(e.id, 'presented_at').map(p => p.attrs?.kind?.replace('(예정)', '') + ' ' + outs(p.id, 'presented_by').map(x => x.name).join('')).join(', '), a.date); break;
      case 'seminar': add('event', e, '세미나 · ' + e.name.split(' · ')[1], a.speaker || '', a.date); break;
      case 'lecture': if (a.status === '예정') add('event', e, e.name.replace(' · ', ' — '), '강의 ' + outs(e.id, 'presented_by').map(x => x.name).join(', '), a.date); break;
      case 'degree_milestone': if (a.status === '예정') add('deadline', e, e.name, '학위 과정', a.date); break;
      // 재고가 남은 시약의 유효기간(고침 11): 두 주 안에 끝나는 것만 마감 목록에 올립니다.
      case 'lot': if (Number(a.quantity) > 0 && !e.flags?.usage && a.expiry && ms(a.expiry) >= now && ms(a.expiry) - now <= 14 * DAY) add('deadline', e, e.name + ' 유효기간', '남은 수량 ' + a.quantity + ' ' + (a.unit || '') + ' · ' + lastLine(usesOf(g, e.id, today)), a.expiry); break;
      case 'license': add('deadline', e, e.name + ' 만료', a.seats || '', a.expiry); break;
      case 'agreement': add('deadline', e, e.name + ' 만료', a.kind || '', a.expiry); break;
      case 'training': if (a.expiry) add('deadline', e, e.name.replace(' · ', ' ') + ' 만료', '교육 이수', a.expiry); break;
      case 'purchase': if (a.due && a.status !== '입고 완료') add('event', e, e.name.split(' · ')[1] + ' 입고 예정', e.name.split(' · ')[0] + ' · ' + a.status, a.due); break;
      case 'action_item': if (a.status === '열림') add('deadline', e, '후속 조치 · ' + e.name.split(' · ')[1], '담당 ' + outs(e.id, 'managed_by').map(x => x.name).join(', '), a.due); break;
    }
  }
  return items.sort((x, y) => x.left - y.left || (x.kind === 'deadline' ? -1 : 1));
}
