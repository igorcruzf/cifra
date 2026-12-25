// Cifra: regras pelo log de eventos da biblioteca de salas (sem rede).
const test = require('node:test');
const assert = require('node:assert');
const Salas = require('../vendor/salas.js');
const C = require('../game.js');
const WORDS = require('../palavras.js');

const GAME = C.definition(WORDS);

function table(names) {
  const events = [];
  let ts = 0;
  let seq = 0;
  const push = (type, by, data) => {
    const ev = { id: `ev${String(++seq).padStart(4, '0')}`, ts: ++ts, by, type, data };
    events.push(ev);
    const d = Salas.derive(GAME, events);
    if (d.rejected.has(ev.id)) {
      events.pop();
      throw new Error(d.rejected.get(ev.id));
    }
    return d;
  };
  const ids = names.map((n) => n.toLowerCase());
  push('$create', ids[0], {});
  ids.forEach((id, i) => push('$join', id, { name: names[i] }));
  const t = {
    ids,
    act: (by, type, data = {}) => push(type, by, type.startsWith('$') ? data : { step: t.st.step, ...data }),
    get d() { return Salas.derive(GAME, events); },
    get st() { return t.d.state; },
    view: (pid) => C.viewFor(t.st, pid, t.d.roster, () => true),
    member: (team, notEnc) => t.st.teams[team].find((id) => !(notEnc && id === t.st.enc[team]) && !t.d.roster.get(id).left),
    clues() {
      for (const team of C.TEAMS) t.act(t.st.enc[team], 'clues', { texts: ['um', 'dois', 'tres'] });
    },
    /** Decifra o código do time da vez: own/opp = true acerta, false erra. */
    decode(own, opp) {
      const team = t.st.cur;
      const code = t.st.codes[team];
      const wrong = [code[1], code[0], code[2]];
      if (t.st.round > 1) t.act(t.member(C.other(team)), 'code', { kind: 'opp', code: opp ? code : wrong });
      t.act(t.member(team, true), 'code', { kind: 'own', code: own ? code : wrong });
      t.act(t.member(team), 'continue');
    },
  };
  return t;
}

test('times, começo e o que cada um vê', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  assert.deepEqual(t.st.teams, { A: ['ana', 'caio'], B: ['bia', 'duda'] });
  assert.throws(() => t.act('bia', 'start'), /organiza/);
  t.act('bia', 'team', { team: 'A' });
  assert.throws(() => t.act('ana', 'start'), /pelo menos 2/);
  t.act('bia', 'team', { team: 'B' });
  t.act('ana', 'start');
  assert.equal(t.st.phase, 'clues');
  assert.equal(t.st.round, 1);
  const encA = t.st.enc.A;
  const notEncA = t.st.teams.A.find((x) => x !== encA);
  const vEnc = t.view(encA);
  assert.equal(vEnc.myCode.length, 3);
  assert.ok(C.validCode(vEnc.myCode));
  assert.equal(t.view(notEncA).myCode, null);
  assert.deepEqual(t.view(notEncA).myWords, t.st.words.A);
  assert.equal(t.view('bia').myWords.length, 4);
  assert.notDeepEqual(t.view('bia').myWords, t.st.words.A);
  assert.equal(t.view('bia').words, null, 'palavras do outro time só no fim');
  assert.equal(new Set([...t.st.words.A, ...t.st.words.B]).size, 8);
});

test('trocar palavras uma vez, antes da pista', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  const before = t.st.words.A;
  t.act('caio', 'rewords');
  assert.notDeepEqual(t.st.words.A, before);
  assert.throws(() => t.act('ana', 'rewords'), /já trocou/);
  t.act(t.st.enc.B, 'clues', { texts: ['a', 'b', 'c'] });
  assert.throws(() => t.act('duda', 'rewords'), /já foram dadas/);
});

test('rodada 1 sem interceptação; pistas só aparecem na vez do time', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  assert.throws(() => t.act(t.member('A', true), 'clues', { texts: ['a', 'b', 'c'] }), /cifrador/);
  assert.throws(() => t.act(t.st.enc.A, 'clues', { texts: ['a', '', 'c'] }), /3 pistas/);
  t.act(t.st.enc.A, 'clues', { texts: ['mar', 'sol', 'lua'] });
  assert.equal(t.view('bia').clues, null);
  assert.equal(t.view('bia').cluesDone.A, true);
  t.act(t.st.enc.B, 'clues', { texts: ['x', 'y', 'z'] });
  assert.equal(t.st.phase, 'guess');
  assert.deepEqual(t.view('bia').clues, ['mar', 'sol', 'lua']);
  assert.throws(() => t.act('bia', 'code', { kind: 'opp', code: [1, 2, 3] }), /primeira rodada/);
  assert.throws(() => t.act(t.st.enc.A, 'code', { kind: 'own', code: [1, 2, 3] }), /viu o código/);
  assert.throws(() => t.act(t.member('A', true), 'code', { kind: 'own', code: [1, 1, 3] }), /diferente/);
  t.act(t.member('A', true), 'code', { kind: 'own', code: t.st.codes.A });
  assert.equal(t.st.phase, 'reveal');
  assert.equal(t.st.last.ownOk, true);
  t.act('bia', 'continue');
  assert.equal(t.st.cur, 'B');
  assert.deepEqual(t.view('ana').clues, ['x', 'y', 'z']);
});

