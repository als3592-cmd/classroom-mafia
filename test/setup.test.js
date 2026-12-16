import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, compose, createGame, addPlayer, removePlayer, startGame } from '../src/game.js';

const count = (roles, team) => roles.filter(r => ROLES[r].team === team).length;

test('18명 구성: 마피아 5, 중립 1, 시민 12, 탐정 포함', () => {
  const r = compose(18);
  assert.equal(r.length, 18);
  assert.equal(count(r, 'mafia'), 5);
  assert.equal(count(r, 'neutral'), 1);
  assert.equal(count(r, 'citizen'), 12);
  assert.ok(r.includes('detective'));
  assert.ok(r.includes('boss'));
});

test('20명 구성에는 목격자와 간호사가 있다', () => {
  const r = compose(20);
  assert.ok(r.includes('witness'));
  assert.ok(r.includes('nurse'));
  assert.equal(new Set(r).size, 20);
});

test('15명은 마피아 4명, 9명은 광대 없음', () => {
  assert.equal(count(compose(15), 'mafia'), 4);
  assert.equal(count(compose(9), 'neutral'), 0);
  assert.equal(count(compose(9), 'mafia'), 3);
  assert.equal(count(compose(6), 'mafia'), 2);
});

test('모든 역할에 이름과 설명이 있다', () => {
  for (const [k, v] of Object.entries(ROLES)) {
    assert.ok(v.name && v.desc && v.team, k);
  }
});

test('같은 이름, 빈 이름, 21번째 입장은 거절', () => {
  const s = createGame('ABCD', 'h');
  assert.equal(addPlayer(s, 'a', '철수').ok, true);
  assert.equal(addPlayer(s, 'b', '철수').ok, false);
  assert.equal(addPlayer(s, 'c', '  ').ok, false);
  for (let i = 0; i < 19; i++) addPlayer(s, 'x' + i, 'n' + i);
  assert.equal(s.players.length, 20);
  assert.equal(addPlayer(s, 'z', '초과').ok, false);
});

test('시작 후 새 입장은 거절', () => {
  const s = createGame('ABCD', 'h');
  for (let i = 0; i < 8; i++) addPlayer(s, 't' + i, 'n' + i);
  startGame(s);
  const r = addPlayer(s, 'new', '늦은사람');
  assert.equal(r.ok, false);
  assert.ok(r.error);
});

test('6명 미만이면 시작 안 됨', () => {
  const s = createGame('ABCD', 'h');
  for (let i = 0; i < 5; i++) addPlayer(s, 't' + i, 'n' + i);
  assert.equal(startGame(s).ok, false);
  assert.equal(s.phase, 'lobby');
});

test('시작하면 전원 역할이 배정되고 목격자는 시민 한 명을 안다', () => {
  const s = createGame('ABCD', 'h');
  for (let i = 0; i < 19; i++) addPlayer(s, 't' + i, '이름' + i + '번');
  assert.equal(startGame(s).ok, true);
  assert.equal(s.phase, 'roles');
  assert.ok(s.players.every(p => p.role && p.alive));
  const w = s.players.find(p => p.role === 'witness');
  assert.equal(w.msgs.length, 1);
  const named = s.players.find(p => p.id !== w.id && w.msgs[0].text.includes(p.name));
  assert.equal(ROLES[named.role].team, 'citizen');
});

test('대기실에서 퇴장시키면 목록에서 빠진다', () => {
  const s = createGame('ABCD', 'h');
  addPlayer(s, 'a', '철수');
  removePlayer(s, s.players[0].id);
  assert.equal(s.players.length, 0);
});
