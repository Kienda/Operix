import { BadRequestException } from '@nestjs/common';
import {
  cellSize,
  type Brand,
  type DocumentLanguage,
  type ItemColumn,
  type Layout,
  type LayoutBlock,
  type StudioKind,
  type FieldValue,
} from './schema';
import {
  documentTitle,
  formatAmount,
  formatDate,
  formatQuantity,
  label,
  paymentOption,
  type LabelKey,
} from './labels';
import { shape, textWidth, wrap, type Face, type Run, type TextStyle } from './text';
import { amountInWords } from './words';

/**
 * Changing anything that moves a glyph changes this number. Issued documents store it
 * with a fingerprint of their drawing, so a later code change cannot alter them silently.
 */
export const RENDERER_VERSION = 1;

export const PHOTO_KEYS = ['photo1', 'photo2', 'photo3'] as const;
type Image = 'logo' | 'logo2' | 'stamp' | 'signature' | (typeof PHOTO_KEYS)[number];
type RectStyle = { fill?: string; stroke?: string; lw?: number; radius?: number };
/** Drawing operations in points, origin at the top left. Shared by the PDF and the preview. */
export type Op =
  | {
      k: 'text';
      x: number;
      y: number;
      w: number;
      s: number;
      f: Face;
      b: boolean;
      r: boolean;
      c: string;
      v: string;
    }
  | ({ k: 'rect'; x: number; y: number; w: number; h: number } & RectStyle)
  | {
      k: 'line';
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      c: string;
      lw: number;
      dash?: boolean;
    }
  | { k: 'image'; x: number; y: number; w: number; h: number; src: Image }
  | { k: 'mark'; x: number; y: number; angle: number; opacity: number; ops: Op[] };
export type Page = { w: number; h: number; ops: Op[] };

export type ImageInfo = { width: number; height: number };
export type DocumentLine = {
  description: string;
  unit?: string;
  quantity: string;
  unitPrice: string;
  discount?: string;
  lineTotal: string;
};
/** Everything printed. Amounts are exact decimal strings computed by the existing services. */
export type DocumentData = {
  number: string;
  issuedDate: string;
  dueAt?: string | null;
  validUntil?: string | null;
  subject?: string;
  currency: string;
  customer: { name: string; address?: string; phone?: string; email?: string };
  items?: DocumentLine[];
  subtotal?: string;
  tax?: string;
  taxRate?: string;
  total: string;
  /** Position of the invoice, or of the paid invoices after a receipt, at the issue date. */
  paid?: string;
  outstanding?: string;
  invoiceTotal?: string;
  invoices?: string[];
  unallocated?: string;
  method?: string | null;
  reference?: string | null;
  /** Values of the template's own lines, typed when issuing. */
  fields?: FieldValue[];
};
export type DocumentModel = {
  kind: StudioKind;
  language: DocumentLanguage;
  layout: Layout;
  brand: Brand;
  images: Partial<Record<Image, ImageInfo>>;
  signatory?: { name: string; title: string };
  mode: 'issued' | 'sample' | 'blank';
  data: DocumentData;
};

const MM = 72 / 25.4;
const INK = '#1f2933';
const MUTED = '#5b6770';
const RULE = '#c5ccd3';
const round = (n: number) => Math.round(n * 100) / 100;
const isZero = (value?: string | null) => !value || /^0*(\.0*)?$/.test(value);
type Align = 'start' | 'center' | 'end';
type TextOptions = { bold?: boolean; color?: string; align?: Align };

