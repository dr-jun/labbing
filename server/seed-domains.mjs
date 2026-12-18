// 0.9.0에서 더한 영역의 객체와 기록을 만듭니다(이미징 · 바이오인포매틱스와 서버 · Figure · 논문 · 정부과제 · 학회 · 발표와 강의).
// seed.mjs와 같은 원칙을 따릅니다: 문서를 먼저 만들고 그 문장에서 객체와 관계를 뽑아, 모든 것에 원문 근거가 붙습니다.
import { ANCHOR, PROJECTS, MANUSCRIPTS, PEOPLE, SOPS, EQUIPMENT } from './seed-data.mjs';
import * as D from './seed-data-domains.mjs';

export function seedDomains(c) {
  const { r, pick, addDoc, ent, rel, id, patch, pad, iso, t, DAY, person, projName } = c;
  const publics = [];                                    // 공개 데이터 이름(계산 실행이 입력으로 고릅니다)
  // 줄마다 '그 줄이 만드는 객체 · 관계'를 함께 적어 두고, 문서를 만든 뒤에 실행합니다.
  const table = (title, kind, rows, date) => { const doc = addDoc(title, kind, rows.map(x => x.line), date); for (const x of rows) x.then?.(doc, x.line); return doc; };
  const who = name => id('person', name);
  const proj = pid => id('project', projName[pid]);
  const projectsOf = (name, month) => PROJECTS.filter(p => (p.lead === name || p.members.includes(name)) && p.start <= month && (!p.end || p.end >= month));
  const short = v => v.split(' ')[0];
  const addMonths = (day, m) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + m); return d.toISOString().slice(0, 10); };
  const sopName = no => { const x = SOPS.find(q => q[0] === no); return x[0] + ' ' + x[1]; };

  // ───────── 실행보다 먼저 있어야 하는 자산 ─────────
  function assets() {
    // 방. 장비 목록 · 현미경 대장 · 서버 대장의 '위치'가 이 방을 가리킵니다.
    table('실험실 공간 목록 · 2026-11-10', 'operations', D.ROOMS.map(([n, floor, use, owner]) => ({
      line: `${n} — ${floor}, 용도 ${use}, 관리 ${owner}.`, then: (doc, line) => rel('managed_by', ent('room', n, { floor, use }, doc, line), who(owner), doc, line)
    })));
    for (const [n, loc, owner] of EQUIPMENT) if (!D.EQUIP_KIND[n]) rel('located_in', id('equipment', n), id('room', loc), c.eqDoc, `${n} — 위치 ${loc}, 담당 ${owner}`);
    // 이미징: 현미경과 대물렌즈
    const scope = [];
    for (const [n, loc, owner, due, kind, sprite] of D.MICROSCOPES) {
      scope.push({ line: `${n} — ${kind}, 위치 ${loc}, 담당 ${owner}${due ? ', 교정 만료일 ' + due : ''}.`, then: (doc, line) => { const m = ent('microscope', n, { location: loc, kind, ...(due ? { calibration_due: due } : {}), sprite }, doc, line); rel('managed_by', m, who(owner), doc, line); rel('located_in', m, id('room', loc), doc, line); } });
      for (const [mag, na, imm] of D.OBJECTIVES[n]) scope.push({ line: `${n} 대물렌즈 ${mag}/${na} ${imm}.`, then: (doc, line) => rel('part_of', ent('objective', `${n} ${mag}/${na} ${imm}`, { magnification: mag, na, immersion: imm }, doc, line), id('microscope', n), doc, line) });
    }
    table('영상실 현미경 대장 · 2026-11-10', 'imaging', scope);
    // 이미징: 채널 · 염색 패널 · 촬영 설정
    const img = [];
    for (const [n, ex, det] of D.CHANNELS) img.push({ line: `${n}: 여기 ${ex}, 검출 ${det}.`, then: (doc, line) => ent('fluor_channel', n, { excitation: ex, detection: det }, doc, line) });
    for (const [n, targets, chs, reagents, protocol] of D.PANELS) img.push({
      line: `${n} — 표지 ${targets}. 채널 ${chs.join(' · ')}.${reagents.length ? ' 시약 ' + reagents.join(', ') + '.' : ''} 적용 ${protocol}.`,
      then: (doc, line) => { const p = ent('stain_panel', n, { targets }, doc, line); for (const ch of chs) rel('has_channel', p, id('fluor_channel', ch), doc, line); for (const x of reagents) rel('uses', p, id('reagent', x), doc, line); }
    });
    for (const [n, m, mag, chs, z, tile, px, fmt] of D.SETUPS) img.push({
      line: `${n} — ${m} ${mag}, 채널 ${chs.join(' · ')}, z ${z}, 타일 ${tile}, 화소 ${px}, 저장 형식 ${fmt}.`,
      then: (doc, line) => {
        const s = ent('imaging_setup', n, { zstep: z, tiling: tile, pixel: px }, doc, line), ob = D.OBJECTIVES[m].find(x => x[0] === mag);
        rel('uses', s, id('microscope', m), doc, line); rel('uses', s, id('objective', `${m} ${ob[0]}/${ob[1]} ${ob[2]}`), doc, line);
        for (const ch of chs) rel('has_channel', s, id('fluor_channel', ch), doc, line);
      }
    });
    table('영상실 채널 · 염색 패널 · 촬영 설정 목록', 'imaging', img);

    // 서버와 스토리지
    table('서버 자산 대장 · 2026-11-10', 'compute', D.SERVERS.map(([n, loc, kind, cpu, memory, gpu, os, warranty, owner, sprite]) => ({
      line: `${n} — ${kind}, 위치 ${loc}. CPU ${cpu}, 메모리 ${memory}, GPU ${gpu}, 운영체제 ${os}. 보증 만료일 ${warranty}. 담당 ${owner}.`,
      then: (doc, line) => { const sv = ent('server', n, { location: loc, kind, cpu, memory, gpu, os, warranty, sprite }, doc, line); rel('managed_by', sv, who(owner), doc, line); rel('located_in', sv, id('room', loc), doc, line); }
    })));
    table('데이터 서버 현황 · 2026-11-10', 'compute', D.STORAGES.map(([n, kind, cap, used, policy, srv, owner, sprite]) => ({
      line: `${n} — ${kind}, 용량 ${cap} TB 중 ${used} TB 사용. 보관 정책: ${policy}.${srv ? ' 연결 서버 ' + srv + '.' : ''} 담당 ${owner}.`,
      then: (doc, line) => { const s = ent('storage', n, { kind, capacity_tb: String(cap), used_tb: String(used), policy, sprite }, doc, line); rel('managed_by', s, who(owner), doc, line); if (srv) rel('runs_on', s, id('server', srv), doc, line); }
    })));
    const backups = [];
    for (const [n, , , , policy] of D.STORAGES) {
      if (!policy.includes('매주 백업')) continue;
      for (const day of D.BACKUP_WEEKS) {
        const fail = D.BACKUP_FAIL_FROM[n] && day >= D.BACKUP_FAIL_FROM[n];
        backups.push({ line: `${short(n)} 백업 ${day}: ${fail ? '실패(백업 NAS에 받을 공간 부족)' : '성공'}.`, then: (doc, line) => rel('backs_up', ent('backup', `${short(n)} 백업 ${day}`, { date: day, status: fail ? '실패' : '성공' }, doc, line), id('storage', n), doc, line) });
      }
    }
    table('백업 기록 · 2026년 가을', 'compute', backups);
    table('서버 서비스 목록', 'compute', D.SERVICES.map(([n, kind, srv, owner]) => ({
      line: `${n} — ${kind}, ${srv}에서 운영. 담당 ${owner}.`,
      then: (doc, line) => { const s = ent('service', n, { kind }, doc, line); rel('runs_on', s, id('server', srv), doc, line); rel('managed_by', s, who(owner), doc, line); }
    })));
    table('코드 저장소 목록', 'compute', D.REPOS.map(([n, language, owner, visibility]) => ({
      line: `${n} 저장소 — ${language}, 담당 ${owner}, 공개 범위 ${visibility}.`,
      then: (doc, line) => rel('managed_by', ent('repository', n, { language, visibility }, doc, line), who(owner), doc, line)
    })));
    table('분석 순서 등록부', 'compute', D.PIPELINES.map(([n, repo, engine, steps, owner]) => ({
      line: `${n} — ${engine}. 단계: ${steps}. 코드 ${repo} 저장소. 담당 ${owner}.`,
      then: (doc, line) => { const p = ent('pipeline', n, { engine, steps }, doc, line); rel('implemented_in', p, id('repository', repo), doc, line); rel('managed_by', p, who(owner), doc, line); }
    })));
    table('실행 환경 목록', 'compute', D.ENVS.map(([n, kind, built, owner]) => ({
      line: `${n} — ${kind}, ${built} 제작, 담당 ${owner}.`,
      then: (doc, line) => rel('managed_by', ent('environment', n, { kind, built }, doc, line), who(owner), doc, line)
    })));
    table('참조 데이터 목록', 'compute', D.REFS.map(([n, organism, release, owner]) => ({
      line: `${n} — ${organism}, 판 ${release}, 담당 ${owner}. 저장 /data/proj 과제 볼륨.`,
      then: (doc, line) => { const x = ent('reference', n, { organism, release }, doc, line); rel('managed_by', x, who(owner), doc, line); rel('stored_on', x, id('storage', '/data/proj 과제 볼륨'), doc, line); }
    })));
    table('공개 데이터 정리 목록', 'compute', D.PUBLIC_TOPICS.map(([topic, year, cells], i) => {
      const n = `PUB-${pad(i + 1, 3)} · ${topic}`, owner = i % 3 ? '유다온' : '정우람'; publics.push(n);
      return { line: `${n} — ${year}년 공개, 규모 ${cells}. 정리 담당 ${owner}.`, then: (doc, line) => rel('managed_by', ent('public_dataset', n, { source: '공개 저장소', year: String(year), cells }, doc, line), who(owner), doc, line) };
    }));
    table('서버 계정 · 권한표 · 2026-11-10', 'compute', Object.entries(D.ACCESS).map(([name, servers]) => ({
      line: `${name}: ${servers.join(', ')}.`, then: (doc, line) => { for (const s of servers) rel('has_access', who(name), id('server', s), doc, line); }
    })));

    // 윤리 승인, 지원기관, 협력 기관
    table('윤리 승인 목록 · 2026-11-10', 'operations', D.ETHICS.map(([n, kind, number, expiry, owner, pids]) => ({
      line: `${n} — ${kind}, 승인 번호 ${number}, 만료일 ${expiry}, 담당 ${owner}. 적용 과제 ${pids.join(', ')}.`,
      then: (doc, line) => { const e = ent('ethics', n, { class: kind, kind, number, expiry }, doc, line); rel('managed_by', e, who(owner), doc, line); for (const pid of pids) rel('approved_under', proj(pid), e, doc, line); }
    })));
    const orgs = D.AGENCIES.map(([n, kind]) => ({ line: `${n} — ${kind}.`, then: (doc, line) => ent('agency', n, { kind }, doc, line) }));
    for (const p of PROJECTS) {
      const agency = Object.keys(D.FUNDER_AGENCY).find(k => p.funder.includes(k));
      if (agency) orgs.push({ line: `${p.id} 지원기관: ${D.FUNDER_AGENCY[agency]}(${p.funder}).`, then: (doc, line) => rel('funded_by', proj(p.id), id('agency', D.FUNDER_AGENCY[agency]), doc, line) });
    }
    for (const [n, kind, role, pids] of D.PARTNERS) orgs.push({
      line: `${n} — ${kind}, 역할: ${role}. 과제 ${pids.join(', ')}.`,
      then: (doc, line) => { const x = ent('partner', n, { kind, role }, doc, line); for (const pid of pids) rel('with_partner', proj(pid), x, doc, line); }
    });
    for (const [n, kind, role, pids] of D.PARTNERS_MORE) orgs.push({ line: `${n} — ${kind}, 역할: ${role}. 과제 ${pids.join(', ')}.`, then: (doc, line) => { const x = ent('partner', n, { kind, role }, doc, line); for (const pid of pids) rel('with_partner', proj(pid), x, doc, line); } });
    table('지원기관 · 협력 기관 목록', 'grant', orgs);

    // 동물 계통과 세포주(실행의 대상이 여기에 이어집니다)
    table('동물 계통 · 세포주 대장 · 2026-11-10', 'operations', [
      ...D.STRAINS.map(([n, background, source, owner]) => ({ line: `${n} — 배경 ${background}, 출처 ${source}, 관리 ${owner}.`, then: (doc, line) => rel('managed_by', ent('strain', n, { background, source }, doc, line), who(owner), doc, line) })),
      ...D.CELL_LINES.map(([n, species, source, owner]) => ({ line: `${n} — 유래 ${species}, 출처 ${source}, 관리 ${owner}.`, then: (doc, line) => rel('managed_by', ent('cell_line', n, { species, source }, doc, line), who(owner), doc, line) }))
    ]);
    // 교육 이수: 구분에 맞는 과정을 받고, 유효 기간이 있는 과정은 만료일이 있습니다.
    const training = [];
    for (const [name, , since, kind] of PEOPLE) for (const [course, months, sop, kinds] of D.COURSES_TRAINING) {
      if (!kinds.includes(kind) || (course.startsWith('유세포') && r() < 0.3)) continue;
      const forced = D.TRAINING_EXPIRED.find(x => x[0] === name && x[1] === course), start = since + '-10';
      let date = months ? iso(t(ANCHOR) - Math.floor(r() * months * 27) * DAY) : addMonths(start, 1 + Math.floor(r() * 3)), expiry = months ? addMonths(date, months) : '';
      if (forced) { expiry = forced[2]; date = addMonths(expiry, -months); }
      if (date < start) { date = start; if (months && !forced) expiry = addMonths(date, months); }
      if (date > ANCHOR) continue;                                       // 아직 받지 않은 교육
      training.push({ line: `${name} — ${course}: 이수 ${date}, ${expiry ? '만료 ' + expiry : '만료 없음'}.`, then: (doc, line) => {
        const x = ent('training', `${name} · ${course}`, { course, date, ...(expiry ? { expiry } : {}) }, doc, line);
        rel('belongs_to', x, who(name), doc, line); if (sop) rel('follows', x, id('sop', sopName(sop)), doc, line);
      } });
    }
    // 0.23.0 책임자도 동물실 · 생물안전 2등급 방에 들어가는 교육을 받았습니다(동물실험 승인의 책임자이므로). 앞의 무작위 순서를 바꾸지 않게 날짜를 정해 둡니다.
    for (const [name, , , kind] of PEOPLE) if (kind === 'pi') for (const [course, months, sop, back] of [['동물실험 윤리교육', 24, 'SOP-01', 7], ['생물안전 2등급 교육', 12, 'SOP-02', 4]]) {
      const date = addMonths(ANCHOR, -back), expiry = addMonths(date, months);
      training.push({ line: `${name} — ${course}: 이수 ${date}, 만료 ${expiry}.`, then: (doc, line) => {
        const x = ent('training', `${name} · ${course}`, { course, date, expiry }, doc, line);
        rel('belongs_to', x, who(name), doc, line); rel('follows', x, id('sop', sopName(sop)), doc, line);
      } });
    }
    table('교육 이수 현황 · 2026-11-10', 'operations', training);
    table('지도 · 사수 배정표 · 2026년 하반기', 'operations', D.MENTORS.map(([a, b]) => ({ line: `${b}의 사수는 ${a}.`, then: (doc, line) => rel('mentors', who(a), who(b), doc, line) })));
    // 유지보수: 정기 교정(교정 만료일 한 해 전)과 수리 · 점검
    let nMT = 0; const kindOf = n => D.EQUIP_KIND[n] || (D.MICROSCOPES.some(x => x[0] === n) ? 'microscope' : D.SERVERS.some(x => x[0] === n) ? 'server' : 'equipment');
    const upkeep = [...EQUIPMENT.filter(x => x[3] && !D.EQUIP_KIND[x[0]]).map(x => [x[0], x[2], x[3]]), ...D.MICROSCOPES.filter(x => x[3]).map(x => [x[0], x[2], x[3]])]
      .map(([n, owner, due]) => [n, addMonths(due, -12), '정기 교정', '정상', owner, due]).concat(D.REPAIRS.map(x => [...x, ''])).sort((a, b) => a[1].localeCompare(b[1]));
    table('장비 유지보수 대장 · 2025–2026', 'operations', upkeep.map(([n, date, kind, result, owner, next]) => {
      const no = 'MT-' + pad(++nMT, 3);
      return { line: `${no}: ${n} ${kind}, ${date}, 결과 ${result}${next ? ', 다음 예정 ' + next : ''}. 담당 ${owner}.`, then: (doc, line) => { const x = ent('maintenance', `${no} · ${n} ${kind}`, { date, kind, result, ...(next ? { next } : {}) }, doc, line); rel('maintains', x, id(kindOf(n), n), doc, line); rel('managed_by', x, who(owner), doc, line); } };
    }));
    table('소프트웨어 라이선스 목록 · 2026-11-10', 'compute', D.LICENSES.map(([n, kind, seats, expiry, owner, srv]) => ({
      line: `${n} — ${kind}, ${seats}, 만료일 ${expiry}, 담당 ${owner}.${srv ? ' 설치 ' + srv + '.' : ''}`,
      then: (doc, line) => { const x = ent('license', n, { kind, seats, expiry }, doc, line); rel('managed_by', x, who(owner), doc, line); if (srv) rel('runs_on', x, id('server', srv), doc, line); }
    })));
    table('공급사 목록', 'operations', D.VENDORS.map(([n, kind]) => ({ line: `${n} — ${kind}.`, then: (doc, line) => ent('vendor', n, { kind }, doc, line) })));
  }

  // ───────── 실행 · 결과 · 그림을 이어받는 기록 ─────────
  function records({ runs, results, figures }) {
    const runsOf = pid => runs.filter(x => x.p.id === pid && !x.planned && x.data);
    const figsOf = ms => figures.filter(f => f.ms === ms);
    const monthly = list => { const m = new Map(); for (const x of list) { const k = x.date.slice(0, 7); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m].sort((a, b) => a[0].localeCompare(b[0])); };

    // 1) 촬영 세션과 이미지 데이터. 촬영이 있는 실행마다 한 번씩, 영상실 기록에 한 줄로 남습니다.
    const imgOf = new Map(); let nIS = 0;
    for (const [month, list] of monthly(runs.filter(x => x.imaging && !x.planned && x.data))) {
      const rows = list.map(run => {
        const [, scope, standard, other] = run.imaging, no = pad(++nIS, 4);
        const skip = person[run.who].kind === 'intern' ? r() < 0.25 : r() < 0.02;           // 촬영 설정을 적지 않은 세션
        const setup = skip ? null : other && (D.OFF_SETUP_PEOPLE.includes(run.who) || r() < 0.08) ? other : standard;
        const spec = D.SETUPS.find(s => s[0] === (setup || standard)), size = (spec[8][0] + r() * (spec[8][1] - spec[8][0])).toFixed(1);
        const panel = D.PANELS.find(p => run.tpl.p.includes(p[4]))?.[0], image = 'IMG-' + no;
        imgOf.set(run.name, { image, setup, run });
        return {
          line: `IS-${no}: ${run.date} ${run.who}, ${scope} 사용. ${run.name}의 시료 ${run.samples.join(', ')} 촬영. ${setup ? '설정 ' + setup + '.' : '촬영 설정을 적지 않음.'}${panel ? ' 염색 ' + panel + '.' : ''} 이미지 데이터 ${image}(${spec[7]}, ${spec[3].length}채널, ${size} GB)은 ${run.data}에 포함, /data/imaging 이미지 볼륨에 저장.`,
          then: (doc, line) => {
            const s = ent('imaging_session', 'IS-' + no, { date: run.date }, doc, line), im = ent('image_set', image, { format: spec[7], size_gb: size, channels: String(spec[3].length) }, doc, line);
            rel('session_of', s, id('run', run.name), doc, line); rel('performed_by', s, who(run.who), doc, line); rel('uses', s, id('microscope', scope), doc, line);
            if (setup) rel('uses', s, id('imaging_setup', setup), doc, line);
            if (panel) rel('uses', s, id('stain_panel', panel), doc, line);
            for (const x of run.samples) rel('images', s, id('sample', x), doc, line);
            rel('generates', s, im, doc, line); rel('part_of', im, id('dataset', run.data), doc, line); rel('stored_on', im, id('storage', '/data/imaging 이미지 볼륨'), doc, line);
          }
        };
      });
      table(`영상실 촬영 기록 · ${month}`, 'imaging', rows, month + '-28');
    }
    // 2) 이미지 분석. 이미지에서 나온 분석 결과마다, 어떤 이미지에서 어떤 파이프라인으로 쟀는지 남깁니다.
    let nIA = 0;
    for (const [month, list] of monthly(results.filter(x => imgOf.has(x.run.name)).map(x => ({ ...x, date: x.run.date })))) {
      table(`이미지 분석 기록 · ${month}`, 'imaging', list.map(x => {
        const no = 'IA-' + pad(++nIA, 4), image = imgOf.get(x.run.name).image, by = r() < 0.7 ? x.run.who : '이수아';
        return {
          line: `${no}: ${image}에서 ${x.what}. 이미지 정량 분석 순서, fiji-2.14 · QuPath 0.5 묶음 사용. 분석 ${by}. 결과 ${x.name}.`,
          then: (doc, line) => {
            const a = ent('image_analysis', no, { date: x.run.date, measure: x.what }, doc, line);
            rel('analyzed_into', id('image_set', image), a, doc, line); rel('generates', a, id('result', x.name), doc, line); rel('performed_by', a, who(by), doc, line);
            rel('uses', a, id('pipeline', '이미지 정량 분석 순서'), doc, line); rel('uses', a, id('environment', 'fiji-2.14 · QuPath 0.5 묶음'), doc, line);
          }
        };
      }), month + '-28');
    }
    // 3) AI 모델
    table('AI 모델 대장 · 2026-11-10', 'compute', D.MODELS.map(([n, kind, version, date, owner, pid, nPub], i) => {
      const name = `${n} ${version}`, pubs = publics.slice(i * 3, i * 3 + nPub), data = runsOf(pid).filter(x => x.date <= date).slice(-2).map(x => x.data);
      return {
        line: `${name} — ${kind}, ${date} 제작, 담당 ${owner}, 과제 ${pid}.${pubs.length || data.length ? ' 학습 데이터: ' + [...pubs, ...data].join(', ') + '.' : ''} 저장 /data/proj 과제 볼륨.`,
        then: (doc, line) => {
          const m = ent('ai_model', name, { kind, version, date }, doc, line);
          rel('managed_by', m, who(owner), doc, line); rel('stored_on', m, id('storage', '/data/proj 과제 볼륨'), doc, line);
          for (const x of pubs) rel('trained_on', m, id('public_dataset', x), doc, line); for (const x of data) rel('trained_on', m, id('dataset', x), doc, line);
        }
      };
    }));

    // 4) 문헌과 학술지
    const lit = D.LITERATURE.map(([topic, year, kind, pid], i) => ({ name: `L-${pad(i + 1, 3)} · ${topic}`, year, kind, pid }));
    table('연구실 문헌 목록', 'paper', lit.map(x => ({ line: `${x.name} — ${x.year}년, ${x.kind}.`, then: (doc, line) => ent('literature', x.name, { year: String(x.year), kind: x.kind }, doc, line) })));
    table('목표 학술지 목록', 'paper', D.JOURNALS.map(([n, kind]) => ({ line: `${n} — ${kind}.`, then: (doc, line) => ent('journal', n, { kind }, doc, line) })));

    // 5) 원고 관리표: 저자 · 버전 · 섹션 · 그림(작성 · 통계 · 원자료 표 · 버전) · 보충 자료 · 데이터 공개 · 윤리 승인 · 인용
    const SECTION_STATE = { '작성 중': ['미작성', '초안', '초안', '미작성', '초안', '미작성'], '투고 준비': ['완료', '완료', '검토 중', '검토 중', '초안', '검토 중'], '수정 중': ['완료', '완료', '수정 중', '수정 중', '수정 중', '완료'] };
    const STATS = ['Welch t 검정(양측)', 'Mann–Whitney U 검정', '일원분산분석 뒤 Tukey 사후 검정', '이원분산분석(반복 측정)'];
    const DRY_STATS = ['의사 벌크 뒤 Wald 검정(다중 비교 보정)', 'Wilcoxon 순위합 검정(다중 비교 보정)'];
    const CHANGES = ['축 단위 통일', '색 체계 통일', '대조군 패널 추가', '통계 표기 추가', '패널 크기 조정', '개별 측정값 점으로 표시'];
    const msAuthors = {}, msFig = {};
    for (const [ms, pid] of MANUSCRIPTS) {
      const m = D.MS[ms], p = PROJECTS.find(x => x.id === pid), figs = figsOf(ms);
      if (!figs.length) continue;
      const authors = [...new Set([p.lead, ...p.members.filter(n => person[n].kind !== 'admin'), ...m.extra])].filter(n => n !== '김 교수'); msAuthors[ms] = authors; msFig[ms] = figs;
      const states = SECTION_STATE[m.status] || D.MS_SECTIONS.map(() => '완료');
      const owners = [p.lead, p.lead, p.lead, p.lead, authors[1] || p.lead, authors[1] || p.lead];
      const ethics = D.ETHICS.filter(e => e[5].includes(pid)).map(e => e[0]);
      const cited = [...lit.filter(x => x.pid === pid), ...lit.filter(x => x.kind === '방법' || x.kind === '지침').sort(() => r() - 0.5).slice(0, 2)].map(x => x.name);
      const dep = D.DEPOSITS[ms], depData = [...new Set(figs.flatMap(f => f.picks.map(x => x.run.data)))].slice(0, 3);
      const rows = [];
      rows.push({
        line: `${ms}: ${m.title}. 구분 ${m.kind}, 상태 ${m.status}${m.due ? ', 기한 ' + m.due : ''}. 목표 학술지 ${m.journal}. 근거 과제 ${pid}.`,
        then: (doc, line) => { const e = ent('manuscript', ms, { title: m.title, status: m.status, kind: m.kind, ...(m.due ? { due: m.due } : {}) }, doc, line); rel('targets', e, id('journal', m.journal), doc, line); rel('supported_by', e, proj(pid), doc, line); }
      });
      rows.push({
        line: `${ms} 저자: ${authors.map((n, i) => n + (i ? '' : '(제1저자)')).join(', ')}, 김 교수(교신저자).`,
        then: (doc, line) => { for (const n of authors) rel('authored_by', id('manuscript', ms), who(n), doc, line); rel('authored_by', id('manuscript', ms), who('김 교수'), doc, line); rel('led_by', id('manuscript', ms), who('김 교수'), doc, line); }
      });
      for (const [v, date, note] of m.versions) rows.push({ line: `${ms} ${v} (${date}): ${note}.`, then: (doc, line) => rel('version_of', ent('manuscript_version', `${ms} ${v}`, { date, note }, doc, line), id('manuscript', ms), doc, line) });
      D.MS_SECTIONS.forEach((sec, i) => rows.push({
        line: `${ms} ${sec}: 담당 ${owners[i]}, 상태 ${states[i]}.`,
        then: (doc, line) => { const s = ent('manuscript_section', `${ms} ${sec}`, { status: states[i] }, doc, line); rel('part_of', s, id('manuscript', ms), doc, line); rel('authored_by', s, who(owners[i]), doc, line); }
      }));
      figs.forEach((f, k) => {
        const by = f.picks.map(x => x.run.who).sort((a, b) => f.picks.filter(x => x.run.who === b).length - f.picks.filter(x => x.run.who === a).length)[0];
        const stat = f.picks[0].run.tpl.dry ? pick(DRY_STATS) : pick(STATS), file = `${ms} Source Data Fig ${f.label}.xlsx`;
        const vs = [['v1', m.versions[0][1], '초안']]; if (m.versions.length > 1 && (k % 2 === 0 || m.status !== '작성 중')) vs.push(['v2', m.versions.at(-1)[1], pick(CHANGES)]);
        const state = m.status === '작성 중' ? (vs.length > 1 ? '수정본' : '초안') : m.status === '수정 중' ? '심사 대응 중' : '확정';
        rows.push({
          line: `${f.name} — 작성 ${by}, 상태 ${state}. 범례: ${f.picks[0].what}. 통계: ${stat}, 결과 ${f.picks.length}건 비교. 원자료 표 ${file}. 버전 ${vs.map(v => v.join(' ')).join('; ')}.`,
          then: (doc, line) => {
            const fid = patch('figure', f.name, { legend: f.picks[0].what, status: state }, doc, line);
            rel('part_of', fid, id('manuscript', ms), doc, line); rel('authored_by', fid, who(by), doc, line);
            rel('tested_by', fid, ent('stat_test', `${f.name} 통계`, { method: stat, n: `결과 ${f.picks.length}건` }, doc, line), doc, line);
            rel('part_of', ent('source_data', file, { format: '.xlsx' }, doc, line), fid, doc, line);
            for (const [v, date, change] of vs) rel('version_of', ent('figure_version', `${f.name} ${v}`, { date, change }, doc, line), fid, doc, line);
          }
        });
      });
      D.SUPPLEMENTS.slice(0, 2 + (figs.length % 3)).forEach(([sn, what]) => rows.push({ line: `${ms} ${sn}: ${what}.`, then: (doc, line) => rel('part_of', ent('supplement', `${ms} ${sn}`, { kind: what }, doc, line), id('manuscript', ms), doc, line) }));
      if (dep) rows.push({
        line: `${ms} 데이터 공개 등록: ${dep[0]}, 상태 ${dep[1]}, 담당 ${authors[1] || p.lead}. 대상 ${depData.join(', ')}.`,
        then: (doc, line) => { const d = ent('data_deposit', `${ms} 데이터 공개 등록`, { archive: dep[0], status: dep[1] }, doc, line); rel('part_of', d, id('manuscript', ms), doc, line); rel('managed_by', d, who(authors[1] || p.lead), doc, line); for (const x of depData) rel('deposit_of', d, id('dataset', x), doc, line); }
      });
      if (ethics.length) rows.push({ line: `${ms} 윤리 승인: ${ethics.join(', ')}.`, then: (doc, line) => { for (const e of ethics) rel('approved_under', id('manuscript', ms), id('ethics', e), doc, line); } });
      rows.push({ line: `${ms} 인용 문헌: ${cited.join(', ')}.`, then: (doc, line) => { for (const x of cited) rel('cites', id('manuscript', ms), id('literature', x), doc, line); } });
      table(`원고 관리표 · ${ms}`, 'paper', rows, m.versions.at(-1)[1]);
    }
    // 6) 투고와 심사 의견
    const subs = D.SUBMISSIONS.filter(x => msFig[x[0]]).map(([ms, v, date, journal, status, due]) => ({
      name: `${ms} 투고 ${date}`, ms, status,
      line: `${ms} ${v} 버전을 ${date} ${journal}에 투고. 상태 ${status}${due ? ', 수정 기한 ' + due : ''}.`,
      then: (doc, line) => { const s = ent('submission', `${ms} 투고 ${date}`, { date, status, ...(due ? { due } : {}) }, doc, line); rel('submission_of', s, id('manuscript_version', `${ms} ${v}`), doc, line); rel('submitted_to', s, id('journal', journal), doc, line); }
    }));
    table('투고 이력', 'paper', subs);
    let nRC = 0; const review = [];
    for (const [ms, list] of Object.entries(D.REVIEWS)) {
      if (!msFig[ms]) continue;
      const [, pid] = MANUSCRIPTS.find(x => x[0] === ms), sub = subs.find(x => x.ms === ms && x.status.startsWith('수정 요청')), recent = runsOf(pid).filter(x => x.date >= '2026-08-15');
      for (const [reviewer, text, status, target] of list) {
        const no = 'RC-' + pad(++nRC, 2), by = pick(msAuthors[ms].slice(0, 2));
        const run = target === 'run' && status !== '미대응' && recent.length ? pick(recent) : null, fig = target === 'figure' ? pick(msFig[ms]) : null, sec = !run && !fig && target !== 'run' && target !== 'figure' ? `${ms} ${target}` : null;
        review.push({
          line: `${no} ${ms} ${reviewer}: ${text}. 상태 ${status}, 담당 ${by}.${run ? ' 대응 실행 ' + run.name + '.' : ''}${fig ? ' 대상 ' + fig.name + '.' : ''}${sec ? ' 대상 섹션 ' + sec + '.' : ''}`,
          then: (doc, line) => {
            const c = ent('review_comment', `${no} · ${text}`, { reviewer, status }, doc, line);
            rel('comment_on', c, id('submission', sub.name), doc, line); rel('managed_by', c, who(by), doc, line);
            if (run) rel('addressed_by', c, id('run', run.name), doc, line);
            if (fig) { rel('addressed_by', c, id('figure', fig.name), doc, line); rel('covers', c, id('figure', fig.name), doc, line); }
            if (sec) rel('addressed_by', c, id('manuscript_section', sec), doc, line);
            rel('covers', c, id('manuscript', ms), doc, line);
          }
        });
      }
    }
    table('심사 의견 대응표', 'paper', review);

    // 7) 정부과제: 공고 · 계획서(항목 · 예산 · 성과 목표) · 보고서 · 평가
    table('사업 공고 목록', 'grant', D.CALLS.map(([n, agency, due, scale, period]) => ({
      line: `${n} — 주관 ${agency}, 접수 마감 ${due}, 규모 ${scale}, 연구 기간 ${period}.`,
      then: (doc, line) => rel('issued_by', ent('grant_call', n, { due, scale, period }, doc, line), id('agency', agency), doc, line)
    })));
    const SCORE = { 완료: 1, '검토 중': 0.75, 초안: 0.4, 미작성: 0 };
    for (const p of D.PROPOSALS) {
      const name = `${p.id} · ${p.title}`, call = D.CALLS.find(x => x[0] === p.call), open = !!p.sections, rows = [];
      const progress = open ? Math.round(p.sections.reduce((n, s) => n + SCORE[s], 0) / p.sections.length * 100) + '%' : '';
      const figs = p.cites.flatMap(ms => (msFig[ms] || []).slice(0, 1));
      rows.push({
        line: `${p.id}: ${p.title}. 공고 ${p.call}. 연구책임자 ${p.lead}${p.members.length ? ', 참여 ' + p.members.join(', ') : ''}. 실무 담당 ${p.owner}. 상태 ${p.status}, 신청 금액 ${p.amount}${open ? ', 작성 진행 ' + progress : ''}.`,
        then: (doc, line) => {
          const e = ent('proposal', name, { status: p.status, due: call[2], amount: p.amount, ...(open ? { progress } : {}) }, doc, line);
          rel('submitted_to', e, id('grant_call', p.call), doc, line); rel('led_by', e, who(p.lead), doc, line); rel('managed_by', e, who(p.owner), doc, line);
          for (const n of p.members) rel('participates', who(n), e, doc, line);
        }
      });
      if (open) {
        D.PROPOSAL_SECTIONS.forEach((sec, i) => {
          const by = D.SECTION_OWNER[i] === 'lead' ? p.lead : D.SECTION_OWNER[i] === 'owner' ? p.owner : D.SECTION_OWNER[i], st = p.sections[i], pages = st === '미작성' ? 0 : 1 + Math.floor(r() * 5);
          rows.push({
            line: `${p.id} ${sec}: 담당 ${by}, 상태 ${st}, 분량 ${pages}쪽.`,
            then: (doc, line) => { const s = ent('proposal_section', `${p.id} ${sec}`, { status: st, pages: pages + '쪽' }, doc, line); rel('part_of', s, id('proposal', name), doc, line); rel('authored_by', s, who(by), doc, line); if (sec === '선행 연구 결과') for (const f of figs) rel('covers', s, id('figure', f.name), doc, line); }
          });
        });
        const year = Number(p.amount.match(/연 ([\d.]+)억/)[1]) * 10000, fixed = p.sections[6] !== '미작성';
        for (const [item, share] of D.BUDGET_ITEMS) rows.push({
          line: `${p.id} 예산 ${item}: 1차년도 ${Math.round(year * share).toLocaleString('en-US')}만 원, 상태 ${fixed ? '산정 완료' : '미정'}.`,
          then: (doc, line) => rel('part_of', ent('budget_item', `${p.id} 예산 · ${item}`, { amount: Math.round(year * share).toLocaleString('en-US') + '만 원', status: fixed ? '산정 완료' : '미정' }, doc, line), id('proposal', name), doc, line)
        });
      }
      if (p.cites.length) rows.push({
        line: `${p.id} 선행 연구 결과: ${p.cites.join(', ')}${figs.length ? '. 그림 ' + figs.map(f => f.name).join(', ') : ''}.`,
        then: (doc, line) => { for (const ms of p.cites) if (msFig[ms]) rel('cites', id('proposal', name), id('manuscript', ms), doc, line); for (const f of figs) rel('cites', id('proposal', name), id('figure', f.name), doc, line); }
      });
      for (const x of p.partners || []) rows.push({ line: `${p.id} 협력 기관: ${x}.`, then: (doc, line) => rel('with_partner', id('proposal', name), id('partner', x), doc, line) });
      if (p.id === 'PR-2027-02') rows.push({ line: `${p.id} 필요한 윤리 승인: IRB 2024-112 사람 피부 생검(만료일 2027-03-31, 과제 기간 중 갱신 필요).`, then: (doc, line) => rel('approved_under', id('proposal', name), id('ethics', 'IRB 2024-112 사람 피부 생검'), doc, line) });
      if (p.awarded) rows.push({ line: `${p.id} 선정: ${p.awarded} 과제로 수행 중.`, then: (doc, line) => rel('awarded_as', id('proposal', name), proj(p.awarded), doc, line) });
      for (const [what, target, done, ms] of D.DELIVERABLES[p.id] || []) rows.push({
        line: `${p.id} 성과 목표 ${what}: 목표 ${target}, 실적 ${done}${ms && msFig[ms] ? ', 관련 원고 ' + ms : ''}.`,
        then: (doc, line) => { const d = ent('deliverable', `${p.id} 성과 목표 · ${what}`, { target, done }, doc, line); rel('part_of', d, id('proposal', name), doc, line); if (ms && msFig[ms]) rel('covers', d, id('manuscript', ms), doc, line); }
      });
      table(`연구계획서 관리표 · ${p.id}`, 'grant', rows, open ? '2026-11-10' : call[2]);
    }
    table('과제 보고서 일정 · 2026년 하반기', 'grant', D.REPORTS.map(([n, pid, kind, due, status, by]) => ({
      line: `${n} — ${kind} 보고, 마감 ${due}, 상태 ${status}, 작성 ${by}.`,
      then: (doc, line) => { const x = ent('grant_report', n, { kind, due, status }, doc, line); rel('report_of', x, proj(pid), doc, line); rel('authored_by', x, who(by), doc, line); rel('managed_by', x, who('노은정'), doc, line); }
    })));
    table('과제 평가 일정 · 결과', 'grant', D.EVALUATIONS.map(([n, target, agency, kind, date, result]) => ({
      line: `${n} — ${kind} 평가, ${date}, 주관 ${agency}, 결과 ${result}.`,
      then: (doc, line) => {
        const x = ent('evaluation', n, { kind, date, result }, doc, line), pr = D.PROPOSALS.find(p => p.id === target);
        rel('evaluates', x, pr ? id('proposal', `${pr.id} · ${pr.title}`) : proj(target), doc, line); rel('issued_by', x, id('agency', agency), doc, line);
      }
    })));

    // 7-1) 구매와 연구비. 최근에 들어온 로트의 구매 기록과, 부족한 시약의 열린 구매 요청을 남깁니다.
    let nPO = 0; const won = n => n.toLocaleString('en-US') + '원', buyers = PROJECTS.filter(p => D.FUNDS[p.id]);
    const past = Object.entries(c.lots).filter(([, ls]) => ls.at(-1).from >= '2026-04-01' && ls.at(-1).from <= ANCHOR).slice(0, 26).map(([reagent, ls]) => {
      const p = pick(buyers), cls = D.reagentClass(reagent), amount = (cls === '키트 · 패널' ? 180 : cls === '항체' ? 45 : 20) * (1 + Math.floor(r() * 6)) * 10000;
      return [reagent, (1 + Math.floor(r() * 3)) + '개', amount, p.lead, iso(t(ls.at(-1).from) - 12 * DAY), p.id, '입고 완료', '', ls.at(-1).name];
    });
    table('구매 요청 대장 · 2026', 'operations', [...past, ...D.OPEN_PURCHASES].sort((a, b) => a[4].localeCompare(b[4])).map(([reagent, quantity, amount, by, date, pid, status, due, lot]) => {
      const no = 'PO-2026-' + pad(++nPO, 3), vendor = D.vendorOf(D.reagentClass(reagent));
      return {
        line: `${no}: ${reagent} ${quantity}, 금액 ${won(amount)}, 요청 ${by} ${date}, ${vendor}, 연구비 ${pid}, 상태 ${status}${due ? ', 입고 예정 ' + due : ''}${lot ? ', 입고 로트 ' + lot : ''}.`,
        then: (doc, line) => {
          const x = ent('purchase', `${no} · ${reagent}`, { date, quantity, amount: won(amount), status, ...(due ? { due } : {}) }, doc, line);
          rel('orders', x, id('reagent', reagent), doc, line); rel('supplied_by', x, id('vendor', vendor), doc, line); rel('requested_by', x, who(by), doc, line); rel('charged_to', x, proj(pid), doc, line);
          if (lot) rel('received_as', x, id('lot', lot), doc, line);
        }
      };
    }));
    table('연구비 집행 현황 · 2026-11-10', 'operations', Object.entries(D.FUNDS).map(([pid, [budget, rate]]) => {
      const spent = Math.round(budget * rate / 100);
      return { line: `${pid} 2026년 연구비: 예산 ${budget.toLocaleString('en-US')}만 원, 집행 ${spent.toLocaleString('en-US')}만 원(${rate}%), 집행 마감 2026-12-31. 담당 노은정.`,
        then: (doc, line) => { const x = ent('fund', `${pid} 2026년 연구비`, { year: '2026', budget: budget.toLocaleString('en-US') + '만 원', spent: spent.toLocaleString('en-US') + '만 원', rate: rate + '%', due: '2026-12-31' }, doc, line); rel('fund_of', x, proj(pid), doc, line); rel('managed_by', x, who('노은정'), doc, line); } };
    }));
    // 7-2) 계약 · 협약과 특허
    table('계약 · 협약 대장 · 2026-11-10', 'operations', D.AGREEMENTS.map(([n, kind, partner, pids, date, expiry, status, owner]) => ({
      line: `${n} — ${kind}, 상대 ${partner}, 과제 ${pids.join(', ')}, 체결 ${date}, 만료 ${expiry}, 상태 ${status}, 담당 ${owner}.`,
      then: (doc, line) => { const x = ent('agreement', n, { kind, status, date, expiry }, doc, line); rel('with_partner', x, id('partner', partner), doc, line); rel('managed_by', x, who(owner), doc, line); for (const pid of pids) rel('covers', x, proj(pid), doc, line); }
    })));
    table('특허 관리표 · 2026-11-10', 'operations', D.PATENTS.map(([title, status, date, inventors, pid, ms]) => ({
      line: `특허 "${title}" — 상태 ${status}(${date}), 발명자 ${inventors.join(', ')}, 근거 과제 ${pid}${msFig[ms] ? ', 관련 원고 ' + ms : ''}.`,
      then: (doc, line) => { const x = ent('patent', title, { status, date }, doc, line); for (const n of inventors) rel('authored_by', x, who(n), doc, line); rel('supported_by', x, proj(pid), doc, line); rel('managed_by', x, who(inventors[1] || inventors[0]), doc, line); if (msFig[ms]) rel('covers', x, id('manuscript', ms), doc, line); }
    })));
    // 7-3) 학위 과정
    table('대학원생 학위 과정 일정 · 2026-11-10', 'operations', D.DEGREES.map(([name, kind, date, status, pid, ms]) => ({
      line: `${name} ${kind}: ${date}, ${status}. 연구 과제 ${pid}${msFig[ms] ? ', 근거 원고 ' + ms : ''}.`,
      then: (doc, line) => { const x = ent('degree_milestone', `${name} ${kind}`, { kind, date, status }, doc, line); rel('belongs_to', x, who(name), doc, line); rel('covers', x, proj(pid), doc, line); if (msFig[ms]) rel('covers', x, id('manuscript', ms), doc, line); }
    })));

    // 8) 학회: 일정 · 초록 · 등록 · 출장 · 수상, 그리고 학회 발표
    table('학회 일정 · 2026–2027', 'conference', D.CONFERENCES.map(([n, start, end, place, kind, abstract_due, early_due, by]) => ({
      line: `${n} — ${start}~${end}, ${place}(${kind}). 초록 마감 ${abstract_due}, 사전등록 마감 ${early_due}. 연구실 담당 ${by}.`,
      then: (doc, line) => rel('managed_by', ent('conference', n, { start, end, place, kind, abstract_due, early_due }, doc, line), who(by), doc, line)
    })));
    const conf = Object.fromEntries(D.CONFERENCES.map(x => [x[0], x])), abName = {};
    table('학회 초록 목록', 'conference', D.ABSTRACTS.map(([cn, title, by, co, format, status, base], i) => {
      const no = 'AB-' + pad(i + 1, 2), name = `${no} · ${title}`, isMs = !!D.MS[base], ok = !isMs || msFig[base], accepted = ['채택', '발표 완료'].includes(status), done = status === '발표 완료', file = `${no}-${by}-${format === '구두' ? '발표' : '포스터'}.${format === '구두' ? 'pptx' : 'pdf'}`;
      abName[title] = name;
      return {
        line: `${no} ${cn}: ${title}. 발표자 ${by}, 공저자 ${co.join(', ')}. 형식 ${format}, 상태 ${status}. 근거 ${base}.${done ? ' 발표자료 ' + file + '.' : ''}`,
        then: (doc, line) => {
          const a = ent('abstract', name, { format, status, due: conf[cn][5] }, doc, line);
          rel('submitted_to', a, id('conference', cn), doc, line); for (const n of [by, ...co]) rel('authored_by', a, who(n), doc, line);
          if (isMs) { if (ok) rel('covers', a, id('manuscript', base), doc, line); } else rel('covers', a, proj(base), doc, line);
          if (!accepted) return;
          // 채택된 초록은 발표로 이어집니다. 아직 열리지 않은 학회의 발표는 '예정'이고 발표자료가 없습니다.
          const p = ent('presentation', `학회 ${format} 발표 · ${by} · ${title}`, { date: conf[cn][1], kind: '학회 ' + format + (done ? '' : '(예정)') }, doc, line);
          rel('presented_at', p, id('conference', cn), doc, line); rel('presented_by', p, who(by), doc, line); rel('covers', p, a, doc, line);
          if (isMs && ok) rel('covers', p, id('manuscript', base), doc, line);
          if (done) { const deck = ent('slide_deck', file, { format: file.split('.').pop() }, doc, line); rel('uses', p, deck, doc, line); rel('authored_by', deck, who(by), doc, line); }
        }
      };
    }));
    table('학회 등록 · 출장 현황 · 2026-11-10', 'conference', D.ATTENDANCE.map(([cn, by, reg, trip, pid]) => {
      const [, start, end, place, kind, , early] = conf[cn], away = kind === '국제' ? 2 : place === '서울' ? 0 : 1;
      const from = iso(t(start) - away * DAY), to = iso(t(end) + (kind === '국제' ? 1 : 0) * DAY);
      return {
        line: `${cn} ${by}: 등록 ${reg}(사전등록 마감 ${early}), 출장 ${trip}(${from}~${to}), 연구비 ${pid}.`,
        then: (doc, line) => {
          const g = ent('registration', `${cn} 등록 · ${by}`, { status: reg, due: early }, doc, line), tr = ent('trip', `${cn} 출장 · ${by}`, { start: from, end: to, status: trip }, doc, line);
          for (const x of [g, tr]) { rel('attends', x, id('conference', cn), doc, line); rel('attendee', x, who(by), doc, line); rel('charged_to', x, proj(pid), doc, line); }
        }
      };
    }));
    table('학회 수상 · 지원 내역', 'conference', D.AWARDS.map(([n, date, kind, by, cn, title]) => ({
      line: `${n} — ${date}, ${kind}, ${by}. ${cn}, 초록 ${title}.`,
      then: (doc, line) => { const a = ent('award', n, { date, kind }, doc, line); rel('awarded_to', a, who(by), doc, line); rel('awarded_for', a, id('abstract', abName[title]), doc, line); }
    })));

    // 9) 주간 랩미팅: 진행 보고 · 저널클럽 · 지난주 실행 공유 · 후속 조치. 실행의 두 번째 근거가 됩니다.
    let nAI = 0, turn = 0, jc = 0;
    for (let m = t('2025-10-20'), k = 0; m <= t('2026-11-30'); m += 7 * DAY, k++) {
      const day = iso(m), month = day.slice(0, 7), ahead = day > ANCHOR, tag = day.replaceAll('-', ''), rows = [];
      const here = D.LM_ORDER.filter(n => person[n].since <= month);
      const week = ahead ? [] : runs.filter(x => !x.planned && !x.story && x.memo && t(x.date) >= m - 7 * DAY && t(x.date) < m).sort(() => r() - 0.5).slice(0, 4);
      if (!ahead && !week.length) continue;
      const lm = `랩미팅 ${day}`;
      rows.push({ line: `${lm}, ${D.LM_PLACE}${ahead ? ' — 예정' : ''}.`, then: (doc, line) => ent('lab_meeting', lm, { date: day, place: D.LM_PLACE }, doc, line) });
      for (let i = 0; i < 2; i++) {
        const by = here[turn++ % here.length], ps = projectsOf(by, month); if (!ps.length) continue;
        const p = ps[(k + i) % ps.length], file = `LM-${tag}-${by}.pptx`, mine = week.filter(x => x.who === by).slice(0, 2);
        rows.push({
          line: `${ahead ? '진행 보고 예정' : '진행 보고'}: ${by} — ${p.id} 진행 상황.${ahead ? '' : ' 발표자료 ' + file + '.'}${mine.length ? ' 다룬 실행 ' + mine.map(x => x.name).join(', ') + '.' : ''}`,
          then: (doc, line) => {
            const pr = ent('presentation', `진행 보고 · ${by} ${day}`, { date: day, kind: ahead ? '진행 보고(예정)' : '진행 보고' }, doc, line);
            rel('presented_at', pr, id('lab_meeting', lm), doc, line); rel('presented_by', pr, who(by), doc, line); rel('covers', pr, proj(p.id), doc, line);
            for (const x of mine) rel('covers', pr, id('run', x.name), doc, line);
            if (!ahead) { const deck = ent('slide_deck', file, { format: 'pptx' }, doc, line); rel('uses', pr, deck, doc, line); rel('authored_by', deck, who(by), doc, line); }
          }
        });
      }
      if (k % 2 === 0) {
        const by = here[(k * 5 + 3) % here.length], paper = lit[jc++ % lit.length], file = `JC-${tag}-${by}.pptx`;
        rows.push({
          line: `${ahead ? '저널클럽 예정' : '저널클럽'}: ${by} — ${paper.name}.${ahead ? '' : ' 발표자료 ' + file + '.'}`,
          then: (doc, line) => {
            const pr = ent('presentation', `저널클럽 · ${by} ${day}`, { date: day, kind: ahead ? '저널클럽(예정)' : '저널클럽' }, doc, line);
            rel('presented_at', pr, id('lab_meeting', lm), doc, line); rel('presented_by', pr, who(by), doc, line); rel('covers', pr, id('literature', paper.name), doc, line);
            if (!ahead) { const deck = ent('slide_deck', file, { format: 'pptx' }, doc, line); rel('uses', pr, deck, doc, line); rel('authored_by', deck, who(by), doc, line); }
          }
        });
      }
      for (const x of week) rows.push({ line: `${x.name}(${x.p.id}, ${x.who}): ${x.memo}.`, then: (doc) => ent('run', x.name, {}, doc, `${x.name}(${x.p.id}, ${x.who})`) });
      for (const x of week.slice(0, r() < 0.75 ? (r() < 0.3 ? 2 : 1) : 0)) {
        const no = 'AI-' + pad(++nAI, 4), due = iso(m + 7 * DAY), status = due < ANCHOR && r() < 0.93 ? '완료' : '열림', text = pick(D.ACTION_TEXT).replace('{run}', x.name);
        rows.push({
          line: `후속 조치 ${no}: ${x.who} — ${text}. 기한 ${due}, 상태 ${status}.`,
          then: (doc, line) => { const a = ent('action_item', `${no} · ${text}`, { due, status }, doc, line); rel('part_of', a, id('lab_meeting', lm), doc, line); rel('managed_by', a, who(x.who), doc, line); rel('covers', a, id('run', x.name), doc, line); rel('covers', a, proj(x.p.id), doc, line); }
        });
      }
      table(`주간 랩미팅 · ${day}`, 'note', rows, ahead ? '2026-11-10' : day);
    }
    // 10) 초청 세미나와 강좌
    table('초청 세미나 일정 · 2025–2026', 'meeting', D.SEMINARS.map(([date, topic, speaker, by, pid]) => ({
      line: `${date} 세미나: ${topic} — 연사 ${speaker}, 초청 담당 ${by}, 장소 ${D.LM_PLACE}. 관련 과제 ${pid}.`,
      then: (doc, line) => rel('managed_by', ent('seminar', `세미나 ${date} · ${topic}`, { date, speaker, place: D.LM_PLACE }, doc, line), who(by), doc, line)
    })));
    for (const [n, term, level, owner, teachers, first, topics] of D.COURSES) {
      const step = n.includes('워크숍') ? 1 : 7, rows = [{ line: `${n} — ${term}, 대상 ${level}, 담당 ${owner}.`, then: (doc, line) => rel('managed_by', ent('course', n, { term, level }, doc, line), who(owner), doc, line) }];
      topics.forEach((topic, i) => {
        const week = i + 1, date = iso(t(first) + i * step * DAY), by = i ? teachers[i % teachers.length] : owner, status = date <= ANCHOR ? '완료' : '예정', file = `${n.replaceAll(' ', '')}-${pad(week, 2)}.pdf`;
        const fig = msFig[D.FIG_IN_CLASS[n]?.[week]]?.[0], paper = lit[(i * 7 + n.length) % lit.length], unit = step === 1 ? '일차' : '주차';
        rows.push({
          line: `${n} ${week}${unit} (${date}): ${topic}. 강의 ${by}, 상태 ${status}.${status === '완료' ? ' 강의자료 ' + file + '.' : ''}${fig ? ' 연구실 그림 ' + fig.name + ' 인용.' : ''} 읽을거리 ${paper.name}.`,
          then: (doc, line) => {
            const l = ent('lecture', `${n} ${week}${unit} · ${topic}`, { date, week: week + unit, status }, doc, line);
            rel('part_of', l, id('course', n), doc, line); rel('presented_by', l, who(by), doc, line); rel('cites', l, id('literature', paper.name), doc, line);
            if (fig) rel('cites', l, id('figure', fig.name), doc, line);
            if (status === '완료') rel('uses', l, ent('slide_deck', file, { format: 'pdf' }, doc, line), doc, line);
          }
        });
      });
      table(`강의 계획 · ${n}`, 'course', rows, first);
    }
  }

  return { assets, records, publics };
}
