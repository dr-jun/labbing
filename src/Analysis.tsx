// 0.22.0 격리 분석 카드(server/analysis.mjs).
// - 실행 카드: Bot이 쓴(또는 등록된) 분석 코드와 목적을 보여 주고, 사람이 [실행]을 눌러야 격리된 실행 환경에서 돕니다.
// - 결과 카드: 분석 코드가 만든 요약 · 막대 그래프 · 표 · 통계를 그대로 보여 주고(해석하지 않음), 재현 상태와 지문(코드 · 데이터 · 조건 · 환경 · 결과)을 남깁니다.
import { useEffect, useRef, useState } from 'react';
import type { AnalysisRun, Card, Workspace } from './types';
import { BusyButton } from './BusyButton';
import './analysis.css';

export type AnalysisOp = (op: 'run' | 'verify', body: Record<string, unknown>) => Promise<boolean>;
type Ctx = { w: Workspace; act: (type: string, payload: Record<string, unknown>, done?: string) => Promise<string | null>; open: (id: string) => void; analysis?: AnalysisOp };

const Icon = () => <span className="an-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="3.5" width="17" height="17" rx="3" /><path d="M7.5 16v-3M12 16V8M16.5 16v-5" /></svg></span>;
const secs = (ms: number) => (Math.round(ms / 100) / 10) + '초';
// 아주 작은 수(p값 등)는 지수로 보입니다: 0.00001452 → 1.45e-5
const show = (x: string | number) => typeof x === 'number' && x !== 0 && Math.abs(x) < 1e-3 ? x.toExponential(2) : String(x);
const nameOf = (w: Workspace, id: string | null | undefined) => (id && w.onto.entities.find(e => e.id === id)?.name) || '';
const can = (w: Workspace) => !!w.analysis && w.myRole !== 'viewer' && w.access.data !== 'none';

export function AnalysisCard({ ctx, card }: { ctx: Ctx; card: Extract<Card, { kind: 'analysis' }> }) {
  const { w } = ctx, ran = w.analyses?.find(a => a.ref === card.ref), [busy, setBusy] = useState(false), [sec, setSec] = useState(0);
  useEffect(() => {
    if (!busy) { setSec(0); return; }
    const t0 = Date.now(), id = window.setInterval(() => setSec(Math.floor((Date.now() - t0) / 1000)), 500);
    return () => window.clearInterval(id);
  }, [busy]);
  const go = async () => { if (!ctx.analysis || busy) return; setBusy(true); await ctx.analysis('run', { ref: card.ref }); setBusy(false); };
  const lines = card.code.split('\n').length;
  return (
    <div className="card c an-card">
      <div className="an-head"><Icon /><div className="an-head-main"><b>{card.title}</b><small>{card.pipeline ? '등록된 분석 코드 ' + card.pipeline : 'Bot이 쓴 분석 코드'} · <button type="button" className="an-rec" onClick={() => ctx.open(card.record)}>{card.recordName}</button>{card.figure ? ' · ' + card.figure : ''}</small></div></div>
      {card.purpose && <p className="an-purpose">{card.purpose}</p>}
      <details className="an-code"><summary>코드 보기 · {lines}줄</summary><pre>{card.code}</pre></details>
      <p className="an-note">격리된 실행 환경에서 돌아요. 네트워크와 다른 프로그램 실행은 막혀 있고, 원자료는 나오지 않고 집계만 돌아와요.</p>
      {busy && !ran && (
        <div className="an-wait" role="status" aria-live="polite">
          <div className="an-wait-top"><span className="state an-busy">격리 환경에서 계산 중… {sec}초</span></div>
          <div className="an-progress" aria-hidden="true"><i /></div>
          <small>보통 10~30초, 처음 켤 때는 1분 안팎 걸려요. 끝나면 바로 아래에 결과가 떠요.</small>
        </div>
      )}
      <div className="an-foot">
        {ran ? <span className="state done">실행했어요 · 결과는 아래에</span>
          : busy ? null
          : can(w) ? <button type="button" className="primary sm" onClick={go}>실행</button>
          : <span className="state muted">{!w.analysis ? '분석 실행 환경이 연결되지 않았어요' : '실행 권한이 없어요'}</span>}
      </div>
    </div>
  );
}

