import { test } from 'node:test';
import assert from 'node:assert/strict';
import { viewFor, sendNote, beginNight, resolveNight, ROLES, end } from '../src/game.js';
import { setup, pid, byRole } from './helpers.js';

const BASE = ['assassin', 'boss', 'cop', 'doctor', 'detective', 'medium', 'soldier', 'priest'];
const roleWords = Object.values(ROLES).map(r => r.name);
const leaks = (json, exceptRole) => roleWords.filter(w => w !== exceptRole && json.includes(`"${w}"`));

test('진행 중 사회자 화면에는 아무의 역할도 없다', () => {
  const s = setup(BASE);
  beginNight(s);
  const json = JSON.stringify(viewFor(s, null, new Set()));
  assert.deepEqual(leaks(json), []);
  assert.ok(!json.includes('"role"'));
});

test('시민은 자기 역할만 본다', () => {
  const s = setup(BASE);
  beginNight(s);
  const v = viewFor(s, pid(s, 'cop'), new Set());
  assert.equal(v.me.role, 'cop');
  assert.equal(v.me.roleName, '경찰');
  assert.deepEqual(v.mates, []);
  const json = JSON.stringify({ ...v, me: null });
  assert.deepEqual(leaks(json), []);
  assert.equal(v.tasks[0].key, 'investigate');
  assert.ok(v.tasks[0].targets.every(t => t.id && t.name));
});

test('마피아는 동료와 동료의 역할을 본다', () => {
  const s = setup(BASE);
  const v = viewFor(s, pid(s, 'assassin'), new Set());
  assert.deepEqual(v.mates.map(m => m.name), [byRole(s, 'boss').name]);
  assert.equal(v.mates[0].roleName, '보스');
});

test('제출 여부와 접속 여부가 표시된다', () => {
  const s = setup(BASE);
  beginNight(s);
  s.nightSubs[pid(s, 'cop')] = {};
  const v = viewFor(s, null, new Set([pid(s, 'cop')]));
  const cop = v.players.find(p => p.id === pid(s, 'cop'));
  assert.equal(cop.done, true);
  assert.equal(cop.on, true);
  assert.equal(v.players.find(p => p.id === pid(s, 'doctor')).on, false);
  assert.equal(v.doneCount, 1);
  assert.equal(v.needCount, BASE.length);
});

test('게임이 끝나면 모두의 역할이 공개된다', () => {
  const s = setup(BASE);
  end(s, 'citizen');
  const v = viewFor(s, null, new Set());
  assert.equal(v.players.find(p => p.id === pid(s, 'boss')).roleName, '보스');
});

test('유령 쪽지: 탈락자만, 하루 한 번, 30자 이내', () => {
  const s = setup(BASE);
  beginNight(s); resolveNight(s);
  const ghost = byRole(s, 'medium');
  const to = pid(s, 'cop');
  assert.equal(sendNote(s, pid(s, 'doctor'), to, '살아있는 사람'), false);
  ghost.alive = false;
  assert.equal(sendNote(s, ghost.id, to, 'x'.repeat(31)), false);
  assert.equal(sendNote(s, ghost.id, to, '   '), false);
  assert.equal(sendNote(s, ghost.id, ghost.id, '자기에게'), false);
  assert.equal(sendNote(s, ghost.id, to, '보스를 조심해'), true);
  assert.equal(sendNote(s, ghost.id, to, '또 보냄'), false);
  assert.match(byRole(s, 'cop').msgs.at(-1).text, /익명.*보스를 조심해/);
  assert.equal(viewFor(s, ghost.id, new Set()).canNote, false);
});

test('사회자가 쪽지를 끄면 보낼 수 없다', () => {
  const s = setup(BASE);
  beginNight(s); resolveNight(s);
  const ghost = byRole(s, 'medium');
  ghost.alive = false;
  s.settings.ghostNotes = false;
  assert.equal(sendNote(s, ghost.id, pid(s, 'cop'), '안녕'), false);
});

test('밤 결과 메시지는 본인에게만 간다', () => {
  const s = setup(BASE);
  beginNight(s);
  s.nightSubs[pid(s, 'cop')] = { investigate: pid(s, 'assassin') };
  resolveNight(s);
  assert.ok(viewFor(s, pid(s, 'cop'), new Set()).msgs.some(m => m.text.includes('마피아팀')));
  assert.ok(!JSON.stringify(viewFor(s, pid(s, 'doctor'), new Set())).includes('조사 결과'));
  assert.ok(!JSON.stringify(viewFor(s, null, new Set())).includes('조사 결과'));
});

test('투표 중 협박당한 사람은 사회자 화면에서 제출한 것처럼 보인다', async () => {
  const { beginVote } = await import('../src/game.js');
  const s = setup(BASE);
  beginNight(s); resolveNight(s);
  byRole(s, 'cop').silencedDay = s.day;
  beginVote(s);
  const v = viewFor(s, null, new Set());
  assert.equal(v.players.find(p => p.id === pid(s, 'cop')).done, true);
});
