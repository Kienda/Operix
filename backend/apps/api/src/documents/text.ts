import bidiFactory from 'bidi-js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import PDFDocument from 'pdfkit';

export type Family = 'sans' | 'modern' | 'serif';
/** Font face identifiers shared by the PDF renderer and the browser preview. */
export type Face = Family | 'arabicSans' | 'arabicSerif';
export type TextStyle = { family: Family; size: number; bold?: boolean };
/** A piece of text with one direction and one font, already in visual position. */
export type Run = { text: string; face: Face; rtl: boolean; width: number };

const FILES: Record<Face, string> = {
  sans: 'NotoSans',
  modern: 'Montserrat',
  serif: 'PTSerif',
  arabicSans: 'Cairo',
  arabicSerif: 'NotoNaskhArabic',
};
export const FACES = Object.keys(FILES) as Face[];
// Same relative location from src/ (tests), .tmp-build/ and dist/ (image).
const DIRECTORY = [
  join(__dirname, '../../assets/fonts'),
  join(__dirname, '../../../assets/fonts'),
].find((path) => existsSync(path));
const cache = new Map<string, Buffer>();
export const faceName = (face: Face, bold: boolean) => `${face}-${bold ? 'bold' : 'regular'}`;
export function fontFile(face: Face, bold: boolean): Buffer {
  const name = `${FILES[face]}_${bold ? '700Bold' : '400Regular'}.ttf`;
  let bytes = cache.get(name);
  if (!bytes) {
    if (!DIRECTORY) throw new Error('Document fonts are missing from this build');
    bytes = readFileSync(join(DIRECTORY, name));
    cache.set(name, bytes);
  }
  return bytes;
}

/** The parts of pdfkit's embedded font used for measuring. Not covered by @types/pdfkit. */
type EmbeddedFont = {
  widthOfString(text: string, size: number, features?: string[]): number;
  font: { hasGlyphForCodePoint(codePoint: number): boolean };
};
let ruler: PDFKit.PDFDocument | undefined;
const fonts = new Map<string, EmbeddedFont>();
function embedded(face: Face, bold: boolean): EmbeddedFont {
  const name = faceName(face, bold);
  let font = fonts.get(name);
  if (!font) {
    ruler ??= new PDFDocument({ autoFirstPage: false });
    ruler.registerFont(name, fontFile(face, bold)).font(name);
    font = (ruler as unknown as { _font: EmbeddedFont })._font;
    fonts.set(name, font);
  }
  return font;
}
/**
 * Passing a feature list makes pdfkit shape a run as a whole. Its default word-by-word
 * path would put the words of a right-to-left run in the wrong order.
 */
export const RUN_FEATURES: PDFKit.Mixins.OpenTypeFeatures[] = ['kern', 'liga', 'calt'];

const widths = new Map<string, number>();
function runWidth(text: string, face: Face, bold: boolean, size: number): number {
  const key = `${faceName(face, bold)}|${text}`;
  let width = widths.get(key);
  if (width === undefined) {
    width = embedded(face, bold).widthOfString(text, 1000, RUN_FEATURES) / 1000;
    if (widths.size > 20000) widths.clear();
    widths.set(key, width);
  }
  return width * size;
}

