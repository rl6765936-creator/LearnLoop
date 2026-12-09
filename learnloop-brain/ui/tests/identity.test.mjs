// Run: node --test ui/tests/identity.test.mjs
// Decision 25.11.2026: subject identity is computed in the UI, deterministically, from the stable subject id.
import test from "node:test";
import assert from "node:assert/strict";
import { assignIdentities, identityFor, knownSlot, PALETTE, SHAPES } from "../js/identity.js";

const keyOf = (map) => Object.fromEntries([...map].map(([id, v]) => [id, `${v.key}/${v.shape}`]));

test("the same subjects always get the same identity (also after a reload)", () => {
  const list = [{ id: "subj_1", name: "Python" }, { id: "subj_12", name: "C#" }, { id: "subj_20", name: "אלגברה לינארית" }];
  assert.deepEqual(keyOf(assignIdentities(list)), keyOf(assignIdentities([...list].reverse())));
});

test("subjects from the approved initial mapping get their color and shape", () => {
  const m = assignIdentities([{ id: "subj_1", name: "Python" }, { id: "subj_2", name: "C#" }, { id: "subj_3", name: "סוכני AI" },
    { id: "subj_4", name: "אלגוריתמים" }, { id: "subj_5", name: "מסדי נתונים" }]);
  assert.equal(m.get("subj_1").key, "lavender");
  assert.equal(m.get("subj_2").key, "sky");
  assert.equal(m.get("subj_3").shape, "orbit");
  assert.equal(m.get("subj_4").key, "mint");
  assert.equal(m.get("subj_5").shape, "cylinder");
  assert.equal(knownSlot("  python "), 0);
  assert.equal(knownSlot("Rust"), null);
});

test("a new subject never changes the identity of existing subjects", () => {
  const before = [{ id: "subj_1", name: "Python" }, { id: "subj_5", name: "Rust" }, { id: "subj_9", name: "Go" }];
  const after = [...before, { id: "subj_30", name: "Kotlin" }];
  const a = keyOf(assignIdentities(before)), b = keyOf(assignIdentities(after));
  for (const id of Object.keys(a)) assert.equal(b[id], a[id]);
});

test("no two subjects share a color while the palette has free slots", () => {
  const list = Array.from({ length: PALETTE.length }, (_, i) => ({ id: `subj_${i + 1}`, name: `נושא ${i}` }));
  const colors = [...assignIdentities(list).values()].map((v) => v.key);
  assert.equal(new Set(colors).size, PALETTE.length);
});

test("two subjects with the same known name do not collide", () => {
  const m = assignIdentities([{ id: "subj_1", name: "Python" }, { id: "subj_2", name: "python" }]);
  assert.notEqual(m.get("subj_1").key, m.get("subj_2").key);
});

test("beyond the palette the shape still varies, and every shape exists", () => {
  const list = Array.from({ length: 40 }, (_, i) => ({ id: `subj_${i + 1}`, name: `x${i}` }));
  for (const v of assignIdentities(list).values()) assert.ok(SHAPES[v.shape], v.shape);
  assert.ok(identityFor("subj_99", "Haskell").base.startsWith("#"));
});

test("every palette has five tones and the star is never a subject shape", () => {
  for (const p of PALETTE) for (const k of ["l1", "l2", "mid", "strong", "ink"]) assert.match(p[k], /^#[0-9A-F]{6}$/i);
  assert.ok(!PALETTE.some((p) => p.shape === "star"));
});

test("each subject page gets its own look in the site's design colors", async () => {
  const { subjectLook, SUBJECT_LOOKS } = await import("../js/identity.js");
  const py = subjectLook("gold", "hexagon"), db = subjectLook("sky", "cylinder");
  assert.notEqual(py.vars["--hx-a2"], db.vars["--hx-a2"]);
  assert.notEqual(py.pattern, db.pattern);
  assert.equal(db.shape, "cylinder");
  assert.equal(subjectLook("nope", "nope").shape, "circle");             // unknown: safe defaults
  assert.deepEqual(subjectLook("nope", "x").vars, subjectLook("gold", "x").vars);
  assert.equal(new Set(Object.values(SUBJECT_LOOKS).map((l) => l.pattern)).size, Object.keys(SUBJECT_LOOKS).length);
});
