export const PBKDF2_ITERATIONS = 100_000;
export const PASSWORD_SALT_BYTES = 16;
export const PASSWORD_HASH_BITS = 256;
export const SESSION_TOKEN_BYTES = 32;

const textEncoder = new TextEncoder();

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i]!.toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) {
    throw new Error('Invalid hex string');
  }
  const len = hex.length / 2;
  const buffer = new ArrayBuffer(len);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < len; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function constantTimeEqual(a: string, b: string): boolean {
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i++) {
    const ca = i < a.length ? a.charCodeAt(i) : 0;
    const cb = i < b.length ? b.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

export function generateOpaqueToken(byteLength = SESSION_TOKEN_BYTES): string {
  const buffer = new ArrayBuffer(byteLength);
  const bytes = new Uint8Array(buffer);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export async function sha256Hex(value: string): Promise<string> {
  const encoded = textEncoder.encode(value);
  const buffer = new ArrayBuffer(encoded.byteLength);
  const data = new Uint8Array(buffer);
  data.set(encoded);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPassword(
  password: string,
  saltHex?: string
): Promise<{ hashHex: string; saltHex: string }> {
  let saltBytes: Uint8Array<ArrayBuffer>;
  let resolvedSaltHex: string;

  if (saltHex !== undefined) {
    saltBytes = hexToBytes(saltHex);
    resolvedSaltHex = saltHex.toLowerCase();
  } else {
    const saltBuf = new ArrayBuffer(PASSWORD_SALT_BYTES);
    saltBytes = new Uint8Array(saltBuf);
    crypto.getRandomValues(saltBytes);
    resolvedSaltHex = bytesToHex(saltBytes);
  }

  const pwEncoded = textEncoder.encode(password);
  const pwBuf = new ArrayBuffer(pwEncoded.byteLength);
  const pwBytes = new Uint8Array(pwBuf);
  pwBytes.set(pwEncoded);

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    pwBytes,
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );

  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBytes,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    PASSWORD_HASH_BITS
  );

  return {
    hashHex: bytesToHex(new Uint8Array(derived)),
    saltHex: resolvedSaltHex,
  };
}

export async function verifyPassword(
  password: string,
  expectedHashHex: string,
  saltHex: string
): Promise<boolean> {
  try {
    const { hashHex } = await hashPassword(password, saltHex);
    return constantTimeEqual(hashHex, expectedHashHex.toLowerCase());
  } catch {
    return false;
  }
}
