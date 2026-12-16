import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginNight, resolveNight, beginVote, submitVote, resolveVote, submitGuess, skipGuess, checkWin, find } from '../src/game.js';
import { setup, pid, byRole } from './helpers.js';

const BASE = ['assassin', 'boss', 'lawyer', 'cop', 'doctor', 'politician', 'mayor', 'detective', 'medium', 'soldier', 'clown'];

function toDay(s) { beginNight(s); resolveNight(s); }

// votes: { 투표자id: 대상id }
function vote(s, votes) {
  beginVote(s);
  for (const [v, t] of Object.entries(votes)) submitVote(s, Number(v), t);
  resolveVote(s);
}

test('최다 득표자가 처형되고 소속 팀만 공개된다', () => {
  const s = setup(BASE);
  toDay(s);
  const t = pid(s, 'assassin');
  vote(s, { [pid(s, 'cop')]: t, [pid(s, 'doctor')]: t, [pid(s, 'medium')]: pid(s, 'cop') });
  assert.equal(find(s, t).alive, false);
  assert.equal(s.phase, 'result');
  assert.ok(s.news.some(n => n.includes('마피아팀')));
  assert.ok(!s.news.some(n => n.includes('암살자')));
});

test('정치인은 2표, 득표수는 공개된다', () => {
  const s = setup(BASE);
  toDay(s);
  const a = pid(s, 'medium'), b = pid(s, 'soldier');
  vote(s, { [pid(s, 'politician')]: a, [pid(s, 'cop')]: b });
  assert.equal(find(s, a).alive, false);
  assert.equal(s.tally.find(x => x.id === a).votes, 2);
});

test('협박당한 사람은 투표할 수 없다', () => {
  const s = setup(BASE);
  toDay(s);
  byRole(s, 'cop').silencedDay = s.day;
  beginVote(s);
  assert.equal(submitVote(s, pid(s, 'cop'), pid(s, 'medium')), false);
  assert.equal(submitVote(s, pid(s, 'doctor'), pid(s, 'medium')), true);
  assert.equal(submitVote(s, pid(s, 'doctor'), pid(s, 'soldier')), false); // 두 번째
});

test('동점이면 이장이 찍은 쪽이 처형된다', () => {
  const s = setup(BASE);
  toDay(s);
  const a = pid(s, 'medium'), b = pid(s, 'soldier');
  vote(s, { [pid(s, 'mayor')]: a, [pid(s, 'cop')]: b });
  assert.equal(find(s, a).alive, false);
  assert.equal(find(s, b).alive, true);
});

test('동점인데 이장이 없으면 처형 없음', () => {
  const s = setup(BASE);
  byRole(s, 'mayor').alive = false;
  toDay(s);
  const a = pid(s, 'medium'), b = pid(s, 'soldier');
  vote(s, { [pid(s, 'doctor')]: a, [pid(s, 'cop')]: b });
  assert.equal(find(s, a).alive, true);
  assert.equal(find(s, b).alive, true);
  assert.ok(s.news.some(n => n.includes('처형')));
});

test('기권(null)과 전원 기권이면 처형 없음', () => {
  const s = setup(BASE);
  toDay(s);
  vote(s, { [pid(s, 'doctor')]: null });
  assert.equal(s.players.filter(p => p.alive).length, BASE.length);
});

test('변호사의 의뢰인 처형은 한 번만 무효', () => {
  const s = setup(BASE);
  const boss = byRole(s, 'boss');
  byRole(s, 'lawyer').client = boss.id;
  toDay(s);
  vote(s, { [pid(s, 'cop')]: boss.id });
  assert.equal(boss.alive, true);
  assert.ok(s.news.some(n => n.includes('변호사')));
  toDay(s);
  vote(s, { [pid(s, 'cop')]: boss.id });
  assert.equal(boss.alive, false);
});

test('광대가 처형되면 광대 단독 승리', () => {
  const s = setup(BASE);
  toDay(s);
  vote(s, { [pid(s, 'cop')]: pid(s, 'clown') });
  assert.equal(s.winner, 'clown');
  assert.equal(s.phase, 'ended');
});

test('마피아 전멸이면 시민 승리', () => {
  const s = setup(['assassin', 'cop', 'doctor', 'medium', 'soldier', 'detective']);
  toDay(s);
  vote(s, { [pid(s, 'cop')]: pid(s, 'assassin') });
  assert.equal(s.winner, 'citizen');
});

const SMALL = ['assassin', 'boss', 'detective', 'cop', 'doctor', 'medium'];
function mafiaReachesParity(s) {
  byRole(s, 'cop').alive = false;
  byRole(s, 'doctor').alive = false;
  checkWin(s);
}

test('마피아가 이길 조건이 되면 탐정의 추리 단계로 간다', () => {
  const s = setup(SMALL);
  mafiaReachesParity(s);
  assert.equal(s.phase, 'detective');
  assert.equal(s.winner, null);
});

test('탐정이 보스를 맞히면 시민 역전승', () => {
  const s = setup(SMALL);
  mafiaReachesParity(s);
  assert.equal(submitGuess(s, pid(s, 'cop'), pid(s, 'boss')), false); // 탐정이 아님
  assert.equal(submitGuess(s, pid(s, 'detective'), pid(s, 'boss')), true);
  assert.equal(s.winner, 'citizen');
  assert.equal(s.phase, 'ended');
});

test('탐정이 틀리면 마피아 승리', () => {
  const s = setup(SMALL);
  mafiaReachesParity(s);
  submitGuess(s, pid(s, 'detective'), pid(s, 'assassin'));
  assert.equal(s.winner, 'mafia');
});

test('탈락한 탐정도 추리할 수 있다', () => {
  const s = setup(SMALL);
  byRole(s, 'detective').alive = false;
  byRole(s, 'cop').alive = false;
  checkWin(s);
  assert.equal(s.phase, 'detective');
  assert.equal(submitGuess(s, pid(s, 'detective'), pid(s, 'boss')), true);
  assert.equal(s.winner, 'citizen');
});

test('탐정이 없으면 바로 마피아 승리, 사회자는 추리를 건너뛸 수 있다', () => {
  const s = setup(['assassin', 'boss', 'cop', 'doctor', 'medium', 'soldier']);
  byRole(s, 'cop').alive = false;
  byRole(s, 'doctor').alive = false;
  checkWin(s);
  assert.equal(s.winner, 'mafia');
  const s2 = setup(SMALL);
  mafiaReachesParity(s2);
  skipGuess(s2);
  assert.equal(s2.winner, 'mafia');
});

test('퇴장한 사람에게 간 표와 퇴장한 사람의 표는 세지 않는다', async () => {
  const { removePlayer } = await import('../src/game.js');
  const s = setup(BASE);
  toDay(s);
  const clown = pid(s, 'clown');
  beginVote(s);
  submitVote(s, pid(s, 'cop'), clown);
  submitVote(s, pid(s, 'doctor'), clown);
  submitVote(s, pid(s, 'mayor'), pid(s, 'medium'));
  removePlayer(s, clown);
  removePlayer(s, pid(s, 'mayor'));
  resolveVote(s);
  assert.notEqual(s.winner, 'clown');
  assert.equal(byRole(s, 'medium').alive, true);
  assert.ok(!s.tally.some(t => t.id === clown));
});
