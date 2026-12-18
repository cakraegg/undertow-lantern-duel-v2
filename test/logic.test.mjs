import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const L = require('../game/src/logic.js');

test('deck has 44 cards: 4 suits x ranks 1-5 x2 plus 4 Lantern wilds', () => {
  const deck = L.buildDeck();
  assert.equal(deck.length, 44);
  assert.equal(new Set(deck.map((c) => c.id)).size, 44);
  for (const suit of L.SUITS) {
    for (let rank = 1; rank <= 5; rank++) {
      assert.equal(deck.filter((c) => c.suit === suit && c.rank === rank).length, 2);
    }
  }
  const lanterns = deck.filter((c) => c.suit === 'lantern');
  assert.equal(lanterns.length, 4);
  assert.ok(lanterns.every((c) => c.rank === 3));
});

test('seeded shuffle and tides are deterministic; different seeds differ', () => {
  const a = L.createMatch('undertow-1');
  const b = L.createMatch('undertow-1');
  assert.deepEqual(a.hands, b.hands);
  assert.deepEqual(a.deck, b.deck);
  assert.deepEqual(a.tides, b.tides);
  assert.equal(new Set(a.tides).size, 3, 'three different tide suits');
  const c = L.createMatch('undertow-2');
  assert.notDeepEqual(
    a.hands[0].map((x) => x.id),
    c.hands[0].map((x) => x.id),
  );
  assert.equal(a.hands[0].length, 5);
  assert.equal(a.hands[1].length, 5);
  assert.equal(a.deck.length, 34);
});

test('pulls: tide rank+2, drowned 1, neutral rank, Lantern follows chosen suit', () => {
  assert.equal(L.pullFor({ suit: 'ember', rank: 4 }, 'ember', 'ember'), 6);
  assert.equal(L.pullFor({ suit: 'tide', rank: 5 }, 'tide', 'ember'), 1, 'tide is drowned when ember rises');
  assert.equal(L.pullFor({ suit: 'stone', rank: 3 }, 'stone', 'ember'), 3);
  assert.equal(L.pullFor({ suit: 'wind', rank: 2 }, 'wind', 'stone'), 1, 'wind drowned under stone tide');
  const lantern = { suit: 'lantern', rank: 3 };
  assert.equal(L.pullFor(lantern, 'ember', 'ember'), 5);
  assert.equal(L.pullFor(lantern, 'stone', 'ember'), 3);
  assert.equal(L.pullFor(lantern, 'tide', 'ember'), 1);
  assert.throws(() => L.pullFor(lantern, 'lantern', 'ember'));
});

test('capturing a lane locks it and overshoot pull is wasted', () => {
  const s = L.createMatch('capture');
  s.lanes[0].pos = 6;
  s.hands[0] = [{ id: 'x', suit: L.tideForRound(s, 1), rank: 5 }];
  const ev = L.applyMove(s, 0, { cardIndex: 0, lane: 0, chosenSuit: s.hands[0][0]?.suit });
  assert.equal(ev.pull, 7);
  assert.equal(ev.after, L.RAIL);
  assert.equal(ev.captured, true);
  assert.equal(ev.wasted, 5, 'pull past the lantern does not spill to other lanes');
  assert.equal(s.lanes[0].owner, 0);
  assert.equal(s.lanes[1].pos, 0);
  // Locked lane refuses further play.
  s.current = 1;
  assert.throws(() => L.applyMove(s, 1, { cardIndex: 0, lane: 0, chosenSuit: 'ember' }), /locked/);
  assert.ok(L.legalMoves(s, 1).every((m) => m.lane !== 0));
});

test('scoring: captured lane 2, leaning open lane 1, centred lane 0', () => {
  const s = L.createMatch('score');
  s.lanes = [
    { pos: 8, owner: 0, last: null },
    { pos: -3, owner: null, last: null },
    { pos: 0, owner: null, last: null },
  ];
  const sc = L.score(s);
  assert.deepEqual(sc.points, [2, 1]);
  assert.deepEqual(sc.captured, [1, 0]);
  assert.equal(sc.winner, 0);
});

