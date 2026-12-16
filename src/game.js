// 교실 마피아 규칙 엔진. Cloudflare에 의존하지 않는 순수 함수 모음.

export const ROLES = {
  boss:        { team: 'mafia', name: '보스', desc: '마피아의 우두머리. 경찰이 조사해도 "마피아가 아님"으로 나옵니다. 게임 끝에 탐정이 당신을 맞히면 마피아가 집니다.' },
  assassin:    { team: 'mafia', name: '암살자', desc: '밤마다 마피아의 습격 대상을 고릅니다.' },
  spy:         { team: 'mafia', name: '스파이', desc: '밤마다 한 명을 골라 정확한 역할을 알아냅니다.' },
  blackmailer: { team: 'mafia', name: '협박범', desc: '밤마다 한 명을 골라 다음 날 투표를 못 하게 합니다.' },
  lawyer:      { team: 'mafia', name: '변호사', desc: '밤마다 마피아 의뢰인 한 명을 정합니다. 그 의뢰인이 처형되면 게임 중 한 번 무효로 만듭니다.' },
  cop:         { team: 'citizen', name: '경찰', desc: '밤마다 한 명을 조사해 마피아팀인지 알아냅니다. (보스는 속습니다)' },
  doctor:      { team: 'citizen', name: '의사', desc: '밤마다 한 명을 치료해 습격에서 살립니다. 같은 사람을 이틀 연속 고를 수 없습니다.' },
  detective:   { team: 'citizen', name: '탐정', desc: '마피아가 이기는 순간, 보스가 누군지 한 번 지목합니다. 맞히면 시민팀이 역전승합니다. 탈락해도 추리할 수 있습니다.' },
  soldier:     { team: 'citizen', name: '군인', desc: '습격을 한 번 버팁니다.' },
  politician:  { team: 'citizen', name: '정치인', desc: '투표할 때 2표로 계산됩니다.' },
  medium:      { team: 'citizen', name: '영매', desc: '밤마다 탈락한 사람 한 명의 역할을 알아냅니다.' },
  reporter:    { team: 'citizen', name: '기자', desc: '게임 중 한 번, 한 명의 역할을 다음 날 아침 모두에게 공개합니다.' },
  vigilante:   { team: 'citizen', name: '자경단', desc: '게임 중 한 번, 밤에 한 명을 처치합니다. 신중하게!' },
  bodyguard:   { team: 'citizen', name: '경호원', desc: '밤마다 한 명을 지킵니다. 그 사람이 습격당하면 대신 탈락합니다.' },
  mayor:       { team: 'citizen', name: '이장', desc: '투표가 동점이면 당신이 찍은 사람이 처형됩니다.' },
  priest:      { team: 'citizen', name: '성직자', desc: '게임 중 한 번, 탈락한 사람 한 명을 부활시킵니다.' },
  graverobber: { team: 'citizen', name: '도굴꾼', desc: '마피아에게 처음 탈락한 사람의 역할과 능력을 물려받습니다.' },
  witness:     { team: 'citizen', name: '목격자', desc: '게임 시작 때 확실한 시민 한 명을 알고 시작합니다.' },
  nurse:       { team: 'citizen', name: '간호사', desc: '의사가 모두 탈락하면 의사의 치료 능력을 이어받습니다.' },
  clown:       { team: 'neutral', name: '광대', desc: '낮 투표로 처형당하면 혼자 승리합니다. 의심받도록 행동하세요!' },
};

export const MAFIA_ORDER = ['boss', 'assassin', 'spy', 'blackmailer', 'lawyer'];
export const KILLER_ORDER = ['assassin', 'boss', 'spy', 'blackmailer', 'lawyer'];
export const CITIZEN_ORDER = ['cop', 'doctor', 'detective', 'soldier', 'politician', 'medium', 'reporter',
  'vigilante', 'bodyguard', 'mayor', 'priest', 'graverobber', 'witness', 'nurse'];
export const TEAM_NAME = { mafia: '마피아팀', citizen: '시민팀', neutral: '중립' };
export const MIN_PLAYERS = 6;
export const MAX_PLAYERS = 20;

export function mafiaCount(n) {
  return n >= 17 ? 5 : n >= 13 ? 4 : n >= 9 ? 3 : 2;
}

export function compose(n) {
  const m = mafiaCount(n);
  const clown = n >= 10 ? 1 : 0;
  return [...MAFIA_ORDER.slice(0, m), ...CITIZEN_ORDER.slice(0, n - m - clown), ...(clown ? ['clown'] : [])];
}

export function createGame(code, hostToken) {
  return {
    code, hostToken, phase: 'lobby', day: 0, nextId: 1, players: [],
    news: [], log: [], tally: null, winner: null, guess: null,
    settings: { ghostNotes: true, discussSec: 180 },
    timerEnd: null, nightSubs: {}, votes: {}, firstVictim: null,
  };
}

export const teamOf = p => ROLES[p.role].team;
export const alive = s => s.players.filter(p => p.alive);
export const find = (s, id) => s.players.find(p => p.id === id);

export function addPlayer(s, token, name) {
  name = String(name ?? '').trim().slice(0, 10);
  if (s.phase !== 'lobby') return { ok: false, error: '이미 게임이 시작되었습니다.' };
  if (!name) return { ok: false, error: '이름을 입력하세요.' };
  if (s.players.length >= MAX_PLAYERS) return { ok: false, error: `방이 가득 찼습니다. (최대 ${MAX_PLAYERS}명)` };
  if (s.players.some(p => p.name === name)) return { ok: false, error: '같은 이름이 이미 있습니다.' };
  const p = { id: s.nextId++, token, name, role: null, alive: false, used: {}, msgs: [] };
  s.players.push(p);
  return { ok: true, player: p };
}

export function removePlayer(s, id) {
  const p = find(s, id);
  if (!p) return;
  if (s.phase === 'lobby') {
    s.players = s.players.filter(x => x.id !== id);
    return;
  }
  if (p.alive) {
    p.alive = false;
    p.left = true;
    s.news.push(`${p.name}님이 퇴장했습니다.`);
    if (s.phase !== 'ended' && s.phase !== 'detective') checkWin(s);
  }
}

export function msg(p, day, text) {
  p.msgs.push({ day, text });
}

export function startGame(s, rng = Math.random) {
  const n = s.players.length;
  if (s.phase !== 'lobby') return { ok: false, error: '이미 시작했습니다.' };
  if (n < MIN_PLAYERS) return { ok: false, error: `최소 ${MIN_PLAYERS}명이 필요합니다.` };
  const roles = compose(n);
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  s.players.forEach((p, i) => Object.assign(p, {
    role: roles[i], alive: true, used: {}, msgs: [], lastHeal: null,
    silencedDay: 0, client: null, noteDay: 0, left: false,
  }));
  Object.assign(s, { phase: 'roles', day: 0, news: [], log: [], tally: null, winner: null, guess: null,
    nightSubs: {}, votes: {}, firstVictim: null, timerEnd: null });
  const w = s.players.find(p => p.role === 'witness');
  if (w) {
    const pool = s.players.filter(p => p.id !== w.id && teamOf(p) === 'citizen');
    const t = pool[Math.floor(rng() * pool.length)];
    if (t) msg(w, 0, `목격 정보: ${t.name}님은 확실한 시민팀입니다.`);
  }
  return { ok: true };
}

export function checkWin(s) {
  // Task 3에서 구현
}
