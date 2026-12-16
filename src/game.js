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
  s.lineup = [...roles]; // 직업 안내용 처음 구성 (도굴꾼이 바뀌어도 그대로)
  for (let i = roles.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [roles[i], roles[j]] = [roles[j], roles[i]];
  }
  s.players.forEach((p, i) => Object.assign(p, {
    role: roles[i], alive: true, used: {}, msgs: [], lastHeal: null,
    silencedDay: 0, client: null, noteDay: 0, left: false, memo: [],
  }));
  Object.assign(s, { phase: 'roles', day: 0, news: [], log: [], tally: null, winner: null, guess: null,
    nightSubs: {}, votes: {}, firstVictim: null, timerEnd: null, mafiaChat: [], aim: null });
  const w = s.players.find(p => p.role === 'witness');
  if (w) {
    const pool = s.players.filter(p => p.id !== w.id && teamOf(p) === 'citizen');
    const t = pool[Math.floor(rng() * pool.length)];
    if (t) msg(w, 0, `목격 정보: ${t.name}님은 확실한 시민팀입니다.`);
  }
  return { ok: true };
}

// ───────── 밤 ─────────

export function killerOf(s) {
  for (const r of KILLER_ORDER) {
    const p = s.players.find(x => x.alive && x.role === r);
    if (p) return p;
  }
  return null;
}

const ids = list => list.map(p => p.id);

export function nightTasks(s, p) {
  if (s.phase !== 'night' || !p.alive) return [];
  const others = ids(alive(s).filter(x => x.id !== p.id));
  const dead = ids(s.players.filter(x => !x.alive && !x.left));
  const t = [];
  const add = (key, label, targets, optional = false) =>
    t.push({ key, label, targets, optional: optional || targets.length === 0 });
  if (killerOf(s)?.id === p.id) add('kill', '오늘 밤 습격할 사람', ids(alive(s).filter(x => teamOf(x) !== 'mafia')));
  switch (p.role) {
    case 'spy': add('check', '역할을 알아낼 사람', others); break;
    case 'blackmailer': add('blackmail', '내일 투표를 못 하게 할 사람', others); break;
    case 'lawyer': if (!p.used.defend) add('defend', '오늘의 의뢰인 (마피아)', ids(alive(s).filter(x => teamOf(x) === 'mafia'))); break;
    case 'cop': add('investigate', '조사할 사람', others); break;
    case 'doctor': add('heal', '치료할 사람', ids(alive(s).filter(x => x.id !== p.lastHeal))); break;
    case 'nurse':
      if (!s.players.some(x => x.alive && x.role === 'doctor'))
        add('heal', '치료할 사람 (의사 능력 계승)', ids(alive(s).filter(x => x.id !== p.lastHeal)));
      break;
    case 'medium': if (dead.length) add('reveal', '역할을 알아낼 탈락자', dead); break;
    case 'reporter': if (!p.used.scoop) add('scoop', '역할을 공개할 사람 (1회, 안 써도 됨)', others, true); break;
    case 'vigilante': if (!p.used.shoot) add('shoot', '처치할 사람 (1회, 안 써도 됨)', others, true); break;
    case 'bodyguard': add('guard', '지켜 줄 사람', others); break;
    case 'priest': if (!p.used.revive && dead.length) add('revive', '부활시킬 사람 (1회, 안 써도 됨)', dead, true); break;
  }
  if (!t.length) add('decoy', '가장 의심 가는 사람 (기록되지 않아요)', others);
  return t;
}

export function beginNight(s) {
  Object.assign(s, { phase: 'night', day: s.day + 1, nightSubs: {}, votes: {}, news: [], tally: null, timerEnd: null, aim: null });
}

export function submitNight(s, id, picks) {
  const p = find(s, id);
  if (!p || s.phase !== 'night' || !p.alive || s.nightSubs[id]) return false;
  const clean = {};
  for (const t of nightTasks(s, p)) {
    const v = picks?.[t.key] ?? null;
    if (v === null) { if (!t.optional) return false; }
    else if (!t.targets.includes(v)) return false;
    clean[t.key] = v;
  }
  s.nightSubs[id] = clean;
  if (clean.kill != null) s.aim = clean.kill;
  return true;
}

