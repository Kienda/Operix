import { describe, expect, it } from 'vitest';
import { STANDARD_TEMPLATES, SAMPLE_BRAND, sampleData } from './catalog';
import { formatAmount } from './labels';
import { render, withVoidMark, type DocumentModel, type Op, type Page } from './layout';
import { drawingHash, toPdf } from './pdf';
import { parseStudioPolicy, studioDefaults } from './policy';
import {
  advancedOptions,
  parseBrand,
  parseFieldValues,
  parseLayout,
  type DocumentLanguage,
  type Layout,
  type LayoutBlock,
} from './schema';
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

describe('company lines, pictures, signers and filled pages', () => {
  const carnet = template('std:invoice-carnet');
  const withBlocks = (layout: Layout, add: LayoutBlock[], at = 2): Layout => ({
    ...layout,
    blocks: [...layout.blocks.slice(0, at), ...add, ...layout.blocks.slice(at)],
  });
  const lines: LayoutBlock = { type: 'fields', labels: ['Chantier', 'Surface'] };

  it('ships the four pad styles for invoices and receipts', () => {
    for (const look of ['carnet', 'cadre', 'sobre', 'bandeau'])
      for (const kind of ['invoice', 'receipt']) {
        const t = template(`std:${kind}-${look}`);
        expect(parseLayout(t.kind, t.layout)).toEqual(t.layout);
        expect(render(model(t.key))).toHaveLength(1);
      }
  });
  it('validates the lines of the company', () => {
    const reject = (kind: 'invoice' | 'payment_receipt', block: object) =>
      expect(() =>
        parseLayout(
          kind,
          withBlocks(template(`std:${kind === 'invoice' ? 'invoice' : 'receipt'}-carnet`).layout, [
            block as LayoutBlock,
          ]),
        ),
      ).toThrow();
    reject('invoice', { type: 'fields', labels: [] });
    reject('invoice', { type: 'fields', labels: ['A', 'B', 'C', 'D'] });
    reject('invoice', { type: 'fields', labels: ['Site', 'site '] });
    reject('invoice', { type: 'fields', labels: [' '] });
    reject('invoice', { type: 'fields', labels: ['Site\u202e'] });
    // A receipt states a payment; it has no lines of its own.
    reject('payment_receipt', lines);
    expect(parseLayout('invoice', withBlocks(carnet.layout, [lines])).blocks).toContainEqual(lines);
  });
  it('accepts only the template captions as values, and never an amount', () => {
    const layout = withBlocks(carnet.layout, [lines]);
    expect(
      parseFieldValues(layout, [
        { label: 'Surface', value: ' 240 m² ' },
        { label: 'Inconnu', value: 'x' },
      ]),
    ).toEqual([
      { label: 'Chantier', value: '' },
      { label: 'Surface', value: '240 m²' },
    ]);
    expect(() => parseFieldValues(carnet.layout, [{ label: 'Chantier', value: 'x' }])).toThrow();
    expect(parseFieldValues(carnet.layout, [])).toEqual([]);
    for (const bad of [
      [{ label: 'Chantier', value: 'a\nb' }],
      [{ label: 'Chantier', value: 'x'.repeat(201) }],
      [{ label: 'Chantier', value: 'x', total: '1' }],
    ])
      expect(() => parseFieldValues(layout, bad)).toThrow();
  });
  it('prints the typed lines, leaves out empty ones, and keeps the totals', () => {
    const layout = withBlocks(carnet.layout, [lines]);
    const data = {
      ...sampleData('invoice'),
      fields: parseFieldValues(layout, [{ label: 'Chantier', value: 'Immeuble Démo' }]),
    };
    const printed = text(render(model(carnet.key, { layout, data })));
    expect(printed).toContain('Chantier:ImmeubleDémo');
    expect(printed).not.toContain('Surface');
    expect(printed).toContain('3540000GNF');
    const blank = text(render(model(carnet.key, { layout, mode: 'blank' })));
    expect(blank).toContain('Surface');
  });
  it('draws the pictures of the identity only when there are some', () => {
    const layout = withBlocks(carnet.layout, [{ type: 'photos', heightMm: 20 }], 1);
    const images = (m: DocumentModel) =>
      render(m)
        .flatMap((p) => p.ops)
        .filter((o) => o.k === 'image')
        .map((o) => (o as { src: string }).src);
    expect(images(model(carnet.key, { layout }))).toEqual([]);
    const info = { width: 400, height: 300 };
    expect(images(model(carnet.key, { layout, images: { photo1: info, photo2: info } }))).toEqual([
      'photo1',
      'photo2',
    ]);
  });
  it('prints own captions and names, but names the holder of an applied signature', () => {
    const layout: Layout = {
      ...carnet.layout,
      blocks: carnet.layout.blocks.map((b) =>
        b.type === 'signatures'
          ? { ...b, leftLabel: 'Le client', rightLabel: 'La gérance', rightName: 'Nom Exemple' }
          : b,
      ),
    };
    const printed = text(render(model(carnet.key, { layout })));
    expect(printed).toContain('Leclient');
    expect(printed).toContain('Lagérance');
    expect(printed).toContain('NomExemple');
    const signed = text(
      render(
        model(carnet.key, {
          layout,
          images: { signature: { width: 300, height: 100 } },
          signatory: { name: 'Titulaire Exemple', title: 'Gérant' },
        }),
      ),
    );
    expect(signed).toContain('TitulaireExemple');
    expect(signed).not.toContain('NomExemple');
  });
  it('fills the page with empty lines without adding a page or changing a figure', () => {
    const rows = (pages: Page[]) =>
      pages.flatMap((p) => p.ops).filter((o) => o.k === 'line').length;
    const filled = render(model(carnet.key));
    const plain = render(
      model(carnet.key, {
        layout: {
          ...carnet.layout,
          blocks: carnet.layout.blocks.map((b) => (b.type === 'items' ? { ...b, fill: false } : b)),
        },
      }),
    );
    expect(filled).toHaveLength(1);
    expect(rows(filled)).toBeGreaterThan(rows(plain) + 20);
    expect(text(filled)).toBe(text(plain));
    // A document already longer than a page is left as it is.
    const many = { ...sampleData('invoice') };
    many.items = Array.from({ length: 60 }, () => many.items![0]);
    expect(render(model(carnet.key, { data: many })).length).toBeGreaterThan(1);
    expect(() =>
      parseLayout('invoice', {
        ...template('std:invoice-thermal').layout,
        blocks: template('std:invoice-thermal').layout.blocks.map((b) =>
          b.type === 'items' ? { ...b, fill: true } : b,
        ),
      }),
    ).toThrow();
  });
  it('accepts identities saved before pictures existed', () => {
    const { photoAssetIds: _none, ...older } = SAMPLE_BRAND;
    expect(parseBrand(older).photoAssetIds).toEqual([]);
    expect(() => parseBrand({ ...SAMPLE_BRAND, photoAssetIds: ['x'] })).toThrow();
  });
});
