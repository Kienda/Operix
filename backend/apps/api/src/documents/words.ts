/** Deterministic amounts in words. Integer arithmetic only: no floating point, no AI. */
const FR = [
  'zéro',
  'un',
  'deux',
  'trois',
  'quatre',
  'cinq',
  'six',
  'sept',
  'huit',
  'neuf',
  'dix',
  'onze',
  'douze',
  'treize',
  'quatorze',
  'quinze',
  'seize',
  'dix-sept',
  'dix-huit',
  'dix-neuf',
];
const FR_TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante'];
const EN = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const EN_TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];

function frenchBelowHundred(n: number, final: boolean): string {
  if (n < 20) return FR[n];
  if (n < 70) {
    const tens = FR_TENS[Math.floor(n / 10)],
      unit = n % 10;
    return unit === 0 ? tens : unit === 1 ? `${tens} et un` : `${tens}-${FR[unit]}`;
  }
  if (n < 80) return n === 71 ? 'soixante et onze' : `soixante-${FR[n - 60]}`;
  // "quatre-vingts" keeps its s only when nothing follows it.
  return n === 80 ? (final ? 'quatre-vingts' : 'quatre-vingt') : `quatre-vingt-${FR[n - 80]}`;
}
function frenchBelowThousand(n: number, final: boolean): string {
  const hundreds = Math.floor(n / 100),
    rest = n % 100;
  if (!hundreds) return frenchBelowHundred(rest, final);
  const head = hundreds === 1 ? 'cent' : `${FR[hundreds]} cent${rest === 0 && final ? 's' : ''}`;
  return rest ? `${head} ${frenchBelowHundred(rest, final)}` : head;
}
function groups(value: bigint): number[] {
  const list: number[] = [];
  for (let rest = value; rest > 0n; rest /= 1000n) list.push(Number(rest % 1000n));
  return list;
}
export function frenchInteger(value: bigint): string {
  if (value === 0n) return FR[0];
  const scale = ['', 'mille', 'million', 'milliard', 'billion', 'billiard'];
  const parts: string[] = [];
  groups(value).forEach((n, i) => {
    if (!n) return;
    if (i === 0) parts.unshift(frenchBelowThousand(n, true));
    // "mille" is invariable and agrees nothing: deux cent mille, quatre-vingt mille.
    else if (i === 1) parts.unshift(n === 1 ? 'mille' : `${frenchBelowThousand(n, false)} mille`);
    else parts.unshift(`${frenchBelowThousand(n, true)} ${scale[i]}${n > 1 ? 's' : ''}`);
  });
  return parts.join(' ');
}
function englishBelowThousand(n: number): string {
  const hundreds = Math.floor(n / 100),
    rest = n % 100;
  const tail =
    rest < 20 ? EN[rest] : EN_TENS[Math.floor(rest / 10)] + (rest % 10 ? `-${EN[rest % 10]}` : '');
  if (!hundreds) return tail;
  return `${EN[hundreds]} hundred${rest ? ` and ${tail}` : ''}`;
}
export function englishInteger(value: bigint): string {
  if (value === 0n) return EN[0];
  const scale = ['', ' thousand', ' million', ' billion', ' trillion', ' quadrillion'];
  const parts: string[] = [];
  groups(value).forEach((n, i) => {
    if (n) parts.unshift(englishBelowThousand(n) + scale[i]);
  });
  return parts.join(' ');
}

const UNITS: Record<string, Record<'fr' | 'en', [string, string, string, string]>> = {
  GNF: {
    fr: ['franc guinéen', 'francs guinéens', '', ''],
    en: ['Guinean franc', 'Guinean francs', '', ''],
  },
  USD: {
    fr: ['dollar américain', 'dollars américains', 'cent', 'cents'],
    en: ['US dollar', 'US dollars', 'cent', 'cents'],
  },
  EUR: { fr: ['euro', 'euros', 'centime', 'centimes'], en: ['euro', 'euros', 'cent', 'cents'] },
};
/** `amount` is the authoritative decimal string. Arabic documents use French, the legal language. */
export function amountInWords(amount: string, currency: string, language: string): string {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(amount);
  const lang = language === 'en' ? 'en' : 'fr';
  const unit = UNITS[currency]?.[lang];
  if (!match || !unit) return '';
  const whole = BigInt(match[1]),
    cents = Number((match[2] ?? '').padEnd(2, '0') || '0');
  const spell = lang === 'en' ? englishInteger : frenchInteger;
  // French: zero and one are singular; English: only one is singular.
  const plural = lang === 'fr' ? whole > 1n : whole !== 1n;
  const name = plural ? unit[1] : unit[0];
  const link =
    lang === 'fr' && whole >= 1000000n && whole % 1000000n === 0n
      ? /^[aeiou]/i.test(name)
        ? ' d’'
        : ' de '
      : ' ';
  let words = `${spell(whole)}${link}${name}`;
  if (cents && unit[2])
    words += `${lang === 'fr' ? ' et ' : ' and '}${spell(BigInt(cents))} ${cents > 1 ? unit[3] : unit[2]}`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}
