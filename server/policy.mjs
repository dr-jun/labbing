// 작업 권한 분류표입니다. KLIC Calendar의 도구 노출 정책(모든 명령을 조회 · 변경 · 제외로 분류하고, 빠지면 빌드가 실패)을
// 참고해 Labbing의 모든 온톨로지 작업을 분류합니다. 여기 없는 작업은 서버가 거부하고, 시험이 실패합니다.
// - human: 사람이 카드의 버튼으로 직접 확인해야 실행됩니다. 에이전트가 스스로 실행하지 않습니다.
// - peer: 편집자가 둘 이상인 연구실에서는 요청한 사람이 아닌 다른 담당자가 확인합니다.
// - owner: 연구실 관리자만 할 수 있습니다.
// - said: 사람이 말로 알린 사실(재고 · 장비 상태)입니다. 되돌릴 수 있고 돈이 들지 않는 것만 여기에 두고, 바로 반영한 뒤 되돌리기를 줍니다(0.13.0).
// undo는 되돌리는 방법입니다. 삭제처럼 되돌릴 수 없는 작업은 두지 않습니다(원본은 지우지 않고 상태와 이력으로 남깁니다).
export const ACTION_POLICY = {
  'doc.add': { gate: 'human', undo: '자료는 지우지 않고 버전으로 남김' },
  'review.entity': { gate: 'human', undo: '거절 기록(학습 순환)과 이력으로 추적' },
  'review.relation': { gate: 'human', undo: '이력으로 추적' },
  'review.extraction': { gate: 'human', undo: '이력으로 추적' },
  'entity.update': { gate: 'human', undo: '이전 값을 이력에 보관' },
  'entity.review': { gate: 'human', undo: '이전 표시를 이력에 보관' },
  'action.propose': { gate: 'human', undo: '거절로 닫음' },
  'action.reject': { gate: 'human', undo: '다시 요청' },
  'action.approve': { gate: 'peer', undo: '실행 전이면 다시 요청' },
  'action.execute': { gate: 'peer', undo: '내부 표시만 남김 · 외부 호출 없음' },
  'run.plan': { gate: 'human', undo: '계획 문서와 실행 객체를 이력으로 추적' },
  'run.status': { gate: 'human', undo: '이전 상태를 이력에 보관(앞으로만 진행)' },
  'run.qc': { gate: 'human', undo: '이전 값을 이력에 보관' },
  'run.science': { gate: 'human', undo: '이전 값을 이력에 보관' },
  'config.approve': { gate: 'owner', undo: '이전 구성 버전 보관' },
  'training.set': { gate: 'peer', undo: '이전 단계를 기록으로 보관' },
  'capture.apply': { gate: 'said', undo: '이전 값을 이력에 보관 · 되돌리기 버튼' },
  'capture.undo': { gate: 'human', undo: '다시 말하면 다시 반영' },
  'purchase.request': { gate: 'human', undo: '거절로 닫음 · 주문은 승인 뒤에도 대신 넣지 않음' },
  'import.apply': { gate: 'human', undo: '가져오기 되돌리기(새 객체는 거절 상태로, 바꾼 값은 이전 값으로)' },
  'import.resolve': { gate: 'human', undo: '가져오기 되돌리기' },
  'import.undo': { gate: 'human', undo: '같은 표를 다시 넣음' },
  // 0.14.0 누가 무엇을 보는가: 책임자만 바꿉니다. 영역의 일은 그 영역을 바꿀 수 있는 사람만 합니다(server/scope.mjs의 guard).
  'perm.role': { gate: 'owner', undo: '칸을 다시 눌러 되돌림 · 변경 이력' },
  'perm.person': { gate: 'owner', undo: '직군 값으로 되돌리기 · 변경 이력' },
  'perm.draft': { gate: 'owner', undo: '다듬는 중을 끔' },
  // 0.15.0 연구실 배치: 장비 · 시설 영역을 바꿀 수 있는 사람이 편집 화면에서 직접 합니다. 모두 '되돌리기'로 직전 모습으로 돌아갑니다.
  'lab.addroom': { gate: 'human', undo: '되돌리기 · 방 객체는 거절 상태로 남김' },
  'lab.editroom': { gate: 'human', undo: '되돌리기 · 이전 이름 · 층 · 자리 · 크기로' },
  'lab.droproom': { gate: 'human', undo: '되돌리기 · 방 객체는 지우지 않고 거절 상태로 둠' },
  'lab.place': { gate: 'human', undo: '되돌리기 · 장비의 이전 위치를 이력에 보관' },
  'lab.addequip': { gate: 'human', undo: '되돌리기 · 장비 객체는 거절 상태로 남김' },
  'lab.additem': { gate: 'human', undo: '되돌리기' },
  'lab.dropitem': { gate: 'human', undo: '되돌리기' },
  'lab.undo': { gate: 'human', undo: '같은 편집을 다시 함' },
  // 0.19.0 사람에게 말 전하기: 연구실 안에서만 전하고 바깥으로는 보내지 않습니다. 말로 부탁하면 바로 전하고 거둬들이기를 줍니다.
  'relay.send': { gate: 'human', undo: '상대가 보기 전이면 거둬들이기' },
  'relay.cancel': { gate: 'human', undo: '다시 전함' },
  'relay.ack': { gate: 'human', undo: '확인한 때를 기록으로 보관' },
  'relay.answer': { gate: 'human', undo: '다시 답함' },
  'relay.task': { gate: 'human', undo: '후속 조치의 상태를 바꿈 · 전한 말 그대로 보관' },
  'relay.done': { gate: 'human', undo: '후속 조치의 앞 상태를 이력으로 보관' },
  // 고침 11 실험노트(server/notebook.mjs)와 근무 상태(server/daily.mjs). 노트는 작성자가 쓰고 제출하고, 확인은 다른 사람이 합니다.
  'notebook.draft': { gate: 'human', undo: '초안은 제출하지 않으면 기록이 되지 않음' },
  'notebook.save': { gate: 'human', undo: '제출 전까지 다시 고침' },
  'notebook.submit': { gate: 'human', undo: '제출한 글은 자료로 보관 · 정정은 새 기록으로' },
  'notebook.witness': { gate: 'human', undo: '잠긴 기록은 고치지 않음 · 정정은 새 기록으로' },
  'presence.set': { gate: 'human', undo: '다른 상태로 다시 고름' },
  // 0.17.0 도면 → 배치 초안: 사람이 확인 카드에서 '이대로 적용'을 눌러야 바뀝니다. 되돌리기 한 번에 이전 배치와 온톨로지로.
  'lab.floorplan': { gate: 'human', undo: '되돌리기 한 번 · 새로 들인 방 · 장비는 거절 상태로, 옮긴 위치 · 보관은 이전 값으로' },
  // 0.22.0 격리 분석: Bot은 코드를 카드로 제안만 하고, 사람이 [실행]을 눌러야 격리된 실행 환경에서 돕니다(server/analysis.mjs).
  // 실행과 재현 확인은 온톨로지를 바꾸지 않고 실행 기록만 남깁니다. 결과를 기록으로 남기는 것은 데이터 영역을 바꿀 수 있는 사람만 합니다.
  'analysis.run': { gate: 'human', undo: '관계도는 바꾸지 않음 · 실행 기록과 변경 이력만 남김' },
  'analysis.verify': { gate: 'human', undo: '관계도는 바꾸지 않음 · 재현 확인 기록만 남김' },
  'analysis.save': { gate: 'human', undo: '분석 노트 · 재현 기록은 자료로 보관 · 결과의 이전 값은 이력에 보관' },
  // 0.23.0 지도에서 하는 시설 일(server/facility.mjs): 사람이 카드에서 직접 예약 · 취소하고, 마우스는 주문 요청만 올립니다(승인 뒤에도 대신 주문하지 않음).
  'booking.add': { gate: 'human', undo: '예약 취소 · 객체는 지우지 않고 거절 상태와 이력으로 남김' },
  'booking.cancel': { gate: 'human', undo: '같은 시간을 다시 예약 · 취소 전 상태를 이력에 보관' },
  'purchase.animal': { gate: 'human', undo: '거절로 닫음 · 주문은 승인 뒤에도 대신 넣지 않음' }
};

// 에이전트가 사람 확인 없이 스스로 하는 일은 조회뿐입니다.
export const READ_TOOLS = ['issues', 'lineage', 'impact', 'handover', 'search', 'plan_run', 'deploy', 'learn', 'report', 'review', 'approvals', 'docs', 'profile'];
