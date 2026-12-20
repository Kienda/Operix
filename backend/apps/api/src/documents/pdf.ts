import PDFDocument from 'pdfkit';
import { createHash } from 'node:crypto';
import type { Op, Page } from './layout';
import { faceName, fontFile, mirror, RUN_FEATURES } from './text';

export type ImageBytes = Partial<Record<(Op & { k: 'image' })['src'], Buffer>>;
export type PdfInfo = { title: string; author: string; date: string; language: string };

/** Fingerprint of a drawing; compared on every reprint of an issued document. */
export const drawingHash = (pages: Page[]) =>
  createHash('sha256').update(JSON.stringify(pages)).digest('hex');

export async function toPdf(pages: Page[], images: ImageBytes, info: PdfInfo): Promise<Buffer> {
  const date = new Date(`${info.date}T12:00:00Z`);
  const doc = new PDFDocument({
    autoFirstPage: false,
    margin: 0,
    lang: info.language,
    displayTitle: true,
    info: {
      Title: info.title,
      Author: info.author,
      Creator: 'Operix',
      Producer: 'Operix',
      CreationDate: date,
      ModDate: date,
    },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const registered = new Set<string>();
  const draw = (op: Op): void => {
    switch (op.k) {
      case 'text': {
        const name = faceName(op.f, op.b);
        if (!registered.has(name)) {
          doc.registerFont(name, fontFile(op.f, op.b));
          registered.add(name);
        }
        doc
          .font(name)
          .fontSize(op.s)
          .fillColor(op.c)
          .text(op.r ? mirror(op.v) : op.v, op.x, op.y, {
            lineBreak: false,
            baseline: 'alphabetic',
            features: RUN_FEATURES,
          });
        return;
      }
      case 'rect': {
        if (op.radius) doc.roundedRect(op.x, op.y, op.w, op.h, op.radius);
        else doc.rect(op.x, op.y, op.w, op.h);
        if (op.stroke) doc.lineWidth(op.lw ?? 1);
        if (op.fill && op.stroke) doc.fillAndStroke(op.fill, op.stroke);
        else if (op.fill) doc.fill(op.fill);
        else if (op.stroke) doc.stroke(op.stroke);
        return;
      }
      case 'line':
        doc.save().lineWidth(op.lw);
        if (op.dash) doc.dash(1.5, { space: 2 });
        doc.moveTo(op.x1, op.y1).lineTo(op.x2, op.y2).stroke(op.c).restore();
        return;
      case 'image': {
        const bytes = images[op.src];
        if (bytes) doc.image(bytes, op.x, op.y, { width: op.w, height: op.h });
        return;
      }
      case 'mark':
        doc.save().translate(op.x, op.y).rotate(op.angle).opacity(op.opacity);
        op.ops.forEach(draw);
        doc.restore();
    }
  };
  for (const page of pages) {
    doc.addPage({ size: [page.w, page.h], margin: 0 });
    page.ops.forEach(draw);
  }
  doc.end();
  return done;
}
