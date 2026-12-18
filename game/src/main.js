// Undertow — The Lantern Duel: table UI. Rules and AI live in logic.js.
(function () {
  'use strict';
  const L = window.UndertowLogic;
  const $ = function (id) { return document.getElementById(id); };
  const LANE_NAMES = ['North lane', 'Middle lane', 'South lane'];
  const ICONS = {
    ember: '<svg width="44" height="52" viewBox="0 0 44 52" aria-hidden="true"><path d="M22 2 C28 14 38 20 38 34 a16 16 0 1 1 -32 0 C6 22 14 16 18 8 c1 6 4 9 7 11 C24 12 22 7 22 2z" fill="#e8542f"/><path d="M22 24 c4 5 8 8 8 13 a8 8 0 1 1 -16 0 c0-5 4-8 8-13z" fill="#ffb347"/></svg>',
    tide: '<svg width="52" height="44" viewBox="0 0 52 44" aria-hidden="true"><path d="M2 14 q8-9 16 0 t16 0 t16 0" fill="none" stroke="#1d86b8" stroke-width="5" stroke-linecap="round"/><path d="M2 28 q8-9 16 0 t16 0 t16 0" fill="none" stroke="#4fc3e8" stroke-width="5" stroke-linecap="round"/><path d="M2 40 q8-9 16 0 t16 0 t16 0" fill="none" stroke="#0d5a7a" stroke-width="4" stroke-linecap="round"/></svg>',
    stone: '<svg width="48" height="48" viewBox="0 0 48 48" aria-hidden="true"><path d="M24 3 L42 18 L34 44 L14 44 L6 18 Z" fill="#a8902f"/><path d="M24 3 L42 18 L24 24 L6 18 Z" fill="#d9c25e"/><path d="M24 24 L34 44 L14 44 Z" fill="#8a741f"/></svg>',
    wind: '<svg width="52" height="44" viewBox="0 0 52 44" aria-hidden="true"><path d="M4 14 h30 a8 8 0 1 0 -8-8" fill="none" stroke="#2e9e5b" stroke-width="5" stroke-linecap="round"/><path d="M4 28 h38 a8 8 0 1 1 -8 8" fill="none" stroke="#57c785" stroke-width="5" stroke-linecap="round"/></svg>',
    lantern: '<svg width="42" height="54" viewBox="0 0 42 54" aria-hidden="true"><rect x="15" y="2" width="12" height="6" rx="2" fill="#8a5a08"/><path d="M10 10 h22 l4 14 -4 20 h-22 l-4-20z" fill="#ffcf5e" stroke="#b47b12" stroke-width="2"/><ellipse cx="21" cy="27" rx="7" ry="11" fill="#fff0bd"/><rect x="14" y="46" width="14" height="5" rx="2" fill="#8a5a08"/></svg>',
  };
  function lanternSvg(lit) {
    return '<svg class="lantern' + (lit ? ' lit' : '') + '" viewBox="0 0 42 54" aria-hidden="true">' +
      '<rect x="15" y="2" width="12" height="6" rx="2" fill="#6b4a12"/>' +
      '<path d="M10 10 h22 l4 14 -4 20 h-22 l-4-20z" fill="' + (lit ? '#ffcf5e' : '#33525e') + '" stroke="#b47b12" stroke-width="2"/>' +
      '<ellipse cx="21" cy="27" rx="7" ry="11" fill="' + (lit ? '#fff6d8' : '#47626e') + '"/>' +
      '<rect x="14" y="46" width="14" height="5" rx="2" fill="#6b4a12"/></svg>';
  }

  const params = new URLSearchParams(location.search);
  let difficulty = 'skilled';
  let state = null;
  let selected = -1;       // index into the player's hand
  let lanternSuit = null;  // chosen suit for a selected Lantern
  let busy = false;        // AI is thinking / animating
  let started = false;

  function dailySeed() {
    const d = new Date();
    return 'daily-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function randomSeed() { return 'seed-' + Math.random().toString(36).slice(2, 8); }

  function newMatch(seed) {
    state = L.createMatch(seed);
    selected = -1; lanternSuit = null; busy = false;
    $('endOverlay').classList.remove('show');
    render('Your turn — pick a card, then a lane.');
    maybeAiTurn();
  }

  function currentPull(card) {
    const tide = L.tideForRound(state, Math.min(state.round, 3));
    const suit = card.suit === 'lantern' ? (lanternSuit || tide) : card.suit;
    return L.pullFor(card, suit, tide);
  }

  function render(bannerHtml) {
    const round = Math.min(state.round, 3);
    const tide = L.tideForRound(state, round);
    const drowned = L.drownedForRound(state, round);
    const next = state.round < 3 ? L.tideForRound(state, state.round + 1) : null;
    const sc = L.score(state);
    $('scoreYou').textContent = sc.points[0];
    $('scoreAi').textContent = sc.points[1];
    $('tidebar').innerHTML =
      '<span class="tidebox">🌊 Tide <span class="chip up">' + L.SUIT_LABEL[tide] + ' pulls rank + 2</span></span>' +
      '<span class="tidebox">Drowned <span class="chip down">' + L.SUIT_LABEL[drowned] + ' pulls 1</span></span>' +
      (next ? '<span class="tidebox">Next tide <span class="chip">' + L.SUIT_LABEL[next] + '</span></span>' : '<span class="tidebox">Final round</span>') +
      state.over ? '<span class="round"><b>Match complete</b></span>' : '<span class="round">Round <b>' + round + ' / 3</b> · turn ' + Math.min(state.playsThisRound + 1, 8) + ' / 8</span>';
    if (bannerHtml != null) $('banner').innerHTML = bannerHtml;
    $('aiHand').innerHTML = state.hands[1].map(function () { return '<div class="back">🏮</div>'; }).join('');
    $('deckInfo').innerHTML = 'Deck ' + state.deck.length + ' cards<br>Played ' + state.played.length;
    $('seedLine').textContent = 'Seed “' + state.seed + '” · ' + difficulty + ' AI · same seed replays the exact deal and tides';
    const last = state.log[state.log.length - 1];
    $('logLine').textContent = last
      ? 'Last: ' + (last.player === 0 ? 'You' : 'Keeper') + ' played ' + L.SUIT_LABEL[last.chosenSuit] + ' ' + last.card.rank +
        ' on the ' + LANE_NAMES[last.lane].toLowerCase() + ' — pull ' + last.pull + (last.captured ? ', lantern lit!' : '') + '.'
      : 'Drag a marker to your lantern to light it for 2 points. Open lanes lean for 1.';
    renderLanes();
    renderHand();
    renderSuitPicker();
  }

  function renderLanes() {
    const selCard = selected >= 0 ? state.hands[0][selected] : null;
    $('lanes').innerHTML = state.lanes.map(function (lane, i) {
      const pct = ((lane.pos + L.RAIL) / (2 * L.RAIL)) * 100;
      let dots = '';
      for (let p = -L.RAIL; p <= L.RAIL; p++) {
        dots += '<span class="dot' + (p === 0 ? ' centre' : '') + '" style="left:' + ((p + L.RAIL) / (2 * L.RAIL) * 100) + '%"></span>';
      }
      const target = selCard && lane.owner === null && state.current === 0 && !state.over;
      const pull = target ? currentPull(selCard) : null;
      const lastTxt = lane.last
        ? 'last: ' + L.SUIT_LABEL[lane.last.chosenSuit] + ' ' + lane.last.card.rank + ' (' + (lane.last.player === 0 ? 'you' : 'Keeper') + ')'
        : 'no card yet';
      const ownerTxt = lane.owner === 0 ? 'Your lantern lit · 2 pts' : lane.owner === 1 ? 'Keeper’s lantern lit · 2 pts' : '';
      return '<button type="button" class="lane' + (lane.owner !== null ? ' locked' : '') + (target ? ' target' : '') + '" data-lane="' + i + '"' +
        ' aria-label="' + LANE_NAMES[i] + ', marker at ' + lane.pos + (ownerTxt ? ', ' + ownerTxt : '') + (pull ? '. Play selected card here, pull ' + pull : '') + '">' +
        '<span class="lanternbox">' + lanternSvg(lane.owner === 1) + '<span class="cap">Far Shore</span></span>' +
        '<span class="railwrap"><span class="lanename">' + LANE_NAMES[i] + (ownerTxt ? ' · ' + ownerTxt : '') + '</span>' +
        '<span class="lastcard">' + lastTxt + '</span><span class="rail"></span>' + dots +
        '<span class="marker" style="left:' + pct + '%">⚓</span>' +
        (pull ? '<span class="pulltag" style="left:' + pct + '%">pull ' + pull + ' →</span>' : '') +
        '</span>' +
        '<span class="lanternbox">' + lanternSvg(lane.owner === 0) + '<span class="cap">Your Shore</span></span>' +
        '</button>';
    }).join('');
    Array.prototype.forEach.call($('lanes').querySelectorAll('.lane'), function (el) {
      el.addEventListener('click', function () { playOnLane(Number(el.dataset.lane)); });
    });
  }

  function renderHand() {
    const tide = L.tideForRound(state, Math.min(state.round, 3));
    $('hand').innerHTML = state.hands[0].map(function (card, i) {
      const suit = card.suit === 'lantern' ? (i === selected && lanternSuit ? lanternSuit : tide) : card.suit;
      const pull = L.pullFor(card, suit, tide);
      const cls = pull === 1 ? 'down' : suit === tide ? 'up' : '';
      const note = card.suit === 'lantern' ? 'wild · pull ' + pull : 'pull ' + pull;
      return '<button type="button" class="card' + (i === selected ? ' selected' : '') + '" data-card="' + i + '" data-suit="' + card.suit + '"' +
        ' aria-label="' + L.SUIT_LABEL[card.suit] + ' rank ' + card.rank + ', ' + note + '">' +
        '<span class="rank">' + card.rank + '</span><span class="icon">' + ICONS[card.suit] + '</span>' +
        '<span class="suitname">' + L.SUIT_LABEL[card.suit] + '</span>' +
        '<span class="pull ' + cls + '">' + note + '</span></button>';
    }).join('');
    Array.prototype.forEach.call($('hand').querySelectorAll('.card'), function (el) {
      el.addEventListener('click', function () { selectCard(Number(el.dataset.card)); });
    });
  }

  function renderSuitPicker() {
    const card = selected >= 0 ? state.hands[0][selected] : null;
    const show = card && card.suit === 'lantern' && state.current === 0 && !state.over;
    $('suitPicker').className = 'suitpicker' + (show ? ' show' : '');
    if (!show) { $('suitPicker').innerHTML = ''; return; }
    const tide = L.tideForRound(state, Math.min(state.round, 3));
    $('suitPicker').innerHTML = '<span> Lantern shines as:</span>' + L.SUITS.map(function (s) {
      return '<button type="button" class="btn" data-suit="' + s + '" aria-pressed="' + (lanternSuit === s) + '">' +
        L.SUIT_LABEL[s] + ' · pull ' + L.pullFor(card, s, tide) + '</button>';
    }).join('');
    Array.prototype.forEach.call($('suitPicker').querySelectorAll('[data-suit]'), function (el) {
      el.addEventListener('click', function () { lanternSuit = el.dataset.suit; render(); });
    });
  }

  function selectCard(i) {
    if (busy || state.over || state.current !== 0) return;
    selected = selected === i ? -1 : i;
    const card = state.hands[0][i];
    lanternSuit = card && card.suit === 'lantern' ? L.tideForRound(state, Math.min(state.round, 3)) : null;
    if (selected >= 0) {
      render(L.SUIT_LABEL[card.suit] + ' ' + card.rank + ' pulls <b>' + currentPull(card) + '</b> — now click a glowing lane.');
    } else render('Your turn — pick a card, then a lane.');
  }

  function playOnLane(lane) {
    if (busy || state.over || state.current !== 0 || selected < 0) return;
    if (state.lanes[lane].owner !== null) { render('That lane is locked — its lantern is lit.'); return; }
    const card = state.hands[0][selected];
    const move = { cardIndex: selected, lane: lane, chosenSuit: card.suit === 'lantern' ? lanternSuit : card.suit };
    const ev = L.applyMove(state, 0, move);
    selected = -1; lanternSuit = null;
    announce(ev);
    if (state.over) return showEnd();
    render(ev.captured ? '🏮 You lit the ' + LANE_NAMES[lane].toLowerCase() + ' lantern!' : 'Keeper is thinking…');
    maybeAiTurn();
  }

  function announce(ev) {
    $('liveRegion').textContent = (ev.player === 0 ? 'You' : 'Keeper') + ' pulled ' + ev.pull +
      ' on the ' + LANE_NAMES[ev.lane] + (ev.captured ? ' and lit the lantern.' : '.');
  }

  function maybeAiTurn() {
    if (!started || state.over || state.current !== 1) return;
    busy = true;
    setTimeout(function () {
      const move = L.chooseAiMove(state, 1, difficulty);
      if (!move) { busy = false; return; }
      const ev = L.applyMove(state, 1, move);
      busy = false;
      announce(ev);
      if (state.over) { render(); return showEnd(); }
      render('<span class="reason">“' + move.reason + '”</span> Your turn.');
    }, 750);
  }

  function showEnd() {
    const r = state.result || L.score(state);
    const won = r.winner === 0, drew = r.winner === null;
    $('endTag').textContent = drew ? 'Neither shore yields' : won ? 'Your lanterns burn brighter' : 'The Far Shore keeps its light';
    $('endH').textContent = drew ? 'A Draw' : won ? '🏮 Victory' : 'Defeat';
    $('endScore').innerHTML = 'You <b>' + r.points[0] + '</b> — <b>' + r.points[1] + '</b> Keeper';
    $('endDetail').textContent =
      'Lanterns lit: you ' + r.captured[0] + ', Keeper ' + r.captured[1] +
      '. Total rope: ' + (r.steps > 0 ? '+' : '') + r.steps + ' toward your shore. Seed “' + state.seed + '” — rematch replays this exact deal.';
    render(drew ? 'A draw on the night sea.' : won ? '🏮 Victory — your shore is lit.' : 'Defeat — the Keeper holds the far shore.');
    $('endOverlay').classList.add('show');
  }

  function setDifficulty(d) {
    difficulty = d;
    ['Casual', 'Skilled', 'Master'].forEach(function (name) {
      $('diff' + name).setAttribute('aria-pressed', String(name.toLowerCase() === d));
    });
    if (state) render();
  }
  $('diffCasual').addEventListener('click', function () { setDifficulty('casual'); });
  $('diffSkilled').addEventListener('click', function () { setDifficulty('skilled'); });
  $('diffMaster').addEventListener('click', function () { setDifficulty('master'); });
  $('howBtn').addEventListener('click', function () { $('howOverlay').classList.add('show'); });
  $('titleHowBtn').addEventListener('click', function () { $('howOverlay').classList.add('show'); });
  $('endHowBtn').addEventListener('click', function () { $('howOverlay').classList.add('show'); });
  $('howCloseBtn').addEventListener('click', function () { $('howOverlay').classList.remove('show'); });
  $('newBtn').addEventListener('click', function () { started = true; $('titleOverlay').classList.remove('show'); newMatch(randomSeed()); });
  $('dailyBtn').addEventListener('click', function () { started = true; $('titleOverlay').classList.remove('show'); newMatch(dailySeed()); });
  $('startBtn').addEventListener('click', function () {
    started = true; $('titleOverlay').classList.remove('show');
    render('Your turn — pick a card, then a lane.'); maybeAiTurn();
  });
  $('rematchBtn').addEventListener('click', function () { newMatch(state.seed); });
  $('freshBtn').addEventListener('click', function () { newMatch(randomSeed()); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { selected = -1; lanternSuit = null; $('howOverlay').classList.remove('show'); if (state) render('Your turn — pick a card, then a lane.'); }
    const n = Number(e.key);
    if (n >= 1 && n <= 5 && state && state.hands[0][n - 1]) selectCard(n - 1);
  });

  // Deterministic demo states for screenshots / judging (real game states,
  // reached by playing the actual rules with the Skilled AI on both shores).
  function autoplay(seed, plays) {
    state = L.createMatch(seed);
    for (let i = 0; i < plays && !state.over; i++) {
      const p = state.current;
      L.applyMove(state, p, L.chooseAiMove(state, p, 'skilled'));
    }
    selected = -1; lanternSuit = null; busy = false; started = true;
  }
  const demo = params.get('demo');
  if (demo === 'mid') {
    autoplay('lantern-8', 11);
    render('Round 2 — your north lantern is lit. The Ember tide is rising: your turn.');
  } else if (demo === 'select') {
    autoplay('lantern-8', 11);
    const tide = L.tideForRound(state, state.round);
    let best = 0, bestPull = -1;
    state.hands[0].forEach(function (c, i) {
      const pull = L.pullFor(c, c.suit === 'lantern' ? tide : c.suit, tide);
      if (pull > bestPull) { bestPull = pull; best = i; }
    });
    selectCard(best);
  } else if (demo === 'end') {
    autoplay('lantern-2', 99);
    showEnd();
  } else if (demo === 'tutorial') {
    started = true;
    state = L.createMatch('lantern-8');
    render('Your turn — pick a card, then a lane.');
    $('howOverlay').classList.add('show');
  } else {
    started = false;
    state = L.createMatch(params.get('seed') || randomSeed());
    render('Welcome to the night sea.');
    $('titleOverlay').classList.add('show');
  }
})();
