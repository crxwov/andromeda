/**
 * Pure-Node binary metadata stripper for JPEG, PNG, and WebP images.
 * Removes EXIF, GPS, XMP, IPTC, Photoshop APP13, comments, and PNG text/time chunks
 * before persistence or sharing — zero native image-processing dependencies.
 */

export interface StripResult {
  buffer: Buffer;
  strippedSegments: number;
  mimeType: string;
}

function stripJpeg(buf: Buffer): StripResult {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    return { buffer: buf, strippedSegments: 0, mimeType: 'image/jpeg' };
  }
  const chunks: Buffer[] = [buf.subarray(0, 2)]; // SOI
  let offset = 2;
  let stripped = 0;

  while (offset < buf.length) {
    if (buf[offset] !== 0xff) {
      // Unexpected framing; copy remainder safely
      chunks.push(buf.subarray(offset));
      break;
    }
    // Skip fill bytes
    let markerPos = offset + 1;
    while (markerPos < buf.length && buf[markerPos] === 0xff) markerPos += 1;
    if (markerPos >= buf.length) break;
    const marker = buf[markerPos];
    const segStart = markerPos - 1;

    // SOS (Start of Scan) or EOI: copy rest of image entropy data verbatim
    if (marker === 0xda || marker === 0xd9) {
      chunks.push(buf.subarray(segStart));
      break;
    }
    // Standalone markers without length
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      chunks.push(buf.subarray(segStart, markerPos + 1));
      offset = markerPos + 1;
      continue;
    }
    if (markerPos + 2 >= buf.length) break;
    const len = buf.readUInt16BE(markerPos + 1);
    const segEnd = markerPos + 1 + len;
    if (len < 2 || segEnd > buf.length) break;

    // Strip APP1 (EXIF/XMP/GPS), APP2..APP15 (non-essential metadata / IPTC / Adobe), and COM (0xFE)
    const shouldStrip = (marker >= 0xe1 && marker <= 0xef) || marker === 0xfe;
    if (shouldStrip) {
      stripped += 1;
    } else {
      chunks.push(buf.subarray(segStart, segEnd));
    }
    offset = segEnd;
  }

  return {
    buffer: Buffer.concat(chunks),
    strippedSegments: stripped,
    mimeType: 'image/jpeg',
  };
}

function stripPng(buf: Buffer): StripResult {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buf.length < 8 || !buf.subarray(0, 8).equals(sig)) {
    return { buffer: buf, strippedSegments: 0, mimeType: 'image/png' };
  }
  const chunks: Buffer[] = [sig];
  let offset = 8;
  let stripped = 0;
  const dropTypes = new Set(['eXIf', 'tEXt', 'iTXt', 'zTXt', 'tIME']);

  while (offset + 8 <= buf.length) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const chunkTotal = 12 + length; // len(4) + type(4) + data(len) + crc(4)
    if (offset + chunkTotal > buf.length) {
      chunks.push(buf.subarray(offset));
      break;
    }
    if (dropTypes.has(type)) {
      stripped += 1;
    } else {
      chunks.push(buf.subarray(offset, offset + chunkTotal));
    }
    offset += chunkTotal;
    if (type === 'IEND') break;
  }

  return {
    buffer: Buffer.concat(chunks),
    strippedSegments: stripped,
    mimeType: 'image/png',
  };
}

function stripWebp(buf: Buffer): StripResult {
  if (
    buf.length < 12 ||
    buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    buf.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    return { buffer: buf, strippedSegments: 0, mimeType: 'image/webp' };
  }
  const bodyChunks: Buffer[] = [];
  let offset = 12;
  let stripped = 0;

  while (offset + 8 <= buf.length) {
    const fourcc = buf.subarray(offset, offset + 4).toString('ascii');
    const size = buf.readUInt32LE(offset + 4);
    const paddedSize = size + (size % 2);
    const chunkEnd = offset + 8 + paddedSize;
    if (chunkEnd > buf.length) break;

    if (fourcc === 'EXIF' || fourcc === 'XMP ') {
      stripped += 1;
    } else {
      const chunkCopy = Buffer.from(buf.subarray(offset, chunkEnd));
      // Clear EXIF (0x08) and XMP (0x04) feature flags in VP8X extended header
      if (fourcc === 'VP8X' && size >= 4) {
        chunkCopy[8] = chunkCopy[8] & ~(0x04 | 0x08);
      }
      bodyChunks.push(chunkCopy);
    }
    offset = chunkEnd;
  }

  const body = Buffer.concat(bodyChunks);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(4 + body.length, 4);
  header.write('WEBP', 8, 'ascii');
  return {
    buffer: Buffer.concat([header, body]),
    strippedSegments: stripped,
    mimeType: 'image/webp',
  };
}

export function stripImageMetadata(buf: Buffer, detectedMime: string): StripResult {
  if (detectedMime === 'image/jpeg') return stripJpeg(buf);
  if (detectedMime === 'image/png') return stripPng(buf);
  if (detectedMime === 'image/webp') return stripWebp(buf);
  return { buffer: buf, strippedSegments: 0, mimeType: detectedMime };
}
