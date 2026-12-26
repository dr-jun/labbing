import type { BotsView } from './bots/types';
export type Source = { docId: string; quote: string; start: number; end: number; extractionId?: string };
export type Entity = { id: string; type: string; name: string; attrs: Record<string, string>; flags?: Record<string, string>; conflicts?: { attr: string; value: string; docId: string; quote: string }[]; status: 'proposed' | 'confirmed' | 'rejected'; sources: Source[]; createdBy: string; extractionId?: string; history: unknown[] };
export type Relation = { id: string; type: string; from: string; to: string; status: 'proposed' | 'confirmed' | 'rejected'; sources: Source[]; createdBy: string; extractionId?: string };
export type Doc = { id: string; title: string; kind: string; text: string; synthetic: boolean; version: number; createdAt: string; structured: boolean };
export type Extraction = { doubt?: Record<string, number>; judged?: number; injection?: boolean; id: string; docId: string; at: string; by: string; model: string; dropped: number; created: { entities: number; relations: number }; matched: { entities: number; relations: number } };
export type Action = { id: string; issueId: string; kind: string; label: string; target: string; reason: string; status: 'pending' | 'approved' | 'executed' | 'rejected'; requestedBy: string; requestedAt: string; who?: string; decidedBy?: string; decidedAt?: string; executedAt?: string; receipt?: { externalCalls: number } };
export type Issue = { id: string; kind: string; severity: 'high' | 'medium'; title: string; detail: string; nodes: string[]; action: { kind: string; label: string; target: string } | null; handled: string; area?: string };
export type Onto = { documents: Doc[]; entities: Entity[]; relations: Relation[]; extractions: Extraction[]; actions: Action[] };
export type Member = { id: string; name: string; role: string };
export type Audit = { id: string; at: string; actorId: string; target: string | null; action: string; detail: string };
// 0.14.0 누가 무엇을 보는가. Level: 영역마다 바꿀 수 있음 · 볼 수 있음 · 안 보임
export type Level = 'edit' | 'view' | 'none';
export type Persona = { id: string; name: string; class: string; role: string; avatar: string; featured: boolean; exceptions: number; hidden: number; edits: number };
// 책임자에게만 오는 권한 표: 직군의 지금 값과 기본값, 사람마다의 권한과 예외, 다듬는 중인 영역
export type PermView = { roles: Record<string, Record<string, Level>>; defaults: Record<string, Record<string, Level>>; people: Record<string, { class: string; access: Record<string, Level>; exceptions: { area: string; level: Level; base: Level }[] }>; drafts: string[] };
// needPersona가 참이면 아직 누구로 볼지 고르지 않은 것이고, 그때는 personas만 옵니다(연구실의 내용은 오지 않습니다).
// 0.15.0 연구실 배치. 방의 칸 자리 · 크기 · 종류, 장비와 사람의 방 안 자리, 가구입니다(shared/lab-layout.mjs).
export type LabRoom = { x: number; y: number; w: number; h: number; kind: string };
export type LabSpot = { room: string; x: number; y: number; who?: number };
export type LabItem = { id: string; room: string; kind: string; x: number; y: number; turn?: number; bind?: string };
// 0.17.0: 도면으로 배치하면 도면에서 읽은 복도(halls)도 함께 둡니다(없으면 처음 배치의 HALLS).
export type LabLayout = { rooms: Record<string, LabRoom>; spots: Record<string, LabSpot>; items: LabItem[]; undo: number; last: string; halls?: { name: string; x: number; y: number; w: number; h: number }[] };
export type PhaseHistory = { at: string; by: string; from: string; to: string };
export type Phase = { id: string; projectId: string; projectName?: string; projectCode?: string; title: string; start: string; end: string; ownerId: string; ownerName?: string; ownerAvatar?: string; status: '예정' | '진행 중' | '완료'; note?: string; createdAt?: string; createdBy?: string; updatedAt?: string; history?: PhaseHistory[] };
export type Workspace = { presence: Where[]; notebook: NoteNews; phases?: Phase[]; rev: number; ontoTag?: string; needPersona?: boolean; blank?: boolean; topic?: string; setup?: Setup; bots?: BotsView; layout?: LabLayout; entry?: Record<string, { need: string; ok: boolean; until?: string; expired?: string }>; personas: Persona[]; persona: { id: string; name: string; class: string; role: string }; lead: boolean; access: Record<string, Level>; drafts: string[]; perm?: PermView; id: string; name: string; demo: boolean; today: string; members: Member[]; myRole: 'owner' | 'editor' | 'viewer'; actorId: string; onto: Onto; audit: Audit[]; issues: Issue[]; stats: { entities: number; relations: number; proposed: number; byType: Record<string, number> }; writers: number; chat: ChatMsg[]; rooms: Record<string, ChatMsg[]>; onboarding: Step[]; configs: { version: number; checks: string[]; modules: string[]; approvedBy: string; at: string }[]; training: Record<string, { level: string; by: string; at: string }>; corrections: number; captures: Capture[]; imports: ImportView[]; relays?: Relay[]; analyses?: AnalysisRun[]; analysis?: boolean; story: { figure: string; runA: string; runB: string; pending: { run: string } } | null };
export type DiffCheck = { label: string; state: 'same' | 'diff' | 'only' | 'check'; value: string; refIds: string[] };
export type Answer = { question: string; tool: string; target: string | null; router: string; title: string; lines: string[]; nodeIds: string[]; edges: Relation[]; issues?: Issue[]; checks?: DiffCheck[]; caveats?: string[]; pair?: [string, string] };
export type User = { id: string; name: string; email: string };
export type Check = { level: 'ok' | 'warn' | 'block'; text: string; nodes: string[] };
type Ref = { id: string; name: string } | null;
export type Plan = { runName: string; date: string; project: { id: string; name: string }; person: Ref; protocolVersion: Ref; lot: Ref; lots?: { id: string; name: string }[]; title?: string; equipment: Ref; compareWith: Ref; checks: Check[]; ready: boolean };
// 고침 11 근무 현황(shared/whereabouts.mjs): 각자 알린 것 · 오늘의 예약 · 진행 중인 실행에서 셉니다. 위치를 추적하지 않습니다.
export type Where = { id: string; name: string; class: string; state: 'in' | 'home' | 'out' | 'off' | 'left' | 'none'; at: string; room: { id: string; name: string } | null; doing: string; from: 'said' | 'booking' | 'run' | ''; using: string; desk: boolean; self?: boolean; example?: boolean; next?: string };
// 고침 11 실험노트(server/notebook.mjs)
export type NoteStatus = 'draft' | 'submitted' | 'witnessed' | 'locked';
export type NoteRow = { id: string; run: string; title: string; date: string; author: string; authorName: string; project: string; projectName: string; status: NoteStatus; score: number; bot: boolean; gaps: string[]; gap: boolean; todo: boolean; signedAt: string };
export type NoteRef = { id: string; name: string; type: string };
export type NoteJudge = { engine: 'judge' | 'rule'; score: number; passed: boolean; at?: string; ms?: number; dimensions: { key: string; score: number; level: number; confidence: number | null }[] };
export type NoteEntry = NoteRow & { runName: string; calc: boolean; purpose: string; procedure: string; observations: string; results: string; conclusion: string; deviations: string; missing: string[]; deviationFlag: string; witness: string; witnessName: string; witnessedAt: string; comment: string; ai: NoteJudge | null; rule: NoteJudge; mine: boolean; canWitness: boolean;
  refs: Record<'samples' | 'lots' | 'equipment' | 'inputs' | 'env' | 'datasets', NoteRef[]>; protocols: { id: string; name: string; ko: string; version: string; latest: string; versions: { id: string; version: string; date: string; change: string }[] }[]; kin: { id: string; title: string; date: string; status: NoteStatus; authorName: string }[]; kinTotal: number };
