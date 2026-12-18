// Undertow — The Lantern Duel: pure rules + AI.
// Classic script in the browser (window.UndertowLogic) and CommonJS in Node tests.
// No DOM, no network, no dependencies. All randomness comes from the match seed.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.UndertowLogic = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SUITS = ['ember', 'tide', 'stone', 'wind'];
  const SUIT_LABEL = { ember: 'Ember', tide: 'Tide', stone: 'Stone', wind: 'Wind', lantern: 'Lantern' };
  const OPPOSITE = { ember: 'tide', tide: 'ember', stone: 'wind', wind: 'stone' };
  // Rail -8..+8 (17 stops). With pulls up to 7, no single card can steal a
  // centred lane, and 200-match AI-vs-AI simulation stays near even.
  const RAIL = 8;
  const HAND_SIZE = 5;
  const ROUNDS = 3;
  const TURNS_PER_ROUND = 4; // per player

  function hashSeed(text) {
    let h = 2166136261 >>> 0;
    const s = String(text == null ? 'undertow' : text);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  // mulberry32 step on a stored integer state, so a match can be cloned.
  function nextRandom(state) {
    state.rngState = (state.rngState + 0x6D2B79F5) >>> 0;
    let t = state.rngState;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function shuffled(items, state) {
    const a = items.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(nextRandom(state) * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  function buildDeck() {
    const deck = [];
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 5; rank++) {
        for (let copy = 0; copy < 2; copy++) {
          deck.push({ id: suit + '-' + rank + '-' + copy, suit: suit, rank: rank });
        }
      }
    }
    for (let copy = 0; copy < 4; copy++) {
      deck.push({ id: 'lantern-3-' + copy, suit: 'lantern', rank: 3 });
    }
    return deck; // 44 cards
  }

  function tideForRound(state, round) {
    return state.tides[round - 1];
  }
  function drownedForRound(state, round) {
    return OPPOSITE[tideForRound(state, round)];
  }

  function createMatch(seedText) {
    const seed = String(seedText == null || seedText === '' ? 'undertow' : seedText);
    const state = {
      seed: seed,
      rngState: hashSeed(seed),
      deck: [],
      hands: [[], []],
      lanes: [
        { pos: 0, owner: null, last: null },
        { pos: 0, owner: null, last: null },
        { pos: 0, owner: null, last: null },
      ],
      tides: [],
      round: 1,
      playsThisRound: 0,
      current: 0,
      played: [],
      log: [],
      over: false,
      result: null,
    };
    state.deck = shuffled(buildDeck(), state);
    // Three different tide suits, drawn from the same seeded stream.
    state.tides = shuffled(SUITS, state).slice(0, ROUNDS);
    for (let i = 0; i < HAND_SIZE; i++) {
      state.hands[0].push(state.deck.pop());
      state.hands[1].push(state.deck.pop());
    }
    return state;
  }

  function cloneState(state) {
    return JSON.parse(JSON.stringify(state));
  }

  // Pull strength of a card played as `chosenSuit` (only Lanterns choose).
  function pullFor(card, chosenSuit, tideSuit) {
    const suit = card.suit === 'lantern' ? chosenSuit : card.suit;
    if (!SUITS.includes(suit)) throw new Error('a Lantern must choose a suit');
    if (suit === tideSuit) return card.rank + 2;
    if (suit === OPPOSITE[tideSuit]) return 1;
    return card.rank;
  }

  function direction(player) { return player === 0 ? 1 : -1; }

  function legalMoves(state, player) {
    if (state.over || player !== state.current) return [];
    const moves = [];
    state.hands[player].forEach(function (card, cardIndex) {
      const suits = card.suit === 'lantern' ? SUITS : [card.suit];
      for (const chosenSuit of suits) {
        for (let lane = 0; lane < 3; lane++) {
          if (state.lanes[lane].owner === null) {
            moves.push({ cardIndex: cardIndex, lane: lane, chosenSuit: chosenSuit });
          }
        }
      }
    });
    return moves;
  }

  function score(state) {
    const points = [0, 0];
    const captured = [0, 0];
    let steps = 0; // signed: positive favours player 0
    for (const lane of state.lanes) {
      steps += lane.pos;
      if (lane.owner !== null) {
        points[lane.owner] += 2;
        captured[lane.owner] += 1;
      } else if (lane.pos > 0) points[0] += 1;
      else if (lane.pos < 0) points[1] += 1;
    }
    let winner = null;
    if (points[0] !== points[1]) winner = points[0] > points[1] ? 0 : 1;
    else if (captured[0] !== captured[1]) winner = captured[0] > captured[1] ? 0 : 1;
    else if (steps !== 0) winner = steps > 0 ? 0 : 1;
    return { points: points, captured: captured, steps: steps, winner: winner };
  }

  function finishIfNeeded(state) {
    const allCaptured = state.lanes.every(function (l) { return l.owner !== null; });
    if (allCaptured || state.round > ROUNDS) {
      state.over = true;
      state.result = score(state);
    }
  }

  // Apply one play. Mutates `state`; returns an event describing what happened.
  function applyMove(state, player, move) {
    if (state.over) throw new Error('the match is over');
    if (player !== state.current) throw new Error('not this player\'s turn');
    const lane = state.lanes[move.lane];
    if (!lane || lane.owner !== null) throw new Error('that lane is locked');
    const card = state.hands[player][move.cardIndex];
    if (!card) throw new Error('no such card in hand');
    const chosenSuit = card.suit === 'lantern' ? move.chosenSuit : card.suit;
    const tideSuit = tideForRound(state, state.round);
    const pull = pullFor(card, chosenSuit, tideSuit);
    const before = lane.pos;
    const raw = before + direction(player) * pull;
    const clamped = Math.max(-RAIL, Math.min(RAIL, raw));
    lane.pos = clamped;
    lane.last = { player: player, card: card, chosenSuit: chosenSuit, pull: pull };
    const captured = Math.abs(clamped) === RAIL;
    if (captured) lane.owner = player;
    const wasted = Math.abs(raw - clamped);

    state.hands[player].splice(move.cardIndex, 1);
    state.played.push({ player: player, card: card, chosenSuit: chosenSuit, lane: move.lane, round: state.round });
    if (state.deck.length > 0) state.hands[player].push(state.deck.pop());

    const event = {
      player: player, card: card, chosenSuit: chosenSuit, lane: move.lane,
      pull: pull, before: before, after: clamped, captured: captured, wasted: wasted,
      round: state.round, tideSuit: tideSuit,
    };
    state.log.push(event);

    state.playsThisRound += 1;
    if (state.playsThisRound >= TURNS_PER_ROUND * 2) {
      state.round += 1;
      state.playsThisRound = 0;
      // The other shore opens each new round, softening first-player edge.
      state.current = state.round % 2 === 1 ? 0 : 1;
    } else {
      state.current = 1 - player;
    }
    finishIfNeeded(state);
    return event;
  }

  // ---- AI ---------------------------------------------------------------
  // The AI reads only public information plus its own hand: lane positions,
  // tides now/next, cards already played, deck size. It never reads the
  // opponent's hand or the deck order (a test proves this).

  function laneValueFor(state, player) {
    const dir = direction(player);
    let value = 0;
    for (const lane of state.lanes) {
      const toward = lane.pos * dir; // positive = leaning to `player`
      if (lane.owner === player) value += 100;
      else if (lane.owner !== null) value -= 100;
      else {
        value += toward * 4;
        if (toward > 0) value += 14;        // currently scoring the open point
        if (toward < 0) value -= 14;
        if (toward >= RAIL - 4) value += 22; // close to lighting the lantern
        if (toward <= -(RAIL - 4)) value -= 22;
      }
    }
    return value;
  }

  function cardKeepCost(state, player, card, difficulty) {
    // What you give up by spending this card now.
    let cost = card.rank * 1.1;
    const nextTide = state.round < ROUNDS ? tideForRound(state, state.round + 1) : null;
    if (card.suit === 'lantern') cost += difficulty === 'master' ? 7 : 4.5;
    if (nextTide && card.suit === nextTide) cost += card.rank * 1.4;
    if (nextTide && card.suit === OPPOSITE[nextTide]) cost -= 1.5; // spend drowned cards
    if (card.suit === drownedForRound(state, state.round)) cost -= 2;
    return cost;
  }

  function evaluateMove(state, player, move, difficulty) {
    const card = state.hands[player][move.cardIndex];
    const laneBefore = state.lanes[move.lane];
    const dir = direction(player);
    const threatBefore = laneBefore.owner === null && laneBefore.pos * dir <= -(RAIL - 5);
    const next = cloneState(state);
    const event = applyMove(next, player, move);
    let value = laneValueFor(next, player) - laneValueFor(state, player);
    value -= event.wasted * 2.2;                       // overshoot is wasted pull
    value -= cardKeepCost(state, player, card, difficulty) * 0.55;
    if (event.captured) value += 26;
    if (threatBefore && !event.captured) value += 16;  // pulled a threatened lane back
    // Double pressure: two open lanes leaning our way at once.
    const leaning = next.lanes.filter(function (l) { return l.owner === null && l.pos * dir >= 3; }).length;
    if (leaning >= 2) value += 9;

    if (difficulty !== 'casual' && !next.over) {
      // One ply of the opponent's most threatening reply, estimated from
      // public information only: the strongest pull still unseen.
      const unseen = unseenPullEstimate(state, player, difficulty);
      let worst = 0;
      for (const lane of next.lanes) {
        if (lane.owner !== null) continue;
        const towardOpponent = -lane.pos * dir;
        if (towardOpponent + unseen >= RAIL) worst = Math.max(worst, 46); // they could light it
        else if (towardOpponent + unseen >= RAIL - 2) worst = Math.max(worst, 14);
      }
      value -= worst * 0.8;
    }
    if (difficulty === 'master' && next.over) {
      const s = score(next);
      value += s.winner === player ? 60 : s.winner === null ? 0 : -60;
      value += (s.points[player] - s.points[1 - player]) * 12;
    }
    return { move: move, value: value, event: event };
  }

  function unseenPullEstimate(state, player, difficulty) {
    if (difficulty !== 'master') return 6; // a strong tide card, assumed
    // Card counting: full deck minus played cards minus my own hand.
    const seen = new Set();
    for (const p of state.played) seen.add(p.card.id);
    for (const c of state.hands[player]) seen.add(c.id);
    const tideSuit = tideForRound(state, state.round);
    let best = 1;
    for (const card of buildDeck()) {
      if (seen.has(card.id)) continue;
      const suits = card.suit === 'lantern' ? SUITS : [card.suit];
      for (const s of suits) best = Math.max(best, pullFor(card, s, tideSuit));
    }
    return best;
  }

  function reasonFor(state, player, scored) {
    const laneNames = ['Ember lane', 'Middle lane', 'Far lane'];
    const names = ['north', 'middle', 'south'];
    const lane = names[scored.move.lane];
    if (scored.event.captured) return 'AI lights the ' + lane + ' lantern.';
    const before = state.lanes[scored.move.lane].pos * direction(player);
    if (before <= -(RAIL - 5)) return 'AI hauls the ' + lane + ' rope back to stop your lantern.';
    if (scored.event.pull >= 6) return 'AI rides the ' + SUIT_LABEL[scored.event.tideSuit] + ' tide for a pull of ' + scored.event.pull + '.';
    if (scored.event.card.suit === 'lantern') return 'AI spends a Lantern wild on the ' + lane + ' lane.';
    if (scored.event.pull === 1) return 'AI dumps a drowned card on the ' + lane + ' lane.';
    return 'AI pulls the ' + lane + ' lane toward its shore.';
    void laneNames;
  }

  function chooseAiMove(state, player, difficulty) {
    const level = difficulty || 'skilled';
    const moves = legalMoves(state, player);
    if (moves.length === 0) return null;
    const scored = moves.map(function (m) { return evaluateMove(state, player, m, level); });
    scored.sort(function (a, b) { return b.value - a.value; });
    let pick = scored[0];
    if (level === 'casual') {
      // Seeded weighted pick among the five best: human, beatable, repeatable.
      const top = scored.slice(0, Math.min(5, scored.length));
      const weights = top.map(function (_, i) { return top.length - i; });
      const total = weights.reduce(function (a, b) { return a + b; }, 0);
      let roll = nextRandom(state) * total;
      for (let i = 0; i < top.length; i++) {
        roll -= weights[i];
        if (roll <= 0) { pick = top[i]; break; }
      }
    }
    return {
      cardIndex: pick.move.cardIndex,
      lane: pick.move.lane,
      chosenSuit: pick.move.chosenSuit,
      value: pick.value,
      reason: reasonFor(state, player, pick),
    };
  }

  function simulateMatch(seed, difficultyA, difficultyB) {
    const state = createMatch(seed);
    let guard = 0;
    while (!state.over && guard++ < 100) {
      const player = state.current;
      const move = chooseAiMove(state, player, player === 0 ? difficultyA : difficultyB);
      if (!move) break;
      applyMove(state, player, move);
    }
    return state;
  }

  return {
    SUITS: SUITS, SUIT_LABEL: SUIT_LABEL, OPPOSITE: OPPOSITE,
    RAIL: RAIL, HAND_SIZE: HAND_SIZE, ROUNDS: ROUNDS, TURNS_PER_ROUND: TURNS_PER_ROUND,
    hashSeed: hashSeed, buildDeck: buildDeck, createMatch: createMatch,
    cloneState: cloneState, pullFor: pullFor, legalMoves: legalMoves,
    applyMove: applyMove, score: score, chooseAiMove: chooseAiMove,
    simulateMatch: simulateMatch, tideForRound: tideForRound,
    drownedForRound: drownedForRound,
  };
});
