import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginNight, resolveNight, sendChat, setAim, submitNight, viewFor, end } from '../src/game.js';
import { setup, pid, byRole } from './helpers.js';

const BASE = ['assassin', 'boss', 'spy', 'cop', 'doctor', 'detective', 'medium', 'soldier', 'priest'];
const none = new Set();

test('마피아 대화는 마피아끼리만 보인다', () => {
  const s = setup(BASE);
  beginNight(s);
  assert.equal(sendChat(s, pid(s, 'boss'), '경찰 먼저 치자'), true);
  const a = viewFor(s, pid(s, 'assassin'), none);
  assert.equal(a.chat.at(-1).text, '경찰 먼저 치자');
  assert.equal(a.chat.at(-1).name, byRole(s, 'boss').name);
  assert.ok(!JSON.stringify(viewFor(s, pid(s, 'cop'), none)).includes('경찰 먼저'));
  assert.ok(!JSON.stringify(viewFor(s, null, none)).includes('경찰 먼저'));
});

test('시민이 쓴 글은 본인 메모로만 남는다', () => {
  const s = setup(BASE);
  beginNight(s);
  assert.equal(sendChat(s, pid(s, 'cop'), '3번 수상'), true);
  const c = viewFor(s, pid(s, 'cop'), none);
  assert.equal(c.chat.at(-1).text, '3번 수상');
  assert.equal(c.chat.at(-1).mine, true);
  assert.ok(!JSON.stringify(viewFor(s, pid(s, 'assassin'), none)).includes('3번 수상'));
  assert.ok(!JSON.stringify(viewFor(s, pid(s, 'doctor'), none)).includes('3번 수상'));
});

test('낮, 탈락자, 빈 글, 51자는 거절', () => {
  const s = setup(BASE);
  assert.equal(sendChat(s, pid(s, 'boss'), '낮'), false); // roles 단계
  beginNight(s);
  assert.equal(sendChat(s, pid(s, 'boss'), '  '), false);
  assert.equal(sendChat(s, pid(s, 'boss'), 'x'.repeat(51)), false);
  byRole(s, 'spy').alive = false;
  assert.equal(sendChat(s, pid(s, 'spy'), '나 죽었어'), false);
  resolveNight(s);
  assert.equal(sendChat(s, pid(s, 'boss'), '아침'), false);
  assert.equal(viewFor(s, pid(s, 'boss'), none).canChat, false);
});

test('탈락한 마피아도 지난 대화를 읽을 수 있다', () => {
  const s = setup(BASE);
  beginNight(s);
  sendChat(s, pid(s, 'boss'), '작전');
  byRole(s, 'spy').alive = false;
  assert.equal(viewFor(s, pid(s, 'spy'), none).chat.at(-1).text, '작전');
});

test('게임이 끝나면 마피아 대화가 모두에게 공개된다', () => {
  const s = setup(BASE);
  beginNight(s);
  sendChat(s, pid(s, 'boss'), '비밀 작전');
  end(s, 'citizen');
  assert.equal(viewFor(s, null, none).mafiaChat.at(-1).text, '비밀 작전');
  assert.equal(viewFor(s, pid(s, 'cop'), none).mafiaChat.at(-1).text, '비밀 작전');
});

test('습격 담당자가 고르는 중인 사람이 마피아에게만 보인다', () => {
  const s = setup(BASE);
  beginNight(s);
  const cop = pid(s, 'cop');
  assert.equal(setAim(s, pid(s, 'boss'), cop), false);          // 담당자 아님
  assert.equal(setAim(s, pid(s, 'assassin'), pid(s, 'boss')), false); // 마피아는 대상 아님
  assert.equal(setAim(s, pid(s, 'assassin'), cop), true);
  const b = viewFor(s, pid(s, 'boss'), none);
  assert.equal(b.aim.target, byRole(s, 'cop').name);
  assert.equal(b.aim.by, byRole(s, 'assassin').name);
  assert.equal(viewFor(s, cop, none).aim, undefined);
  assert.ok(!JSON.stringify(viewFor(s, null, none)).includes('"aim"'));
});

test('담당자가 제출하면 그 대상이 표시되고, 다음 밤엔 초기화된다', () => {
  const s = setup(BASE);
  beginNight(s);
  submitNight(s, pid(s, 'assassin'), { kill: pid(s, 'medium') });
  assert.equal(viewFor(s, pid(s, 'boss'), none).aim.target, byRole(s, 'medium').name);
  resolveNight(s);
  beginNight(s);
  assert.equal(viewFor(s, pid(s, 'boss'), none).aim, null);
});

test('기록은 게임당 300개까지만', () => {
  const s = setup(BASE);
  beginNight(s);
  for (let i = 0; i < 300; i++) sendChat(s, pid(s, 'boss'), 'm' + i);
  assert.equal(sendChat(s, pid(s, 'boss'), '넘침'), false);
  assert.equal(sendChat(s, pid(s, 'cop'), '메모는 따로'), true);
});
