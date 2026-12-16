import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beginNight, nightTasks, submitNight, resolveNight, find } from '../src/game.js';
import { setup, pid, byRole } from './helpers.js';

// 마피아 2 + 시민 다수: 승패가 바로 나지 않게 충분한 인원
const BASE = ['assassin', 'boss', 'cop', 'doctor', 'bodyguard', 'soldier', 'detective', 'medium', 'priest', 'graverobber'];

// 모든 플레이어가 picks(없으면 첫 대상, 습격은 지정할 때만)로 제출하고 밤을 끝낸다
function night(s, picks = {}) {
  beginNight(s);
  for (const p of s.players.filter(p => p.alive)) {
    const tasks = nightTasks(s, p);
    const mine = {};
    for (const t of tasks) mine[t.key] = (picks[p.id]?.[t.key] !== undefined) ? picks[p.id][t.key] : (t.optional || t.key === 'kill' ? null : t.targets[0]);
    submitNight(s, p.id, mine);
  }
  resolveNight(s);
}

test('평범한 시민도 밤에 할 일이 있다(가짜 선택)', () => {
  const s = setup(BASE);
  beginNight(s);
  const t = nightTasks(s, byRole(s, 'detective'));
  assert.equal(t.length, 1);
  assert.equal(t[0].key, 'decoy');
});

test('암살자가 고른 사람이 탈락한다', () => {
  const s = setup(BASE);
  const victim = pid(s, 'medium');
  night(s, { [pid(s, 'assassin')]: { kill: victim }, [pid(s, 'doctor')]: { heal: pid(s, 'cop') }, [pid(s, 'bodyguard')]: { guard: pid(s, 'cop') } });
  assert.equal(find(s, victim).alive, false);
  assert.equal(s.phase, 'day');
  assert.ok(s.news.some(n => n.includes(find(s, victim).name)));
});

test('의사가 치료하면 아무도 죽지 않는다', () => {
  const s = setup(BASE);
  const victim = pid(s, 'medium');
  night(s, { [pid(s, 'assassin')]: { kill: victim }, [pid(s, 'doctor')]: { heal: victim } });
  assert.equal(find(s, victim).alive, true);
});

test('경호원이 대신 탈락한다', () => {
  const s = setup(BASE);
  const victim = pid(s, 'medium');
  night(s, { [pid(s, 'assassin')]: { kill: victim }, [pid(s, 'doctor')]: { heal: pid(s, 'cop') }, [pid(s, 'bodyguard')]: { guard: victim } });
  assert.equal(find(s, victim).alive, true);
  assert.equal(byRole(s, 'bodyguard').alive, false);
});

test('군인은 한 번 버티고 두 번째에 탈락', () => {
  const s = setup(BASE);
  const sol = pid(s, 'soldier');
  const other = { [pid(s, 'doctor')]: { heal: pid(s, 'cop') }, [pid(s, 'bodyguard')]: { guard: pid(s, 'cop') } };
  night(s, { ...other, [pid(s, 'assassin')]: { kill: sol } });
  assert.equal(find(s, sol).alive, true);
  night(s, { [pid(s, 'doctor')]: { heal: pid(s, 'medium') }, [pid(s, 'bodyguard')]: { guard: pid(s, 'medium') }, [pid(s, 'assassin')]: { kill: sol } });
  assert.equal(find(s, sol).alive, false);
});

test('경찰: 보스는 마피아가 아님, 암살자는 마피아팀', () => {
  const s = setup(BASE);
  const cop = byRole(s, 'cop');
  night(s, { [cop.id]: { investigate: pid(s, 'boss') } });
  assert.match(cop.msgs.at(-1).text, /마피아가 아님/);
  night(s, { [cop.id]: { investigate: pid(s, 'assassin') } });
  assert.match(cop.msgs.at(-1).text, /마피아팀/);
});

test('의사는 같은 사람을 이틀 연속 고를 수 없다', () => {
  const s = setup(BASE);
  const doc = byRole(s, 'doctor');
  const t = pid(s, 'cop');
  night(s, { [doc.id]: { heal: t } });
  beginNight(s);
  assert.ok(!nightTasks(s, doc).find(x => x.key === 'heal').targets.includes(t));
});