export type NoteList = { entries: NoteRow[]; hidden: number; plans: { id: string; title: string; date: string }[] };
export type NoteNews = { todo: number; rev: string; news: { key: string; id: string; kind: 'submitted' | 'witnessed'; title: string; by: string; byName: string; at: string; text: string }[] };
export type Card =
  // 고침 11: 근무 현황 · 시약 사용 보고서 · 유효기간 임박 · 실험노트
  | { kind: 'presence'; id?: string; room?: string } | { kind: 'usage'; months: number; project?: string } | { kind: 'expiring' } | { kind: 'note'; id: string } | { kind: 'notes'; rows: { id: string; title: string; authorName: string; date: string; status: NoteStatus }[] }
  | { kind: 'onboarding' } | { kind: 'setup'; key: string } | { kind: 'issues'; about?: string } | { kind: 'profile'; id: string } | { kind: 'approvals'; ids?: string[] } | { kind: 'docs' }
  | { kind: 'review'; extractionId?: string } | { kind: 'answer'; answer: Answer } | { kind: 'plan'; plan: Plan }
  // 장비가 있는 방 · 교정 기한(점검 Bot, server/chat.mjs locate · calib)
  | { kind: 'locate'; id: string; room: string; due: string | null; late: boolean } | { kind: 'calib'; id: string; due: string; late: boolean; runs: { id: string; name: string; date: string; ok: boolean }[] }
  | { kind: 'run_status'; runId: string; status: string } | { kind: 'invite'; email: string }
  | { kind: 'unknown'; items: { name: string; state: string }[] } | { kind: 'reviewlist' }
  | { kind: 'deadlines'; items: AgendaItem[] }
  | { kind: 'deploy'; plan: DeployPlan } | { kind: 'learn'; tutorial: Tutorial } | { kind: 'report'; report: Report }
  // 0.13.0: 그냥 던지기와 표 가져오기의 카드입니다.
  | { kind: 'capture'; id: string } | { kind: 'list'; items: { id: string; title: string; sub: string }[] } | { kind: 'order'; lotId: string }
  | { kind: 'choose'; say: string; fact?: { kind: string; quantity?: number }; options: { id: string; name: string; sub: string; ask?: string }[] } | { kind: 'stock'; lots: string[] } | { kind: 'import'; id: string; step?: 'offer' }
  // 0.17.0: 메신저에 던진 도면 · 방 사진(그림은 브라우저에만 있고 ref로 찾습니다).
  | { kind: 'floorplan'; ref: string; name: string; look: 'plan' | 'photo' | 'pdf' }
  // 0.19.0: 사람에게 전한 말(진행 상태) · 전하기 전의 확인
  | { kind: 'relay'; id: string } | { kind: 'tell'; to: { id: string; name: string }; text: string; about?: string[] }
  // 0.22.0 격리 분석: 실행 카드(Bot이 제안한 코드, 사람이 눌러야 실행)와 실행 결과
  | { kind: 'analysis'; ref: string; dataset: string; record: string; recordName: string; title: string; purpose: string; code: string; pipeline?: string; resultRecord?: string | null; resultName?: string; figure?: string }
  | { kind: 'analysis_run'; id: string }
  // 0.24.0 논문 · 실험 기록 조건 비교(server/compare.mjs)
  | { kind: 'compare'; compare: Compare };
