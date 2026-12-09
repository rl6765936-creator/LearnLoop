// Pure logic for quick practice (2026-12-09): the race against the clock and the flashcards.
// No DOM here, so it can be tested with node --test (ui/tests/drill.test.mjs).

export const RACE_SECONDS = 60;

export function shuffle(list, rand = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const norm = (x) => String(x || "").trim().toLowerCase();

// One quick question. kind "choice": the term, pick its meaning from 3-4; kind "tf": a term and a
// meaning – true or false. Never the same term twice in a row (when there is a choice).
export function makeQuestion(concepts, rand = Math.random, lastTerm = null) {
  const pool = concepts.length > 1 ? concepts.filter((c) => c.term !== lastTerm) : concepts;
  const c = pool[Math.floor(rand() * pool.length)];
  const others = shuffle(concepts.filter((x) => x !== c && norm(x.meaning) !== norm(c.meaning)), rand);
  const distinct = [];
  for (const o of others) if (!distinct.some((d) => norm(d.meaning) === norm(o.meaning))) distinct.push(o);
  if (distinct.length >= 2 && rand() < 0.75) {
    const wrong = distinct.slice(0, distinct.length >= 3 && rand() < 0.6 ? 3 : 2).map((o) => o.meaning);
    const options = shuffle([c.meaning, ...wrong], rand);
    return { kind: "choice", term: c.term, topic: c.topic || null, options, answer: options.indexOf(c.meaning), right: c.meaning };
  }
  const truth = !distinct.length || rand() < 0.5;
  const shown = truth ? c.meaning : distinct[0].meaning;
  return { kind: "tf", term: c.term, topic: c.topic || null, statement: shown, options: ["נכון", "לא נכון"],
    answer: truth ? 0 : 1, right: c.meaning };
}

// The race's running score: one point per right answer; the streak resets on a mistake.
export function raceStep(st, correct) {
  const streak = correct ? st.streak + 1 : 0;
  return { score: st.score + (correct ? 1 : 0), streak, bestStreak: Math.max(st.bestStreak, streak),
    answered: st.answered + 1, missed: correct ? st.missed : [...st.missed, st.current?.term].filter(Boolean) };
}

export const newRace = () => ({ score: 0, streak: 0, bestStreak: 0, answered: 0, missed: [], current: null });

// Flashcards: a deck, two piles, and "another round on what I didn't know yet".
export function newDeck(concepts, rand = Math.random, doShuffle = true) {
  return { cards: doShuffle ? shuffle(concepts, rand) : [...concepts], at: 0, known: [], later: [], round: 1, log: [] };
}

export function sortCard(deck, knew) {
  const card = deck.cards[deck.at];
  if (!card) return deck;
  return { ...deck, at: deck.at + 1, known: knew ? [...deck.known, card] : deck.known,
    later: knew ? deck.later : [...deck.later, card], log: [...deck.log, knew] };
}

export function undoCard(deck) {
  if (!deck.at) return deck;
  const knew = deck.log[deck.log.length - 1];
  return { ...deck, at: deck.at - 1, known: knew ? deck.known.slice(0, -1) : deck.known,
    later: knew ? deck.later : deck.later.slice(0, -1), log: deck.log.slice(0, -1) };
}

export const deckDone = (deck) => deck.at >= deck.cards.length;

export function againDeck(deck, rand = Math.random) {
  return { cards: shuffle(deck.later, rand), at: 0, known: [], later: [], round: deck.round + 1, log: [] };
}

export function reshuffle(deck, rand = Math.random) {           // the cards not sorted yet, in a new order
  return { ...deck, cards: [...deck.cards.slice(0, deck.at), ...shuffle(deck.cards.slice(deck.at), rand)] };
}
