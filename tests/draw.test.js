import { test } from "node:test";
import assert from "node:assert/strict";
import { drawAssignments, isValidAssignment, randomId } from "../public/draw.js";

test("losowanie jest poprawne dla rodzin o różnej wielkości", () => {
  for (let n = 3; n <= 40; n++) {
    for (let round = 0; round < 200; round++) {
      const result = drawAssignments(n);
      assert.equal(result.length, n);
      assert.ok(isValidAssignment(result), `n=${n}: ${JSON.stringify(result)}`);
    }
  }
});

test("mniej niż 3 osoby – błąd", () => {
  assert.throws(() => drawAssignments(2));
  assert.throws(() => drawAssignments(0));
});

test("wariant awaryjny (okrąg) też daje poprawny wynik", () => {
  // rng zwracające stale 0.999 tworzy permutację tożsamościową, więc pętla główna zawsze odrzuca
  for (let n = 3; n <= 12; n++) {
    let calls = 0;
    const rng = () => (calls++ < 2 * 5000 * (n - 1) ? 0.999 : Math.random());
    assert.ok(isValidAssignment(drawAssignments(n, rng)));
  }
});

test("losowanie nie faworyzuje żadnej pary", () => {
  const n = 5;
  const rounds = 20000;
  const counts = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let r = 0; r < rounds; r++) {
    drawAssignments(n).forEach((pair, i) => pair.forEach((j) => counts[i][j]++));
  }
  const expected = (rounds * 2) / (n - 1);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      if (i === j) assert.equal(counts[i][j], 0);
      else assert.ok(Math.abs(counts[i][j] - expected) < expected * 0.06, `${i}->${j}: ${counts[i][j]}`);
    }
  }
});

test("isValidAssignment odrzuca błędne wyniki", () => {
  assert.equal(isValidAssignment([[1, 2], [0, 2], [0, 1]]), true);
  assert.equal(isValidAssignment([[0, 2], [0, 2], [0, 1]]), false); // sam siebie
  assert.equal(isValidAssignment([[1, 1], [0, 2], [0, 1]]), false); // dwa razy ta sama osoba
  assert.equal(isValidAssignment([[1, 2], [2, 3], [3, 0], [1, 2]]), false); // nierówny podział
});

test("randomId: długość, alfabet, unikalność", () => {
  const ids = new Set();
  for (let i = 0; i < 2000; i++) {
    const id = randomId(16);
    assert.match(id, /^[A-HJ-NP-Za-km-z2-9]{16}$/);
    ids.add(id);
  }
  assert.equal(ids.size, 2000);
});