// 0.24.0 논문 · 실험 기록 조건 비교입니다. quote는 논문 원문에 글자 그대로 있는 문장이고, refs는 우리 쪽 값의 근거 객체입니다.
export type CompareRow = { item: string; category: string; status: 'differs' | 'lab_missing' | 'same' | 'paper_missing'; paper: string; quote: string; lab: string; facts: string[]; refs: { id: string; name: string }[]; note: string };
export type Compare = { paper: { title: string; journal: string; year: string; authors: string; pmcid: string; pmid: string; doi: string; url: string; section: string; chars: number; from: 'europepmc' | 'pmc' | 'file'; via: string; picked: string }; protocols: { id: string; name: string; version: string; versionId: string }[]; rows: CompareRow[]; dropped: number; model: string; facts: number; markdown: string };
// 0.22.0 격리 분석 실행 기록(server/analysis.mjs). fingerprint는 코드 · 데이터 · 조건 · 씨앗 · 환경 · 결과의 SHA-256 앞 16자리입니다.
export type AnalysisTable = { title: string; columns: string[]; rows: (string | number)[][] };
export type AnalysisResult = { title: string; summary: string; tables: AnalysisTable[]; chart?: { kind: 'bar'; title: string; unit: string; labels: string[]; values: number[]; errors: number[]; error: string }; stats?: Record<string, string | number>; extra?: string };
export type AnalysisVerify = { at: string; by: string; ok: boolean; result: string; reproduced: boolean; ms: number; revision: string; env: string; error?: string };
export type AnalysisRun = { id: string; at: string; by: string; person: string; ref: string; dataset: string; record: string; title: string; purpose: string; pipeline: string | null; resultRecord: string | null; code: string; ok: boolean; result?: AnalysisResult; error?: string; blocked?: boolean;
  fingerprint: { code: string; data: string; params: string; seed: number; env: string; result: string; revision: string; environment: Record<string, string> }; isolation: string[]; ms: number; reference?: { result: string; code: string; data: string } | null; matchesReference?: boolean; verifies: AnalysisVerify[]; saved?: string };
