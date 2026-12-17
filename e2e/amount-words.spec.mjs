// Amounts written in full on invoices and receipts. No browser is needed.
import { expect, test } from "@playwright/test";
import { amountInWords } from "../src/pilot/amount-words.js";

for (const [amount, french] of [
  ["0", "Zéro franc guinéen"],
  ["1", "Un franc guinéen"],
  ["21", "Vingt et un francs guinéens"],
  ["71", "Soixante et onze francs guinéens"],
  ["80", "Quatre-vingts francs guinéens"],
  ["81", "Quatre-vingt-un francs guinéens"],
  ["99", "Quatre-vingt-dix-neuf francs guinéens"],
  ["200", "Deux cents francs guinéens"],
  ["1000", "Mille francs guinéens"],
  ["80000", "Quatre-vingt mille francs guinéens"],
  ["200000", "Deux cent mille francs guinéens"],
  ["1000000", "Un million de francs guinéens"],
  ["1250000", "Un million deux cent cinquante mille francs guinéens"],
  ["200000000", "Deux cents millions de francs guinéens"],
])
  test(`writes ${amount} GNF in French`, () =>
    expect(amountInWords(amount, "GNF", "fr")).toBe(french));

test("writes English and cents", () => {
  expect(amountInWords("1250000", "GNF", "en")).toBe(
    "One million two hundred and fifty thousand Guinean francs",
  );
  expect(amountInWords("43.20", "USD", "fr")).toBe(
    "Quarante-trois dollars américains et vingt cents",
  );
  expect(amountInWords("43.01", "EUR", "en")).toBe(
    "Forty-three euros and one cent",
  );
});

test("writes nothing rather than a wrong amount", () => {
  for (const amount of [
    "0.5",
    "-1",
    "1e9",
    "",
    null,
    undefined,
    "1".repeat(16),
  ])
    expect(amountInWords(amount, "GNF", "fr")).toBe("");
  expect(amountInWords("1.005", "USD", "fr")).toBe("");
  expect(amountInWords("5", "XOF", "fr")).toBe("");
});
