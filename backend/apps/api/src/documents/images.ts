import { BadRequestException } from '@nestjs/common';
import { inflateSync } from 'node:zlib';

export type NormalizedImage = {
  bytes: Buffer;
  mimeType: 'image/png' | 'image/jpeg';
  width: number;
  height: number;
};
const MAX_BYTES = 500_000;
const MAX_SIDE = 2048;
const reject = (message: string): never => {
  throw new BadRequestException(message);
};

/**
 * Checks an uploaded logo, stamp or signature by its content and rebuilds it from the
 * parts needed to draw it: metadata (which can hold a location or a hidden payload) is
 * dropped. SVG is refused because it can carry scripts.
 */
export function normalizeImage(body: unknown, mimeType: string): NormalizedImage {
  if (!Buffer.isBuffer(body) || body.length < 24)
    throw new BadRequestException('Send a PNG or JPEG image');
  if (body.length > MAX_BYTES) reject('The image must be at most 500 KB');
  const image =
    mimeType === 'image/png'
      ? png(body)
      : mimeType === 'image/jpeg'
        ? jpeg(body)
        : reject('Send a PNG or JPEG image');
  if (image.width > MAX_SIDE || image.height > MAX_SIDE || !image.width || !image.height)
    reject(`The image must be at most ${MAX_SIDE} × ${MAX_SIDE} pixels`);
  return image;
}

function png(body: Buffer): NormalizedImage {
  if (body.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') reject('Invalid PNG image');
  const kept: Buffer[] = [body.subarray(0, 8)];
  const data: Buffer[] = [];
  let header: Buffer | undefined;
  let ended = false;
  for (let at = 8; at + 12 <= body.length && !ended;) {
    const length = body.readUInt32BE(at);
    const type = body.toString('latin1', at + 4, at + 8);
    const end = at + 12 + length;
    if (end > body.length) reject('Invalid PNG image');
    if (type === 'IHDR' && !header) header = body.subarray(at + 8, at + 8 + length);
    if (type === 'IDAT') data.push(body.subarray(at + 8, at + 8 + length));
    if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(type)) kept.push(body.subarray(at, end));
    ended = type === 'IEND';
    at = end;
  }
  if (!header || header.length !== 13 || !data.length || !ended)
    throw new BadRequestException('Invalid PNG image');
  const width = header.readUInt32BE(0),
    height = header.readUInt32BE(4);
  const depth = header[8];
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header[9]];
  if (!channels || ![1, 2, 4, 8].includes(depth) || header[12] !== 0)
    throw new BadRequestException('Use a standard 8-bit, non-interlaced PNG');
  if (width > MAX_SIDE || height > MAX_SIDE)
    reject(`The image must be at most ${MAX_SIDE} × ${MAX_SIDE} pixels`);
  const expected = (Math.ceil((width * channels * depth) / 8) + 1) * height;
  try {
    // Bounded: a small file cannot expand into gigabytes.
    if (inflateSync(Buffer.concat(data), { maxOutputLength: expected }).length !== expected)
      throw new Error();
  } catch {
    reject('Invalid PNG image');
  }
  return { bytes: Buffer.concat(kept), mimeType: 'image/png', width, height };
}

function jpeg(body: Buffer): NormalizedImage {
  if (body[0] !== 0xff || body[1] !== 0xd8) reject('Invalid JPEG image');
  const kept: Buffer[] = [body.subarray(0, 2)];
  let width = 0,
    height = 0;
  let at = 2;
  while (at + 4 <= body.length) {
    if (body[at] !== 0xff) reject('Invalid JPEG image');
    const marker = body[at + 1];
    const end = at + 2 + body.readUInt16BE(at + 2);
    if (end > body.length) reject('Invalid JPEG image');
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      height = body.readUInt16BE(at + 5);
      width = body.readUInt16BE(at + 7);
    }
    // Keep APP0 (JFIF) and APP14 (colour transform); drop EXIF, XMP and comments.
    const metadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe;
    if (marker === 0xda) {
      const tail = body.lastIndexOf(Buffer.from([0xff, 0xd9]));
      if (tail < end) reject('Invalid JPEG image');
      kept.push(body.subarray(at, tail + 2));
      return { bytes: Buffer.concat(kept), mimeType: 'image/jpeg', width, height };
    }
    if (!metadata) kept.push(body.subarray(at, end));
    at = end;
  }
  throw new BadRequestException('Invalid JPEG image');
}
