import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { _messages } from "../public/i18n.js";

const keysOf = (lang) => Object.keys(_messages[lang]).sort();

test("oba języki mają te same klucze i tego samego typu", () => {
  assert.deepEqual(keysOf("en"), keysOf("pl"));
  for (const key of keysOf("pl")) {
    assert.equal(typeof _messages.en[key], typeof _messages.pl[key], key);
    if (Array.isArray(_messages.pl[key])) assert.equal(_messages.en[key].length, _messages.pl[key].length, key);
  }
});

test("każdy klucz użyty w aplikacji istnieje", () => {
  const source = readFileSync(new URL("../public/app.js", import.meta.url), "utf8");
  const used = new Set([...source.matchAll(/\bt\("([A-Za-z]+)"/g)].map((m) => m[1]));
  assert.ok(used.size > 50);
  for (const key of used) assert.ok(key in _messages.pl, `brak tłumaczenia: ${key}`);
});

test("teksty zależne od liczby działają dla 1–5 prezentów", () => {
  for (const lang of ["pl", "en"]) {
    const m = _messages[lang];
    for (let k = 1; k <= 5; k++) {
      for (const key of ["giftCountOption", "writeLetter", "drawnIntro", "drawnFootnote", "giftCountSaved"]) {
        const text = m[key](k);
        assert.ok(text && !text.includes("undefined"), `${lang}.${key}(${k}) = ${text}`);
      }
      assert.ok(!m.invite("Ania", "Wigilia", k, "https://x").includes("undefined"));
      assert.ok(!m.revealCard(k - 1, 5).includes("undefined"));
    }
  }
  assert.equal(_messages.pl.giftCountOption(1), "1 prezent");
  assert.equal(_messages.pl.giftCountOption(2), "2 prezenty");
  assert.equal(_messages.pl.giftCountOption(5), "5 prezentów");
  assert.equal(_messages.en.giftCountOption(1), "1 gift");
  assert.equal(_messages.en.giftCountOption(3), "3 gifts");
});
