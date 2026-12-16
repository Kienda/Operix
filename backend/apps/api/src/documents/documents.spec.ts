import { describe, expect, it } from 'vitest';
import { STANDARD_TEMPLATES, SAMPLE_BRAND, sampleData } from './catalog';
import { formatAmount } from './labels';
import { render, withVoidMark, type DocumentModel, type Op, type Page } from './layout';
import { drawingHash, toPdf } from './pdf';
import { parseStudioPolicy, studioDefaults } from './policy';
import { advancedOptions, parseBrand, parseLayout, type DocumentLanguage } from './schema';
import { amountInWords, frenchInteger } from './words';

const template = (key: string) => {
  const found = STANDARD_TEMPLATES.find((t) => t.key === key);
  if (!found) throw new Error(key);
  return found;
};
const model = (key: string, extra: Partial<DocumentModel> = {}): DocumentModel => {
  const t = template(key);
  return {
    kind: t.kind,
    language: 'fr',
    layout: t.layout,
    brand: SAMPLE_BRAND,
    images: {},
    mode: 'issued',
    data: sampleData(t.kind),
    ...extra,
  };
};
const flat = (ops: Op[]): Op[] => ops.flatMap((o) => (o.k === 'mark' ? flat(o.ops) : [o]));
const text = (pages: Page[]) =>
  pages
    .flatMap((p) => flat(p.ops))
    .map((o) => (o.k === 'text' ? o.v : ''))
    .join('')
    .replace(/\s/g, '');

describe('amount in words', () => {
  it.each([
    [0, 'zéro'],
    [21, 'vingt et un'],
    [71, 'soixante et onze'],
    [80, 'quatre-vingts'],
    [81, 'quatre-vingt-un'],
    [99, 'quatre-vingt-dix-neuf'],
    [200, 'deux cents'],
    [201, 'deux cent un'],
    [1000, 'mille'],
    [80000, 'quatre-vingt mille'],
    [200000, 'deux cent mille'],
    [1000000, 'un million'],
    [3540000, 'trois millions cinq cent quarante mille'],
  ])('writes %i in French', (value, words) => {
    expect(frenchInteger(BigInt(value) as never)).toBe(words);
  });
  it('names the currency and never loses cents', () => {
    expect(amountInWords('1500000', 'GNF', 'fr')).toMatch(/^un million cinq cent mille francs/i);
    const usd = amountInWords('12.50', 'USD', 'fr').toLowerCase();
    expect(usd).toContain('douze');
    expect(usd).toContain('cinquante');
  });
});

describe('amount formatting', () => {
  it('prints GNF without decimals and other currencies with two', () => {
    const plain = (v: string) => v.replace(/\s/g, ' ');
    expect(plain(formatAmount('1500000', 'GNF', 'fr', true))).toBe('1 500 000 GNF');
    expect(plain(formatAmount('1234.5', 'USD', 'fr', false))).toBe('1 234,50');
  });
  it('keeps every digit of amounts beyond floating-point precision', () => {
    expect(formatAmount('9007199254740993', 'GNF', 'fr', false).replace(/\s/g, '')).toBe(
      '9007199254740993',
    );
  });
});

describe('standard templates', () => {
  const languages: DocumentLanguage[] = ['fr', 'en', 'ar'];
  for (const t of STANDARD_TEMPLATES)
    it(`${t.key} renders inside its page in every language and as a blank form`, async () => {
      expect(parseLayout(t.kind, t.layout)).toEqual(t.layout);
      for (const language of languages)
        for (const mode of ['issued', 'blank'] as const) {
          const pages = render(model(t.key, { language, mode }));
          expect(pages.length).toBe(1);
          for (const page of pages)
            for (const op of flat(page.ops)) {
              if (op.k !== 'text') continue;
              expect(op.x, `${language} ${op.v}`).toBeGreaterThanOrEqual(-0.5);
              expect(op.x + op.w, `${language} ${op.v}`).toBeLessThanOrEqual(page.w + 0.5);
              expect(op.y, `${language} ${op.v}`).toBeLessThanOrEqual(page.h + 0.5);
            }
        }
      const pdf = await toPdf(
        render(model(t.key)),
        {},
        { title: 'T', author: 'A', date: '2026-01-15', language: 'fr' },
      );
      expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
      // Fonts travel with the file, so it prints the same everywhere.
      expect(pdf.toString('latin1')).toContain('/FontFile');
    });
  it('contain no stamp, signature or logo and use an invented company', () => {
    expect(SAMPLE_BRAND.logoAssetId).toBeNull();
    expect(JSON.stringify(STANDARD_TEMPLATES)).not.toMatch(/assetId|data:image|https?:/i);
  });
});

