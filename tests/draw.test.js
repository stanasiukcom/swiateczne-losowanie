import { test } from "node:test";
import assert from "node:assert/strict";
import {
  drawAssignments,
  circleAssignments,
  isValidAssignment,
  randomId,
  minMembers,
  MAX_GIFTS,
} from "../public/draw.js";

test("losowanie jest poprawne dla każdej liczby prezentów i wielkości rodziny", () => {
  for (let k = 1; k <= MAX_GIFTS; k++) {
    for (let n = minMembers(k); n <= 30; n++) {
      for (let round = 0; round < 60; round++) {
        const result = drawAssignments(n, k);
        assert.equal(result.length, n);
        assert.ok(isValidAssignment(result, k), `n=${n}, k=${k}: ${JSON.stringify(result)}`);
      }
    }
  }
});

test("za mało osób albo zła liczba prezentów – błąd", () => {
  assert.throws(() => drawAssignments(2, 1));
  assert.throws(() => drawAssignments(3, 3)); // przy 3 prezentach potrzeba 4 osób
  assert.throws(() => drawAssignments(10, 0));
  assert.throws(() => drawAssignments(10, 6));
  assert.throws(() => drawAssignments(10, 1.5));
});

test("wariant awaryjny (okrąg) zawsze daje poprawny wynik", () => {
  for (let k = 1; k <= MAX_GIFTS; k++) {
    for (let n = minMembers(k); n <= 15; n++) {
      assert.ok(isValidAssignment(circleAssignments(n, k), k), `n=${n}, k=${k}`);
    }
  }
});

test("nawet zepsuty generator losowy daje poprawny wynik", () => {
  for (let k = 1; k <= MAX_GIFTS; k++) {
    for (let n = minMembers(k); n <= 12; n++) {
      assert.ok(isValidAssignment(drawAssignments(n, k, () => 0.999), k), `n=${n}, k=${k}`);
      assert.ok(isValidAssignment(drawAssignments(n, k, () => 0), k), `n=${n}, k=${k}`);
    }
  }
});

for (const [n, k] of [
  [5, 2],
  [6, 3],
  [4, 1],
]) {
  test(`losowanie nie faworyzuje żadnej pary (n=${n}, k=${k})`, () => {
    const rounds = 20000;
    const counts = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let r = 0; r < rounds; r++) {
      drawAssignments(n, k).forEach((picks, i) => picks.forEach((j) => counts[i][j]++));
    }
    const expected = (rounds * k) / (n - 1);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        if (i === j) assert.equal(counts[i][j], 0);
        else assert.ok(Math.abs(counts[i][j] - expected) < expected * 0.06, `${i}->${j}: ${counts[i][j]}`);
      }
    }
  });
}

test("isValidAssignment odrzuca błędne wyniki", () => {
  assert.equal(isValidAssignment([[1, 2], [0, 2], [0, 1]]), true);
  assert.equal(isValidAssignment([[0, 2], [0, 2], [0, 1]]), false); // sam siebie
  assert.equal(isValidAssignment([[1, 1], [0, 2], [0, 1]]), false); // dwa razy ta sama osoba
  assert.equal(isValidAssignment([[1, 2], [2, 3], [3, 0], [1, 2]]), false); // nierówny podział
  assert.equal(isValidAssignment([[1], [2], [0]], 1), true);
  assert.equal(isValidAssignment([[1], [2], [0]], 2), false); // zła liczba prezentów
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
