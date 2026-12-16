// 방 서버(Room)를 Cloudflare 없이 가짜 소켓으로 돌려 보는 시험
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../src/worker.js';

class FakeWS {
  constructor() { this.out = []; this.closed = false; this.att = null; }
  send(x) { if (this.closed) throw new Error('send after close'); this.out.push(JSON.parse(x)); }
  close() { this.closed = true; }
  serializeAttachment(a) { this.att = structuredClone(a); }
  deserializeAttachment() { return this.att; }
  last() { return this.out.at(-1); }
  view() { return this.out.filter(m => m.t === 'view').at(-1)?.v; }
}

function makeRoom() {
  const data = new Map();
  const sockets = [];
  const ctx = {
    storage: { get: async k => structuredClone(data.get(k)), put: async (k, v) => { data.set(k, structuredClone(v)); } },
    acceptWebSocket: ws => sockets.push(ws),
    getWebSockets: () => sockets.filter(w => !w.closed),
  };
  return { room: new Room(ctx, {}), ctx, data };
}

async function connect(r, params) {
  const ws = new FakeWS();
  r.ctx.acceptWebSocket(ws);
  await r.room.join(ws, { code: 'ABCD', ...params });
  return ws;
}
const send = (r, ws, m) => r.room.webSocketMessage(ws, JSON.stringify(m));

async function lobby(n) {
  const r = makeRoom();
  const host = await connect(r, { token: 'host-token', host: true });
  const kids = [];
  for (let i = 0; i < n; i++) kids.push(await connect(r, { token: 'kid-token-' + i, name: '학생' + i }));
  return { r, host, kids };
}

test('사회자가 방을 만들고 학생이 들어온다', async () => {
  const { host, kids } = await lobby(3);
  assert.equal(host.view().players.length, 3);
  assert.equal(kids[0].view().me.name, '학생0');
});

test('없는 방에 학생이 들어오면 오류 후 끊긴다', async () => {
  const r = makeRoom();
  const ws = await connect(r, { token: 'kid-token-x', name: '철수' });
  assert.equal(ws.last().t, 'error');
  assert.equal(ws.closed, true);
});

test('다른 사람이 같은 방 코드로 사회자 접속하면 거절', async () => {
  const { r } = await lobby(1);
  const ws = await connect(r, { token: 'other-host', host: true });
  assert.equal(ws.last().t, 'error');
  assert.equal(ws.closed, true);
});

test('같은 이름은 거절된다', async () => {
  const { r } = await lobby(1);
  const ws = await connect(r, { token: 'kid-token-dup', name: '학생0' });
  assert.match(ws.last().msg, /같은 이름/);
});

test('학생이 사회자 명령을 보내면 무시된다', async () => {
  const { r, kids } = await lobby(8);
  await send(r, kids[0], { t: 'host', cmd: 'start' });
  assert.equal(kids[1].view().phase, 'lobby');
});

test('한 판: 시작 → 밤 → 아침 → 투표 → 결과, 새로고침해도 같은 역할', async () => {
  const { r, host, kids } = await lobby(8);
  await send(r, host, { t: 'host', cmd: 'start' });
  assert.equal(kids[0].view().phase, 'roles');
  const role0 = kids[0].view().me.role;
  await send(r, host, { t: 'host', cmd: 'night' });
  for (const k of kids) {
    const v = k.view();
    const picks = {};
    for (const t of v.tasks) picks[t.key] = t.optional ? null : t.targets[0].id;
    await send(r, k, { t: 'night', picks });
  }
  assert.equal(host.view().doneCount, 8);
  await send(r, host, { t: 'host', cmd: 'morning' });
  assert.equal(host.view().phase, 'day');
  await send(r, host, { t: 'host', cmd: 'timer' });
  assert.ok(host.view().timerLeft > 0);
  await send(r, host, { t: 'host', cmd: 'vote' });
  await send(r, host, { t: 'host', cmd: 'close' });
  assert.equal(host.view().phase, 'result');

  // 끊고 같은 토큰으로 다시 접속
  kids[0].close();
  const again = await connect(r, { token: 'kid-token-0', name: '아무거나' });
  assert.equal(again.view().me.role, role0);
  assert.equal(again.view().me.name, '학생0');
});