describe('rendering', () => {
  it('is deterministic, so a stored hash proves an unchanged document', () => {
    const hash = drawingHash(render(model('std:invoice-modern')));
    expect(drawingHash(render(model('std:invoice-modern')))).toBe(hash);
    const changed = model('std:invoice-modern');
    changed.data = { ...changed.data, total: '1' };
    expect(drawingHash(render(changed))).not.toBe(hash);
  });
  it('repeats table headers and keeps every line and the total over several pages', () => {
    const m = model('std:invoice-classic');
    const items = Array.from({ length: 90 }, (_, i) => ({
      ...sampleData('invoice').items![0],
      description: `ligne-${String(i + 1).padStart(3, '0')}`,
    }));
    const pages = render({ ...m, data: { ...m.data, items } });
    expect(pages.length).toBeGreaterThan(2);
    const all = text(pages);
    for (const item of items) expect(all.split(item.description).length).toBe(2);
    const withLines = pages.filter((p) => text([p]).includes('ligne-'));
    for (const page of withLines) expect(text([page])).toContain('Désignation');
    // The signatures stay with the last line and the total they refer to.
    const last = text([pages[pages.length - 1]]);
    for (const value of ['ligne-090', '3540000', 'LeResponsable']) expect(last).toContain(value);
  });
  it('always shows a discount that is part of the total', () => {
    const m = model('std:invoice-classic');
    const [first, ...rest] = sampleData('invoice').items!;
    const items = [{ ...first, discount: '777' }, ...rest];
    expect(text(render({ ...m, data: { ...m.data, items } }))).toContain('777');
  });
  it('keeps phone numbers readable inside Arabic text', () => {
    const brand = { ...SAMPLE_BRAND, phones: ['+224 600 11 22 33'] };
    const pages = render(model('std:invoice-bilingual', { language: 'ar', brand }));
    expect(text(pages)).toContain('+224600112233');
  });
  it('marks samples and voided documents, never official ones', () => {
    const issued = render(model('std:receipt-a5'));
    expect(text(issued)).not.toMatch(/SPÉCIMEN|ANNUL/);
    expect(text(render(model('std:receipt-a5', { mode: 'sample' })))).toContain('SPÉCIMEN');
    expect(text(withVoidMark(issued, 'fr'))).toContain('ANNUL');
  });
  it('prints no value on blank stationery', () => {
    const blank = text(render(model('std:invoice-classic', { mode: 'blank' })));
    for (const value of ['3540000', 'ClientExemple', 'FAC-2026'])
      expect(blank).not.toContain(value);
  });
});

describe('layout validation', () => {
  const base = template('std:invoice-classic');
  const reject = (change: object) =>
    expect(() => parseLayout('invoice', { ...base.layout, ...change })).toThrow();
  it('requires totals and refuses invalid pages and unknown content', () => {
    reject({ blocks: base.layout.blocks.filter((b) => b.type !== 'totals') });
    reject({ blocks: base.layout.blocks.filter((b) => b.type !== 'items') });
    reject({ page: { ...base.layout.page, marginMm: 0 } });
    reject({ page: { ...base.layout.page, format: 'custom', widthMm: 10, heightMm: 10 } });
    reject({ html: '<b>' });
    expect(() => parseLayout('payment_receipt', base.layout)).toThrow();
  });
  it('detects plan-restricted options', () => {
    expect(advancedOptions(base.layout)).toEqual([]);
    const copies = { ...base.layout, watermark: { ...base.layout.watermark, mode: 'text' } };
    expect(advancedOptions(copies as typeof base.layout).length).toBe(1);
  });
  it('validates the identity strictly', () => {
    expect(parseBrand(SAMPLE_BRAND)).toEqual(SAMPLE_BRAND);
    for (const bad of [
      { primaryColor: 'url(x)' },
      { email: 'nope' },
      { phones: Array(9).fill('1') },
    ])
      expect(() => parseBrand({ ...SAMPLE_BRAND, ...bad })).toThrow();
  });
});

describe('plan defaults', () => {
  it('grow with the plan, and an unknown plan gets the smallest', () => {
    const templates = ['starter', 'professional', 'business', 'enterprise'].map(
      (k) => studioDefaults(k).maxTemplates,
    );
    expect(templates).toEqual([2, 10, 30, null]);
    expect(studioDefaults('constructor')).toEqual(studioDefaults('starter'));
    expect(() => parseStudioPolicy({ ...studioDefaults('starter'), maxStamps: -1 })).toThrow();
  });
});