function luminance(hex: string) {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
/** Text stays legible whatever colour the company picks. */
export const onColor = (hex: string) => (luminance(hex) > 0.36 ? INK : '#ffffff');
const asInk = (hex: string) => (luminance(hex) > 0.3 ? INK : hex);
function tint(hex: string, amount: number) {
  const mix = (i: number) =>
    Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * amount)
      .toString(16)
      .padStart(2, '0');
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

function place(runs: Run[], x: number, y: number, size: number, color = INK, bold = false): Op[] {
  let left = x;
  return runs.map((r) => {
    const op: Op = {
      k: 'text',
      x: round(left),
      y: round(y),
      w: round(r.width),
      s: round(size),
      f: r.face,
      b: bold,
      r: r.rtl,
      c: color,
      v: r.text,
    };
    left += r.width;
    return op;
  });
}

/** Draws boxes in reading order; right-to-left documents are mirrored in this one place. */
class Pen {
  ops: Op[] = [];
  constructor(
    readonly width: number,
    readonly rtl: boolean,
    readonly family: TextStyle['family'],
  ) {}
  private at(x: number, w: number) {
    return this.rtl ? this.width - x - w : x;
  }
  text(
    value: string,
    x: number,
    baseline: number,
    w: number,
    size: number,
    options: TextOptions = {},
  ) {
    const runs = shape(
      value,
      { family: this.family, size, bold: options.bold },
      this.rtl ? 'rtl' : 'ltr',
    );
    const total = runs.reduce((sum, r) => sum + r.width, 0);
    const align = options.align ?? 'start';
    const toRight = align === 'center' ? 0.5 : (align === 'end') !== this.rtl ? 1 : 0;
    const left = this.at(x, w) + (w - total) * toRight;
    this.ops.push(...place(runs, left, baseline, size, options.color, options.bold));
  }
  rect(x: number, y: number, w: number, h: number, style: RectStyle) {
    this.ops.push({
      k: 'rect',
      x: round(this.at(x, w)),
      y: round(y),
      w: round(w),
      h: round(h),
      ...style,
    });
  }
  line(x1: number, y1: number, x2: number, y2: number, c = RULE, lw = 0.6, dash = false) {
    this.ops.push({
      k: 'line',
      x1: round(this.at(x1, 0)),
      y1: round(y1),
      x2: round(this.at(x2, 0)),
      y2: round(y2),
      c,
      lw,
      ...(dash ? { dash } : {}),
    });
  }
  image(src: Image, info: ImageInfo, x: number, y: number, w: number, h: number, align: Align) {
    const scale = Math.min(w / info.width, h / info.height);
    const iw = info.width * scale,
      ih = info.height * scale;
    const offset = align === 'center' ? (w - iw) / 2 : align === 'end' ? w - iw : 0;
    this.ops.push({
      k: 'image',
      src,
      x: round(this.at(x + offset, iw)),
      y: round(y + (h - ih) / 2),
      w: round(iw),
      h: round(ih),
    });
  }
}

type Atom = { h: number; draw: (y: number) => void };
type Piece = { text: string; size: number; bold?: boolean; color?: string };
type MeasuredPiece = Piece & { lines: string[] };

/** Lays out one document on pages of the size of one copy. */
class Composer {
  private readonly cell;
  private readonly w: number;
  private readonly h: number;
  private readonly margin: number;
  /** Content box: inside the margins and the optional frame. */
  private readonly left: number;
  private readonly inner: number;
  private readonly size: number;
  private readonly gap: number;
  private readonly primary: string;
  private readonly secondary: string;
  private readonly rtl: boolean;
  private readonly lang: DocumentLanguage;
  private readonly blank: boolean;
  private pen: Pen;
  private pages: Pen[] = [];
  private y = 0;
  private pageTop = 0;
  private bottom = 0;
  private lastLinePage = 0;
  private signaturePage = 0;

  constructor(
    private readonly m: DocumentModel,
    private readonly blankRows: number,
    /** Reduction applied so that a receipt stays on one slip. */
    private readonly fit = 1,
    /** Starts a page with the last line, so that totals and signatures never stand alone. */
    private readonly carryLastLine = false,
  ) {
    const { layout } = m;
    this.cell = cellSize(layout);
    this.w = this.cell.widthMm * MM;
    this.h = this.cell.heightMm * MM;
    this.margin = layout.page.marginMm * MM;
    this.left = this.margin + (layout.theme.border === 'none' || this.cell.thermal ? 0 : 8);
    this.inner = this.w - 2 * this.left;
    const width = this.cell.widthMm;
    const base = width >= 180 ? 9.5 : width >= 140 ? 8.5 : width >= 70 ? 8 : 7.2;
    this.size = base * layout.theme.fontScale * fit;
    this.gap = { compact: 5, normal: 9, relaxed: 14 }[layout.theme.density] * fit;
    const color = (c: string, brand: string) => (c === 'brand' ? brand : c).toLowerCase();
    this.primary = color(layout.theme.primary, m.brand.primaryColor);
    this.secondary = color(layout.theme.secondary, m.brand.secondaryColor);
    this.lang = m.language;
    this.rtl = m.language === 'ar';
    this.blank = m.mode === 'blank';
    this.pen = new Pen(this.w, this.rtl, layout.theme.font);
  }

  private l(key: LabelKey) {
    return label(key, this.lang);
  }
  private lh(size = this.size) {
    return size * 1.42;
  }
  private style(size = this.size, bold = false): TextStyle {
    return { family: this.m.layout.theme.font, size, bold };
  }
  private lines(text: string, width: number, size = this.size, bold = false) {
    return text ? wrap(text, this.style(size, bold), width) : [];
  }
  /** Draws wrapped lines and returns the height used. */
  private paragraph(
    lines: string[],
    x: number,
    y: number,
    w: number,
    size: number,
    options: TextOptions = {},
  ) {
    lines.forEach((value, i) =>
      this.pen.text(value, x, y + i * this.lh(size) + size * 1.06, w, size, options),
    );
    return lines.length * this.lh(size);
  }
  private money(value: string | undefined, withCurrency = true) {
    return this.blank || value === undefined
      ? ''
      : formatAmount(value, this.m.data.currency, this.lang, withCurrency);
  }
  private companyName() {
    return this.m.brand.commercialName || this.m.brand.legalName;
  }

  private newPage() {
    this.pen = new Pen(this.w, this.rtl, this.m.layout.theme.font);
    this.pages.push(this.pen);
    this.y = this.left;
    if (this.pages.length > 1) {
      const size = this.size * 0.9;
      const half = this.inner * 0.5;
      this.pen.text(this.companyName(), this.left, this.y + size, half - 6, size, {
        bold: true,
        color: asInk(this.primary),
      });
      this.pen.text(
        `${documentTitle(this.m.kind, this.lang)} ${this.l('number')} ${this.m.data.number}`,
        this.left + half,
        this.y + size,
        half,
        size,
        { align: 'end', color: MUTED },
      );
      this.y += this.lh(size) + 3;
      this.pen.line(this.left, this.y, this.left + this.inner, this.y, this.primary, 0.8);
      this.y += this.gap;
    }
    this.pageTop = this.y;
  }
  private put(atom: Atom) {
    if (this.y + atom.h > this.bottom + 0.01 && this.y > this.pageTop + 0.01) this.newPage();
    if (this.y + atom.h > this.bottom + 0.01)
      throw new BadRequestException(
        'The content does not fit on this paper size; choose a larger format',
      );
    atom.draw(this.y);
    this.y += atom.h;
  }
  private space(height: number) {
    // Never start a page with empty space.
    if (this.y > this.pageTop + 0.01) this.y = Math.min(this.y + height, this.bottom);
  }

  /** A signature separated from what it signs could be attached to something else. */
  get signsAlone() {
    return this.lastLinePage > 0 && this.signaturePage > this.lastLinePage;
  }

  compose(): Page[] {
    const footer = this.footerLines();
    const footerHeight =
      footer.reduce((sum, f) => sum + this.lh(f.size), 0) + (footer.length ? 6 : 0);
    const contentBottom = this.cell.thermal ? 14000 : this.h - this.left;
    this.bottom = contentBottom - footerHeight;
    this.newPage();
    this.header();
    this.space(this.gap);
    this.title();
    for (const block of this.m.layout.blocks) {
      this.space(this.gap);
      this.block(block);
    }
    this.legal();

    const count = this.pages.length;
    const end = this.y + this.gap;
    const pageHeight = this.cell.thermal ? end + footerHeight + this.margin : this.h;
    return this.pages.map((pen, i) => {
      let y = this.cell.thermal ? end : contentBottom - footerHeight;
      if (footer.length) {
        pen.line(this.left, y, this.left + this.inner, y, this.primary, 0.8);
        y += 4;
      }
      for (const f of footer) {
        const text = f.text.replace('{page}', `${i + 1}/${count}`);
        pen.text(text, this.left, y + f.size * 1.06, this.inner, f.size, {
          align: 'center',
          color: MUTED,
        });
        y += this.lh(f.size);
      }
      this.frame(pen);
      return {
        w: round(this.w),
        h: round(pageHeight),
        ops: [...this.watermark(pageHeight), ...pen.ops, ...this.stateMark(pageHeight)],
      };
    });
  }

  private frame(pen: Pen) {
    const { border } = this.m.layout.theme;
    if (border === 'none' || this.cell.thermal) return;
    pen.rect(this.margin, this.margin, this.w - 2 * this.margin, this.h - 2 * this.margin, {
      stroke: this.primary,
      lw: 1,
      ...(border === 'rounded' ? { radius: 8 } : {}),
    });
  }
  private mark(text: string, color: string, opacity: number, height: number): Op[] {
    if (!text) return [];
    const { thermal } = this.cell;
    const angle = thermal ? -60 : (-Math.atan2(height, this.w) * 180) / Math.PI;
    const span = thermal ? this.w * 1.2 : Math.hypot(this.w, height) * 0.62;
    const unit = Math.max(textWidth(text, this.style(1, true)), 0.1);
    const size = Math.min(span / unit, height * 0.2, 90);
    const runs = shape(text, this.style(size, true), this.rtl ? 'rtl' : 'ltr');
    const width = runs.reduce((sum, r) => sum + r.width, 0);
    return [
      {
        k: 'mark',
        x: round(this.w / 2),
        y: round(height / 2),
        angle: round(angle),
        opacity,
        ops: place(runs, -width / 2, size * 0.35, size, color, true),
      },
    ];
  }
  private watermark(height: number): Op[] {
    const { watermark } = this.m.layout;
    const text = this.m.brand.watermark || this.companyName();
    if (watermark.mode === 'text') return this.mark(text, this.primary, watermark.opacity, height);
    const logo = this.m.images.logo;
    if (watermark.mode !== 'logo' || !logo) return [];
    const box = Math.min(this.w, height) * 0.6;
    const scale = Math.min(box / logo.width, box / logo.height);
    const w = round(logo.width * scale),
      h = round(logo.height * scale);
    return [
      {
        k: 'mark',
        x: round(this.w / 2),
        y: round(height / 2),
        angle: 0,
        opacity: watermark.opacity,
        ops: [{ k: 'image', src: 'logo', x: round(-w / 2), y: round(-h / 2), w, h }],
      },
    ];
  }
  private stateMark(height: number): Op[] {
    return this.m.mode === 'sample' ? this.mark(this.l('specimen'), MUTED, 0.1, height) : [];
  }

  private footerLines() {
    const { footer } = this.m.layout;
    const size = this.size * 0.82;
    const texts = [this.m.brand.footer, footer.text].filter(Boolean);
    // Pro formas and quotations must not be mistaken for an invoice or a receipt.
    if (this.m.kind === 'proforma' || this.m.kind === 'quotation') texts.push(this.l('notPayment'));
    const result = texts
      .flatMap((t) => this.lines(t, this.inner, size))
      .map((text) => ({ text, size }));
    if (footer.showPageNumbers && !this.cell.thermal && !this.blank)
      result.push({ text: `${this.l('page')} {page}`, size });
    return result;
  }

  private measure(pieces: Piece[], width: number): MeasuredPiece[] {
    return pieces.map((p) => ({ ...p, lines: this.lines(p.text, width, p.size, p.bold) }));
  }
  private heightOf(pieces: MeasuredPiece[]) {
    return pieces.reduce((sum, p) => sum + p.lines.length * this.lh(p.size), 0);
  }
  private stack(pieces: MeasuredPiece[], x: number, y: number, w: number, align: Align) {
    for (const p of pieces)
      y += this.paragraph(p.lines, x, y, w, p.size, { bold: p.bold, color: p.color, align });
  }

  private header() {
    const { header } = this.m.layout;
    const { brand, images } = this.m;
    const { thermal } = this.cell;
    const small = this.size * 0.88;
    const nameSize = this.size * (this.inner > 350 ? 1.9 : 1.5);
    const name = this.companyName();
    const muted = (text: string): Piece => ({ text, size: small, color: MUTED });
    const french: Piece[] = [
      { text: name, size: nameSize, bold: true, color: asInk(this.primary) },
      ...(brand.legalName && brand.legalName !== name ? [muted(brand.legalName)] : []),
      ...(header.showSlogan ? [{ text: brand.slogan, size: small }] : []),
    ].filter((p) => p.text);
    const arabic: Piece[] = header.showArabic
      ? [
          { text: brand.nameAr, size: nameSize * 0.95, bold: true, color: asInk(this.primary) },
          ...(header.showSlogan ? [{ text: brand.sloganAr, size: small }] : []),
          ...(header.showContacts ? brand.addressAr.split('\n').map(muted) : []),
        ].filter((p) => p.text)
      : [];
    const details: Piece[] = [
      ...(header.showContacts
        ? [
            ...brand.address.split('\n'),
            brand.phones.length ? `${this.l('tel')} ${brand.phones.join(' / ')}` : '',
            [brand.email, brand.website].filter(Boolean).join(' · '),
          ].map(muted)
        : []),
      ...(header.showTaxIds
        ? [
            [brand.nif && `NIF : ${brand.nif}`, brand.rccm && `RCCM : ${brand.rccm}`]
              .filter(Boolean)
              .join('  ·  '),
          ].map(muted)
        : []),
      { text: brand.headerNote, size: small },
    ].filter((p) => p.text);

    const logo = header.logo !== 'none' ? images.logo : undefined;
    const logo2 = header.showSecondaryLogo ? images.logo2 : undefined;
    const maxLogo = Math.min(header.logoMm * MM, this.inner * 0.34);

    if (header.style === 'split' && !thermal && this.inner >= 260) {
      // French on one side, logo in the middle, Arabic (or contacts) on the other.
      const middle = logo ? maxLogo + 12 : 10;
      const side = (this.inner - middle) / 2;
      const a = this.measure(arabic.length ? [...french, ...details] : french, side);
      const b = this.measure(arabic.length ? arabic : details, side);
      const h = Math.max(this.heightOf(a), this.heightOf(b), logo ? maxLogo * 0.8 : 0);
      this.put({
        h,
        draw: (y) => {
          this.stack(a, this.left, y, side, 'start');
          if (logo) this.pen.image('logo', logo, this.left + side + 6, y, maxLogo, h, 'center');
          this.stack(b, this.left + side + middle, y, side, 'end');
        },
      });
      return;
    }
    if (thermal || ['centered', 'boxed'].includes(header.style) || header.logo === 'center') {
      const pad = header.style === 'boxed' && !thermal ? 7 : 0;
      const beside = logo2 ? maxLogo * 0.8 + 8 : 0;
      const width = this.inner - 2 * pad - 2 * beside;
      const pieces = this.measure([...french, ...arabic, ...details], width);
      const logoHeight = logo ? Math.min(maxLogo * 0.8, 70) : 0;
      const top = pad + (logo ? logoHeight + 4 : 0);
      const h = this.heightOf(pieces) + top + pad;
      this.put({
        h,
        draw: (y) => {
          if (pad)
            this.pen.rect(this.left, y, this.inner, h, {
              stroke: this.primary,
              lw: 1.2,
              radius: 5,
              fill: tint(this.primary, 0.05),
            });
          if (logo)
            this.pen.image('logo', logo, this.left, y + pad, this.inner, logoHeight, 'center');
          if (logo2)
            this.pen.image(
              'logo2',
              logo2,
              this.left + this.inner - pad - beside + 8,
              y + pad,
              beside - 8,
              logoHeight || 40,
              'end',
            );
          this.stack(pieces, this.left + pad + beside, y + top, width, 'center');
        },
      });
      return;
    }
    const right = header.logo === 'right';
    const logoWidth = logo ? maxLogo + 10 : 0;
    const otherWidth = logo2 ? maxLogo + 10 : 0;
    const width = this.inner - logoWidth - otherWidth;
    const pieces = this.measure([...french, ...arabic, ...details], width);
    const h = Math.max(this.heightOf(pieces), logo || logo2 ? maxLogo * 0.75 : 0);
    this.put({
      h,
      draw: (y) => {
        const far = this.left + this.inner - maxLogo;
        const at = (opposite: boolean): [number, Align] =>
          opposite ? [far, 'end'] : [this.left, 'start'];
        if (logo) {
          const [x, align] = at(right);
          this.pen.image('logo', logo, x, y, maxLogo, h, align);
        }
        if (logo2) {
          const [x, align] = at(!right);
          this.pen.image('logo2', logo2, x, y, maxLogo, h, align);
        }
        this.stack(pieces, this.left + (right ? otherWidth : logoWidth), y, width, 'start');
      },
    });
  }

  private title() {
    const { title } = this.m.layout;
    const size = this.size * (this.inner > 350 ? 1.5 : 1.3);
    const number = this.blank ? '……………………' : this.m.data.number;
    const name = documentTitle(this.m.kind, this.lang).toLocaleUpperCase('fr');
    const align: Align =
      title.align === 'left' ? 'start' : title.align === 'right' ? 'end' : 'center';
    const filled = title.style === 'band' || title.style === 'pill';
    const pad = filled ? 8 : 0;
    const lines = this.lines(
      `${name} ${this.l('number')}\u00a0${number}`,
      this.inner - 2 * pad,
      size,
      true,
    );
    const textHeight = lines.length * this.lh(size);
    const h = textHeight + (filled ? 8 : title.style === 'underlined' ? 4 : 0);
    const natural = Math.max(...lines.map((t) => textWidth(t, this.style(size, true))));
    const width = title.style === 'band' ? this.inner : Math.min(this.inner, natural + 2 * pad + 8);
    const free = this.inner - width;
    const x = this.left + (align === 'start' ? 0 : align === 'end' ? free : free / 2);
    this.put({
      h,
      draw: (y) => {
        if (filled)
          this.pen.rect(x, y, width, h, {
            fill: this.primary,
            ...(title.style === 'pill' ? { radius: Math.min(h / 2, 10) } : {}),
          });
        this.paragraph(lines, x + pad, y + (filled ? 4 : 0), width - 2 * pad, size, {
          bold: true,
          color: filled ? onColor(this.primary) : asInk(this.primary),
          align: title.style === 'pill' ? 'center' : align,
        });
        if (title.style === 'underlined')
          this.pen.line(x, y + textHeight + 1, x + width, y + textHeight + 1, this.secondary, 2);
      },
    });
  }

  private block(b: LayoutBlock) {
    switch (b.type) {
      case 'meta':
        return this.meta(b.style);
      case 'customer':
        return this.customer(b.style, b.fields);
      case 'items':
        return this.items(b);
      case 'totals':
        return this.totals(b.style);
      case 'amountWords':
        return this.amountWords(b.style);
      case 'receipt':
        return this.receipt(b.style, b.fields);
      case 'paymentMethods':
        return this.paymentMethods(b.options);
      case 'bank':
        return this.bank();
      case 'note':
        return b.text ? this.boxed(b.text, b.style) : undefined;
      case 'signatures':
        this.signatures(b);
        this.signaturePage = this.pages.length;
        return;
      case 'spacer':
        return this.space(b.mm * MM);
      case 'fields':
        return this.fields(b.labels);
      case 'photos':
        return this.photos(b.heightMm);
    }
  }

  private date(v?: string | null) {
    return this.blank ? '……/……/…………' : formatDate(v, this.lang);
  }
  /** On wide receipts the date shares the line of the amount. */
  private get dateBesideAmount() {
    return this.m.kind === 'payment_receipt' && !this.cell.thermal && this.inner > 350;
  }
  private meta(style: 'line' | 'boxes') {
    const d = this.m.data;
    if (this.dateBesideAmount) return;
    const date = (v?: string | null) => this.date(v);
    const fields: [string, string][] = [[this.l('date'), date(d.issuedDate)]];
    if (this.m.kind === 'invoice' && (d.dueAt || this.blank))
      fields.push([this.l('dueAt'), date(d.dueAt)]);
    if (['quotation', 'proforma'].includes(this.m.kind) && (d.validUntil || this.blank))
      fields.push([this.l('validUntil'), date(d.validUntil)]);
    const { size } = this;
    if (this.cell.thermal || this.inner < 200) {
      for (const [k, v] of fields) this.pair(k, v);
    } else if (style === 'boxes') {
      const between = (fields.length - 1) * 8;
      const w = Math.min(140, (this.inner - between) / fields.length);
      const h = this.lh(size * 0.85) + this.lh(size) + 8;
      const offset = this.inner - fields.length * w - between;
      this.put({
        h,
        draw: (y) =>
          fields.forEach(([k, v], i) => {
            const x = this.left + offset + i * (w + 8);
            this.pen.rect(x, y, w, h, {
              stroke: RULE,
              lw: 0.8,
              radius: 3,
              fill: tint(this.primary, 0.05),
            });
            this.pen.text(k, x, y + 4 + size * 0.9, w, size * 0.85, {
              align: 'center',
              color: MUTED,
            });
            this.pen.text(v, x, y + 4 + this.lh(size * 0.85) + size * 1.02, w, size, {
              align: 'center',
              bold: true,
            });
          }),
      });
    } else {
      const w = this.inner / fields.length;
      this.put({
        h: this.lh(size),
        draw: (y) =>
          fields.forEach(([k, v], i) =>
            this.pen.text(`${k} : ${v}`, this.left + i * w, y + size * 1.06, w, size, {
              align: i === fields.length - 1 ? 'end' : i === 0 ? 'start' : 'center',
            }),
          ),
      });
    }
    if (d.subject && !this.blank) this.labelled(this.l('subject'), d.subject);
  }
  /** Label and value on one line, value at the end. */
  private pair(key: string, value: string, options: { bold?: boolean; size?: number } = {}) {
    const size = options.size ?? this.size;
    const { bold } = options;
    const natural = textWidth(key, this.style(size, bold)) + 2;
    const keyWidth = Math.min(natural, this.inner * 0.6);
    const valueWidth = this.inner - keyWidth - 4;
    const keys = this.lines(key, keyWidth, size, bold);
    const values = this.lines(value, valueWidth, size, bold);
    this.put({
      h: Math.max(keys.length, values.length, 1) * this.lh(size),
      draw: (y) => {
        this.paragraph(keys, this.left, y, keyWidth, size, { bold, color: bold ? INK : MUTED });
        this.paragraph(values, this.left + keyWidth + 4, y, valueWidth, size, {
          align: 'end',
          bold,
        });
      },
    });
  }
  /** "Label : value" on a dotted guide, as in a printed receipt book. */
  private labelled(key: string, value: string, bold = false) {
    const { size } = this;
    const caption = `${key} :`;
    const natural = textWidth(caption, this.style(size)) + 6;
    // A long caption takes its own line; the value then uses the full width.
    const own = natural > this.inner * 0.55;
    const w = own ? 0 : natural;
    const width = this.inner - w;
    const lines = this.blank ? [''] : this.lines(value, width, size, bold);
    if (!lines.length) return;
    if (own)
      for (const line of this.lines(caption, this.inner))
        this.put({
          h: this.lh(size),
          draw: (y) =>
            this.pen.text(line, this.left, y + size * 1.06, this.inner, size, { color: MUTED }),
        });
    lines.forEach((line, i) =>
      this.put({
        h: this.lh(size) + 3,
        draw: (y) => {
          if (i === 0 && !own)
            this.pen.text(caption, this.left, y + size * 1.06, w, size, { color: MUTED });
          this.pen.text(line, this.left + w, y + size * 1.06, width, size, { bold });
          const rule = y + size * 1.4;
          this.pen.line(this.left + w, rule, this.left + this.inner, rule, RULE, 0.5, true);
        },
      }),
    );
  }

  /** The company's own lines. A line left empty is not printed on an issued document. */
  private fields(labels: string[]) {
    const given = this.m.data.fields ?? [];
    for (const label of labels) {
      const value = given.find((f) => f.label === label)?.value ?? '';
      this.labelled(label, value || (this.m.mode === 'sample' ? '……' : ''));
    }
  }
  private photos(heightMm: number) {
    const shown = PHOTO_KEYS.filter((k) => this.m.images[k]);
    if (!shown.length) return;
    const gap = 8;
    const h = Math.min(heightMm * MM, this.inner * 0.4);
    const w = (this.inner - gap * (PHOTO_KEYS.length - 1)) / PHOTO_KEYS.length;
    const row = shown.length * w + (shown.length - 1) * gap;
    this.put({
      h,
      draw: (y) =>
        shown.forEach((key, i) =>
          this.pen.image(
            key,
            this.m.images[key]!,
            this.left + (this.inner - row) / 2 + i * (w + gap),
            y,
            w,
            h,
            'center',
          ),
        ),
    });
  }

  private customer(style: 'lines' | 'box', fields: ('address' | 'phone' | 'email')[]) {
    const c = this.m.data.customer;
    const rows = fields
      .filter((f) => this.blank || c[f])
      .map((f): [string, string] => [this.l(f), c[f] ?? '']);
    if (style === 'lines' || this.blank || this.cell.thermal) {
      this.labelled(this.l('customer'), c.name, true);
      for (const [k, v] of rows) this.labelled(k, v);
      return;
    }
    const pad = 7;
    const w = this.inner > 350 ? this.inner * 0.58 : this.inner;
    const pieces = this.measure(
      [
        { text: this.l('customer'), size: this.size * 0.85, color: MUTED },
        { text: c.name, size: this.size * 1.1, bold: true },
        ...rows.map(([k, v]) => ({ text: `${k} : ${v}`, size: this.size })),
      ],
      w - 2 * pad,
    );
    const h = this.heightOf(pieces) + 2 * pad - 2;
    this.put({
      h,
      draw: (y) => {
        this.pen.rect(this.left, y, w, h, { stroke: this.primary, lw: 0.9, radius: 4 });
        this.stack(pieces, this.left + pad, y + pad - 2, w - 2 * pad, 'start');
      },
    });
  }

  private items(b: Extract<LayoutBlock, { type: 'items' }>) {
    const d = this.m.data;
    // Blank stationery has only empty lines; a filled page adds them after the real ones.
    const empty = Array.from({ length: this.blankRows }, () => null);
    const rows: (DocumentLine | null)[] = this.blank
      ? empty
      : [...(d.items ?? []), ...(b.fill ? empty : [])];
    const columns: { key: ItemColumn; label?: string }[] = b.columns.filter(
      (c) => c.key !== 'unit' || this.blank || rows.some((r) => r?.unit),
    );
    // Hiding a discount would print lines that do not add up.
    if (rows.some((r) => !isZero(r?.discount)) && !columns.some((c) => c.key === 'discount'))
      columns.splice(
        columns.findIndex((c) => c.key === 'lineTotal'),
        0,
        { key: 'discount' },
      );
    const size = this.size * 0.95;
    const pad = 4;
    const cellText = (key: ItemColumn, r: DocumentLine | null, i: number) => {
      if (!r) return '';
      if (key === 'index') return String(i + 1);
      if (key === 'quantity') return formatQuantity(r.quantity, this.lang);
      if (key === 'description') return r.description;
      if (key === 'unit') return r.unit ?? '';
      return this.money(r[key] ?? '0', false);
    };
    const heading = (c: { key: ItemColumn; label?: string }) =>
      c.label ||
      `${this.l(c.key)}${['unitPrice', 'lineTotal'].includes(c.key) && !this.blank ? ` (${d.currency})` : ''}`;
    const blankWidth: Partial<Record<ItemColumn, number>> = { index: 22, unit: 40, quantity: 34 };
    const widths = columns.map((c) => {
      if (c.key === 'description') return 0;
      const cap = c.key === 'unit' ? 60 : Infinity;
      const natural = Math.max(
        ...heading(c)
          .split(' ')
          .map((t) => textWidth(t, this.style(size, true))),
        ...rows.map((r, i) => Math.min(cap, textWidth(cellText(c.key, r, i), this.style(size)))),
      );
      return Math.max(natural, this.blank ? (blankWidth[c.key] ?? 62) : 0) + 2 * pad;
    });
    const description = this.inner - widths.reduce((a, n) => a + n, 0);
    if (this.cell.thermal || description < 70) return this.stackedItems(rows);
    const x: number[] = [];
    let cursor = this.left;
    columns.forEach((c, i) => {
      if (c.key === 'description') widths[i] = description;
      x.push(cursor);
      cursor += widths[i];
    });
    const right = this.left + this.inner;
    const align = (key: ItemColumn): Align =>
      key === 'description' || key === 'unit' ? 'start' : key === 'index' ? 'center' : 'end';
    const plain = b.style === 'lines';
    const rule = b.style === 'grid' ? asInk(this.primary) : RULE;
    const headings = columns.map((c, i) => this.lines(heading(c), widths[i] - 2 * pad, size, true));
    const headHeight = Math.max(...headings.map((l) => l.length)) * this.lh(size) + 6;
    const head = (y: number) => {
      if (!plain) this.pen.rect(this.left, y, this.inner, headHeight, { fill: this.primary });
      columns.forEach((c, i) =>
        this.paragraph(headings[i], x[i] + pad, y + 3, widths[i] - 2 * pad, size, {
          bold: true,
          color: plain ? asInk(this.primary) : onColor(this.primary),
          align: align(c.key),
        }),
      );
      if (plain) this.pen.line(this.left, y + headHeight, right, y + headHeight, this.primary, 1.2);
    };
    const freshPage =
      this.bottom - this.left - this.lh(this.size * 0.9) - 3 - this.gap - headHeight;
    const perChunk = Math.max(1, Math.floor((freshPage - 6) / this.lh(size)));
    let needsHead = true;
    rows.forEach((r, i) => {
      const cells = columns.map((c, n) =>
        this.lines(cellText(c.key, r, i), widths[n] - 2 * pad, size),
      );
      const height = Math.max(1, ...cells.map((l) => l.length));
      if (this.carryLastLine && i && i === (d.items ?? []).length - 1) {
        this.newPage();
        needsHead = true;
      }
      // A description longer than a page continues on the next one.
      for (let from = 0; from < height; from += perChunk) {
        const count = Math.min(perChunk, height - from);
        const h = count * this.lh(size) + 6;
        const needed = h + (needsHead ? headHeight : 0);
        if (this.y + needed > this.bottom && this.y > this.pageTop + 0.01) {
          this.newPage();
          needsHead = true;
        }
        if (needsHead) this.put({ h: headHeight, draw: head });
        needsHead = false;
        this.put({
          h,
          draw: (y) => {
            if (b.style === 'banded' && i % 2 === 1)
              this.pen.rect(this.left, y, this.inner, h, { fill: tint(this.primary, 0.07) });
            cells.forEach((l, n) =>
              this.paragraph(
                l.slice(from, from + count),
                x[n] + pad,
                y + 3,
                widths[n] - 2 * pad,
                size,
                { align: align(columns[n].key) },
              ),
            );
            if (b.style === 'grid')
              for (const edge of [...x, right]) this.pen.line(edge, y, edge, y + h, rule);
            if (from + count >= height || b.style === 'grid')
              this.pen.line(this.left, y + h, right, y + h, rule);
          },
        });
      }
    });
    this.lastLinePage = this.pages.length;
  }
  /** Till-roll layout: description first, then quantity × price and the line amount. */
  private stackedItems(rows: (DocumentLine | null)[]) {
    const rule = (h: number) =>
      this.put({
        h,
        draw: (y) => this.pen.line(this.left, y + 2, this.left + this.inner, y + 2, INK, 0.6, true),
      });
    rule(5);
    for (const r of rows) {
      if (!r) {
        this.labelled(this.l('description'), '');
        continue;
      }
      for (const line of this.lines(r.description, this.inner, this.size, true))
        this.put({
          h: this.lh(),
          draw: (y) =>
            this.pen.text(line, this.left, y + this.size * 1.06, this.inner, this.size, {
              bold: true,
            }),
        });
      const discount = isZero(r.discount) ? '' : ` − ${this.money(r.discount, false)}`;
      const unit = r.unit ? ` ${r.unit}` : '';
      this.pair(
        `${formatQuantity(r.quantity, this.lang)}${unit} × ${this.money(r.unitPrice, false)}${discount}`,
        this.money(r.lineTotal, false),
      );
    }
    rule(5);
  }

  private totals(style: 'right' | 'full') {
    const d = this.m.data;
    const rows: { key: string; value: string; strong?: boolean }[] = [];
    if (this.blank || !isZero(d.tax)) {
      const rate = this.blank || !d.taxRate ? '' : ` (${formatQuantity(d.taxRate, this.lang)} %)`;
      rows.push({ key: this.l('subtotal'), value: this.money(d.subtotal) });
      rows.push({ key: `${this.l('tax')}${rate}`, value: this.money(d.tax) });
    }
    rows.push({ key: this.l('total'), value: this.money(d.total), strong: true });
    if (this.m.kind === 'invoice' && (this.blank || !isZero(d.paid))) {
      rows.push({ key: this.l('paid'), value: this.money(d.paid) });
      rows.push({ key: this.l('outstanding'), value: this.money(d.outstanding) });
    }
    const sizeOf = (r: (typeof rows)[number]) => this.size * (r.strong ? 1.1 : 1);
    if (this.cell.thermal) {
      for (const r of rows) this.pair(r.key, r.value, { bold: r.strong, size: sizeOf(r) });
      return;
    }
    const w =
      style === 'full' ? this.inner : Math.min(this.inner, Math.max(this.inner * 0.48, 190));
    const x = this.left + this.inner - w;
    const h = rows.reduce((sum, r) => sum + this.lh(sizeOf(r)) + 6, 0);
    this.put({
      h,
      draw: (top) => {
        let y = top;
        for (const r of rows) {
          const size = sizeOf(r);
          const rh = this.lh(size) + 6;
          if (r.strong) this.pen.rect(x, y, w, rh, { fill: this.primary });
          const color = r.strong ? onColor(this.primary) : INK;
          const baseline = y + 3 + size * 1.06;
          this.pen.text(r.key, x + 6, baseline, w * 0.5, size, { bold: r.strong, color });
          this.pen.text(r.value, x + w * 0.35, baseline, w * 0.65 - 6, size, {
            bold: true,
            color,
            align: 'end',
          });
          y += rh;
        }
        this.pen.rect(x, top, w, h, { stroke: asInk(this.primary), lw: 0.7 });
      },
    });
  }

  private words() {
    return amountInWords(this.m.data.total, this.m.data.currency, this.lang);
  }
  private amountWords(style: 'line' | 'box') {
    const caption = this.l(`words_${this.m.kind}` as LabelKey);
    if (style === 'line' || this.blank) return this.labelled(caption, this.words(), true);
    this.boxed(`${caption} :\n${this.words()}`, 'box');
  }

  private receipt(
    style: 'lines' | 'table',
    fields: ('address' | 'phone' | 'reference' | 'purpose')[],
  ) {
    const d = this.m.data;
    const size = this.size * 1.35;
    const amount = this.blank ? '………………………' : this.money(d.total);
    // The amount received is always the most visible figure.
    const h = this.lh(size) + 10;
    const natural = textWidth(amount, this.style(size, true)) + 24;
    const w = this.cell.thermal ? this.inner : Math.min(this.inner, Math.max(natural, 150));
    const x = this.left + this.inner - w;
    if (x - this.left < 90) this.heading(this.l('amountReceived'));
    this.put({
      h: h + 5,
      draw: (y) => {
        if (this.dateBesideAmount)
          this.pen.text(
            `${this.l('date')} : ${this.date(d.issuedDate)}`,
            this.left,
            y + 5 + size * 1.06,
            (x - this.left) / 2,
            this.size,
          );
        if (x - this.left >= 90)
          this.pen.text(
            this.l('amountReceived'),
            this.left,
            y + 5 + size * 1.06,
            x - this.left - 8,
            this.size,
            { align: 'end', color: MUTED },
          );
        this.pen.rect(x, y, w, h, {
          stroke: this.primary,
          lw: 1.3,
          radius: 4,
          fill: tint(this.primary, 0.06),
        });
        this.pen.text(amount, x, y + 5 + size * 1.06, w, size, { bold: true, align: 'center' });
      },
    });
    const purpose = d.invoices?.length
      ? `${this.l('purposeInvoices')} ${d.invoices.join(', ')}`
      : this.l('purposeAdvance');
    const rows: [string, string, boolean?][] = [[this.l('receivedFrom'), d.customer.name, true]];
    for (const f of ['address', 'phone'] as const)
      if (fields.includes(f) && (this.blank || d.customer[f]))
        rows.push([this.l(f), d.customer[f] ?? '']);
    rows.push([this.l('inWords'), this.words()]);
    if (fields.includes('purpose')) rows.push([this.l('purpose'), purpose]);
    // The tick boxes already say it.
    if (!this.m.layout.blocks.some((b) => b.type === 'paymentMethods'))
      rows.push([this.l('method'), this.methodName()]);
    if (fields.includes('reference') && (this.blank || d.reference))
      rows.push([this.l('reference'), d.reference ?? '']);
    if (style === 'lines' || this.cell.thermal || this.blank) this.guides(rows);
    else this.table(rows);
    this.position();
  }
  /** Dotted lines; on wide paper two short values share a line to keep the slip small. */
  private guides(rows: [string, string, boolean?][]) {
    const { size } = this;
    const half = this.inner / 2 - 6;
    const short = ([k, v, bold]: [string, string, boolean?]) =>
      this.inner > 350 &&
      (this.blank
        ? k !== this.l('inWords')
        : textWidth(`${k} :`, this.style(size)) + 6 + textWidth(v, this.style(size, bold)) <= half);
    for (let i = 0; i < rows.length; i++) {
      const pair = rows.slice(i, i + 2);
      if (pair.length < 2 || !pair.every(short)) {
        const [k, v, bold] = rows[i];
        this.labelled(k, v, bold);
        continue;
      }
      i++;
      this.put({
        h: this.lh(size) + 3,
        draw: (y) =>
          pair.forEach(([k, v, bold], n) => {
            const x = this.left + n * (half + 12);
            const w = textWidth(`${k} :`, this.style(size)) + 6;
            this.pen.text(`${k} :`, x, y + size * 1.06, w, size, { color: MUTED });
            if (!this.blank) this.pen.text(v, x + w, y + size * 1.06, half - w, size, { bold });
            this.pen.line(x + w, y + size * 1.4, x + half, y + size * 1.4, RULE, 0.5, true);
          }),
      });
    }
  }
  private heading(text: string) {
    for (const line of this.lines(text, this.inner))
      this.put({
        h: this.lh(),
        draw: (y) =>
          this.pen.text(line, this.left, y + this.size * 1.06, this.inner, this.size, {
            align: 'center',
            color: MUTED,
          }),
      });
  }
  private table(rows: [string, string, boolean?][]) {
    const keyWidth = Math.min(this.inner * 0.32, 130);
    const valueWidth = this.inner - keyWidth - 12;
    for (const [k, v, bold] of rows) {
      const lines = this.lines(v, valueWidth, this.size, bold);
      const keys = this.lines(k, keyWidth - 10);
      const h = Math.max(lines.length, keys.length, 1) * this.lh() + 6;
      this.put({
        h,
        draw: (y) => {
          this.pen.rect(this.left, y, keyWidth, h, { fill: tint(this.primary, 0.09) });
          this.pen.rect(this.left, y, this.inner, h, { stroke: RULE, lw: 0.6 });
          this.paragraph(keys, this.left + 5, y + 3, keyWidth - 10, this.size, { color: MUTED });
          this.paragraph(lines, this.left + keyWidth + 6, y + 3, valueWidth, this.size, { bold });
        },
      });
    }
  }
  /** Position recorded when this payment was verified, never today's balance. */
  private position() {
    const d = this.m.data;
    const shown: { key: string; value?: string; strong?: boolean }[] = [];
    if (this.blank || d.invoiceTotal !== undefined)
      shown.push(
        { key: this.l('invoiceTotal'), value: d.invoiceTotal },
        { key: this.l('paid'), value: d.paid },
        { key: this.l('outstanding'), value: d.outstanding, strong: true },
      );
    if (!this.blank && !isZero(d.unallocated))
      shown.push({ key: this.l('unallocated'), value: d.unallocated });
    if (!shown.length) return;
    this.space(this.gap * 0.6);
    if (this.cell.thermal || this.inner < 240) {
      for (const s of shown) this.pair(s.key, this.money(s.value), { bold: s.strong });
      return;
    }
    const cw = this.inner / shown.length;
    const small = this.size * 0.85;
    const keys = shown.map((s) => this.lines(s.key, cw - 6, small));
    const keyHeight = Math.max(...keys.map((l) => l.length)) * this.lh(small);
    const h = keyHeight + this.lh() + 7;
    this.put({
      h,
      draw: (y) =>
        shown.forEach((s, i) => {
          const x = this.left + i * cw;
          this.pen.rect(x, y, cw, h, { stroke: RULE, lw: 0.6 });
          this.paragraph(keys[i], x + 3, y + 3, cw - 6, small, { align: 'center', color: MUTED });
          const baseline = y + 4 + keyHeight + this.size;
          this.pen.text(this.money(s.value), x + 2, baseline, cw - 4, this.size, {
            align: 'center',
            bold: true,
          });
        }),
    });
  }
  private methodName() {
    const { method } = this.m.data;
    const option = paymentOption(method);
    return option === 'other' && method ? method : this.l(option);
  }

  private paymentMethods(options: LabelKey[]) {
    const chosen = this.blank || this.m.kind !== 'payment_receipt' ? null : this.chosenMethod();
    const list = chosen && !options.includes(chosen) ? [...options, chosen] : options;
    const box = this.size * 0.95;
    let x = 0,
      row = 0;
    const placed = list.map((key) => {
      const w = box + 4 + textWidth(this.l(key), this.style()) + 14;
      if (x > 0 && x + w > this.inner) {
        x = 0;
        row++;
      }
      const at = { key, x, row };
      x += w;
      return at;
    });
    const step = this.lh() + 3;
    this.put({
      h: (row + 1) * step,
      draw: (y) => {
        for (const p of placed) {
          const top = y + p.row * step + 1;
          const left = this.left + p.x;
          const on = p.key === chosen;
          this.pen.rect(left, top, box, box, {
            stroke: asInk(this.primary),
            lw: 0.8,
            ...(on ? { fill: this.primary } : {}),
          });
          if (on) {
            const c = onColor(this.primary);
            const [a, z] = [box * 0.22, box * 0.78];
            this.pen.line(left + a, top + a, left + z, top + z, c, 1.3);
            this.pen.line(left + z, top + a, left + a, top + z, c, 1.3);
          }
          this.pen.text(
            this.l(p.key),
            left + box + 4,
            top + this.size * 0.86,
            this.inner,
            this.size,
            {
              bold: on,
            },
          );
        }
      },
    });
  }
  private chosenMethod() {
    return paymentOption(this.m.data.method);
  }

  private bank() {
    const { bank, mobileMoney } = this.m.brand;
    if (bank) this.flow(`${this.l('bank')} :\n${bank}`, this.size * 0.95);
    if (bank && mobileMoney) this.space(this.gap * 0.5);
    if (mobileMoney) this.flow(`${this.l('mobileMoney')} :\n${mobileMoney}`, this.size * 0.95);
  }
  private boxed(text: string, style: 'plain' | 'box' | 'accent') {
    const size = this.size * 0.95;
    if (style === 'plain') return this.flow(text, size);
    const pad = 6;
    const width = this.inner - 2 * pad - 4;
    const lines = this.lines(text, width, size);
    const h = lines.length * this.lh(size) + 2 * pad - 2;
    this.put({
      h,
      draw: (y) => {
        if (style === 'accent') {
          this.pen.rect(this.left, y, this.inner, h, { fill: tint(this.secondary, 0.16) });
          this.pen.rect(this.left, y, 3, h, { fill: this.secondary });
        } else this.pen.rect(this.left, y, this.inner, h, { stroke: RULE, lw: 0.8, radius: 3 });
        this.paragraph(lines, this.left + pad + 3, y + pad - 1, width, size);
      },
    });
  }
  /** Free text that may continue on the next page. */
  private flow(text: string, size: number, color = INK) {
    for (const line of this.lines(text, this.inner, size))
      this.put({
        h: this.lh(size),
        draw: (y) => this.pen.text(line, this.left, y + size * 1.06, this.inner, size, { color }),
      });
  }
  private legal() {
    if (!this.m.layout.footer.showTerms || !this.m.brand.terms) return;
    this.space(this.gap);
    this.flow(this.m.brand.terms, this.size * 0.8, MUTED);
  }

  private signatures(b: Extract<LayoutBlock, { type: 'signatures' }>) {
    const { images, signatory } = this.m;
    const w = this.inner / 2 - 8;
    const right = this.left + this.inner - w;
    const caption = this.lh();
    const small = this.size * 0.88;
    const room = this.cell.thermal
      ? 46
      : Math.min(72, Math.max(this.h < 450 ? 32 : 44, this.h * 0.1)) * this.fit;
    const names =
      signatory && images.signature
        ? [signatory.name, signatory.title].filter(Boolean).flatMap((t) => this.lines(t, w, small))
        : [];
    const printed = Math.max(
      names.length,
      ...[b.leftName, b.rightName].map((t) => (t ? this.lines(t, w, small).length : 0)),
    );
    this.put({
      h: caption + room + printed * this.lh(small) + 3,
      draw: (y) => {
        const base = y + caption + room;
        for (const [who, caption, printed, x, side] of [
          [b.left, b.leftLabel, b.leftName, this.left, 'left'],
          [b.right, b.rightLabel, b.rightName, right, 'right'],
        ] as const)
          if (who) {
            this.pen.text(caption || this.l(who), x, y + this.size * 1.06, w, this.size, {
              align: 'center',
              bold: true,
            });
            this.pen.line(x + w * 0.12, base, x + w * 0.88, base, RULE, 0.6, true);
            // The holder of an applied signature is named under it instead.
            const signed = images.signature && b.signature === side && names.length;
            if (printed && !signed)
              this.paragraph(this.lines(printed, w, small), x, base + 2, w, small, {
                align: 'center',
                color: MUTED,
              });
          }
        if (images.stamp) {
          const x =
            b.stamp === 'left'
              ? this.left
              : b.stamp === 'right'
                ? right
                : this.left + (this.inner - w) / 2;
          this.pen.image('stamp', images.stamp, x, y + caption - 4, w, room + 4, 'center');
        }
        if (images.signature) {
          const x = b.signature === 'left' ? this.left : right;
          this.pen.image('signature', images.signature, x, y + caption + 2, w, room - 4, 'center');
          this.paragraph(names, x, base + 2, w, small, { align: 'center', color: MUTED });
        }
      },
    });
  }
}

/** Lays a document out and places it on printable sheets. Pure: same model, same drawing. */
export function render(model: DocumentModel): Page[] {
  let cells: Page[];
  if (model.mode === 'blank' && model.layout.blocks.some((b) => b.type === 'items')) {
    // As many empty lines as one page can hold.
    let rows = 28;
    cells = new Composer(model, rows).compose();
    while (cells.length > 1 && rows > 1) cells = new Composer(model, --rows).compose();
  } else {
    const composer = new Composer(model, 0);
    cells = composer.compose();
    if (cells.length === 1 && !composer.signsAlone && fillsPage(model)) {
      // The most empty lines that still keep the document on its single page.
      let low = 0,
        high = 40;
      while (low < high) {
        const rows = Math.ceil((low + high) / 2);
        if (new Composer(model, rows).compose().length === 1) low = rows;
        else high = rows - 1;
      }
      if (low) cells = new Composer(model, low).compose();
    }
    if (composer.signsAlone) {
      const carried = new Composer(model, 0, 1, true);
      const pages = carried.compose();
      if (!carried.signsAlone) cells = pages;
    }
    // A receipt is one slip: reduce it slightly before letting it run onto a second page.
    if (model.kind === 'payment_receipt')
      for (let fit = 0.95; cells.length > 1 && fit > 0.74; fit -= 0.05) {
        const reduced = new Composer(model, 0, fit).compose();
        if (reduced.length === 1) cells = reduced;
      }
  }

  return onSheets(model, cells);
}
const fillsPage = (model: DocumentModel) =>
  model.layout.blocks.some((b) => b.type === 'items' && b.fill && (model.data.items ?? []).length);

/** Places copies of one document on each printed sheet. */
function onSheets(model: DocumentModel, cells: Page[]): Page[] {
  const { copies } = model.layout.page;
  if (copies === 1) return cells;
  const size = cellSize(model.layout);
  const sheet = { w: round(size.sheetW * MM), h: round(size.sheetH * MM) };
  return cells.map((cell) => {
    const ops: Op[] = [];
    for (let i = 0; i < copies; i++) {
      const dx = size.landscape ? i * cell.w : 0,
        dy = size.landscape ? 0 : i * cell.h;
      for (const op of cell.ops) ops.push(shift(op, dx, dy));
      if (i)
        ops.push({
          k: 'line',
          x1: round(dx),
          y1: round(dy),
          x2: size.landscape ? round(dx) : sheet.w,
          y2: size.landscape ? sheet.h : round(dy),
          c: '#98a2ab',
          lw: 0.6,
          dash: true,
        });
    }
    return { ...sheet, ops };
  });
}
function shift(op: Op, dx: number, dy: number): Op {
  if (op.k === 'line')
    return {
      ...op,
      x1: round(op.x1 + dx),
      x2: round(op.x2 + dx),
      y1: round(op.y1 + dy),
      y2: round(op.y2 + dy),
    };
  return { ...op, x: round(op.x + dx), y: round(op.y + dy) };
}

/** Overlays the cancellation mark on an issued drawing, which itself never changes. */
export function withVoidMark(pages: Page[], language: DocumentLanguage): Page[] {
  const text = label('void', language);
  const runs = (size: number) => shape(text, { family: 'sans', size, bold: true }, 'ltr');
  return pages.map((page) => {
    const unit = runs(1).reduce((sum, r) => sum + r.width, 0);
    const size = Math.min((Math.hypot(page.w, page.h) * 0.6) / unit, page.w * 0.25);
    const ops = place(runs(size), (-unit * size) / 2, size * 0.35, size, '#c62828', true);
    const angle = round((-Math.atan2(page.h, page.w) * 180) / Math.PI);
    return {
      ...page,
      ops: [
        ...page.ops,
        { k: 'mark', x: round(page.w / 2), y: round(page.h / 2), angle, opacity: 0.35, ops },
      ],
    };
  });
}