const bidi = bidiFactory();
const ARABIC = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;
export const isArabic = (text: string) => ARABIC.test(text);
/** Direction of the first strong character, so French stays readable in an Arabic document. */
export function baseDirection(text: string, fallback: 'ltr' | 'rtl'): 'ltr' | 'rtl' {
  const strong =
    /[A-Za-z\u00c0-\u024f]|[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/.exec(text);
  return strong ? (ARABIC.test(strong[0]) ? 'rtl' : 'ltr') : fallback;
}
export const mirror = (text: string) =>
  Array.from(text, (c) => bidi.getMirroredCharacter(c) ?? c).join('');

function faceFor(char: string, rtl: boolean, family: Family, previous: Face | null): Face {
  if (/\p{M}/u.test(char) && previous) return previous;
  const arabic: Face = family === 'serif' ? 'arabicSerif' : 'arabicSans';
  const code = char.codePointAt(0)!;
  if (ARABIC.test(char)) return arabic;
  // Spaces and punctuation inside an Arabic run keep the Arabic font and its spacing.
  if (rtl && embedded(arabic, false).font.hasGlyphForCodePoint(code)) return arabic;
  return embedded(family, false).font.hasGlyphForCodePoint(code) ? family : 'sans';
}
/** Characters no embedded font can draw become a visible "?" rather than an empty box. */
function printable(text: string): string {
  return Array.from(text.normalize('NFC'), (char) => {
    if (char === '\n' || ARABIC.test(char)) return char;
    if (/[\p{Cf}\p{Zl}\p{Zp}]/u.test(char)) return '';
    return embedded('sans', false).font.hasGlyphForCodePoint(char.codePointAt(0)!) ? char : '?';
  }).join('');
}

/**
 * Phone numbers, amounts, dates and Latin names inside Arabic text are isolated so that
 * their digit groups keep their order ("+224 600…" must never read backwards).
 */
const LATIN_PART =
  /[+(]?[A-Za-z0-9\u00c0-\u024f](?:[^\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]*[A-Za-z0-9\u00c0-\u024f%)°])?/g;
const [ISOLATE, POP] = ['\u2066', '\u2069'];

/** Splits one line into runs in left-to-right visual order. */
export function shape(line: string, style: TextStyle, direction: 'ltr' | 'rtl'): Run[] {
  const text = printable(line);
  if (!text) return [];
  const base = baseDirection(text, direction);
  const source = base === 'rtl' ? text.replace(LATIN_PART, `${ISOLATE}$&${POP}`) : text;
  const levels = bidi.getEmbeddingLevels(source, base).levels;
  const runs: { text: string; face: Face; level: number }[] = [];
  let index = 0;
  for (const char of source) {
    if (char === ISOLATE || char === POP) {
      index++;
      continue;
    }
    const level = levels[index];
    const last = runs.at(-1);
    const face = faceFor(char, level % 2 === 1, style.family, last?.face ?? null);
    if (last && last.level === level && last.face === face) last.text += char;
    else runs.push({ text: char, face, level });
    index += char.length;
  }
  // Unicode bidi rule L2, applied to whole runs.
  const highest = Math.max(...runs.map((r) => r.level));
  for (let level = highest; level > 0; level--)
    for (let i = 0; i < runs.length; i++) {
      if (runs[i].level < level) continue;
      let end = i;
      while (end + 1 < runs.length && runs[end + 1].level >= level) end++;
      runs.splice(i, end - i + 1, ...runs.slice(i, end + 1).reverse());
      i = end;
    }
  return runs.map((r) => ({
    text: r.text,
    face: r.face,
    rtl: r.level % 2 === 1,
    width: runWidth(r.text, r.face, !!style.bold, style.size),
  }));
}
export const textWidth = (text: string, style: TextStyle) =>
  shape(text, style, 'ltr').reduce((sum, r) => sum + r.width, 0);

const graphemes = new Intl.Segmenter('fr', { granularity: 'grapheme' });
/** Columns are sized to their widest word; rounding must not push it to the next line. */
const SLACK = 0.02;
/** Wraps on spaces; a word longer than the line is cut rather than allowed to overflow. */
export function wrap(text: string, style: TextStyle, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let current = '';
    for (const word of paragraph.split(' ')) {
      const candidate = current ? `${current} ${word}` : word;
      if (textWidth(candidate, style) <= width + SLACK) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      current = '';
      for (const { segment } of graphemes.segment(word)) {
        if (current && textWidth(current + segment, style) > width + SLACK) {
          lines.push(current);
          current = '';
        }
        current += segment;
      }
    }
    lines.push(current);
  }
  return lines;
}