export function resolveNight(s) {
  if (s.phase !== 'night') return;
  const day = s.day;
  const heals = new Set(), guards = [], attacks = [], scoops = [], revives = [];
  for (const p of s.players) {
    if (p.role === 'doctor' || p.role === 'nurse') p.lastHeal = null;
    const sub = s.nightSubs[p.id];
    if (!sub || !p.alive) continue;
    for (const [key, tid] of Object.entries(sub)) {
      if (tid === null) continue;
      const t = find(s, tid);
      switch (key) {
        case 'investigate':
          msg(p, day, `조사 결과: ${t.name}님은 ${teamOf(t) === 'mafia' && t.role !== 'boss' ? '마피아팀입니다!' : '마피아가 아님으로 나옵니다.'}`);
          break;
        case 'check': msg(p, day, `염탐 결과: ${t.name}님의 역할은 ${ROLES[t.role].name}입니다.`); break;
        case 'reveal': msg(p, day, `영매 결과: ${t.name}님의 역할은 ${ROLES[t.role].name}였습니다.`); break;
        case 'blackmail': t.silencedDay = day; msg(p, day, `${t.name}님은 오늘 투표를 할 수 없습니다.`); break;
        case 'defend': p.client = t.id; msg(p, day, `오늘의 의뢰인: ${t.name}님`); break;
        case 'heal': heals.add(t.id); p.lastHeal = t.id; break;
        case 'guard': guards.push({ by: p, target: t.id }); break;
        case 'kill': attacks.push({ target: t.id, mafia: true }); break;
        case 'shoot': attacks.push({ target: t.id, mafia: false }); p.used.shoot = true; break;
        case 'scoop': scoops.push(t); p.used.scoop = true; break;
        case 'revive': revives.push(t); p.used.revive = true; break;
      }
    }
  }
  const deaths = [];
  const die = (p, mafia) => {
    p.alive = false;
    deaths.push(p);
    if (mafia && !s.firstVictim) s.firstVictim = { id: p.id, role: p.role };
  };
  for (const a of attacks) {
    const t = find(s, a.target);
    if (!t.alive || heals.has(t.id)) continue;
    const g = guards.find(g => g.target === t.id && g.by.alive && g.by.id !== t.id);
    if (g) { die(g.by, a.mafia); msg(t, day, '누군가 당신을 대신해 쓰러졌습니다.'); continue; }
    if (t.role === 'soldier' && !t.used.armor) { t.used.armor = true; msg(t, day, '습격을 받았지만 버텨냈습니다! (이제 방어 없음)'); continue; }
    die(t, a.mafia);
  }
  const news = deaths.map(p => `${p.name}님이 밤사이 탈락했습니다.`);
  if (!deaths.length) news.push('조용한 밤이었습니다. 아무도 탈락하지 않았습니다.');
  for (const t of scoops) news.push(`📰 기자 특종: ${t.name}님의 역할은 「${ROLES[t.role].name}」입니다!`);
  for (const t of revives) if (!t.alive && !t.left) { t.alive = true; news.push(`✨ ${t.name}님이 부활했습니다!`); }
  const fv = s.firstVictim;
  if (fv && deaths.some(d => d.id === fv.id) && ROLES[fv.role].team === 'citizen') {
    for (const g of s.players.filter(x => x.alive && x.role === 'graverobber')) {
      g.role = fv.role; g.used = {}; g.lastHeal = null;
      msg(g, day, `도굴꾼: ${find(s, fv.id).name}님의 역할 「${ROLES[fv.role].name}」을 물려받았습니다.`);
    }
  }
  s.news = news;
  s.log.push(...news.map(n => `${day}일째 밤 · ${n}`));
  s.phase = 'day';
  checkWin(s);
}

// ───────── 투표 ─────────

export const canVote = (s, p) => s.phase === 'vote' && p.alive && p.silencedDay !== s.day && !(p.id in s.votes);

export function beginVote(s) {
  if (s.phase !== 'day') return;
  Object.assign(s, { phase: 'vote', votes: {}, tally: null, timerEnd: null });
}

export function submitVote(s, id, target) {
  const p = find(s, id);
  if (!p || !canVote(s, p)) return false;
  if (target !== null) {
    const t = find(s, target);
    if (!t || !t.alive || t.id === p.id) return false;
  }
  s.votes[id] = target;
  return true;
}

