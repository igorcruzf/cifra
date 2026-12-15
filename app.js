// Cifra — cada um no seu celular. A sala é compartilhada (vendor/salas.js); cada tela mostra só as
// palavras do próprio time e o código só para o cifrador da rodada.
(() => {
  'use strict';

  const C = Cifra;
  const WORDS = CIFRA_PALAVRAS;
  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const params = new URLSearchParams(location.search);
  const TEAM = { A: { name: 'Vermelho', cls: 'ta' }, B: { name: 'Amarelo', cls: 'tb' } };
  const HURRY_S = 30;

  const S = {
    room: null,
    state: null,
    joining: null,
    claim: null,
    drafts: { name: localStorage.getItem('cifra:nome') || '', code: (params.get('sala') || '').toUpperCase().slice(0, 4), c0: '', c1: '', c2: '' },
    homeMode: params.get('sala') ? 'join' : 'create',
    homeError: '',
    screenKey: '',
    peopleOpen: false,
    pick: { key: '', code: [null, null, null] },
    notes: null, // 'mine' | 'theirs'
    hideWords: false,
    hurry: { step: -1, at: 0 },
  };

  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
  let toastTimer;
  const phaseKey = () => (S.state ? S.state.step : null);
  // Confirmação dentro da página: o confirm() nativo é bloqueado em alguns navegadores embutidos
  // (link aberto dentro de outro app) e a pergunta some sem a pessoa conseguir responder.
  // A resposta só vale para o momento da pergunta: se a partida andou enquanto a caixa estava
  // aberta, o "Sim" não faz nada (a ação sairia carimbada com a fase nova).
  // anyPhase: perguntas que não dependem da fase (sair, tirar alguém, coisas só deste celular).
  function ask(message, okLabel = 'Sim', { anyPhase = false } = {}) {
    const at = phaseKey();
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      if (typeof d.showModal !== 'function') return resolve(confirm(message)); // navegador sem <dialog>
      d.className = 'ask-dialog';
      d.innerHTML = '<p class="ask-msg"></p><div class="ask-actions"><button class="btn btn-line" type="button" value="no">Cancelar</button><button class="btn btn-go" type="button" value="yes"></button></div>';
      d.querySelector('.ask-msg').textContent = message;
      d.querySelector('[value=yes]').textContent = okLabel;
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) return d.close(b.value);
        const r = d.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) d.close('no'); // tocou fora da caixa
      });
      d.addEventListener('close', () => {
        d.remove();
        const yes = d.returnValue === 'yes';
        const moved = !anyPhase && phaseKey() !== at;
        if (yes && moved) toast('A partida andou enquanto você decidia. Confira e tente de novo.');
        resolve(yes && !moved);
      });
      document.body.append(d);
      d.showModal();
      d.querySelector('[value=no]').focus(); // Enter sem querer não confirma nada destrutivo
    });
  }

  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
  }
  const basePath = location.pathname.replace(/index\.html$/, '');
  const passaBtn = (id) => (window.Mesa ? Mesa.botaoPassa(id, 'kick-btn') : ''); // "Passar a organização", só para quem organiza
  const trocaBtn = (cls) => (window.Mesa ? Mesa.botao(cls) : ''); // "Trocar de jogo"
  const inviteUrl = (code) => `${location.origin}${basePath}?sala=${code}`;

  function act(type, data) {
    if (!S.room) return false;
    try {
      S.room.act(type, { step: S.state ? S.state.step : 0, ...data });
      return true;
    } catch (e) {
      toast(e.message);
      return false;
    }
  }

  // ---------- sala ----------

  const GAME = C.definition(WORDS.length);
  const RESUME_MS = 12 * 60 * 60 * 1000;

  function roomOptions() {
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return {};
    const opts = {};
    if (params.get('brokers')) opts.brokers = params.get('brokers').split(',');
    if (params.get('away')) opts.awayAfterMs = Number(params.get('away')) * 1000;
    return opts;
  }

  function openRoom(code, joining) {
    closeRoom();
    const room = new Salas.Room(GAME, code, roomOptions());
    S.room = room;
    S.joining = joining || null;
    room.subscribe(onRoomChange);
    if (window.Mesa) Mesa.conecta(GAME.id, room, { convite: inviteUrl(room.code) });
    room.start().catch((e) => {
      if (S.room === room) goHome('', e.message);
    });
    const keep = ['brokers', 'away'].filter((k) => params.get(k)).map((k) => `&${k}=${encodeURIComponent(params.get(k))}`).join('');
    history.replaceState(null, '', `${basePath}?sala=${room.code}${keep}`);
    onRoomChange();
    return room;
  }
  function closeRoom() {
    if (window.Mesa) Mesa.desconecta();
    if (S.room) S.room.close();
    Object.assign(S, { room: null, state: null, joining: null, claim: null, peopleOpen: false, cluesFor: null, wordsSig: null, hurry: { step: -1, at: 0 }, pick: { key: '', code: [null, null, null] } });
    S.drafts.c0 = S.drafts.c1 = S.drafts.c2 = '';
  }
  function goHome(code, error) {
    closeRoom();
    S.homeMode = code ? 'join' : 'create';
    S.drafts.code = code || '';
    S.homeError = error || '';
    history.replaceState(null, '', basePath);
    render();
  }
  function onRoomChange() {
    const room = S.room;
    if (!room || S.creating) return;
    const cur = room.current;
    if (!cur.player && S.joining) {
      if (cur.found === 'found') {
        const { name } = S.joining;
        S.joining = null;
        try {
          room.join(name);
          return;
        } catch (e) {
          if (e.code === 'name_taken' && e.player) S.claim = e.player;
          else return goHome(room.code, e.message);
        }
      } else if (cur.found === 'missing') {
        return goHome(room.code, 'Sala não encontrada. Confira o código.');
      }
    } else if (!cur.player && cur.removed) {
      return goHome('', cur.removed === 'kicked' ? 'A mesa votou para tirar você desta sala.' : 'Você saiu desta sala em outro aparelho.');
    } else if (!cur.player && !S.claim && cur.found === 'found') {
      return goHome(room.code, room.playerId ? 'Você não está mais nessa sala. Entre de novo.' : '');
    } else if (!cur.player && !S.claim && cur.found === 'missing') {
      return goHome('', 'Essa sala não existe mais. Crie uma nova.');
    }
    S.state = cur.player && cur.state ? { ...C.viewFor(cur.state, cur.me, cur.roster, (id) => room.isOnline(id)), code: room.code } : null;
    render();
  }
  function createRoom(name, code = Salas.newCode()) {
    const room = openRoom(code);
    S.creating = true;
    try {
      room.create(name, {});
    } finally {
      S.creating = false;
    }
    onRoomChange();
  }
  function lastRoom() {
    const r = Salas.recentRooms(GAME.id)[0];
    return r && r.playerId && Date.now() - r.at < RESUME_MS ? r : null;
  }

  // ---------- componentes ----------

  const everyone = (st) => [...st.teams.A, ...st.teams.B];
  const person = (st, id) => everyone(st).find((p) => p.id === id) || st.players.find((p) => p.id === id);
  const nameOf = (st, id) => h(person(st, id) ? person(st, id).name : 'Alguém');
  const isHost = (st) => st.me === st.hostId;
  const teamTag = (t, extra = '') => `<span class="tag ${TEAM[t].cls}${extra}">${TEAM[t].name}</span>`;
  const word = (i) => cap(WORDS[i]);
  const codeText = (c) => (c ? c.join(' · ') : '');

  function tokens(st, t) {
    const k = st.tokens[t];
    const dots = (n, cls) => Array.from({ length: 2 }, (_, i) => `<i class="${cls}${i < n ? ' on' : ''}"></i>`).join('');
    return `<div class="score ${TEAM[t].cls}${st.team === t ? ' mine' : ''}" aria-label="Time ${TEAM[t].name}: ${k.int} interceptações, ${k.mis} falhas">
      <b>${TEAM[t].name}${st.team === t ? ' <small>você</small>' : ''}</b>
      <span class="chips"><span title="Interceptações">${dots(k.int, 'int')}</span><span title="Falhas de comunicação">${dots(k.mis, 'mis')}</span></span>
    </div>`;
  }

  function header(st) {
    return `
      <header class="board">
        ${tokens(st, 'A')}
        <div class="round"><small>rodada</small><b>${st.round}</b><small>de ${st.rounds}</small></div>
        ${tokens(st, 'B')}
      </header>`;
  }

  function wordsPanel(st) {
    if (!st.myWords) return '';
    return `
      <section class="keys ${TEAM[st.team].cls}${S.hideWords ? ' hidden' : ''}" aria-label="Palavras do seu time">
        <div class="keys-head"><span>Palavras do time ${TEAM[st.team].name}</span><button class="link" data-action="hideWords">${S.hideWords ? 'Mostrar' : 'Esconder'}</button></div>
        <ol>${st.myWords.map((w, i) => `<li><i>${i + 1}</i><span>${S.hideWords ? '•••••' : h(word(w))}</span></li>`).join('')}</ol>
      </section>`;
  }

  /** Pistas já reveladas de um time, agrupadas pelo número. */
  function notesFor(st, t, words) {
    const by = [[], [], [], []];
    for (const e of st.log) if (e.team === t) e.clues.forEach((c, i) => by[e.code[i] - 1].push({ c, r: e.round }));
    return `<ol class="notes ${TEAM[t].cls}">${by.map((list, i) => `
      <li><i>${i + 1}</i><div>${words ? `<b>${h(word(words[i]))}</b>` : ''}${list.length ? list.map((x) => `<span class="clue">${h(x.c)}</span>`).join('') : '<span class="none">nenhuma pista ainda</span>'}</div></li>`).join('')}
    </ol>`;
  }

  function notesPanel(st) {
    if (!st.team) return '';
    const mine = st.team;
    const theirs = C.other(mine);
    const def = st.phase === 'guess' && st.cur !== mine ? 'theirs' : 'mine';
    const tab = S.notes || def;
    return `
      <section class="notebook">
        <div class="tabs" role="tablist">
          <button role="tab" class="${tab === 'mine' ? 'on' : ''}" data-action="notes" data-tab="mine">Pistas do nosso time</button>
          <button role="tab" class="${tab === 'theirs' ? 'on' : ''}" data-action="notes" data-tab="theirs">Pistas do ${TEAM[theirs].name}</button>
        </div>
        ${tab === 'mine' ? notesFor(st, mine, st.myWords) : notesFor(st, theirs, null)}
        ${tab === 'theirs' ? '<p class="hint small">Cada pista fica embaixo do número certo depois que o código é revelado. É assim que dá para descobrir as palavras deles.</p>' : ''}
      </section>`;
  }

  // ---------- telas ----------

  function resumeView() {
    const r = lastRoom();
    if (!r) return '';
    return `<div class="card resume"><p>Você estava na sala <b>${h(r.code)}</b>${r.name ? ` como <b>${h(r.name)}</b>` : ''}.</p><button class="btn btn-go" data-action="resume" data-code="${h(r.code)}">Voltar para a sala</button></div>`;
  }

  function howto() {
    return `
      <details class="howto">
        <summary>Como se joga</summary>
        <ol>
          <li>Dois times, cada um no seu canto, cada pessoa no seu celular. Cada time tem <b>4 palavras secretas</b>, numeradas de 1 a 4, que só ele vê.</li>
          <li>Toda rodada, uma pessoa de cada time é o <b>cifrador</b> e recebe um código de 3 números, tipo <b>3 · 1 · 4</b>. Ela escreve 3 pistas, uma para cada número, ligadas ao sentido da palavra. Ex.: palavra 3 é <i>castelo</i>, pista “rei”.</li>
          <li>As pistas aparecem para todo mundo. O time do cifrador tenta acertar o código; o cifrador fica quieto, sem caretas.</li>
          <li>A partir da 2ª rodada, o outro time tenta <b>interceptar</b> o mesmo código, usando as pistas das rodadas anteriores.</li>
          <li>Interceptou? Ganha uma ficha de interceptação. Seu time errou o próprio código? Ganha uma ficha de falha. <b>2 interceptações vencem; 2 falhas perdem.</b></li>
          <li>Não vale pista pela grafia, número de letras, rima ou posição. Até 8 rodadas; empate vai para pontos e, se precisar, para adivinhar as palavras do outro time.</li>
        </ol>
      </details>`;
  }

  function homeView() {
    const d = S.drafts;
    const join = S.homeMode === 'join';
    return `
      <header class="hero">
        <p class="kicker">jogo de times · cada um no seu celular</p>
        <h1 class="logo" aria-label="Cifra"><span>C</span><span>I</span><span>F</span><span>R</span><span>A</span></h1>
        <p class="tagline">Passe um código de 3 números para o seu time com pistas que só ele entende. O outro time está ouvindo tudo… e anotando.</p>
      </header>
      ${resumeView()}
      <form class="card" data-form="home" novalidate>
        <label class="field"><span>Seu nome</span><input class="input" data-draft="name" maxlength="16" autocomplete="nickname" placeholder="Como te chamam?" value="${h(d.name)}"></label>
        ${join ? `<label class="field"><span>Código da sala</span><input class="input input-code" data-draft="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" value="${h(d.code)}"></label>` : ''}
        ${S.homeError ? `<p class="err" role="alert">${h(S.homeError)}</p>` : ''}
        <button class="btn btn-go" type="submit">${join ? 'Entrar na sala' : 'Criar sala'}</button>
        <button class="btn btn-line" type="button" data-action="mode" data-mode="${join ? 'create' : 'join'}">${join ? 'Criar uma sala nova' : 'Entrar com código'}</button>
      </form>
      ${howto()}
      <a class="igoteca-link" href="https://igorcruzf.github.io/">← Mais jogos na <b>Igoteca</b></a>`;
  }

  function claimView() {
    const p = S.claim;
    return `
      <section class="stage">
        <h2>Já tem ${h(p.name)} nessa sala</h2>
        <p class="hint">É você em outro celular (ou abriu o site de novo)? Dá para continuar de onde parou.</p>
        <button class="btn btn-go" data-action="claim">Sou eu, continuar como ${h(p.name)}</button>
        <button class="btn btn-line" data-action="claimCancel">Não sou eu, usar outro nome</button>
      </section>`;
  }

  function lobbyView(st) {
    const live = (t) => st.teams[t].filter((p) => !p.left);
    const short = C.TEAMS.filter((t) => live(t).length < C.MIN_PER_TEAM);
    const host = person(st, st.hostId);
    const col = (t) => `
      <div class="team-col ${TEAM[t].cls}">
        <h3>${TEAM[t].name}</h3>
        <ul>${live(t).map((p) => `<li${p.id === st.me ? ' class="me"' : ''}>${h(p.name)}${p.id === st.hostId ? ' <small>organiza</small>' : ''}${p.away ? ' <small>ausente</small>' : ''}</li>`).join('') || '<li class="none">ninguém ainda</li>'}</ul>
        ${st.team !== t ? `<button class="btn btn-team ${TEAM[t].cls}" data-action="team" data-team="${t}">Entrar no ${TEAM[t].name}</button>` : '<p class="here">Você está aqui</p>'}
      </div>`;
    return `
      <section class="stage">
        <h2>${st.phase === 'end' ? 'Trocar os times' : 'Chame a turma'}</h2>
        <p class="hint">Quem for jogar entra pelo link ou digita o código. Fechou o app? Abra de novo: volta para a mesma sala.</p>
        <div class="code-tiles" aria-label="Código da sala ${st.code.split('').join(' ')}">${st.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
        <div class="convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <div class="team-cols">${col('A')}${col('B')}</div>
        <p class="hint small">Cada time senta junto, longe do outro. Vale de 2 a 8 por time.</p>
        ${isHost(st)
          ? `<button class="btn btn-line" data-action="shuffleTeams">Sortear os times</button>
             <button class="btn btn-go" data-action="start" ${short.length ? 'disabled' : ''}>${short.length ? `${short.map((t) => TEAM[t].name).join(' e ')} precisa${short.length > 1 ? 'm' : ''} de ${C.MIN_PER_TEAM} pessoas` : 'Começar'}</button>`
          : `<p class="hint center">Esperando ${h(host ? host.name : 'quem organiza')} começar…</p>`}
        ${howto()}
      </section>`;
  }

  function passButton(st, t) {
    const enc = person(st, st.enc[t]);
    if (!enc || st.cluesDone[t] || (st.team !== t && !isHost(st)) || st.enc[t] === st.me) return '';
    if (!enc.away && (enc.online || !isHost(st) || st.team === t)) return '';
    return `<button class="link" data-action="passEnc" data-team="${t}">${h(enc.name)} sumiu? Passar a vez de cifrador</button>`;
  }

  function cluesView(st) {
    const t = st.team;
    if (!t) return `<section class="stage"><h2>Os cifradores estão pensando</h2></section>`;
    const o = C.other(t);
    const status = `<p class="status">Time ${TEAM[o].name}: ${st.cluesDone[o] ? '<b>pistas prontas</b>' : `${nameOf(st, st.enc[o])} pensando…`}</p>`;
    if (st.isEnc && !st.cluesDone[t]) {
      const hurry = st.cluesDone[o];
      if (hurry && S.hurry.step !== st.step) S.hurry = { step: st.step, at: Date.now() };
      return `
        <section class="stage">
          <p class="kicker">Você é o cifrador</p>
          <div class="code" aria-label="Seu código: ${codeText(st.myCode)}">${st.myCode.map((n) => `<div><b>${n}</b><span>${h(word(st.myWords[n - 1]))}</span></div>`).join('')}</div>
          <form class="clue-form" data-form="clues" novalidate>
            ${st.myCode.map((n, i) => `<label class="field"><span>Pista ${i + 1} — para o <b>${n}</b> (${h(word(st.myWords[n - 1]))})</span><input class="input" data-draft="c${i}" maxlength="${C.CLUE_MAX}" autocomplete="off" placeholder="Uma palavra ou frase"></label>`).join('')}
            ${hurry ? `<p class="hurry" data-countdown>O outro time já terminou: ${HURRY_S}s</p>` : ''}
            <button class="btn btn-go" type="submit">Pronto, mostrar as pistas</button>
          </form>
          <p class="hint small">Pista tem que ser pelo sentido. Não vale letra, número de letras, rima nem posição da palavra.</p>
          ${status}
        </section>`;
    }
    if (st.isEnc) {
      return `
        <section class="stage">
          <h2>Pistas enviadas</h2>
          <ol class="clues mine">${st.myClues.map((c, i) => `<li><b>${st.myCode[i]}</b><span>${h(c)}</span></li>`).join('')}</ol>
          ${status}
        </section>`;
    }
    const canSwap = st.round === 1 && !st.swapped[t] && !st.cluesDone[t];
    return `
      <section class="stage">
        <h2>${nameOf(st, st.enc[t])} está criando as pistas</h2>
        <p class="hint">Olhe as palavras do seu time e já vá pensando no que pode aparecer.</p>
        <p class="status">Seu time: ${st.cluesDone[t] ? '<b>pistas prontas</b>' : 'pensando…'}</p>
        ${status}
        ${canSwap ? '<button class="link" data-action="rewords">Palavras difíceis? Trocar as 4 (só uma vez)</button>' : ''}
        ${passButton(st, t)}${passButton(st, o)}
      </section>`;
  }

  function picker(st, kind) {
    const key = `${st.step}:${kind}`;
    if (S.pick.key !== key) S.pick = { key, code: [null, null, null] };
    const code = S.pick.code;
    const ready = code.every((n) => n);
    return `
      <ol class="clues pick">${st.clues.map((c, i) => `
        <li><span class="clue-t">${h(c)}</span>
          <span class="digits">${[1, 2, 3, 4].map((n) => `<button class="digit${code[i] === n ? ' on' : ''}" data-action="digit" data-row="${i}" data-n="${n}" aria-label="Pista ${i + 1}: número ${n}">${n}</button>`).join('')}</span>
        </li>`).join('')}
      </ol>
      <button class="btn btn-go" data-action="sendCode" data-kind="${kind}" ${ready ? '' : 'disabled'}>${ready ? `Enviar ${codeText(code)}` : 'Escolha um número para cada pista'}</button>`;
  }

  function guessView(st) {
    const t = st.cur;
    const o = C.other(t);
    const enc = nameOf(st, st.enc[t]);
    const head = `<p class="kicker">Pistas do time ${TEAM[t].name} · por ${enc}</p>`;
    const plain = `<ol class="clues">${st.clues.map((c, i) => `<li><b>${i + 1}ª</b><span>${h(c)}</span></li>`).join('')}</ol>`;
    const waitOpp = st.round === 1 ? '' : st.guess.opp ? `<p class="status">Time ${TEAM[o].name}: <b>já tentou interceptar</b></p>` : `<p class="status">Time ${TEAM[o].name} tentando interceptar…</p>`;
    const waitOwn = st.guess.own ? `<p class="status">Time ${TEAM[t].name}: <b>já respondeu</b></p>` : `<p class="status">Time ${TEAM[t].name} decifrando…</p>`;
    let body;
    if (st.team === t) {
      if (!st.canOwn && !st.guess.own) {
        body = `${head}<h2>Bico fechado!</h2><p class="hint">${st.myCode ? `Seu código é <b class="inline-code">${codeText(st.myCode)}</b>. ` : 'Você viu o código desta rodada. '}Nada de caras e bocas enquanto seu time pensa.</p>${plain}${waitOwn}${waitOpp}`;
      } else if (!st.guess.own) {
        body = `${head}<h2>Qual é o código?</h2><p class="hint">Conversem baixinho e marquem o número de cada pista. Quem enviar primeiro responde pelo time.</p>${picker(st, 'own')}${waitOpp}`;
      } else {
        body = `${head}<h2>Seu time respondeu <span class="inline-code">${codeText(st.guess.own.code)}</span></h2><p class="hint">Enviado por ${nameOf(st, st.guess.own.by)}.</p>${plain}${waitOpp}`;
      }
    } else if (st.team === o) {
      if (st.round === 1) {
        body = `${head}<h2>Só escute</h2><p class="hint">Na primeira rodada ninguém intercepta: ainda não tem pista nenhuma deles. Guarde estas, elas vão ajudar depois.</p>${plain}${waitOwn}`;
      } else if (!st.guess.opp) {
        body = `${head}<h2>Intercepte!</h2><p class="hint">Use as pistas das rodadas passadas (embaixo) para adivinhar o código deles.</p>${picker(st, 'opp')}${waitOwn}`;
      } else {
        body = `${head}<h2>Vocês tentaram <span class="inline-code">${codeText(st.guess.opp.code)}</span></h2><p class="hint">Enviado por ${nameOf(st, st.guess.opp.by)}.</p>${plain}${waitOwn}`;
      }
    } else {
      body = `${head}${plain}${waitOwn}${waitOpp}`;
    }
    return `<section class="stage">${body}</section>`;
  }

  function revealView(st) {
    const e = st.last;
    const t = e.team;
    const o = C.other(t);
    const cell = (g, i) => (g && g.code ? `<span class="${g.code[i] === e.code[i] ? 'ok' : 'ko'}">${g.code[i]}</span>` : '<span class="none">–</span>');
    const lines = [];
    lines.push(e.ownOk ? `<li class="good">Time ${TEAM[t].name} decifrou o próprio código.</li>` : `<li class="bad">Falha de comunicação! Time ${TEAM[t].name} leva uma ficha de falha.</li>`);
    if (e.round > 1) lines.push(e.intercepted ? `<li class="bad">Interceptado! Time ${TEAM[o].name} leva uma ficha de interceptação.</li>` : `<li class="good">Time ${TEAM[o].name} não conseguiu interceptar.</li>`);
    const canGo = !!st.team || isHost(st);
    const nextLabel = t === st.first ? `Pistas do time ${TEAM[o].name}` : 'Fim da rodada';
    return `
      <section class="stage reveal">
        <p class="kicker">Código do time ${TEAM[t].name}</p>
        <div class="code big">${e.code.map((n, i) => `<div style="--d:${i * 0.25}s"><b>${n}</b>${st.team === t ? `<span>${h(word(st.myWords[n - 1]))}</span>` : ''}</div>`).join('')}</div>
        <table class="answers">
          <thead><tr><th>Pista</th><th>Certo</th><th>${TEAM[t].name}</th>${e.round > 1 ? `<th>${TEAM[o].name}</th>` : ''}</tr></thead>
          <tbody>${e.clues.map((c, i) => `<tr><td>${h(c)}</td><td><b>${e.code[i]}</b></td><td>${cell(e.own, i)}</td>${e.round > 1 ? `<td>${cell(e.opp, i)}</td>` : ''}</tr>`).join('')}</tbody>
        </table>
        <ul class="verdicts">${lines.join('')}</ul>
        ${canGo ? `<button class="btn btn-go" data-action="continue">${nextLabel}</button>` : ''}
      </section>`;
  }

  function wordsReveal(st) {
    return `<div class="team-cols">${C.TEAMS.map((t) => `
      <div class="team-col ${TEAM[t].cls}"><h3>${TEAM[t].name}</h3>
        <ol class="final-words">${st.words[t].map((w, i) => `<li><i>${i + 1}</i>${h(word(w))}</li>`).join('')}</ol>
      </div>`).join('')}</div>`;
  }

  function tiebreakView(st) {
    const score = (t) => st.tokens[t].int - st.tokens[t].mis;
    return `
      <section class="stage">
        <h2>Empate!</h2>
        <p class="hint">Os dois times têm ${score('A')} ponto${Math.abs(score('A')) === 1 ? '' : 's'} (interceptações menos falhas). Desempate: cada time fala em voz alta seus palpites para as 4 palavras do outro. Depois revelem e vejam quem acertou mais.</p>
        ${st.words ? wordsReveal(st) : isHost(st) ? '<button class="btn btn-line" data-action="revealWords">Já falamos: revelar as palavras</button>' : '<p class="hint center">Quando os dois times tiverem falado, quem organiza revela as palavras.</p>'}
        ${isHost(st) && st.words
          ? `<div class="row">${C.TEAMS.map((t) => `<button class="btn btn-team ${TEAM[t].cls}" data-action="tiebreak" data-winner="${t}">${TEAM[t].name} acertou mais</button>`).join('')}</div>
             <button class="btn btn-line" data-action="tiebreak" data-winner="empate">Empatou de novo</button>`
          : st.words ? '<p class="hint center">Quem organiza marca o resultado.</p>' : ''}
      </section>`;
  }

  function endView(st) {
    const r = st.result || {};
    const w = r.winner;
    const why = {
      int: 'interceptou 2 códigos do outro time.',
      mis: `o time ${w ? TEAM[C.other(w)].name : ''} teve 2 falhas de comunicação.`,
      pontos: 'fez mais pontos (interceptações menos falhas).',
      palavras: 'acertou mais palavras do outro time.',
      saiu: 'o outro time ficou sem ninguém.',
    }[r.why] || '';
    const mineWon = w && st.team === w;
    return `
      <section class="stage end">
        ${w ? `<p class="kicker">${mineWon ? 'Vitória!' : 'Fim de jogo'}</p><h2 class="winner ${TEAM[w].cls}">Time ${TEAM[w].name} venceu</h2><p class="hint">O time ${TEAM[w].name} ${why}</p>` : '<h2>Empate!</h2><p class="hint">Os dois times dividem a vitória.</p>'}
        <div class="final-score">${tokens(st, 'A')}${tokens(st, 'B')}</div>
        <h3>As palavras</h3>
        ${wordsReveal(st)}
        <h3>Todas as pistas</h3>
        <div class="team-cols">${C.TEAMS.map((t) => `<div class="team-col ${TEAM[t].cls}"><h3>${TEAM[t].name}</h3>${notesFor(st, t, st.words[t])}</div>`).join('')}</div>
        ${isHost(st)
          ? '<button class="btn btn-go" data-action="start">Jogar de novo, mesmos times</button><button class="btn btn-line" data-action="lobby">Trocar os times</button>'
          : '<p class="hint center">Quem organiza começa outra partida.</p>'}
        ${trocaBtn('btn btn-line')}
      </section>`;
  }

  function gameView(st) {
    const offline = S.room && S.room.status !== 'online';
    const playing = ['clues', 'guess', 'reveal'].includes(st.phase);
    const views = { lobby: lobbyView, clues: cluesView, guess: guessView, reveal: revealView, tiebreak: tiebreakView, end: endView };
    return `
      <header class="topbar">
        <button class="roomchip" data-action="share">Sala <b>${h(st.code)}</b></button>
        ${offline ? '<span class="conn">Reconectando…</span>' : ''}
        <span class="top-actions"><button class="leave" data-action="people">Pessoas</button><button class="leave" data-action="leave">Sair</button></span>
      </header>
      ${S.room && S.room.current.outdated ? '<div class="banner"><span>Este celular está com outra versão do jogo.</span> <button class="link" data-action="reload">Recarregar</button></div>' : ''}
      ${kickBanners(st)}
      ${playing ? header(st) + wordsPanel(st) : ''}
      ${(views[st.phase] || lobbyView)(st)}
      ${playing && st.round > 1 ? notesPanel(st) : playing && st.log.length ? notesPanel(st) : ''}
      ${S.peopleOpen ? peopleSheet(st) : ''}`;
  }

  function kickBanners(st) {
    if (!S.room) return '';
    return st.players
      .filter((p) => p.id !== st.me)
      .map((p) => ({ p, k: S.room.kickStatus(p.id) }))
      .filter(({ k }) => k.votes > 0 && !k.mine)
      .map(({ p, k }) => `<div class="banner"><span>Votação para tirar <b>${h(p.name)}</b> da sala: ${k.votes} de ${k.needed}.</span> <button class="link" data-action="kick" data-id="${h(p.id)}" data-vote="true">Votar também</button></div>`)
      .join('');
  }
  function peopleSheet(st) {
    const others = st.players.filter((p) => p.id !== st.me);
    const fresh = S.peopleFresh;
    S.peopleFresh = false;
    return `
      <div class="sheet-bg" data-action="peopleClose"></div>
      <section class="sheet${fresh ? ' fresh' : ''}" role="dialog" aria-label="Pessoas na sala">
        <h3>Pessoas na sala</h3>
        <p class="sheet-lead">Alguém foi embora ou o celular sumiu? A mesa vota: a pessoa sai com os votos de metade da mesa (pelo menos 2).</p>
        <ul class="kick-list">
          ${others.length ? others.map((p) => {
            const k = S.room.kickStatus(p.id);
            const status = [p.team ? `time ${TEAM[p.team].name}` : '', p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão'].filter(Boolean).join(', ');
            return `<li><span class="kick-name">${h(p.name)}${status ? `<small>${status}</small>` : ''}${k.votes ? `<small>${k.votes} de ${k.needed} votos para sair</small>` : ''}</span><button class="kick-btn${k.mine ? ' on' : ''}" data-action="kick" data-id="${h(p.id)}" data-vote="${!k.mine}">${k.mine ? 'Desfazer voto' : 'Votar para tirar'}</button>${passaBtn(p.id)}</li>`;
          }).join('') : '<li class="kick-empty">Só você por aqui.</li>'}
        </ul>
        <button class="btn btn-line" data-action="peopleClose">Fechar</button>
      </section>`;
  }

  function needsMe(st) {
    if (!st) return false;
    if (st.phase === 'clues') return st.isEnc && !st.cluesDone[st.team];
    if (st.phase === 'guess') {
      if (st.team === st.cur) return st.canOwn && !st.guess.own;
      return st.team && st.round > 1 && !st.guess.opp;
    }
    return false;
  }

  function render() {
    const st = S.state;
    const active = document.activeElement;
    const focusKey = active && active.dataset ? active.dataset.draft : null;
    let key;
    let html;
    if (!S.room) {
      key = 'home';
      html = homeView();
    } else if (S.claim) {
      key = 'claim';
      html = claimView();
    } else if (!st) {
      key = 'loading';
      html = `<div class="loading"><p>${S.room.found === 'searching' ? 'Procurando a sala' : 'Entrando na sala'}…</p><button class="btn btn-line" data-action="cancelSearch">Cancelar</button></div>`;
    } else {
      key = `${st.phase}:${st.step}`;
      if (key !== S.screenKey) {
        if (st.phase === 'clues' && S.cluesFor !== st.round + ':' + st.games) {
          S.cluesFor = st.round + ':' + st.games;
          S.drafts.c0 = S.drafts.c1 = S.drafts.c2 = '';
        }
        if (st.phase !== 'guess') S.notes = null;
      }
      // o time trocou as palavras: pistas meio escritas não servem mais
      const sig = st.myWords ? st.myWords.join(',') : '';
      if (S.wordsSig && sig && S.wordsSig !== sig && key === S.screenKey && st.phase === 'clues' && st.round === 1) {
        S.drafts.c0 = S.drafts.c1 = S.drafts.c2 = '';
        setTimeout(() => toast('Seu time trocou as palavras.'), 0);
      }
      S.wordsSig = sig;
      html = gameView(st);
    }
    const changed = key !== S.screenKey;
    S.screenKey = key;
    $app.innerHTML = html;
    document.body.dataset.screen = st ? st.phase : 'home';
    if (changed) {
      const stage = $app.querySelector('.stage, .hero');
      if (stage) stage.classList.add('enter');
      window.scrollTo({ top: 0 });
    }
    $app.querySelectorAll('[data-draft]').forEach((el) => {
      if (S.drafts[el.dataset.draft] != null) el.value = S.drafts[el.dataset.draft];
    });
    if (focusKey) {
      const el = $app.querySelector(`[data-draft="${focusKey}"]`);
      if (el) el.focus({ preventScroll: true });
    }
    tick();
    const need = needsMe(st);
    document.title = st ? (need ? '• Sua vez — Cifra' : `Sala ${st.code} — Cifra`) : 'Cifra';
    if (changed && need && navigator.vibrate) navigator.vibrate(35);
  }

  /** Contagem dos 30 segundos quando o outro cifrador já terminou (só aviso, ninguém é cortado). */
  function tick() {
    const el = $app.querySelector('[data-countdown]');
    if (!el) return;
    const left = Math.max(0, HURRY_S - Math.floor((Date.now() - S.hurry.at) / 1000));
    el.textContent = left ? `O outro time já terminou: ${left}s` : 'Tempo! Termine as pistas.';
    el.classList.toggle('over', !left);
  }
  setInterval(tick, 1000);

  // ---------- eventos ----------

  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.draft;
    if (!k) return;
    if (k === 'code') {
      const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (v !== e.target.value) e.target.value = v;
    }
    S.drafts[k] = e.target.value;
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.dataset.form === 'clues') {
      const texts = [S.drafts.c0, S.drafts.c1, S.drafts.c2].map((x) => (x || '').trim());
      if (texts.some((x) => !x)) return toast('Escreva as 3 pistas.');
      act('clues', { texts });
      return;
    }
    const name = (S.drafts.name || '').trim();
    if (!name) {
      S.homeError = 'Escreva seu nome para entrar.';
      return render();
    }
    localStorage.setItem('cifra:nome', name);
    try {
      if (S.homeMode === 'join') {
        const code = Salas.normalizeCode(S.drafts.code || '');
        if (code.length !== 4) throw new Error('O código tem 4 letras.');
        openRoom(code, { name });
      } else {
        createRoom(name);
      }
      S.homeError = '';
    } catch (err) {
      closeRoom();
      S.homeError = err.message;
    }
    render();
  });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el || el.disabled) return;
    const a = el.dataset.action;
    const st = S.state;
    switch (a) {
      case 'mode':
        S.homeMode = el.dataset.mode;
        S.homeError = '';
        render();
        break;
      case 'share': {
        if (window.Mesa && Mesa.convite()) return;
        const url = inviteUrl(st.code);
        if (navigator.share) {
          try { await navigator.share({ title: 'Cifra', text: `Bora jogar? Sala ${st.code}`, url }); return; } catch { /* cancelado */ }
        }
        try {
          await navigator.clipboard.writeText(url);
          toast('Link do convite copiado.');
        } catch {
          toast(url);
        }
        break;
      }
      case 'leave': {
        if (!(await ask('Sair desta sala?', 'Sim', { anyPhase: true }))) return;
        const room = S.room;
        S.room = null;
        try { room.leave(); } catch { /* já tinha saído */ }
        room.close();
        goHome();
        break;
      }
      case 'people':
        S.peopleOpen = !S.peopleOpen;
        S.peopleFresh = S.peopleOpen;
        render();
        break;
      case 'peopleClose':
        S.peopleOpen = false;
        render();
        break;
      case 'kick': {
        const p = st.players.find((x) => x.id === el.dataset.id);
        if (!p) return;
        const yes = el.dataset.vote === 'true';
        if (yes && !(await ask(`Votar para tirar ${p.name} da sala?`))) return;
        try {
          if (S.room.voteKick(p.id, yes)) toast(`${p.name} saiu da sala.`);
        } catch (err) {
          toast(err.message);
        }
        break;
      }
      case 'cancelSearch':
        goHome(S.room ? S.room.code : '');
        break;
      case 'reload':
        location.reload();
        break;
      case 'resume':
        openRoom(el.dataset.code);
        break;
      case 'claim':
        try {
          S.room.claim(S.claim.id);
          S.claim = null;
          onRoomChange();
        } catch (err) {
          goHome(S.room.code, err.message);
        }
        break;
      case 'claimCancel':
        goHome(S.room.code, 'Escolha outro nome para entrar.');
        break;
      case 'team':
        act('team', { team: el.dataset.team });
        break;
      case 'passEnc':
        if (await ask('Passar a vez de cifrador para a próxima pessoa do time?')) act('passEnc', { team: el.dataset.team });
        break;
      case 'rewords':
        if (await ask('Trocar as 4 palavras do seu time? Só dá para fazer isso uma vez.')) act('rewords');
        break;
      case 'hideWords':
        S.hideWords = !S.hideWords;
        render();
        break;
      case 'notes':
        S.notes = el.dataset.tab;
        render();
        break;
      case 'digit': {
        const row = Number(el.dataset.row);
        const n = Number(el.dataset.n);
        const code = S.pick.code;
        if (code[row] === n) code[row] = null;
        else {
          const other = code.indexOf(n);
          if (other >= 0) code[other] = null;
          code[row] = n;
        }
        render();
        break;
      }
      case 'sendCode':
        act('code', { kind: el.dataset.kind, code: S.pick.code.slice() });
        break;
      case 'tiebreak':
        act('tiebreak', { winner: el.dataset.winner });
        break;
      case 'start':
        // partidas novas revezam o time que decifra primeiro
        act('start', { alternate: true });
        break;
      default:
        act(a);
    }
  });

  let wakeLock = null;
  async function keepAwake() {
    if (!S.state || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch { /* sem permissão */ }
  }
  document.addEventListener('visibilitychange', keepAwake);
  document.addEventListener('pointerdown', keepAwake);

  const urlCode = Salas.normalizeCode(params.get('sala') || '');
  if (urlCode && Salas.recentRooms(GAME.id).some((r) => r.code === urlCode && r.playerId)) openRoom(urlCode);
  // Senão, a turma pode ter vindo de outro jogo da Igoteca: entra direto na sala nova (mesa.js).
  else if (!window.Mesa || !Mesa.recebe(GAME.id, {
    cria: (nome, code) => createRoom(nome, code),
    entra: (nome, code) => openRoom(code, { name: nome }),
    erro: goHome,
  })) render();
})();