test('duas interceptações vencem; cifrador gira', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Fábio']);
  t.act('ana', 'start');
  const encs = [];
  t.clues(); encs.push(t.st.enc.A); t.decode(true); t.decode(true);
  assert.equal(t.st.round, 2);
  t.clues(); encs.push(t.st.enc.A); t.decode(true, false); t.decode(true, true);
  assert.equal(t.st.tokens.A.int, 1);
  t.clues(); encs.push(t.st.enc.A); t.decode(true, false); t.decode(true, true);
  assert.equal(t.st.phase, 'end');
  assert.deepEqual(t.st.result, { winner: 'A', why: 'int' });
  assert.equal(new Set(encs).size, 3, 'três pessoas do time A cifraram');
  assert.equal(t.view('bia').words.A.length, 4);
});

test('duas falhas perdem; empate vai para pontos e desempate', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  t.clues(); t.decode(false); t.decode(true);
  t.clues(); t.decode(false, false); t.decode(true, false);
  assert.equal(t.st.phase, 'end');
  assert.deepEqual(t.st.result, { winner: 'B', why: 'mis' });

  const u = table(['Ana', 'Bia', 'Caio', 'Duda']);
  u.act('ana', 'start');
  for (let r = 0; r < C.ROUNDS; r++) {
    u.clues(); u.decode(true, false); u.decode(true, false);
  }
  assert.equal(u.st.phase, 'tiebreak');
  assert.throws(() => u.act('bia', 'tiebreak', { winner: 'A' }), /organiza/);
  u.act('ana', 'revealWords');
  u.act('ana', 'tiebreak', { winner: 'empate' });
  assert.deepEqual(u.st.result, { winner: null, why: 'palavras' });
  u.act('ana', 'start');
  assert.equal(u.st.round, 1);
  assert.deepEqual(u.st.tokens, { A: { int: 0, mis: 0 }, B: { int: 0, mis: 0 } });
});

test('cifrador sai: passa para outra pessoa; time vazio perde', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva']);
  t.act('ana', 'start');
  const enc = t.st.enc.A;
  t.act(enc, '$leave', { player: enc });
  assert.notEqual(t.st.enc.A, enc);
  assert.ok(t.st.teams.A.includes(t.st.enc.A));
  t.clues();
  assert.equal(t.st.phase, 'guess');
  // o outro do time A também sai: sobrou só o cifrador, ele mesmo pode responder
  const rest = t.member('A', true);
  t.act(rest, '$leave', { player: rest });
  t.act(t.st.enc.A, 'code', { kind: 'own', code: t.st.codes.A });
  assert.equal(t.st.phase, 'reveal');
  t.act('bia', 'continue');
  for (const id of t.st.teams.B) t.act(id, '$leave', { player: id });
  assert.equal(t.st.phase, 'end');
  assert.equal(t.st.result.winner, 'A');
});

test('passar a vez de cifrador e palpite atrasado', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Fábio']);
  t.act('ana', 'start');
  const enc = t.st.enc.B;
  assert.throws(() => t.act('caio', 'passEnc', { team: 'B' }), /próprio time/);
  t.act('ana', 'passEnc', { team: 'B' });
  assert.notEqual(t.st.enc.B, enc);
  const step = t.st.step;
  t.clues();
  assert.throws(() => t.act(t.member('A', true), 'code', { kind: 'own', code: [1, 2, 3], step }), /já passou/);
});

test('palpite do outro time fica escondido até a revelação', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  t.clues(); t.decode(true); t.decode(true);
  t.clues();
  t.act('bia', 'code', { kind: 'opp', code: [1, 2, 3] });
  assert.deepEqual(t.view('duda').guess.opp.code, [1, 2, 3]);
  assert.equal(t.view(t.st.enc.A).guess.opp.code, null);
  assert.equal(t.view(t.st.enc.A).guess.opp.by, 'bia');
});

test('passar a vez não deixa quem viu o código responder', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Eva', 'Fábio']);
  t.act('ana', 'start');
  const enc = t.st.enc.A;
  const [mate, third] = t.st.teams.A.filter((x) => x !== enc);
  assert.throws(() => t.act(mate, 'passEnc', { team: 'A' }), /ainda está aqui/);
  t.act(mate, '$away', { player: enc });
  t.act(mate, 'passEnc', { team: 'A' });
  const now = t.st.enc.A;
  assert.notEqual(now, enc);
  t.act(now, 'clues', { texts: ['a', 'b', 'c'] });
  t.act(t.st.enc.B, 'clues', { texts: ['a', 'b', 'c'] });
  t.act(enc, '$back', {});
  const fresh = [mate, third].find((x) => x !== now);
  assert.equal(t.view(enc).canOwn, false);
  assert.equal(t.view(now).canOwn, false);
  assert.equal(t.view(fresh).canOwn, true);
  assert.throws(() => t.act(enc, 'code', { kind: 'own', code: [1, 2, 3] }), /viu o código/);
});