// 재현 상태: 등록된 코드는 기준 지문과, 새 코드는 다시 실행한 결과와 비교합니다.
function reproOf(r: AnalysisRun): { cls: string; text: string; sub: string } {
  if (!r.ok) return { cls: 'bad', text: r.blocked ? '출구 검사에서 막혔어요' : '실행하지 못했어요', sub: '원자료는 바깥으로 나가지 않았어요' };
  const v = r.verifies[0];
  const ref = r.pipeline ? (r.matchesReference ? '등록할 때의 기준 결과와 같음' : r.reference ? '등록할 때의 기준 결과와 다름' : '기준 결과가 등록되지 않음') : '';
  if (v) {
    if (!v.ok) return { cls: 'warn', text: '다시 실행하지 못했어요', sub: v.error || ref };
    return v.reproduced
      ? { cls: 'good', text: '재현됨', sub: '다시 실행해 같은 결과(' + v.result.slice(0, 8) + ')' + (ref ? ' · ' + ref : '') }
      : { cls: 'bad', text: '다시 실행했더니 결과가 달라요', sub: '처음 ' + r.fingerprint.result.slice(0, 8) + ' · 이번 ' + v.result.slice(0, 8) };
  }
  if (r.pipeline) return r.matchesReference ? { cls: 'good', text: '재현됨', sub: ref } : { cls: r.reference ? 'bad' : 'muted', text: r.reference ? '기준 결과와 달라요' : '비교할 기준이 없어요', sub: ref };
  return { cls: 'muted', text: '아직 다시 실행하지 않았어요', sub: '같은 결과가 다시 나오는지 확인해 보세요' };
}

export function AnalysisRunCard({ ctx, id }: { ctx: Ctx; id: string }) {
  const { w } = ctx, r = w.analyses?.find(a => a.id === id), [busy, setBusy] = useState(false);
  const footRef = useRef<HTMLDivElement>(null), scrolled = useRef(false);
  const saveOk = !!r && r.ok && !r.saved && w.myRole !== 'viewer' && w.access.data === 'edit';
  // 방금 끝난 분석 결과의 [재현 기록 남기기] 단추가 화면 아래에 가려지지 않게 한 번 부드럽게 보여 줍니다.
  useEffect(() => {
    if (!saveOk || scrolled.current || !r) return;
    if (Date.now() - Date.parse(r.at) > 15000) return;
    scrolled.current = true;
    const t = window.setTimeout(() => footRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 180);
    return () => window.clearTimeout(t);
  }, [saveOk, r?.at]);
  if (!r) return <div className="card c settled">오래된 실행이라 더 보여 드릴 수 없어요</div>;
  const verify = async () => { if (!ctx.analysis) return; setBusy(true); await ctx.analysis('verify', { id }); setBusy(false); };
  const fp = r.fingerprint, env = fp.environment || {}, rp = reproOf(r), res = r.result;
  const envLine = ['Python ' + (env.python || '?'), ...['numpy', 'pandas', 'scipy', 'statsmodels'].filter(k => env[k]).map(k => k + ' ' + env[k]), env.os || ''].filter(Boolean).join(' · ');
  return (
    <div className="card c an-run">
      <div className="an-head"><Icon /><div className="an-head-main"><b>{res?.title || r.title}</b><small><button type="button" className="an-rec" onClick={() => ctx.open(r.record)}>{nameOf(w, r.record) || r.dataset}</button> · {r.pipeline ? '등록된 코드 ' + r.pipeline : 'Bot이 쓴 코드'} · {secs(r.ms)}</small></div></div>
      {!r.ok ? <p className="an-err">{r.error}</p> : res && <>
        {res.summary && <p className="an-sum">{res.summary}</p>}
        {res.chart && res.chart.values.length > 0 && <Bars chart={res.chart} />}
        {res.tables.map((t, i) => <div key={i} className="an-tbl"><small>{t.title}</small><div className="an-tbl-in"><table><thead><tr>{t.columns.map((c, j) => <th key={j}>{c}</th>)}</tr></thead><tbody>{t.rows.map((row, j) => <tr key={j}>{row.map((x, k) => <td key={k} className={typeof x === 'number' ? 'num' : ''}>{show(x)}</td>)}</tr>)}</tbody></table></div></div>)}
        {res.stats && <div className="an-stats">{Object.entries(res.stats).map(([k, v]) => <span key={k}><small>{k}</small>{show(v)}</span>)}</div>}
        {res.extra && <pre className="an-extra">{res.extra}</pre>}
      </>}
      <div className={'an-repro ' + rp.cls}><b>{rp.text}</b><small>{rp.sub}</small>{saveOk && <span className="an-next">아래 [{r.resultRecord ? '재현 기록 남기기' : '결과 기록에 남기기'}]를 누르면 기록에 붙어요.</span>}</div>
      <details className="an-fp">
        <summary>실행 기록 · 확인 번호</summary>
        <dl>
          <dt>코드</dt><dd><code>{fp.code}</code></dd>
          <dt>데이터</dt><dd><code>{fp.data}</code></dd>
          <dt>조건 · 씨앗</dt><dd><code>{fp.params}</code> · {fp.seed}</dd>
          <dt>결과</dt><dd><code>{fp.result || '—'}</code></dd>
          <dt>환경</dt><dd>{envLine} · <code>{fp.env}</code></dd>
          <dt>실행본</dt><dd>{fp.revision || 'local'} · {r.at.slice(0, 16).replace('T', ' ')}</dd>
        </dl>
        {r.isolation.length > 0 && <><p className="an-cap">걸린 격리</p><ul>{r.isolation.map(x => <li key={x}>{x}</li>)}</ul></>}
        {r.verifies.length > 0 && <><p className="an-cap">다시 실행</p><ul>{r.verifies.map(v => <li key={v.at}>{v.at.slice(5, 16).replace('T', ' ')} · {v.ok ? (v.reproduced ? '같음' : '다름') : '실패'} · <code>{v.result || '—'}</code> · {secs(v.ms)}</li>)}</ul></>}
        <details className="an-code"><summary>코드 보기</summary><pre>{r.code}</pre></details>
      </details>
      <div className="an-foot" ref={footRef}>
        {r.ok && (busy ? <span className="state an-busy">다시 실행 중…</span> : can(w) && <button type="button" className="ghost sm" onClick={verify}>다시 실행해 재현 확인</button>)}
        {r.saved ? <button type="button" className="link" onClick={() => ctx.open(r.saved!)}>{nameOf(w, r.saved) || '기록'} 보기</button>
          : saveOk && <BusyButton className="primary sm" run={() => ctx.act('analysis.save', { id: r.id })}>{r.resultRecord ? '재현 기록 남기기' : '결과 기록에 남기기'}</BusyButton>}
      </div>
    </div>
  );
}

