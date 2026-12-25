// Cifra — cada um no seu celular. Cada tela mostra só as palavras do próprio time, e o código só para o cifrador.
// A sala, os toques, o redesenho e as telas iguais em todos os jogos vêm da Igoteca (/base.js).
(() => {
  'use strict';

  const C = Cifra;
  const WORDS = CIFRA_PALAVRAS;
  const TEAM = { A: { name: 'Vermelho', cls: 'ta' }, B: { name: 'Amarelo', cls: 'tb' } };
  const HURRY_S = 30;
  let clock;

  const { S, $app, h, plural, ask, toast, act, render, isHost, trocaBtn, resumeBox, homeForm, start } = Base.game({
    game: C.definition(WORDS),
    title: 'Cifra',
    live: C.LIVE,
    view: (cur, online) => C.viewFor(cur.state, cur.me, cur.roster, online),
    own: () => ({
      pick: [null, null, null], // o número marcado em cada pista
      notes: null, // a folha de anotações está aberta neste time
      hideWords: false,
      cluesFor: null, // a rodada das pistas que o cifrador está escrevendo
      wordsSig: null, // as palavras que estavam na tela
      hurryAt: 0, // quando o outro cifrador terminou
    }),
    end: { ask: 'Encerrar a partida agora? Rodada pela metade não conta.' },
    box: 'card',
    note: teamNote,
    home: homeView,
    rules,
    screen: (st) => ({ lobby: lobbyView, clues: cluesView, guess: guessView, reveal: revealView, tiebreak: tiebreakView, end: endView })[st.phase](st),
    notice: noticeView,
    needsMe,
    before,
    after,
    closed: () => clearInterval(clock),
    anytime: ['hideWords', 'notes', 'closeNotes'],
    submit: sendClues,
    action: (a, el) => (actions[a] ? actions[a](el) : act(a)),
  });

  // ---------- componentes ----------

  const person = (st, id) => [...st.teams.A, ...st.teams.B, ...st.players].find((p) => p.id === id);
  const nameOf = (st, id) => h(person(st, id) ? person(st, id).name : 'Alguém');
  const word = (i) => WORDS[i].charAt(0).toUpperCase() + WORDS[i].slice(1);
  const codeText = (c) => `<span class="inline-code">${c.join(' · ')}</span>`;
  /** Quantas letras uma linha precisa mostrar: a palavra maior, ou metade do texto. A letra diminui conforme isto. */
  const widest = (text) => Math.max(5, Math.ceil(text.length / 2), ...text.split(/[\s-]+/).map((w) => w.length));
  /** No fim, as palavras dos dois times já são de todos: não tem mais o que esconder. */
  const wordTag = (i) => (S.hideWords && !S.state.words ? '<b>•••••</b>' : `<b style="--len:${widest(WORDS[i])}">${h(word(i))}</b>`);

  /** O time de cada um, na lista de pessoas da aba "Mesa". */
  function teamNote(id) {
    const p = S.state && S.state.players.find((x) => x.id === id);
    return p && p.team ? `time ${TEAM[p.team].name}` : '';
  }

  function tokens(st, t) {
    const k = st.tokens[t];
    const dots = (n, cls) => Array.from({ length: 2 }, (_, i) => `<i class="${cls}${i < n ? ' on' : ''}"></i>`).join('');
    return `<div class="score ${TEAM[t].cls}${st.team === t ? ' mine' : ''}" aria-label="Time ${TEAM[t].name}: ${k.int} interceptações, ${k.mis} falhas">
      <b>${TEAM[t].name}${st.team === t ? ' <small>você</small>' : ''}</b>
      <span class="chips"><span title="Interceptações">${dots(k.int, 'int')}</span><span title="Falhas de comunicação">${dots(k.mis, 'mis')}</span></span>
    </div>`;
  }

  /**
   * O papel de um time: os números de 1 a 4 em colunas, a palavra de cada um e, embaixo, as pistas já reveladas.
   * `words` são os índices das palavras; sem elas (é o papel do outro time), só os números.
   */
  function paper(st, t, { words, notes = true, cls = '', head = '' }) {
    const past = notes ? st.log.filter((e) => e.team === t) : [];
    const given = [[], [], [], []];
    for (const e of past) e.clues.forEach((c, i) => given[e.code[i] - 1].push(c));
    const clue = (c) => `<span class="clue" style="--len:${widest(c)}">${h(c)}</span>`;
    return `
      <section class="keys ${TEAM[t].cls} ${cls}">
        ${head ? `<div class="keys-head">${head}</div>` : ''}
        <ol>${given.map((list, i) => `<li><i>${i + 1}</i>${words ? wordTag(words[i]) : ''}${past.length ? list.map(clue).join('') || '<span class="clue">–</span>' : ''}</li>`).join('')}</ol>
      </section>`;
  }

  /** As palavras do meu time. Dá para esconder de quem passa perto. */
  const myWords = (st, opts) => paper(st, st.team, {
    words: st.myWords,
    head: `<span>Palavras do time ${TEAM[st.team].name}</span><button class="link" data-action="hideWords" aria-pressed="${S.hideWords}">${S.hideWords ? 'Mostrar' : 'Esconder'}</button>`,
    ...opts,
  });
  const theirNotes = (st) => paper(st, C.other(st.team), { head: `<span>Pistas do ${TEAM[C.other(st.team)].name}</span>` });

  /** As três pistas em tiras de papel, com um número na frente: a ordem delas, ou o do código. */
  const strips = (clues, front) => `<ol class="clues">${clues.map((c, i) => `<li><span class="num">${front(i)}</span>${clueText(c)}</li>`).join('')}</ol>`;
  const clueText = (c) => `<span class="clue-t" style="--len:${widest(c)}">${h(c)}</span>`;
  const inOrder = (i) => `${i + 1}ª`;
  /** O número do código e a palavra dele, para quem conhece os dois. */
  const codeKey = (st) => (i) => `${st.myCode[i]}${wordTag(st.myWords[st.myCode[i] - 1])}`;

  const picker = (clues) => `
    <ol class="clues pick">${clues.map((c, i) => `
      <li>${clueText(c)}
        <span class="digits">${[1, 2, 3, 4].map((n) => `<button class="digit" data-action="digit" data-i="${i}" data-n="${n}" aria-pressed="${S.pick[i] === n}" aria-label="Pista ${i + 1}: número ${n}">${n}</button>`).join('')}</span>
      </li>`).join('')}
    </ol>`;
  function sendButton(kind) {
    const ready = S.pick.every(Boolean);
    return `<button class="btn btn-go" data-action="sendCode" data-kind="${kind}" ${ready ? '' : 'disabled'}>${ready ? `Enviar ${S.pick.join(' · ')}` : 'Escolha um número para cada pista'}</button>`;
  }

  /** Uma tela da partida: o que se lê, a peça e os botões. As anotações abrem sempre no mesmo canto. */
  function play(st, { title, lead = '', status = '', piece, main = '', more = '' }) {
    const page = !st.log.length || st.words ? null : st.phase === 'guess' ? st.cur : st.phase === 'tiebreak' ? C.other(st.team) : st.team;
    const row = (page ? `<button class="btn btn-line" data-action="notes" data-team="${page}">Anotações</button>` : '') + main;
    return `
      <section class="painel">
        <div class="board">${tokens(st, 'A')}<p class="round"><small>rodada</small><b>${st.round}</b><small>de ${st.rounds}</small></p>${tokens(st, 'B')}</div>
        <h2>${title}</h2>
        ${lead ? `<p class="hint">${lead}</p>` : ''}
        ${status ? `<p class="hint">${status}</p>` : ''}
      </section>
      <section class="palco">${piece}</section>
      ${row || more ? `<footer class="dock">${row ? `<div class="dock-row">${row}</div>` : ''}${more}</footer>` : ''}
      ${S.notes && page ? notesSheet(st) : ''}`;
  }

  /** Quem volta bem quando a partida começa ainda não tem time: ele chega num instante. */
  const teamless = '<section class="painel"><h2>Um instante…</h2><p class="hint">Você está voltando, e seu time já aparece.</p></section>';

  /** As pistas dos dois times, por cima da partida. Na tela estreita, um time de cada vez. */
  function notesSheet(st) {
    const label = (t) => (t === st.team ? 'Pistas do nosso time' : `Pistas do ${TEAM[t].name}`);
    const both = [st.team, C.other(st.team)];
    return `
      <section class="notebook" role="dialog" aria-label="Anotações">
        <header>
          <h2>Anotações</h2>
          ${st.phase === 'guess'
            ? `<p class="now">Agora: ${st.clues.map((c) => `<span>${h(c)}</span>`).join(' ')}</p>`
            : '<p class="hint">Cada pista fica embaixo do número certo depois que o código é revelado. É assim que dá para descobrir as palavras deles.</p>'}
          <div class="tabs" role="tablist">${both.map((t) => `<button role="tab" aria-selected="${S.notes === t}" data-action="notes" data-team="${t}">${label(t)}</button>`).join('')}</div>
        </header>
        <div class="sheets" data-scroll>${both.map((t) => paper(st, t, { words: t === st.team ? st.myWords : null, cls: S.notes === t ? 'shown' : '', head: `<span>${label(t)}</span>` })).join('')}</div>
        <button class="btn btn-line" data-action="closeNotes">Fechar</button>
      </section>`;
  }

  // ---------- telas ----------

  /** As regras: na tela inicial, na sala de espera e na aba "Mesa", no meio da partida. */
  function rules() {
    return `
      <ol>
        <li>Dois times, cada um no seu canto, cada pessoa no seu celular. Cada time tem <b>4 palavras secretas</b>, numeradas de 1 a 4, que só ele vê.</li>
        <li>Toda rodada, uma pessoa de cada time é o <b>cifrador</b> e recebe um código de 3 números, tipo <b>3 · 1 · 4</b>. Ela escreve 3 pistas, uma para cada número, ligadas ao sentido da palavra. Ex.: palavra 3 é <i>castelo</i>, pista “rei”.</li>
        <li>As pistas aparecem para todo mundo. O time do cifrador tenta acertar o código; o cifrador fica quieto, sem caretas.</li>
        <li>A partir da 2ª rodada, o outro time tenta <b>interceptar</b> o mesmo código, usando as pistas das rodadas anteriores.</li>
        <li>Interceptou? Ganha uma ficha de interceptação. Seu time errou o próprio código? Ganha uma ficha de falha. <b>2 interceptações vencem; 2 falhas perdem.</b></li>
        <li>Não vale pista pela grafia, número de letras, rima ou posição. Até 8 rodadas; empate vai para pontos e, se precisar, para adivinhar as palavras do outro time.</li>
      </ol>`;
  }
  const howto = () => `<details class="howto"><summary>Como se joga</summary>${rules()}</details>`;

  function homeView() {
    return `
      <header class="hero">
        <p class="kicker">jogo de times · cada um no seu celular</p>
        <h1 class="logo" aria-label="Cifra"><span>C</span><span>I</span><span>F</span><span>R</span><span>A</span></h1>
        <p class="tagline">Passe um código de 3 números para o seu time com pistas que só ele entende. O outro time está ouvindo tudo… e anotando.</p>
      </header>
      ${resumeBox()}
      ${homeForm()}
      ${howto()}
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function lobbyView(st) {
    const live = (t) => st.teams[t].filter((p) => !p.left);
    const short = C.TEAMS.filter((t) => live(t).length < C.MIN_PER_TEAM);
    const col = (t) => `
      <div class="team-col ${TEAM[t].cls}">
        <h3>${TEAM[t].name}</h3>
        <ul>${live(t).map((p) => `<li${p.id === st.me ? ' class="me"' : ''}>${h(p.name)}${p.id === st.hostId ? ' <small>organiza</small>' : ''}${p.away ? ' <small>ausente</small>' : ''}</li>`).join('') || '<li class="none">ninguém ainda</li>'}</ul>
        ${st.team !== t ? `<button class="btn ${TEAM[t].cls}" data-action="team" data-team="${t}" aria-label="Entrar no ${TEAM[t].name}">Entrar</button>` : '<p class="here">Você está aqui</p>'}
      </div>`;
    return `
      <section class="stage">
        <h2>Chame a turma</h2>
        <p class="hint">Quem for jogar entra pelo link ou digita o código. Fechou o app? Abra de novo: volta para a mesma sala.</p>
        <div class="code-tiles" aria-label="Código da sala ${st.code.split('').join(' ')}">${st.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
        <div class="convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <div class="team-cols">${col('A')}${col('B')}</div>
        <p class="hint small">Cada time senta junto, longe do outro. Precisa de 2 ou mais por time.</p>
        ${isHost(st) ? '<button class="btn btn-line" data-action="shuffleTeams">Sortear os times</button>' : ''}
        ${howto()}
      </section>
      <footer class="dock">${isHost(st)
        ? `<button class="btn btn-go" data-action="start" ${short.length ? 'disabled' : ''}>${short.length ? `${short.map((t) => TEAM[t].name).join(' e ')} precisa${short.length > 1 ? 'm' : ''} de ${C.MIN_PER_TEAM} pessoas` : 'Começar'}</button>`
        : `<p class="hint center">Esperando ${nameOf(st, st.hostId)} começar…</p>`}</footer>`;
  }

  // O cifrador sumiu: o time dele passa a vez quando ele fica ausente; quem organiza, no outro time, já sem conexão.
  function noticeView(st) {
    if (st.phase !== 'clues') return '';
    return C.TEAMS.map((t) => {
      const enc = person(st, st.enc[t]);
      const mine = st.team === t;
      if (!enc || enc.id === st.me || st.cluesDone[t] || !(mine || isHost(st))) return '';
      if (!enc.away && (mine || enc.online)) return '';
      return `<div class="banner"><span>${h(enc.name)} ${enc.away ? 'está ausente' : 'está sem conexão'}.</span> <button class="link" data-action="passEnc" data-team="${t}">Passar a vez de cifrador</button></div>`;
    }).join('');
  }

  function cluesView(st) {
    if (!st.team) return teamless;
    const t = st.team;
    const o = C.other(t);
    const status = `${TEAM[o].name}: ${st.cluesDone[o] ? '<b>pistas prontas</b>' : `${nameOf(st, st.enc[o])} pensando…`}`;
    if (st.isEnc && !st.cluesDone[t]) {
      const field = (n, i) => `
        <label><span class="num">${codeKey(st)(i)}</span>
          <input class="clue-t" data-draft="c${i}" maxlength="${C.CLUE_MAX}" autocomplete="off" enterkeyhint="${i < 2 ? 'next' : 'send'}" placeholder="Uma palavra ou frase" aria-label="Pista para o ${n}">
        </label>`;
      return play(st, {
        title: 'Você é o cifrador',
        lead: 'Pistas pelo sentido da palavra. Não vale grafia, número de letras, rima nem posição.',
        status: st.cluesDone[o] ? '<b class="hurry" data-countdown></b>' : status,
        piece: `${myWords(st)}<form class="clues write" id="clues" data-form="clues" novalidate>${st.myCode.map(field).join('')}</form>`,
        main: '<button class="btn btn-go" type="submit" form="clues">Pronto, mostrar as pistas</button>',
      });
    }
    if (st.isEnc) return play(st, { title: 'Pistas enviadas', lead: status, piece: myWords(st) + strips(st.myClues, codeKey(st)) });
    return play(st, {
      title: st.cluesDone[t] ? 'Pistas enviadas' : `${nameOf(st, st.enc[t])} está criando as pistas`,
      lead: 'Olhe as palavras do seu time e já vá pensando no que pode aparecer.',
      status,
      piece: myWords(st, { cls: 'big', notes: false }),
      more: st.round === 1 && !st.swapped[t] && !st.cluesDone[t] ? '<button class="link" data-action="rewords">Palavras difíceis? Trocar as 4</button>' : '',
    });
  }

  function guessView(st) {
    if (!st.team) return teamless;
    const t = st.cur;
    const o = C.other(t);
    const { own, opp } = st.guess;
    const deciphers = `Time ${TEAM[t].name}${own ? ': <b>já respondeu</b>' : ' decifrando…'}`;
    const intercepts = st.round === 1 ? '' : `Time ${TEAM[o].name}${opp ? ': <b>já tentou interceptar</b>' : ' tentando interceptar…'}`;
    const words = myWords(st, { notes: false });
    if (st.team === t) {
      if (own) {
        return play(st, {
          title: `Seu time respondeu ${codeText(own.code)}`,
          lead: `Enviado por ${nameOf(st, own.by)}.`,
          status: intercepts,
          piece: words + strips(st.clues, (i) => own.code[i]),
        });
      }
      if (st.canOwn) {
        return play(st, {
          title: 'Qual é o código?',
          lead: 'Combinem baixinho o número de cada pista. Quem enviar primeiro responde pelo time.',
          status: intercepts,
          piece: words + picker(st.clues),
          main: sendButton('own'),
        });
      }
      return play(st, {
        title: 'Bico fechado!',
        lead: `${st.myCode ? `Seu código é ${codeText(st.myCode)}.` : 'Você viu o código desta rodada.'} Nada de caras e bocas enquanto seu time pensa.`,
        status: intercepts,
        piece: words + strips(st.clues, st.myCode ? codeKey(st) : inOrder),
      });
    }
    if (st.round === 1) {
      return play(st, {
        title: 'Só escute',
        lead: 'Na primeira rodada ninguém intercepta. Guarde estas pistas: elas vão ajudar depois.',
        status: deciphers,
        piece: strips(st.clues, inOrder),
      });
    }
    if (opp) {
      return play(st, {
        title: `Vocês tentaram ${codeText(opp.code)}`,
        lead: `Enviado por ${nameOf(st, opp.by)}.`,
        status: deciphers,
        piece: strips(st.clues, (i) => opp.code[i]) + theirNotes(st),
      });
    }
    return play(st, {
      title: `Intercepte o ${TEAM[t].name}!`,
      lead: 'Use as anotações das rodadas passadas para adivinhar o código deles.',
      status: deciphers,
      piece: picker(st.clues) + theirNotes(st),
      main: sendButton('opp'),
    });
  }

  function revealView(st) {
    const e = st.last;
    const t = e.team;
    const o = C.other(t);
    const versus = e.round > 1;
    const cell = (g, i) => (g ? `<span class="${g.code[i] === e.code[i] ? 'ok' : 'ko'}">${g.code[i]}</span>` : '–');
    const row = (c, i) => `
      <tr>
        <td><b class="flip" style="--d:${i * 0.25}s">${e.code[i]}</b></td>
        <td>${clueText(c)}${st.team === t ? wordTag(st.myWords[e.code[i] - 1]) : ''}</td>
        <td>${cell(e.own, i)}</td>${versus ? `<td>${cell(e.opp, i)}</td>` : ''}
      </tr>`;
    return play(st, {
      title: `Código do time ${TEAM[t].name}`,
      lead: `
        <span class="verdict ${e.ownOk ? 'good' : 'bad'}">${e.ownOk ? `Time ${TEAM[t].name} decifrou o próprio código.` : `Falha de comunicação! Time ${TEAM[t].name} leva uma ficha de falha.`}</span>
        ${versus ? `<span class="verdict ${e.intercepted ? 'bad' : 'good'}">${e.intercepted ? `Interceptado! Time ${TEAM[o].name} leva uma ficha de interceptação.` : `Time ${TEAM[o].name} não interceptou.`}</span>` : ''}`,
      piece: `
        <table class="answers">
          <thead><tr><th>Certo</th><th>Pista</th><th>${TEAM[t].name}</th>${versus ? `<th>${TEAM[o].name}</th>` : ''}</tr></thead>
          <tbody>${e.clues.map(row).join('')}</tbody>
        </table>`,
      main: `<button class="btn btn-go" data-action="continue">${t === st.first ? `Pistas do time ${TEAM[o].name}` : 'Fim da rodada'}</button>`,
    });
  }

  /** As 4 palavras de cada time, lado a lado, depois de reveladas. */
  const wordsOf = (st) => `
    <div class="team-cols">${C.TEAMS.map((t) => `
      <div class="team-col ${TEAM[t].cls}"><h3>${TEAM[t].name}</h3>
        <ol class="final-words">${st.words[t].map((w, i) => `<li><i>${i + 1}</i><b style="--len:${widest(WORDS[w])}">${h(word(w))}</b></li>`).join('')}</ol>
      </div>`).join('')}
    </div>`;

  function tiebreakView(st) {
    if (!st.words) {
      const score = st.tokens.A.int - st.tokens.A.mis;
      return play(st, {
        title: 'Empate!',
        lead: `Os dois times têm ${score < 0 ? '−' : ''}${plural(Math.abs(score), 'ponto', 'pontos')}. Desempate: cada time fala em voz alta seus palpites para as 4 palavras do outro.${isHost(st) ? '' : ' Depois, quem organiza revela as palavras.'}`,
        piece: theirNotes(st),
        main: isHost(st) ? '<button class="btn btn-go" data-action="revealWords">Já falamos: revelar as palavras</button>' : '',
      });
    }
    return play(st, {
      title: 'Empate!',
      lead: `Vejam quem acertou mais.${isHost(st) ? '' : ' Quem organiza marca o resultado.'}`,
      piece: wordsOf(st),
      more: isHost(st) ? `
        <div class="dock-row">${C.TEAMS.map((t) => `<button class="btn ${TEAM[t].cls}" data-action="tiebreak" data-winner="${t}">${TEAM[t].name} acertou mais</button>`).join('')}</div>
        <button class="btn btn-line" data-action="tiebreak" data-winner="empate">Empatou de novo</button>` : '',
    });
  }

  function endView(st) {
    const { winner: w, why } = st.result;
    const reason = w && {
      int: `O time ${TEAM[w].name} interceptou 2 códigos do outro time.`,
      mis: `O time ${TEAM[C.other(w)].name} teve 2 falhas de comunicação.`,
      pontos: `O time ${TEAM[w].name} fez mais pontos (interceptações menos falhas).`,
      palavras: `O time ${TEAM[w].name} acertou mais palavras do outro time.`,
      saiu: `O time ${TEAM[C.other(w)].name} ficou sem ninguém.`,
    }[why];
    const title = w
      ? `<p class="kicker">${st.team === w ? 'Vitória!' : 'Fim de jogo'}</p><h2 class="winner ${TEAM[w].cls}">Time ${TEAM[w].name} venceu</h2><p class="hint">${reason}</p>`
      : why === 'encerrada' ? '<h2 class="winner">Partida encerrada</h2>' : '<h2 class="winner">Empate!</h2><p class="hint">Os dois times dividem a vitória.</p>';
    return `
      <section class="stage end">
        ${title}
        <div class="final-score">${tokens(st, 'A')}${tokens(st, 'B')}</div>
        <h3>As palavras</h3>
        ${wordsOf(st)}
        ${st.log.length ? `<h3>Todas as pistas</h3>${C.TEAMS.map((t) => paper(st, t, { words: st.words[t] })).join('')}` : ''}
        ${trocaBtn('btn btn-line')}
      </section>
      <footer class="dock">${isHost(st)
        ? '<div class="dock-row"><button class="btn btn-line" data-action="lobby">Trocar os times</button><button class="btn btn-go" data-action="start">Jogar de novo, mesmos times</button></div>'
        : '<p class="hint center">Quem organiza começa outra partida.</p>'}</footer>`;
  }

  // ---------- redesenho ----------

  function needsMe(st) {
    if (st.phase === 'clues') return st.isEnc && !st.cluesDone[st.team];
    if (st.phase !== 'guess') return false;
    if (st.team === st.cur) return st.canOwn && !st.guess.own;
    return st.round > 1 && !st.guess.opp;
  }

  const dropClues = () => ['c0', 'c1', 'c2'].forEach((k) => delete S.drafts[k]);

  function before(st, moved) {
    if (moved) Object.assign(S, { pick: [null, null, null], notes: null, hurryAt: 0 });
    if (st.phase !== 'clues') return;
    if (!st.team) {
      S.wordsSig = null;
      return;
    }
    const round = `${st.games}:${st.round}`;
    if (S.cluesFor !== round) dropClues();
    S.cluesFor = round;
    // o time trocou as palavras: pistas meio escritas não servem mais
    const sig = st.myWords.join();
    if (S.wordsSig && S.wordsSig !== sig && !moved) {
      dropClues();
      toast('Seu time trocou as palavras.');
    }
    S.wordsSig = sig;
    if (st.cluesDone[C.other(st.team)] && !S.hurryAt) S.hurryAt = Date.now();
  }

  function after() {
    clearInterval(clock);
    clock = setInterval(tick, 1000);
    tick();
    fitNotes();
  }

  /** Contagem dos 30 segundos quando o outro cifrador já terminou (só aviso, ninguém é cortado). */
  function tick() {
    const el = $app.querySelector('[data-countdown]');
    if (!el) return clearInterval(clock);
    const left = Math.max(0, HURRY_S - Math.floor((Date.now() - S.hurryAt) / 1000));
    el.textContent = left ? `O outro time já terminou: ${left}s` : 'Tempo! Termine as pistas.';
    el.classList.toggle('over', !left);
  }

  /** As pistas antigas ficam na própria tela da rodada enquanto couberem. Quando não cabem, só na folha de anotações. */
  function fitNotes() {
    const palco = $app.querySelector('.palco');
    if (!palco) return;
    palco.classList.remove('no-notes');
    palco.classList.toggle('no-notes', palco.scrollHeight > palco.clientHeight);
  }
  window.addEventListener('resize', fitNotes);
  document.fonts.ready.then(fitNotes);

  // ---------- toques e campos ----------

  function sendClues() {
    const texts = ['c0', 'c1', 'c2'].map((k) => (S.drafts[k] || '').trim());
    const empty = texts.findIndex((x) => !x);
    if (empty < 0) return act('clues', { texts });
    if (empty === 0) toast('Escreva as 3 pistas.');
    $app.querySelector(`[data-draft="c${empty}"]`).focus();
  }

  const actions = {
    start() { act('start', { alternate: true }); }, // o time que decifra primeiro reveza
    team(el) { act('team', { team: el.dataset.team }); },
    async passEnc(el) {
      if (await ask('Passar a vez de cifrador para a próxima pessoa do time?', 'Passar')) act('passEnc', { team: el.dataset.team });
    },
    async rewords() {
      if (await ask('Trocar as 4 palavras do seu time? Só dá para fazer isso uma vez.', 'Trocar')) act('rewords');
    },
    hideWords() {
      S.hideWords = !S.hideWords;
      render();
    },
    notes(el) {
      S.notes = el.dataset.team;
      render();
    },
    closeNotes() {
      S.notes = null;
      render();
    },
    digit(el) {
      const i = Number(el.dataset.i);
      const n = Number(el.dataset.n);
      const again = S.pick[i] === n;
      S.pick = S.pick.map((x) => (x === n ? null : x)); // cada número só vale para uma pista
      if (!again) S.pick[i] = n;
      render();
    },
    sendCode(el) { act('code', { kind: el.dataset.kind, code: S.pick }); },
    tiebreak(el) { act('tiebreak', { winner: el.dataset.winner }); },
  };

  start();
})();
