// Czysta logika losowania – bez Firebase, żeby dało się ją testować w Node.

export const MIN_GIFTS = 1;
export const MAX_GIFTS = 5;
export const DEFAULT_GIFTS = 2;

/** Najmniejsza liczba uczestników przy k prezentach na osobę (każdy daje k różnym osobom, nie sobie). */
export const minMembers = (k) => Math.max(3, k + 1);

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
 * Jedna "warstwa" losowania: każdy dostaje jedną nową osobę do obdarowania, każdy jest
 * obdarowany dokładnie raz, nikt nie losuje siebie ani osoby wylosowanej we wcześniejszej warstwie.
 * Losowa kolejność + losowy wybór spośród dozwolonych; przy ślepym zaułku – ponowna próba.
 */
function drawLayer(n, taken, rng) {
  for (let tries = 0; tries < 50; tries++) {
    const free = new Set(Array.from({ length: n }, (_, i) => i));
    const layer = new Array(n);
    let ok = true;
    for (const giver of shuffled(n, rng)) {
      const options = [...free].filter((r) => r !== giver && !taken[giver].includes(r));
      if (!options.length) {
        ok = false;
        break;
      }
      const pick = options[Math.floor(rng() * options.length)];
      layer[giver] = pick;
      free.delete(pick);
    }
    if (ok) return layer;
  }
  return null;
}

/** Wariant zawsze poprawny: losowy okrąg, każdy daje osobom stojącym o losowe, stałe odstępy dalej. */
export function circleAssignments(n, k, rng = cryptoRandom) {
  const order = shuffled(n, rng);
  const offsets = shuffled(n - 1, rng)
    .slice(0, k)
    .map((x) => x + 1);
  const result = new Array(n);
  for (let p = 0; p < n; p++) {
    result[order[p]] = offsets.map((o) => order[(p + o) % n]);
  }
  return result;
}

/**
 * Losuje dla n osób po k różnych osób do obdarowania.
 * Gwarancje: nikt nie losuje siebie, nikt nie losuje tej samej osoby dwa razy,
 * każdy jest obdarowywany dokładnie przez k różnych osób.
 *
 * @returns {number[][]} result[i] – indeksy osób, którym i robi prezent (k elementów)
 */
export function drawAssignments(n, k = DEFAULT_GIFTS, rng = cryptoRandom) {
  if (!Number.isInteger(k) || k < MIN_GIFTS || k > MAX_GIFTS) {
    throw new Error(`Liczba prezentów musi być od ${MIN_GIFTS} do ${MAX_GIFTS}`);
  }
  if (!Number.isInteger(n) || n < minMembers(k)) {
    throw new Error(`Do losowania potrzeba co najmniej ${minMembers(k)} osób`);
  }
  for (let attempt = 0; attempt < 200; attempt++) {
    const result = Array.from({ length: n }, () => []);
    let ok = true;
    for (let layer = 0; layer < k && ok; layer++) {
      const picks = drawLayer(n, result, rng);
      if (picks) picks.forEach((r, giver) => result[giver].push(r));
      else ok = false;
    }
    if (ok) return result;
  }
  return circleAssignments(n, k, rng);
}

/** Sprawdza poprawność wyniku losowania (używane w testach i przed zapisem). */
export function isValidAssignment(result, k = DEFAULT_GIFTS) {
  const n = result.length;
  const received = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const picks = result[i];
    if (!Array.isArray(picks) || picks.length !== k) return false;
    if (new Set(picks).size !== k) return false;
    for (const x of picks) {
      if (!Number.isInteger(x) || x < 0 || x >= n || x === i) return false;
      received[x]++;
    }
  }
  return received.every((c) => c === k);
}
