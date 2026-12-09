// Run: node --test ui/tests/drill.test.mjs
// Quick practice (2026-12-09): race questions and flashcard piles – pure logic.
import test from "node:test";
import assert from "node:assert/strict";
import { againDeck, deckDone, makeQuestion, newDeck, newRace, raceStep, reshuffle, sortCard, undoCard } from "../js/drill_logic.js";

const seeded = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const C = ["a", "b", "c", "d", "e"].map((x) => ({ term: `T${x}`, meaning: `meaning ${x}`, topic: "Lists" }));

test("every question has exactly one right answer, among 2-4 different options", () => {
  const rand = seeded(7);
  let last = null, kinds = new Set();
  for (let i = 0; i < 300; i++) {
    const q = makeQuestion(C, rand, last);
    kinds.add(q.kind);
    assert.notEqual(q.term, last);
    const c = C.find((x) => x.term === q.term);
    if (q.kind === "choice") {
      assert.ok(q.options.length >= 3 && q.options.length <= 4);
      assert.equal(new Set(q.options).size, q.options.length);
      assert.equal(q.options[q.answer], c.meaning);
    } else {
      assert.equal(q.answer === 0, q.statement === c.meaning);
    }
    last = q.term;
  }
  assert.deepEqual([...kinds].sort(), ["choice", "tf"]);
});

test("with only two concepts the race still works (true/false)", () => {
  const q = makeQuestion(C.slice(0, 2), seeded(3));
  assert.equal(q.kind, "tf");
});

test("race score, streak and the missed terms", () => {
  let st = newRace();
  for (const ok of [true, true, false, true]) st = { ...raceStep({ ...st, current: { term: ok ? "x" : "missed" } }, ok), current: null };
  assert.deepEqual([st.score, st.streak, st.bestStreak, st.answered, st.missed], [3, 1, 2, 4, ["missed"]]);
});

test("flashcards: piles, undo, another round on what is not known yet", () => {
  let d = newDeck(C, seeded(1));
  assert.equal(new Set(d.cards.map((c) => c.term)).size, 5);
  d = sortCard(d, true); d = sortCard(d, false); d = sortCard(d, false);
  d = undoCard(d);
  assert.deepEqual([d.at, d.known.length, d.later.length], [2, 1, 1]);
  d = reshuffle(d, seeded(9));
  assert.equal(d.cards.length, 5);
  while (!deckDone(d)) d = sortCard(d, false);
  assert.equal(d.later.length, 4);
  const again = againDeck(d, seeded(2));
  assert.deepEqual([again.cards.length, again.round, again.at], [4, 2, 0]);
});
