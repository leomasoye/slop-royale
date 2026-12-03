import { describe, expect, it } from 'vitest';
import {
  constantTimeEqual,
  generateOpaqueToken,
  hashPassword,
  PASSWORD_SALT_BYTES,
  SESSION_TOKEN_BYTES,
  sha256Hex,
  verifyPassword,
} from '../src/auth/crypto.js';

describe('auth crypto helpers', () => {
  it('generates opaque random 256-bit hex tokens', () => {
    const t1 = generateOpaqueToken();
    const t2 = generateOpaqueToken();
    expect(t1).toHaveLength(SESSION_TOKEN_BYTES * 2);
    expect(t2).toHaveLength(SESSION_TOKEN_BYTES * 2);
    expect(t1).toMatch(/^[a-f0-9]+$/);
    expect(t1).not.toBe(t2);
  });

  it('computes deterministic SHA-256 hex digests', async () => {
    const digest = await sha256Hex('slop-royale-session');
    const digest2 = await sha256Hex('slop-royale-session');
    const other = await sha256Hex('slop-royale-session-2');
    expect(digest).toHaveLength(64);
    expect(digest).toBe(digest2);
    expect(digest).not.toBe(other);
  });

  it('hashes passwords with PBKDF2-SHA256 and unique 16-byte salts', async () => {
    const a = await hashPassword('SuperMotDePasse!99');
    const b = await hashPassword('SuperMotDePasse!99');

    expect(a.saltHex).toHaveLength(PASSWORD_SALT_BYTES * 2);
    expect(b.saltHex).toHaveLength(PASSWORD_SALT_BYTES * 2);
    expect(a.saltHex).not.toBe(b.saltHex);
    expect(a.hashHex).toHaveLength(64);
    expect(a.hashHex).not.toBe(b.hashHex);

    expect(await verifyPassword('SuperMotDePasse!99', a.hashHex, a.saltHex)).toBe(
      true
    );
    expect(await verifyPassword('MauvaisMotDePasse', a.hashHex, a.saltHex)).toBe(
      false
    );
  });

  it('compares strings in constant time', () => {
    expect(constantTimeEqual('abc123', 'abc123')).toBe(true);
    expect(constantTimeEqual('abc123', 'abc124')).toBe(false);
    expect(constantTimeEqual('abc123', 'abc1234')).toBe(false);
  });
});