// 0.19.0 사람에게 전한 말(server/relay.mjs). mine: 내가 보낸 말
export type Relay = { id: string; at: string; from: { id: string; name: string }; to: { id: string; name: string }; text: string; about: { id: string; name: string; type: string }[]; reply: string; state: 'sent' | 'seen' | 'answered' | 'task' | 'done' | 'canceled'; answer?: string; seenAt?: string; task?: string; due?: string; mine: boolean; log?: { at: string; who: string; kind: 'sent' | 'seen' | 'answered' | 'task' | 'done' | 'canceled'; text?: string }[] };
// 말로 반영한 기록 하나입니다(되돌리기용). from → to가 바뀐 값입니다.
export type Capture = { id: string; at: string; by: string; kind: 'stock' | 'equipment'; target: string; name: string; say: string; from: string; to: string; unit: string; undone?: string };
// 표 가져오기 요약입니다. state: 제안(열 대응 확인 전) → 넣음 → 되돌림
export type ImportView = { id: string; title: string; state: 'proposed' | 'applied' | 'undone'; kind: string | null; kindLabel: string; unit: string; headers: string[]; mapping: Record<string, number>; total: number; sample: string[][]; counts: { added: number; updated: number; same: number; skipped: number; check: number }; groups: { group: string; label: string; apply: string; n: number; open: number; decided: string; rows: string[] }[] };
// 답한 Bot입니다. agent: 역할 Bot(id), bot: 대상 Bot(bot은 종류, id는 대상 객체나 묶음), record: 0.12.0까지의 '기록' 화자.
export type AgendaItem = { kind: 'deadline' | 'event'; id: string; type: string; title: string; sub: string; date: string; end: string | null; left: number };
export type DeployPlan = { profile: { people: string[]; projects: string[]; equipment: string[]; protocols: { id: string; name: string; versions: number; runs: number }[]; documents: number; objects: number; relations: number }; checks: { key: string; label: string; on: boolean; reason: string }[]; modules: string[]; replay: { date: string | null; kind: string; text: string; prevented: string; nodes: string[] }[] };
export type Tutorial = { protocol: { id: string; name: string }; latest: { id: string; name: string } | null; runs: string[]; totalRuns?: number; steps: { key: string; title: string; lines: string[]; nodes: string[] }[]; others: { id: string; name: string }[] };
export type Report = { kind: string; title: string; markdown: string; gaps: string[] };
export type ChatMsg = { id: string; at: string; role: 'user' | 'agent'; text: string; intent?: string; router?: string; card?: Card; suggestions?: string[]; attachment?: { title: string; chars: number; kind?: string }; about?: { id: string; name: string; type: string }; speaker?: Speaker; refs?: { id: string; name: string; type: string }[]; looked?: string[]; routine?: string; to?: string; from?: string; handoffs?: { room: string; name: string; kind?: string }[]; notice?: string };
export type Speaker = { kind: 'agent' | 'record' | 'bot' | 'custom'; id: string; name?: string; type?: string; bot?: string; target?: string };
// 0.18.0 빈 연구실의 온보딩 진행(서버가 확인된 기록에서 셉니다)
export type Setup = { steps: { key: string; have: number; target: number; done: boolean; missing: string[] }[]; done: number; total: number; next: string | null };
export type Step = { key: string; label: string; say: string; done: boolean };