test('tiebreaks: points, then lanterns lit, then total rope, then draw', () => {
  const s = L.createMatch('tie');
  // Equal points (2-2), player 0 lit a lantern, player 1 leans two lanes.
  s.lanes = [
    { pos: 8, owner: 0, last: null },
    { pos: -2, owner: null, last: null },
    { pos: -1, owner: null, last: null },
  ];
  assert.equal(L.score(s).winner, 0, 'lanterns break the tie');
  // Equal points and lanterns: rope decides.
  s.lanes = [
    { pos: 3, owner: null, last: null },
    { pos: -1, owner: null, last: null },
    { pos: 0, owner: null, last: null },
  ];
  assert.deepEqual(L.score(s).points, [1, 1]);
  assert.equal(L.score(s).winner, 0, 'total rope breaks the tie');
  s.lanes = [
    { pos: 2, owner: null, last: null },
    { pos: -2, owner: null, last: null },
    { pos: 0, owner: null, last: null },
  ];
  assert.equal(L.score(s).winner, null, 'perfectly even is a draw');
});

test('AI always plays a legal move at every difficulty, with a reason', () => {
  for (const level of ['casual', 'skilled', 'master']) {
    for (let i = 0; i < 12; i++) {
      const s = L.simulateMatch('legal-' + level + '-' + i, level, level);
      assert.equal(s.over, true);
      assert.ok(s.log.length <= 24, 'match ends within 3 rounds x 8 plays');
      assert.ok(s.result);
    }
    const s = L.createMatch('reason-' + level);
    s.current = 1;
    const move = L.chooseAiMove(s, 1, level);
    assert.ok(move && typeof move.reason === 'string' && move.reason.length > 8);
    assert.ok(L.legalMoves(s, 1).some(
      (m) => m.cardIndex === move.cardIndex && m.lane === move.lane && m.chosenSuit === move.chosenSuit,
    ));
  }
});

test('AI does not read the opponent hand (Skilled and Master)', () => {
  for (const level of ['skilled', 'master']) {
    const base = L.createMatch('fair-' + level);
    // Play a few moves so the position is a real mid-game one.
    for (let i = 0; i < 5; i++) {
      const p = base.current;
      L.applyMove(base, p, L.chooseAiMove(base, p, 'skilled'));
    }
    base.current = 1;
    const first = L.chooseAiMove(L.cloneState(base), 1, level);
    const tampered = L.cloneState(base);
    // Replace the human hand with the strongest cards imaginable.
    tampered.hands[0] = [1, 2, 3, 4, 5].map((r) => ({ id: 'fake-' + r, suit: 'lantern', rank: 5 }));
    const second = L.chooseAiMove(tampered, 1, level);
    assert.deepEqual(
      { c: second.cardIndex, l: second.lane, s: second.chosenSuit },
      { c: first.cardIndex, l: first.lane, s: first.chosenSuit },
      level + ' decision must not change when the opponent hand changes',
    );
  }
});

test('200 Skilled-vs-Skilled matches: first player wins 40-60% of decisive games', () => {
  let first = 0, second = 0, draws = 0;
  for (let i = 0; i < 200; i++) {
    const s = L.simulateMatch('sim-' + i, 'skilled', 'skilled');
    assert.equal(s.over, true, 'every simulated match finishes');
    if (s.result.winner === 0) first++;
    else if (s.result.winner === 1) second++;
    else draws++;
  }
  const share = first / (first + second);
  console.log(`AI-vs-AI 200 matches: first ${first}, second ${second}, draws ${draws}, first share ${(share * 100).toFixed(1)}%`);
  assert.ok(share >= 0.40 && share <= 0.60, `first-player share ${share} outside 40-60%`);
});
