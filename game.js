// Cifra — regras para a biblioteca de salas (vendor/salas.js).
//
// Dois times, cada um com 4 palavras-chave secretas numeradas de 1 a 4. A cada rodada, o
// cifrador de cada time recebe um código de 3 dígitos (ex.: 3-1-4) e dá 3 pistas, uma por dígito.
// O próprio time tenta acertar o código; a partir da 2ª rodada, o outro time tenta interceptar.
// Duas interceptações: o time vence. Duas falhas de comunicação: o time perde.
//
// A partida é um log de eventos que todo celular aplica igual. Códigos e palavras ficam no estado
// de todos, mas cada tela só mostra o que a pessoa pode ver (viewFor). Toda ação leva `step`:
// toque de uma fase que já passou é recusado.
(function (root) {
  'use strict';

  const TEAMS = ['A', 'B'];
  const MIN_PER_TEAM = 2;
  const MAX_PLAYERS = 16;
  const ROUNDS = 8;
  const CLUE_MAX = 40;
  const RULES = 2;
  /** As fases da partida. Fora delas, a sala está na espera (`lobby`) ou no fim (`end`). */
  const LIVE = ['clues', 'guess', 'reveal', 'tiebreak'];
  const other = (t) => (t === 'A' ? 'B' : 'A');
  /**
   * Time que decifra primeiro na rodada. Partidas começadas com `alternate` revezam (Vermelho nas
   * ímpares, Amarelo nas pares); as começadas antes disso seguem sempre com o Vermelho, para o
   * histórico delas continuar batendo com as regras.
   */
  const firstTeam = (round, alternate) => (alternate && round % 2 === 0 ? 'B' : 'A');

  class GameError extends Error {}
  const fail = (msg) => {
    throw new GameError(msg);
  };

  /**
   * Quem do time pode responder o próprio código: quem está presente e não segurou o código nesta
   * rodada. Se não sobrar ninguém (time reduzido), quem estiver presente responde.
   */
  function answerers(st, roster, t) {
    const m = st.teams[t].filter((id) => roster.get(id) && !roster.get(id).left);
    const here = m.filter((id) => !roster.get(id).away);
    const fresh = here.filter((id) => !(st.saw[t] || []).includes(id));
    return fresh.length ? fresh : here.length ? here : m;
  }

  const validCode = (c) => Array.isArray(c) && c.length === 3 && c.every((n) => Number.isInteger(n) && n >= 1 && n <= 4) && new Set(c).size === 3;
  const same = (a, b) => !!a && !!b && a.every((n, i) => n === b[i]);

  /** Um número que muda quando a lista de palavras muda. */
  function bankPrint(words) {
    let h = 0;
    for (const w of words) for (let i = 0; i < w.length; i++) h = (h * 31 + w.charCodeAt(i)) >>> 0;
    return h % 100000;
  }

  /** `words`: a lista de palavras. No estado da partida só vão os índices dela. */
  function definition(words) {
    const next = (st, phase) => {
      st.phase = phase;
      st.step += 1;
    };
    const left = (ctx, id) => !ctx.roster.get(id) || ctx.roster.get(id).left;
    const members = (st, ctx, t) => st.teams[t].filter((id) => !left(ctx, id));
    const teamOf = (st, id) => TEAMS.find((t) => st.teams[t].includes(id)) || null;

    function pickWords(st, ctx, t) {
      const current = new Set([...(st.words.A || []), ...(st.words.B || [])]);
      let pool = [];
      for (let i = 0; i < words.length; i++) if (!current.has(i) && !st.usedWords.includes(i)) pool.push(i);
      if (pool.length < 4) {
        // usou o banco todo nesta sala: recomeça (sem repetir as palavras em jogo)
        st.usedWords = [];
        pool = [];
        for (let i = 0; i < words.length; i++) if (!current.has(i)) pool.push(i);
      }
      const w = ctx.shuffle(pool).slice(0, 4);
      st.words[t] = w;
      st.usedWords.push(...w);
    }

    function chooseEncoder(st, ctx, t) {
      const m = members(st, ctx, t);
      st.enc[t] = m.length ? m[st.rot[t] % m.length] : null;
    }

    function newRound(st, ctx) {
      st.round += 1;
      for (const t of TEAMS) {
        chooseEncoder(st, ctx, t);
        st.rot[t] += 1;
        st.codes[t] = ctx.shuffle([1, 2, 3, 4]).slice(0, 3);
        st.clues[t] = null;
        st.saw[t] = st.enc[t] ? [st.enc[t]] : [];
      }
      st.cur = null;
      st.guess = { own: null, opp: null };
      st.last = null;
      next(st, 'clues');
    }

    /** Com a rodada completa: `null` se a partida continua; senão, quem venceu e por quê. Sem `winner`, o empate vai para as palavras. */
    function verdict(st) {
      const tk = st.tokens;
      const wins = TEAMS.filter((t) => tk[t].int >= 2 || tk[other(t)].mis >= 2);
      if (wins.length === 1) return { winner: wins[0], why: tk[wins[0]].int >= 2 ? 'int' : 'mis' };
      if (!wins.length && st.round < ROUNDS) return null;
      const score = (t) => tk[t].int - tk[t].mis;
      if (score('A') === score('B')) return { winner: null };
      return { winner: score('A') > score('B') ? 'A' : 'B', why: 'pontos' };
    }

    /** O segundo time da rodada já foi revelado. */
    const roundDone = (st) => st.phase === 'reveal' && st.cur !== firstTeam(st.round, st.alternate);

    function endOfRound(st, ctx) {
      const v = verdict(st);
      if (!v) return newRound(st, ctx);
      if (v.winner) return finish(st, v.winner, v.why);
      st.result = null;
      st.tbShown = false;
      next(st, 'tiebreak');
    }
    function finish(st, winner, why) {
      st.result = { winner, why };
      st.tbShown = false;
      next(st, 'end');
    }

    function startGuessing(st, t) {
      st.cur = t;
      st.guess = { own: null, opp: null };
      next(st, 'guess');
    }

    function maybeReveal(st, ctx) {
      const t = st.cur;
      const needOpp = st.round > 1 && members(st, ctx, other(t)).length > 0;
      if (!st.guess.own || (needOpp && !st.guess.opp)) return;
      const code = st.codes[t];
      const ownOk = same(st.guess.own.code, code);
      const intercepted = !!st.guess.opp && same(st.guess.opp.code, code);
      if (!ownOk) st.tokens[t].mis += 1;
      if (intercepted) st.tokens[other(t)].int += 1;
      const entry = { round: st.round, team: t, enc: st.enc[t], clues: st.clues[t], code, own: st.guess.own, opp: st.guess.opp, ownOk, intercepted };
      st.log.push(entry);
      st.last = entry;
      next(st, 'reveal');
    }

    function startGame(st, ctx) {
      for (const t of TEAMS) {
        st.teams[t] = st.teams[t].filter((id) => !left(ctx, id));
        st.tokens[t] = { int: 0, mis: 0 };
        st.rot[t] = 0;
        st.words[t] = null;
      }
      for (const t of TEAMS) pickWords(st, ctx, t);
      Object.assign(st, { round: 0, log: [], result: null, swapped: { A: false, B: false } });
      st.games += 1;
      newRound(st, ctx);
    }

    /** Quem entra fica no time com menos gente (contando só quem está na sala). */
    function seat(st, ctx, id) {
      if (teamOf(st, id)) return;
      const t = members(st, ctx, 'A').length <= members(st, ctx, 'B').length ? 'A' : 'B';
      st.teams[t].push(id);
    }

    return {
      id: 'cifra',
      // suba RULES quando mudar o resultado de algum evento (celulares com versões diferentes
      // divergiriam). Mudar as palavras também muda a versão, sozinho.
      version: RULES * 100000 + bankPrint(words),
      maxPlayers: MAX_PLAYERS,

      setup() {
        return {
          phase: 'lobby',
          step: 0,
          games: 0,
          teams: { A: [], B: [] },
          words: { A: null, B: null },
          usedWords: [],
          round: 0,
          rot: { A: 0, B: 0 },
          enc: { A: null, B: null },
          codes: { A: null, B: null },
          clues: { A: null, B: null },
          cur: null,
          guess: { own: null, opp: null },
          tokens: { A: { int: 0, mis: 0 }, B: { int: 0, mis: 0 } },
          log: [],
          last: null,
          result: null,
          swapped: { A: false, B: false },
          saw: { A: [], B: [] },
          tbShown: false,
        };
      },

      apply(st, ev, ctx) {
        const pid = ev.by;
        const d = ev.data || {};
        const hostId = () => ctx.roster.host()?.id;
        switch (ev.type) {
          case '$create':
          case '$join':
          case '$back':
            if (!left(ctx, pid)) seat(st, ctx, pid);
            return;
          case '$rename':
          case '$away':
            return;
          case '$leave': {
            const id = d.player;
            const t = teamOf(st, id);
            if (!t) return;
            if (st.phase === 'lobby' || st.phase === 'end' || st.phase === 'tiebreak') {
              st.teams[t] = st.teams[t].filter((x) => x !== id);
              return;
            }
            // na partida o nome fica no time (histórico), mas a pessoa deixa de contar
            if (!members(st, ctx, t).length) return finish(st, other(t), 'saiu');
            if (st.phase === 'clues' && st.enc[t] === id && !st.clues[t]) {
              const m = members(st, ctx, t);
              st.enc[t] = m[st.rot[t] % m.length];
              if (!st.saw[t].includes(st.enc[t])) st.saw[t].push(st.enc[t]);
            }
            if (st.phase === 'guess') maybeReveal(st, ctx);
            return;
          }
        }
        if (d.step !== st.step) fail('Essa fase já passou.');
        const myTeam = teamOf(st, pid);
        switch (ev.type) {
          case 'team': {
            if (st.phase !== 'lobby' && st.phase !== 'end') fail('Só dá para trocar de time antes da partida.');
            if (!TEAMS.includes(d.team)) fail('Time inválido.');
            for (const t of TEAMS) st.teams[t] = st.teams[t].filter((x) => x !== pid);
            st.teams[d.team].push(pid);
            return;
          }
          case 'shuffleTeams': {
            if (pid !== hostId()) fail('Só quem organiza a sala pode sortear os times.');
            if (st.phase !== 'lobby' && st.phase !== 'end') fail('A partida já começou.');
            const people = ctx.shuffle(ctx.roster.present().map((p) => p.id));
            const half = Math.ceil(people.length / 2);
            st.teams = { A: people.slice(0, half), B: people.slice(half) };
            return;
          }
          case 'start': {
            if (pid !== hostId()) fail('Só quem organiza a sala pode começar.');
            if (st.phase !== 'lobby' && st.phase !== 'end') fail('A partida já começou.');
            for (const p of ctx.roster.present()) seat(st, ctx, p.id);
            for (const t of TEAMS) {
              if (members(st, ctx, t).length < MIN_PER_TEAM) fail(`Cada time precisa de pelo menos ${MIN_PER_TEAM} pessoas.`);
            }
            st.alternate = d.alternate === true;
            return startGame(st, ctx);
          }
          case 'rewords': {
            // antes da primeira pista, cada time pode trocar as palavras uma vez
            if (st.phase !== 'clues' || st.round !== 1) fail('Só dá para trocar as palavras antes da primeira pista.');
            if (!myTeam) fail('Você não está em nenhum time.');
            if (st.clues[myTeam]) fail('As pistas do seu time já foram dadas.');
            if (st.swapped[myTeam]) fail('Seu time já trocou as palavras.');
            st.swapped[myTeam] = true;
            pickWords(st, ctx, myTeam);
            return;
          }
          case 'clues': {
            if (st.phase !== 'clues') fail('Agora não.');
            if (!myTeam || st.enc[myTeam] !== pid) fail('Quem dá as pistas é o cifrador do time.');
            if (st.clues[myTeam]) fail('Você já deu as pistas.');
            const texts = Array.isArray(d.texts) ? d.texts.map((x) => String(x || '').trim().slice(0, CLUE_MAX)) : [];
            if (texts.length !== 3 || texts.some((x) => !x)) fail('Escreva as 3 pistas.');
            st.clues[myTeam] = texts;
            if (TEAMS.every((t) => st.clues[t])) startGuessing(st, firstTeam(st.round, st.alternate));
            return;
          }
          case 'passEnc': {
            // o cifrador sumiu: o time passa a vez para a próxima pessoa (o código continua o mesmo)
            if (st.phase !== 'clues') fail('Agora não.');
            const t = d.team;
            if (!TEAMS.includes(t) || st.clues[t]) fail('Agora não.');
            if (myTeam !== t && pid !== hostId()) fail('Só o próprio time (ou quem organiza) passa a vez.');
            const encP = ctx.roster.get(st.enc[t]);
            // quem organiza (de fora do time) pode passar a vez de quem caiu sem ficar ausente
            if ((pid !== hostId() || myTeam === t) && encP && !encP.left && !encP.away) fail('O cifrador ainda está aqui.');
            const m = members(st, ctx, t);
            if (m.length < 2) fail('Não tem para quem passar.');
            const i = m.indexOf(st.enc[t]);
            st.enc[t] = m[(i + 1) % m.length];
            // quem já viu o código nesta rodada não pode responder por ele
            if (!st.saw[t].includes(st.enc[t])) st.saw[t].push(st.enc[t]);
            return;
          }
          case 'code': {
            if (st.phase !== 'guess') fail('Agora não.');
            if (!validCode(d.code)) fail('Escolha um número diferente para cada pista.');
            const t = st.cur;
            if (d.kind === 'own') {
              if (myTeam !== t) fail('Esse palpite é do outro time.');
              if (!answerers(st, ctx.roster, t).includes(pid)) fail('Quem viu o código não pode responder por ele.');
              if (st.guess.own) fail(`${st.guess.own.by === pid ? 'Você' : 'Seu time'} já respondeu.`);
              st.guess.own = { code: d.code, by: pid };
            } else if (d.kind === 'opp') {
              if (st.round === 1) fail('Na primeira rodada ninguém intercepta.');
              if (myTeam !== other(t)) fail('Só o outro time intercepta.');
              if (st.guess.opp) fail('Seu time já tentou interceptar.');
              st.guess.opp = { code: d.code, by: pid };
            } else fail('Palpite inválido.');
            return maybeReveal(st, ctx);
          }
          case 'continue': {
            if (st.phase !== 'reveal') fail('Agora não.');
            if (!myTeam && pid !== hostId()) fail('Agora não.');
            return roundDone(st) ? endOfRound(st, ctx) : startGuessing(st, other(st.cur));
          }
          case 'revealWords': {
            if (st.phase !== 'tiebreak') fail('Agora não.');
            if (pid !== hostId()) fail('Quem organiza revela as palavras.');
            st.tbShown = true;
            return;
          }
          case 'tiebreak': {
            if (st.phase !== 'tiebreak') fail('Agora não.');
            if (pid !== hostId()) fail('Quem organiza marca o resultado.');
            if (!st.tbShown) fail('Revele as palavras primeiro.');
            if (!['A', 'B', 'empate'].includes(d.winner)) fail('Resultado inválido.');
            return finish(st, d.winner === 'empate' ? null : d.winner, 'palavras');
          }
          case 'finish': {
            // Encerrar antes: ninguém vence, e a rodada em andamento não conta. Se a revelação que está na tela já decidiu
            // a partida, ela não foi encerrada antes: acabou.
            if (pid !== hostId()) fail('Só quem organiza a sala encerra a partida.');
            if (!LIVE.includes(st.phase)) fail('Não tem partida rolando.');
            const v = roundDone(st) && verdict(st);
            return v && v.winner ? finish(st, v.winner, v.why) : finish(st, null, 'encerrada');
          }
          case 'lobby': {
            if (pid !== hostId()) fail('Só quem organiza a sala.');
            if (st.phase !== 'end') fail('Agora não.');
            for (const t of TEAMS) st.teams[t] = st.teams[t].filter((id) => !left(ctx, id));
            for (const p of ctx.roster.present()) seat(st, ctx, p.id);
            st.result = null;
            return next(st, 'lobby');
          }
          default:
            fail('Ação desconhecida.');
        }
      },
    };
  }

  /** O que cada celular vê: palavras do próprio time, o código só para o cifrador, pistas só depois de ditas. */
  function viewFor(st, pid, roster, isOnline) {
    const host = roster.host();
    const team = TEAMS.find((t) => st.teams[t].includes(pid)) || null;
    const over = st.phase === 'end' || st.phase === 'tiebreak';
    const wordsOpen = st.phase === 'end' || (st.phase === 'tiebreak' && st.tbShown);
    const person = (id) => {
      const p = roster.get(id);
      return { id, name: p ? p.name : 'Alguém', left: !p || !!p.left, away: !!(p && p.away), online: !!(p && !p.left && isOnline(id)) };
    };
    const isEnc = team && st.enc[team] === pid && st.phase !== 'lobby' && !over;
    return {
      me: pid,
      hostId: host ? host.id : null,
      phase: st.phase,
      step: st.step,
      first: firstTeam(st.round, st.alternate),
      players: roster.active().map((p) => ({ ...person(p.id), team: TEAMS.find((t) => st.teams[t].includes(p.id)) || null })),
      teams: { A: st.teams.A.map(person), B: st.teams.B.map(person) },
      team,
      round: st.round,
      rounds: ROUNDS,
      enc: { ...st.enc },
      isEnc: !!isEnc,
      myWords: team && st.words[team] ? st.words[team] : null,
      words: wordsOpen ? { ...st.words } : null,
      tbShown: !!st.tbShown,
      canOwn: st.phase === 'guess' && team === st.cur && answerers(st, roster, team).includes(pid),
      myCode: isEnc && st.phase !== 'reveal' ? st.codes[team] : null,
      cluesDone: { A: !!st.clues.A, B: !!st.clues.B },
      myClues: isEnc ? st.clues[team] : null,
      clues: (st.phase === 'guess' || st.phase === 'reveal') && st.cur ? st.clues[st.cur] : null,
      cur: st.cur,
      // cada time só vê o próprio palpite antes da revelação (o do outro aparece como "já respondeu")
      guess: {
        own: st.guess.own && (team === st.cur ? st.guess.own : { by: st.guess.own.by, code: null }),
        opp: st.guess.opp && (team && team !== st.cur ? st.guess.opp : { by: st.guess.opp.by, code: null }),
      },
      tokens: st.tokens,
      log: st.log,
      last: st.last,
      result: st.result,
      swapped: { ...st.swapped },
      games: st.games,
    };
  }

  const api = { definition, viewFor, GameError, TEAMS, LIVE, MIN_PER_TEAM, MAX_PLAYERS, ROUNDS, CLUE_MAX, validCode, other, firstTeam };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cifra = api;
})(typeof window !== 'undefined' ? window : globalThis);