export function resolveVote(s) {
  if (s.phase !== 'vote') return;
  const count = {};
  for (const [vid, tid] of Object.entries(s.votes)) {
    const v = find(s, Number(vid));
    if (tid === null || !v?.alive || !find(s, tid)?.alive) continue;
    count[tid] = (count[tid] || 0) + (v.role === 'politician' ? 2 : 1);
  }
  s.tally = Object.entries(count).map(([id, votes]) => ({ id: Number(id), votes })).sort((a, b) => b.votes - a.votes);
  const top = s.tally[0]?.votes || 0;
  const tied = s.tally.filter(x => x.votes === top).map(x => x.id);
  let target = null;
  const news = [];
  if (!top) news.push('아무도 표를 받지 않아 처형이 없습니다.');
  else if (tied.length === 1) target = tied[0];
  else {
    const mayor = s.players.find(p => p.alive && p.role === 'mayor');
    const pick = mayor && s.votes[mayor.id];
    if (pick != null && tied.includes(pick)) { target = pick; news.push('동점! 이장의 결정으로 처형 대상이 정해졌습니다.'); }
    else news.push('동점이라 아무도 처형되지 않았습니다.');
  }
  s.phase = 'result';
  if (target !== null) {
    const t = find(s, target);
    const lawyer = s.players.find(p => p.alive && p.role === 'lawyer' && p.client === t.id && !p.used.defend);
    if (lawyer) {
      lawyer.used.defend = true;
      news.push(`⚖️ 변호사의 변론으로 ${t.name}님의 처형이 무효가 되었습니다!`);
    } else if (t.role === 'clown') {
      t.alive = false;
      news.push(`${t.name}님이 처형되었습니다… 그런데 광대였습니다! 🤡`);
      s.news = news;
      s.log.push(...news.map(n => `${s.day}일째 낮 · ${n}`));
      return end(s, 'clown');
    } else {
      t.alive = false;
      news.push(`${t.name}님이 처형되었습니다. 소속: ${TEAM_NAME[teamOf(t)]}`);
    }
  }
  s.news = news;
  s.log.push(...news.map(n => `${s.day}일째 낮 · ${n}`));
  checkWin(s);
}

// ───────── 승패와 탐정 ─────────

export function end(s, winner) {
  Object.assign(s, { phase: 'ended', winner, timerEnd: null });
}

export function checkWin(s) {
  if (s.phase === 'ended' || s.phase === 'detective' || s.phase === 'lobby') return;
  const living = alive(s);
  const m = living.filter(p => teamOf(p) === 'mafia').length;
  if (m === 0) return end(s, 'citizen');
  if (m >= living.length - m) {
    if (s.players.some(p => p.role === 'detective' && !p.left)) {
      s.phase = 'detective';
      s.timerEnd = null;
      s.news = [...s.news, '마피아가 승리 조건을 채웠습니다… 하지만 탐정의 마지막 추리가 남았습니다! 🔍'];
    } else end(s, 'mafia');
  }
}

export function submitGuess(s, id, target) {
  const p = find(s, id);
  const t = find(s, target);
  if (s.phase !== 'detective' || !p || p.role !== 'detective' || !t || t.id === p.id) return false;
  s.guess = { by: p.id, target: t.id, right: t.role === 'boss' };
  s.news = [`탐정 ${p.name}님의 지목: ${t.name}님… ${s.guess.right ? '정답! 보스를 찾아냈습니다!' : '틀렸습니다.'}`];
  s.log.push(`최종 추리 · ${s.news[0]}`);
  end(s, s.guess.right ? 'citizen' : 'mafia');
  return true;
}

export function skipGuess(s) {
  if (s.phase !== 'detective') return;
  s.news = ['탐정이 추리하지 않았습니다.'];
  end(s, 'mafia');
}

// ───────── 유령 쪽지 ─────────

const canNote = (s, p) => !p.alive && !p.left && s.settings.ghostNotes && s.day >= 1
  && !['lobby', 'ended'].includes(s.phase) && p.noteDay !== s.day;

export function sendNote(s, fromId, toId, text) {
  const p = find(s, fromId), t = find(s, toId);
  text = String(text ?? '').trim();
  if (!p || !t || !canNote(s, p) || !t.alive || !text || text.length > 30) return false;
  p.noteDay = s.day;
  msg(t, s.day, `💌 익명의 쪽지: ${text}`);
  return true;
}

// ───────── 밤 쪽지: 마피아는 팀 대화, 그 외는 개인 메모 ─────────

export const CHAT_MAX = 50, CHAT_LIMIT = 300;

export function sendChat(s, id, text) {
  const p = find(s, id);
  text = String(text ?? '').trim();
  if (!p || s.phase !== 'night' || !p.alive || !text || text.length > CHAT_MAX) return false;
  const list = teamOf(p) === 'mafia' ? (s.mafiaChat ??= []) : (p.memo ??= []);
  if (list.length >= CHAT_LIMIT) return false;
  list.push({ day: s.day, from: p.id, text });
  return true;
}

// 습격 담당자가 지금 고르고 있는 사람 (마피아에게만 보임)
export function setAim(s, id, target) {
  if (s.phase !== 'night' || killerOf(s)?.id !== id || s.nightSubs[id]) return false;
  const t = find(s, target);
  if (!t || !t.alive || teamOf(t) === 'mafia') return false;
  s.aim = t.id;
  return true;
}