test('잘못된 대상·중복 제출은 무시된다', () => {
  const s = setup(BASE);
  beginNight(s);
  const a = byRole(s, 'assassin');
  assert.equal(submitNight(s, a.id, { kill: a.id }), false);        // 자기 자신
  assert.equal(submitNight(s, a.id, { kill: pid(s, 'boss') }), false); // 마피아 동료
  assert.equal(submitNight(s, a.id, { kill: 999 }), false);
  assert.equal(submitNight(s, a.id, { kill: pid(s, 'cop') }), true);
  assert.equal(submitNight(s, a.id, { kill: pid(s, 'doctor') }), false); // 두 번째
  assert.equal(s.nightSubs[a.id].kill, pid(s, 'cop'));
});

test('죽은 사람은 밤에 제출할 수 없다', () => {
  const s = setup(BASE);
  const m = byRole(s, 'medium');
  m.alive = false;
  beginNight(s);
  assert.deepEqual(nightTasks(s, m), []);
  assert.equal(submitNight(s, m.id, { decoy: pid(s, 'cop') }), false);
});

test('미제출자가 있어도 밤이 끝난다', () => {
  const s = setup(BASE);
  beginNight(s);
  resolveNight(s);
  assert.equal(s.phase, 'day');
  assert.equal(s.players.filter(p => p.alive).length, BASE.length);
});

test('도굴꾼은 마피아에게 처음 죽은 사람의 역할을 물려받는다', () => {
  const s = setup(BASE);
  const gr = byRole(s, 'graverobber');
  night(s, { [pid(s, 'assassin')]: { kill: pid(s, 'cop') }, [pid(s, 'doctor')]: { heal: pid(s, 'medium') }, [pid(s, 'bodyguard')]: { guard: pid(s, 'medium') } });
  assert.equal(gr.role, 'cop');
  assert.ok(gr.msgs.some(m => m.text.includes('경찰')));
});

test('영매는 탈락자의 역할을 알아낸다', () => {
  const s = setup(BASE);
  const cop = byRole(s, 'cop');
  cop.alive = false;
  const md = byRole(s, 'medium');
  night(s, { [md.id]: { reveal: cop.id } });
  assert.match(md.msgs.at(-1).text, /경찰/);
});

test('성직자 부활은 한 번만', () => {
  const s = setup(BASE);
  const pr = byRole(s, 'priest');
  const cop = byRole(s, 'cop');
  cop.alive = false;
  night(s, { [pr.id]: { revive: cop.id } });
  assert.equal(cop.alive, true);
  assert.ok(s.news.some(n => n.includes('부활')));
  cop.alive = false;
  beginNight(s);
  assert.equal(nightTasks(s, pr)[0].key, 'decoy');
});

test('암살자가 죽으면 보스가 습격을 고른다', () => {
  const s = setup(BASE);
  byRole(s, 'assassin').alive = false;
  beginNight(s);
  assert.ok(nightTasks(s, byRole(s, 'boss')).some(t => t.key === 'kill'));
});

test('기자는 한 번 역할을 모두에게 공개한다', () => {
  const s = setup(['assassin', 'boss', 'reporter', 'cop', 'doctor', 'soldier', 'medium', 'priest']);
  const r = byRole(s, 'reporter');
  night(s, { [r.id]: { scoop: pid(s, 'boss') } });
  assert.ok(s.news.some(n => n.includes('보스')));
  beginNight(s);
  assert.equal(nightTasks(s, r)[0].key, 'decoy');
});

test('자경단 처치, 협박, 스파이 조사', () => {
  const s = setup(['assassin', 'boss', 'spy', 'blackmailer', 'vigilante', 'cop', 'doctor', 'soldier', 'medium', 'priest', 'mayor', 'politician']);
  const v = byRole(s, 'vigilante'), spy = byRole(s, 'spy');
  night(s, { [v.id]: { shoot: pid(s, 'blackmailer') },
             [pid(s, 'blackmailer')]: { blackmail: pid(s, 'mayor') },
             [spy.id]: { check: pid(s, 'cop') } });
  assert.equal(byRole(s, 'blackmailer').alive, false);
  assert.equal(byRole(s, 'mayor').silencedDay, s.day);
  assert.match(spy.msgs.at(-1).text, /경찰/);
});

test('간호사는 의사가 모두 죽으면 치료할 수 있다', () => {
  const s = setup(['assassin', 'boss', 'doctor', 'nurse', 'cop', 'soldier', 'medium', 'priest']);
  const n = byRole(s, 'nurse');
  beginNight(s);
  assert.equal(nightTasks(s, n)[0].key, 'decoy');
  byRole(s, 'doctor').alive = false;
  beginNight(s);
  assert.equal(nightTasks(s, n)[0].key, 'heal');
});
