export interface PhotoStore {
  put(key: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>;
  get(key: string): Promise<ReadableStream | Uint8Array<ArrayBuffer> | null>;
  remove(key: string): Promise<void>;
}

export function bucketPhotos(bucket: R2Bucket): PhotoStore {
  return {
    async put(key, bytes) {
      await bucket.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
    },
    get: async (key) => (await bucket.get(key))?.body ?? null,
    remove: (key) => bucket.delete(key),
  };
}

export function memoryPhotos(): PhotoStore {
  const photos = new Map<string, Uint8Array<ArrayBuffer>>();
  return {
    put: async (key, bytes) => void photos.set(key, bytes),
    get: async (key) => photos.get(key) ?? null,
    remove: async (key) => void photos.delete(key),
  };
}

/**
 * Rebuilds a JPEG with only the parts needed to draw it. Location, camera details,
 * comments, embedded previews and anything after the picture are all left out.
 * Returns null if the bytes aren't a complete JPEG.
 */
export function stripJpeg(input: Uint8Array): Uint8Array<ArrayBuffer> | null {
  if (input[0] !== 0xff || input[1] !== 0xd8) return null;
  const keep: Uint8Array[] = [input.subarray(0, 2)];
  let at = 2;
  let sawFrame = false;
  let sawScan = false;

  while (at + 1 < input.length) {
    if (input[at] !== 0xff) return null;
    const marker = input[at + 1]!;
    if (marker === 0xff) {
      at += 1; // Padding between segments.
      continue;
    }
    if (marker === 0xd9) {
      if (!sawFrame || !sawScan) return null;
      keep.push(input.subarray(at, at + 2));
      return join(keep);
    }
    if (at + 4 > input.length) return null;
    const end = at + 2 + ((input[at + 2]! << 8) | input[at + 3]!);
    if (end < at + 4 || end > input.length) return null;

    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    // Tables, frames, scans and restart intervals draw the picture. APP14 holds only its colour type.
    const isNeeded = isFrame || [0xc4, 0xda, 0xdb, 0xdd].includes(marker) || (marker === 0xee && isAdobe(input, at, end));
    sawFrame ||= isFrame;
    if (isNeeded) keep.push(input.subarray(at, end));
    at = end;

    if (marker === 0xda) {
      sawScan = true;
      const start = at;
      for (;;) {
        at = input.indexOf(0xff, at);
        if (at === -1 || at + 1 >= input.length) return null;
        const next = input[at + 1]!;
        if (next === 0 || (next >= 0xd0 && next <= 0xd7)) at += 2;
        else if (next === 0xff) at += 1;
        else break;
      }
      keep.push(input.subarray(start, at));
    }
  }
  return null;
}

function isAdobe(bytes: Uint8Array, at: number, end: number): boolean {
  return end - at === 16 && String.fromCharCode(...bytes.subarray(at + 4, at + 9)) === 'Adobe';
}

function join(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}
