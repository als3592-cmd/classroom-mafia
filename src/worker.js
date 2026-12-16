// Cloudflare Worker: 정적 화면 + 방마다 Durable Object 하나가 WebSocket으로 게임을 진행한다.
import * as G from './game.js';

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      const code = (url.searchParams.get('room') || '').toUpperCase();
      if (!/^[A-Z0-9]{4,6}$/.test(code)) return new Response('방 코드가 올바르지 않습니다.', { status: 400 });
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket 전용', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};

const HOST_CMDS = new Set(['start', 'night', 'morning', 'vote', 'close', 'timer', 'skip', 'reset', 'kick', 'set']);

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.s = undefined;
  }

  async load() {
    if (this.s === undefined) this.s = (await this.ctx.storage.get('s')) ?? null;
    return this.s;
  }

  async save() {
    await this.ctx.storage.put('s', this.s);
  }

  async fetch(req) {
    const url = new URL(req.url);
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server);
    await this.join(server, {
      code: (url.searchParams.get('room') || '').toUpperCase(),
      token: url.searchParams.get('token') || '',
      name: url.searchParams.get('name') || '',
      host: url.searchParams.get('host') === '1',
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  fail(ws, msg) {
    try { ws.send(JSON.stringify({ t: 'error', msg, fatal: true })); ws.close(4000, 'rejected'); } catch {}
  }

  async join(ws, { code, token, name, host }) {
    if (typeof token !== 'string' || token.length < 8 || token.length > 64) return this.fail(ws, '접속 정보가 올바르지 않습니다. 새로고침해 주세요.');
    let s = await this.load();
    if (host) {
      if (!s) { s = this.s = G.createGame(code, token); s.banned = []; await this.save(); }
      else if (s.hostToken !== token) return this.fail(ws, '이미 다른 사회자가 쓰는 방 코드입니다. 새 방을 만들어 주세요.');
      ws.serializeAttachment({ host: true });
    } else {
      if (!s) return this.fail(ws, '없는 방 코드입니다. 코드를 확인해 주세요.');
      if (s.banned?.includes(token)) return this.fail(ws, '사회자가 퇴장시켰습니다.');
      let p = s.players.find(x => x.token === token);
      if (!p) {
        const r = G.addPlayer(s, token, name);
        if (!r.ok) return this.fail(ws, r.error);
        p = r.player;
        await this.save();
      }
      ws.serializeAttachment({ id: p.id });
    }
    this.broadcast();
  }

  async webSocketMessage(ws, raw) {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const att = ws.deserializeAttachment();
    const s = await this.load();
    if (!s || !att || !m || typeof m !== 'object') return;
    let ok = false;
    if (att.host) {
      if (m.t !== 'host' || !HOST_CMDS.has(m.cmd)) return;
      ok = this.hostCmd(s, m);
    } else {
      const id = att.id;
      if (m.t === 'night') ok = G.submitNight(s, id, m.picks);
      else if (m.t === 'vote') ok = G.submitVote(s, id, m.target ?? null);
      else if (m.t === 'guess') ok = G.submitGuess(s, id, m.target);
      else if (m.t === 'note') ok = G.sendNote(s, id, m.to, m.text);
      else if (m.t === 'chat') ok = G.sendChat(s, id, m.text);
      else if (m.t === 'aim') { if (G.setAim(s, id, m.target)) { await this.save(); this.broadcast(); } return; }
      if (!ok) ws.send(JSON.stringify({ t: 'error', msg: '처리할 수 없는 선택입니다. 화면을 다시 확인해 주세요.' }));
    }
    if (ok) { await this.save(); this.broadcast(); }
  }

  hostCmd(s, m) {
    const ph = s.phase;
    switch (m.cmd) {
      case 'start': {
        const r = G.startGame(s);
        if (!r.ok) this.toHost({ t: 'error', msg: r.error });
        return r.ok;
      }
      case 'night': if (ph !== 'roles' && ph !== 'result') return false; G.beginNight(s); return true;
      case 'morning': if (ph !== 'night') return false; G.resolveNight(s); return true;
      case 'vote': if (ph !== 'day') return false; G.beginVote(s); return true;
      case 'close': if (ph !== 'vote') return false; G.resolveVote(s); return true;
      case 'timer': if (ph !== 'day') return false; s.timerEnd = Date.now() + s.settings.discussSec * 1000; return true;
      case 'skip': if (ph !== 'detective') return false; G.skipGuess(s); return true;
      case 'reset': G.resetGame(s); return true;
      case 'kick': {
        const p = G.find(s, m.id);
        if (!p) return false;
        s.banned = [...(s.banned || []), p.token];
        p.kicked = true;
        G.removePlayer(s, p.id);
        for (const ws of this.ctx.getWebSockets()) {
          if (ws.deserializeAttachment()?.id === p.id) this.fail(ws, '사회자가 퇴장시켰습니다.');
        }
        return true;
      }
      case 'set': {
        if (m.key === 'ghostNotes') s.settings.ghostNotes = !!m.value;
        else if (m.key === 'discussSec') s.settings.discussSec = Math.min(900, Math.max(30, Math.round(Number(m.value)) || 180));
        else return false;
        return true;
      }
    }
    return false;
  }

  toHost(msg) {
    for (const ws of this.ctx.getWebSockets()) if (ws.deserializeAttachment()?.host) try { ws.send(JSON.stringify(msg)); } catch {}
  }

  broadcast(closing = null) {
    const s = this.s;
    if (!s) return;
    const sockets = this.ctx.getWebSockets().filter(w => w !== closing);
    const on = new Set(sockets.map(w => w.deserializeAttachment()?.id).filter(Boolean));
    const now = Date.now();
    for (const ws of sockets) {
      const att = ws.deserializeAttachment();
      if (!att) continue;
      try { ws.send(JSON.stringify({ t: 'view', v: G.viewFor(s, att.host ? null : att.id, on, now) })); } catch {}
    }
  }

  async webSocketClose(ws) {
    try { ws.close(1000, 'bye'); } catch {}
    await this.load();
    this.broadcast(ws);
  }

  async webSocketError(ws) {
    try { ws.close(1011, 'error'); } catch {}
    await this.load();
    this.broadcast(ws);
  }
}
