# 밤 마피아 채팅 Implementation Plan

**Spec:** docs/superpowers/specs/2026-12-16-mafia-night-chat-design.md

### Task 1: 규칙 엔진 (src/game.js, test/chat.test.js)
- `sendChat(s, id, text): boolean` — 밤·생존·1~50자. 마피아팀은 `s.mafiaChat`에, 그 외는 `p.memo`에 `{day, from, text}`. 게임당 기록 300개 상한.
- `setAim(s, id, target): boolean` — 밤, 습격 담당자만, 습격 가능한 대상만. `s.aim`. 담당자가 밤 제출하면 aim = 제출한 대상. beginNight·startGame에서 초기화.
- `viewFor`: `chat: [{day, name, text, mine}]`(마피아=팀 대화, 그 외=내 메모), `canChat`, 마피아에게 `aim: {by, target}`; 종료 시 모두에게 `mafiaChat`.
- 시험: 시민 메모가 마피아에게 안 감 / 마피아 대화가 시민·사회자에게 안 감 / 낮에는 거절 / 51자 거절 / 죽은 사람 거절 / 끝나면 공개 / aim은 담당자만·마피아에게만 보임.

### Task 2: 서버와 화면
- worker: `{t:'chat', text}`, `{t:'aim', target}` 처리 (aim 실패는 조용히 무시).
- 학생 화면: 밤에 모두에게 같은 "쪽지" 버튼 → 전체 화면 창(기록 + 입력). 마피아는 위에 "지금 습격 담당 ○○: △△ 고르는 중". 습격 담당자가 이름을 누르면 aim 전송. 역할 카드에 마피아 대화 표시. 종료 화면에 마피아 대화.
- 시험: room 시험에 chat 왕복, ui_check에 쪽지 열기 스크린샷.