// 막대 그래프(평균 ± 오차). 값과 오차는 분석 코드가 낸 그대로입니다.
function Bars({ chart }: { chart: NonNullable<NonNullable<AnalysisRun['result']>['chart']> }) {
  const n = chart.values.length, W = 320, H = 170, top = 18, bottom = 34, left = 8, gap = 14;
  const hi = Math.max(...chart.values.map((v, i) => v + (chart.errors[i] || 0)), 0) || 1;
  const bw = Math.min(56, (W - left * 2 - gap * (n - 1)) / n), span = bw * n + gap * (n - 1), x0 = (W - span) / 2;
  const y = (v: number) => top + (H - top - bottom) * (1 - Math.max(0, v) / hi);
  const fmt = (v: number) => Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 10) / 10);
  return (
    <figure className="an-chart">
      <figcaption>{chart.title}{chart.unit ? ' (' + chart.unit + ')' : ''}{chart.error ? ' · 오차 막대 ' + chart.error : ''}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={chart.title}>
        <line x1={left} x2={W - left} y1={H - bottom} y2={H - bottom} className="an-axis" />
        {chart.values.map((v, i) => {
          const x = x0 + i * (bw + gap), e = chart.errors[i] || 0, cx = x + bw / 2;
          return (
            <g key={i}>
              <rect x={x} y={y(v)} width={bw} height={Math.max(0, H - bottom - y(v))} rx={3} className="an-bar" />
              {e > 0 && <><line x1={cx} x2={cx} y1={y(v + e)} y2={y(Math.max(0, v - e))} className="an-err-l" /><line x1={cx - 6} x2={cx + 6} y1={y(v + e)} y2={y(v + e)} className="an-err-l" /></>}
              <text x={cx} y={y(v + e) - 5} textAnchor="middle" className="an-val">{fmt(v)}</text>
              <text x={cx} y={H - bottom + 14} textAnchor="middle" className="an-lab">{chart.labels[i]?.length > 16 ? chart.labels[i].slice(0, 15) + '…' : chart.labels[i]}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
