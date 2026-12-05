import path from 'node:path';

export const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

export const MAX_ASSET_BYTES = 10 * 1024 * 1024; // 10 MB

export function resolveSafePath(baseDir: string, unsafeSegment: string): string | null {
  const normalizedBase = path.resolve(baseDir);
  if (
    !unsafeSegment ||
    unsafeSegment.includes('..') ||
    unsafeSegment.includes('/') ||
    unsafeSegment.includes('\\')
  ) {
    return null;
  }
  const cleaned = unsafeSegment.replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    return null;
  }
  const resolved = path.resolve(normalizedBase, cleaned);
  if (!resolved.startsWith(normalizedBase + path.sep)) {
    return null;
  }
  return resolved;
}

export function verifyImageSignature(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/gif') {
    const header = buffer.subarray(0, 6).toString('ascii');
    return header === 'GIF87a' || header === 'GIF89a';
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'image/svg+xml') {
    const text = buffer.toString('utf8', 0, Math.min(buffer.length, 4096)).trim().toLowerCase();
    if (!text.includes('<svg')) return false;
    if (text.includes('<script') || /on\w+\s*=/.test(text)) return false;
    return true;
  }
  return false;
}

export function sanitizeImportedSvg(svgContent: string): string {
  return svgContent
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '');
}

export function isValidHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
