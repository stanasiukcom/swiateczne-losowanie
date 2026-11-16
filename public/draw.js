// Czysta logika losowania – bez Firebase, żeby dało się ją testować w Node.

/** Losowa liczba z [0, 1) z kryptograficznego generatora. */
export function cryptoRandom() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x100000000;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"; // bez 0/O, 1/l/I

/** Losowy token do linków i identyfikatorów dokumentów. */
export function randomId(length = 20) {
  let out = "";
  const limit = 256 - (256 % ALPHABET.length);
  while (out.length < length) {
    const bytes = new Uint8Array(length * 2);
    crypto.getRandomValues(bytes);
    for (const b of bytes) {
      if (b < limit && out.length < length) out += ALPHABET[b % ALPHABET.length];
    }
  }
  return out;
}

function shuffled(n, rng) {
  const a = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Losuje dla n osób po 2 różne osoby do obdarowania.
 * Gwarancje: nikt nie losuje siebie, nikt nie losuje tej samej osoby dwa razy,
 * każdy jest obdarowywany dokładnie przez 2 różne osoby.
 *
 * @returns {number[][]} result[i] = [a, b] – indeksy osób, którym i robi prezent
 */
export function drawAssignments(n, rng = cryptoRandom) {
  if (!Number.isInteger(n) || n < 3) {
    throw new Error("Do losowania potrzeba co najmniej 3 osób");
  }
  // Dwie niezależne losowe permutacje bez punktów stałych, różne na każdej pozycji.
  for (let attempt = 0; attempt < 5000; attempt++) {
    const a = shuffled(n, rng);
    const b = shuffled(n, rng);
    let ok = true;
    for (let i = 0; i < n; i++) {
      if (a[i] === i || b[i] === i || a[i] === b[i]) {
        ok = false;
        break;
      }
    }
    if (ok) return a.map((x, i) => [x, b[i]]);
  }
  // Awaryjnie (praktycznie nieosiągalne): losowy okrąg, każdy daje dwóm następnym.
  const order = shuffled(n, rng);
  const result = new Array(n);
  for (let k = 0; k < n; k++) {
    result[order[k]] = [order[(k + 1) % n], order[(k + 2) % n]];
  }
  return result;
}

/** Sprawdza poprawność wyniku losowania (używane w testach i przed zapisem). */
export function isValidAssignment(result) {
  const n = result.length;
  const received = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const pair = result[i];
    if (!Array.isArray(pair) || pair.length !== 2) return false;
    const [a, b] = pair;
    if (a === i || b === i || a === b) return false;
    for (const x of pair) {
      if (!Number.isInteger(x) || x < 0 || x >= n) return false;
      received[x]++;
    }
  }
  return received.every((c) => c === 2);
}
