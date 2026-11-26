// Pure draw logic – no Firebase, so it can be tested in Node.

export const MIN_GIFTS = 1;
export const MAX_GIFTS = 5;
export const DEFAULT_GIFTS = 2;

/** Minimum participants for k gifts per person (everyone gives to k different people, never themselves). */
export const minMembers = (k) => Math.max(3, k + 1);

/** A random number in [0, 1) from the cryptographic generator. */
export function cryptoRandom() {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] / 0x100000000;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"; // no 0/O, 1/l/I

/** A random token for links and document IDs. */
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
 * One "layer" of the draw: everyone gets one new person to give to, everyone receives exactly
 * once, and nobody draws themselves or someone they already drew in an earlier layer.
 * Random order + a random pick among the allowed people; on a dead end, try again.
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

/** Always-valid fallback: a random circle where everyone gives to the people a fixed set of random steps ahead. */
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
 * Draws k different people to give to for each of n people.
 * Guarantees: nobody draws themselves, nobody draws the same person twice,
 * and everyone receives gifts from exactly k different people.
 *
 * @returns {number[][]} result[i] – indices of the people that i gives to (k entries)
 */
export function drawAssignments(n, k = DEFAULT_GIFTS, rng = cryptoRandom) {
  if (!Number.isInteger(k) || k < MIN_GIFTS || k > MAX_GIFTS) {
    throw new Error(`Gifts per person must be between ${MIN_GIFTS} and ${MAX_GIFTS}`);
  }
  if (!Number.isInteger(n) || n < minMembers(k)) {
    throw new Error(`The draw needs at least ${minMembers(k)} people`);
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

/** Checks that a draw result is valid (used in tests and before saving). */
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
