/** Writes an amount in full, as Guinean invoices and receipts require. */
const FR = [
  "zéro",
  "un",
  "deux",
  "trois",
  "quatre",
  "cinq",
  "six",
  "sept",
  "huit",
  "neuf",
  "dix",
  "onze",
  "douze",
  "treize",
  "quatorze",
  "quinze",
  "seize",
  "dix-sept",
  "dix-huit",
  "dix-neuf",
];
const FR_TENS = [
  "",
  "",
  "vingt",
  "trente",
  "quarante",
  "cinquante",
  "soixante",
];
const EN = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const EN_TENS = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];

function frenchTens(n) {
  if (n < 20) return FR[n];
  if (n < 70) {
    const tens = FR_TENS[Math.floor(n / 10)],
      unit = n % 10;
    if (!unit) return tens;
    return unit === 1 ? `${tens} et un` : `${tens}-${FR[unit]}`;
  }
  if (n < 80) return n === 71 ? "soixante et onze" : `soixante-${FR[n - 60]}`;
  return n === 80 ? "quatre-vingts" : `quatre-vingt-${FR[n - 80]}`;
}
function frenchHundreds(n) {
  const hundreds = Math.floor(n / 100),
    rest = n % 100;
  if (!hundreds) return frenchTens(rest);
  const head =
    hundreds === 1 ? "cent" : `${FR[hundreds]} cent${rest ? "" : "s"}`;
  return rest ? `${head} ${frenchTens(rest)}` : head;
}
function englishHundreds(n) {
  const hundreds = Math.floor(n / 100),
    rest = n % 100,
    words = [];
  if (hundreds) words.push(`${EN[hundreds]} hundred`);
  if (rest)
    words.push(
      rest < 20
        ? EN[rest]
        : EN_TENS[Math.floor(rest / 10)] +
            (rest % 10 ? `-${EN[rest % 10]}` : ""),
    );
  return words.join(" and ");
}
const SCALES = {
  fr: [null, "mille", "million", "milliard", "billion"],
  en: [null, "thousand", "million", "billion", "trillion"],
};
function integerWords(value, language) {
  if (value === 0n) return language === "fr" ? FR[0] : EN[0];
  const words = [];
  for (let i = 4; i >= 0; i--) {
    const group = Number((value / 1000n ** BigInt(i)) % 1000n);
    if (!group) continue;
    const scale = SCALES[language][i];
    if (language === "en")
      words.push(englishHundreds(group) + (scale ? ` ${scale}` : ""));
    else if (i === 1)
      // "mille" never varies, and "cent" and "vingt" lose their s before it.
      words.push(
        group === 1
          ? "mille"
          : `${frenchHundreds(group).replace(/(cent|vingt)s$/, "$1")} mille`,
      );
    else
      words.push(
        frenchHundreds(group) +
          (scale ? ` ${scale}${group > 1 ? "s" : ""}` : ""),
      );
  }
  return words.join(" ");
}
const CURRENCIES = {
  fr: {
    GNF: ["franc guinéen", "francs guinéens"],
    USD: ["dollar américain", "dollars américains", "cent", "cents"],
    EUR: ["euro", "euros", "centime", "centimes"],
  },
  en: {
    GNF: ["Guinean franc", "Guinean francs"],
    USD: ["US dollar", "US dollars", "cent", "cents"],
    EUR: ["euro", "euros", "cent", "cents"],
  },
};

/** Returns "" when the amount cannot be written exactly, never an approximation. */
export function amountInWords(amount, currency, language = "fr") {
  const lang = language === "en" ? "en" : "fr",
    unit = CURRENCIES[lang][currency],
    match = /^(\d{1,15})(?:\.(\d+))?$/.exec(String(amount ?? ""));
  if (!unit || !match) return "";
  const whole = BigInt(match[1]),
    fraction = (match[2] ?? "").replace(/0+$/, "");
  if (fraction.length > (unit[2] ? 2 : 0)) return "";
  const minor = Number(fraction.padEnd(2, "0")),
    // French: zero and one are singular. English: only one is.
    singular = whole === 1n || (lang === "fr" && whole === 0n),
    link =
      lang === "fr" && whole >= 1000000n && whole % 1000000n === 0n
        ? "de "
        : "";
  let text = `${integerWords(whole, lang)} ${link}${unit[singular ? 0 : 1]}`;
  if (minor)
    text += ` ${lang === "fr" ? "et" : "and"} ${integerWords(BigInt(minor), lang)} ${unit[minor === 1 ? 2 : 3]}`;
  return text[0].toUpperCase() + text.slice(1);
}