test('desempate: palavras só aparecem quando quem organiza revela', () => {
  const u = table(['Ana', 'Bia', 'Caio', 'Duda']);
  u.act('ana', 'start');
  for (let r = 0; r < C.ROUNDS; r++) { u.clues(); u.decode(true, false); u.decode(true, false); }
  assert.equal(u.view('bia').words, null);
  assert.throws(() => u.act('ana', 'tiebreak', { winner: 'A' }), /Revele/);
  u.act('ana', 'revealWords');
  assert.equal(u.view('bia').words.A.length, 4);
});

test('o time que decifra primeiro reveza a cada rodada; partidas antigas seguem com o Vermelho', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start', { alternate: true });
  const order = [];
  for (let r = 1; r <= 3; r++) {
    t.clues();
    order.push(t.st.cur, t.view('ana').first);
    t.decode(true, false);
    order.push(t.st.cur);
    t.decode(true, false);
  }
  // rodada 1: A, depois B; rodada 2: B, depois A; rodada 3: A, depois B
  assert.deepEqual(order, ['A', 'A', 'B', 'B', 'B', 'A', 'A', 'A', 'B']);

  // log de antes da mudança (start sem `alternate`): o Vermelho sempre começa
  const old = table(['Ana', 'Bia', 'Caio', 'Duda']);
  old.act('ana', 'start');
  old.clues();
  old.decode(true, false);
  old.decode(true, false);
  old.clues();
  assert.equal(old.st.cur, 'A');
});

test('encerrar a partida: só quem organiza, em qualquer fase da partida, sem vencedor', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  assert.throws(() => t.act('ana', 'finish'), /Não tem partida rolando/);
  const ended = (tokens) => {
    assert.throws(() => t.act('bia', 'finish'), /organiza/);
    t.act('ana', 'finish');
    assert.equal(t.st.phase, 'end');
    assert.deepEqual(t.st.result, { winner: null, why: 'encerrada' });
    assert.deepEqual(t.st.tokens, tokens, 'as fichas ficam como estavam');
    assert.equal(t.view('bia').words.A.length, 4, 'as palavras dos dois times aparecem');
    assert.throws(() => t.act('ana', 'finish'), /Não tem partida rolando/);
  };
  const none = { int: 0, mis: 0 };

  t.act('ana', 'start');
  assert.equal(t.st.phase, 'clues');
  ended({ A: none, B: none });

  t.act('ana', 'start');
  t.clues();
  t.decode(false);
  assert.equal(t.st.phase, 'guess');
  t.act(t.member('B', true), 'code', { kind: 'own', code: t.st.codes.B });
  assert.equal(t.st.phase, 'reveal');
  ended({ A: { int: 0, mis: 1 }, B: none });

  t.act('ana', 'start');
  for (let r = 0; r < C.ROUNDS; r++) {
    t.clues();
    t.decode(true, false);
    t.decode(true, false);
  }
  assert.equal(t.st.phase, 'tiebreak');
  ended({ A: none, B: none });
});

test('palpite de quem ainda não sabia que a partida foi encerrada não vale', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  t.clues();
  const { step } = t.st;
  t.act('ana', 'finish');
  assert.throws(() => t.act('bia', 'code', { kind: 'own', code: [1, 2, 3], step }), /já passou/);
  assert.equal(t.st.log.length, 0);
});

test('encerrar com a última revelação da rodada na tela: se ela decidiu a partida, vale', () => {
  /** O time A erra o próprio código em toda rodada; para na revelação de número `stop`, sem continuar. */
  const until = (stop) => {
    const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
    t.act('ana', 'start');
    for (let n = 1; n <= stop; n++) {
      if (t.st.phase === 'clues') t.clues();
      const team = t.st.cur;
      const code = t.st.codes[team];
      const wrong = [code[1], code[0], code[2]];
      if (t.st.round > 1) t.act(t.member(C.other(team)), 'code', { kind: 'opp', code: wrong });
      t.act(t.member(team, true), 'code', { kind: 'own', code: team === 'A' ? wrong : code });
      if (n < stop) t.act(t.member(team), 'continue');
    }
    t.act('ana', 'finish');
    return t.st.result;
  };
  const early = { winner: null, why: 'encerrada' };
  assert.deepEqual(until(2), early, 'uma falha só não decide');
  assert.deepEqual(until(3), early, 'falta o outro time revelar');
  assert.deepEqual(until(4), { winner: 'B', why: 'mis' });
});

test('a versão muda com a regra e com a lista de palavras', () => {
  assert.equal(Math.floor(GAME.version / 100000), 3);
  assert.equal(C.definition([...WORDS]).version, GAME.version);
  assert.notEqual(C.definition([...WORDS.slice(1), 'girafa-de-pelúcia']).version, GAME.version);
  assert.notEqual(C.definition([WORDS[1], WORDS[0], ...WORDS.slice(2)]).version, GAME.version, 'a ordem também conta: as palavras viajam pelo índice');
});
