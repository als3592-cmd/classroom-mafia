import { createGame, addPlayer, startGame } from '../src/game.js';

// 역할을 직접 지정한 게임을 만든다. roles[i]는 id i+1 플레이어의 역할.
export function setup(roles) {
  const s = createGame('TEST', 'host');
  roles.forEach((_, i) => addPlayer(s, 't' + (i + 1), 'P' + (i + 1)));
  startGame(s, () => 0.5);
  s.players.forEach((p, i) => { p.role = roles[i]; p.msgs = []; });
  return s;
}

export const byRole = (s, role) => s.players.find(p => p.role === role);
export const pid = (s, role) => byRole(s, role).id;