test('상태는 저장소에 남아 서버가 재시작돼도 이어진다', async () => {
  const { r, host } = await lobby(8);
  await send(r, host, { t: 'host', cmd: 'start' });
  const room2 = new Room(r.ctx, {});
  const ws = new FakeWS();
  r.ctx.acceptWebSocket(ws);
  await room2.join(ws, { code: 'ABCD', token: 'kid-token-3', name: '' });
  assert.equal(ws.view().phase, 'roles');
  assert.ok(ws.view().me.role);
});

test('퇴장당한 학생은 끊기고 같은 토큰으로 다시 못 들어온다', async () => {
  const { r, host, kids } = await lobby(3);
  const id = kids[1].view().me.id;
  await send(r, host, { t: 'host', cmd: 'kick', id });
  assert.equal(kids[1].closed, true);
  assert.equal(host.view().players.length, 2);
  const ws = await connect(r, { token: 'kid-token-1', name: '학생1' });
  assert.equal(ws.last().t, 'error');
});

test('다시 하기: 같은 사람들로 대기실로 돌아간다', async () => {
  const { r, host, kids } = await lobby(8);
  await send(r, host, { t: 'host', cmd: 'start' });
  await send(r, host, { t: 'host', cmd: 'reset' });
  const v = kids[0].view();
  assert.equal(v.phase, 'lobby');
  assert.equal(v.players.length, 8);
  assert.equal(v.me.role, undefined);
});

test('설정: 쪽지 끄기와 토론 시간', async () => {
  const { r, host } = await lobby(1);
  await send(r, host, { t: 'host', cmd: 'set', key: 'ghostNotes', value: false });
  await send(r, host, { t: 'host', cmd: 'set', key: 'discussSec', value: 240 });
  await send(r, host, { t: 'host', cmd: 'set', key: 'hostToken', value: 'x' });
  assert.deepEqual(host.view().settings, { ghostNotes: false, discussSec: 240 });
});

test('깨진 메시지는 무시된다', async () => {
  const { r, kids } = await lobby(1);
  await r.room.webSocketMessage(kids[0], '{not json');
  await send(r, kids[0], { t: 'vote', target: 'x' });
  assert.equal(kids[0].closed, false);
});

test('게임 중 퇴장당한 학생은 다시 하기 후에도 빠져 있다', async () => {
  const { r, host, kids } = await lobby(8);
  await send(r, host, { t: 'host', cmd: 'start' });
  await send(r, host, { t: 'host', cmd: 'kick', id: kids[2].view().me.id });
  await send(r, host, { t: 'host', cmd: 'reset' });
  assert.equal(host.view().players.length, 7);
});

test('학생 연결이 닫히면 서버도 소켓을 닫고 접속 끊김으로 표시한다', async () => {
  const { r, host, kids } = await lobby(2);
  const ws = kids[0];
  // 브라우저가 닫기를 보냈지만 서버 쪽 소켓은 아직 열려 있는 상태
  await r.room.webSocketClose(ws, 1001, 'bye', true);
  assert.equal(ws.closed, true);
  assert.equal(host.view().players.find(p => p.name === '학생0').on, false);
});

test('밤 쪽지와 습격 조준이 서버를 거쳐 마피아에게만 간다', async () => {
  const { r, host, kids } = await lobby(8);
  await send(r, host, { t: 'host', cmd: 'start' });
  await send(r, host, { t: 'host', cmd: 'night' });
  const mafia = kids.filter(k => k.view().me.team === 'mafia');
  const citizen = kids.find(k => k.view().me.team !== 'mafia');
  await send(r, mafia[0], { t: 'chat', text: '작전 회의' });
  assert.equal(mafia[1].view().chat.at(-1).text, '작전 회의');
  assert.ok(!JSON.stringify(citizen.view()).includes('작전 회의'));
  const killer = mafia.find(k => k.view().isKiller);
  const target = killer.view().tasks.find(t => t.key === 'kill').targets[0];
  await send(r, killer, { t: 'aim', target: target.id });
  const other = mafia.find(k => k !== killer);
  assert.equal(other.view().aim.target, target.name);
});