// 이번 판에 들어간 직업 목록 (누가 무엇인지는 없음)
function guideOf(s) {
  if (!s.lineup || s.phase === 'lobby') return null;
  return ['mafia', 'citizen', 'neutral'].map(team => {
    const roles = s.lineup.filter(r => ROLES[r].team === team);
    return { team, teamName: TEAM_NAME[team], count: roles.length, roles: roles.map(r => ({ name: ROLES[r].name, desc: ROLES[r].desc })) };
  }).filter(g => g.count);
}

const chatView = (s, list, me) => (list || []).map(m => ({ day: m.day, name: find(s, m.from)?.name ?? '?', text: m.text, mine: m.from === me }));

// ───────── 화면 데이터 ─────────

const pub = p => ({ id: p.id, name: p.name });

export function viewFor(s, id, connected, now = Date.now()) {
  const ended = s.phase === 'ended';
  const done = p => s.phase === 'night' ? !!s.nightSubs[p.id]
    : s.phase === 'vote' ? p.id in s.votes || (p.alive && p.silencedDay === s.day) : false; // 협박 대상이 드러나지 않게
  const need = s.phase === 'night' ? alive(s) : s.phase === 'vote' ? alive(s).filter(p => p.silencedDay !== s.day) : [];
  const v = {
    code: s.code, phase: s.phase, day: s.day, winner: s.winner, guess: s.guess,
    news: s.news, log: s.log, settings: s.settings,
    timerLeft: s.timerEnd ? Math.max(0, s.timerEnd - now) : null,
    players: s.players.map(p => ({
      ...pub(p), alive: p.alive, left: !!p.left, done: done(p), on: connected.has(p.id),
      ...(ended ? { roleName: ROLES[p.role].name, team: teamOf(p) } : {}),
    })),
    doneCount: need.filter(done).length, needCount: need.length,
    tally: s.tally && s.tally.map(x => ({ ...x, name: find(s, x.id).name })),
    ...(ended ? { mafiaChat: chatView(s, s.mafiaChat, null) } : {}),
    guide: guideOf(s),
    lineup: s.phase === 'lobby' && s.players.length >= MIN_PLAYERS ? compose(s.players.length).map(r => ROLES[r].name) : null,
  };
  const p = id == null ? null : find(s, id);
  if (!p) return v;
  const names = list => list.map(i => pub(find(s, i)));
  v.me = p.role ? {
    id: p.id, name: p.name, role: p.role, roleName: ROLES[p.role].name, desc: ROLES[p.role].desc,
    team: teamOf(p), teamName: TEAM_NAME[teamOf(p)], alive: p.alive,
  } : { id: p.id, name: p.name };
  v.mates = p.role && teamOf(p) === 'mafia'
    ? s.players.filter(x => x.id !== p.id && teamOf(x) === 'mafia').map(x => ({ ...pub(x), roleName: ROLES[x.role].name, alive: x.alive }))
    : [];
  v.submitted = !!s.nightSubs[p.id];
  v.tasks = v.submitted ? [] : nightTasks(s, p).map(t => ({ ...t, targets: names(t.targets) }));
  v.msgs = p.msgs;
  const mafia = p.role && teamOf(p) === 'mafia';
  v.chat = p.role ? chatView(s, mafia ? s.mafiaChat : p.memo, p.id) : [];
  v.canChat = s.phase === 'night' && p.alive && !!p.role;
  if (mafia) {
    const k = killerOf(s), t = s.aim != null ? find(s, s.aim) : null;
    v.aim = t ? { by: k?.name ?? '', target: t.name } : null;
    v.isKiller = k?.id === p.id;
  }
  v.canVote = canVote(s, p);
  v.silenced = s.phase === 'vote' && p.alive && p.silencedDay === s.day;
  v.voted = p.id in s.votes ? s.votes[p.id] : undefined;
  v.voteTargets = v.canVote ? names(ids(alive(s).filter(x => x.id !== p.id))) : [];
  v.canNote = canNote(s, p);
  v.noteTargets = v.canNote ? names(ids(alive(s))) : [];
  v.guessing = s.phase === 'detective' && p.role === 'detective';
  v.guessTargets = v.guessing ? names(ids(s.players.filter(x => x.id !== p.id))) : [];
  return v;
}

// 같은 사람들로 대기실로 돌아간다
export function resetGame(s) {
  for (const p of s.players) Object.assign(p, { role: null, alive: false, used: {}, msgs: [], memo: [], left: false });
  s.players = s.players.filter(p => !p.kicked);
  Object.assign(s, { phase: 'lobby', day: 0, news: [], log: [], tally: null, winner: null, guess: null,
    nightSubs: {}, votes: {}, firstVictim: null, timerEnd: null, mafiaChat: [], aim: null, lineup: null });
}
