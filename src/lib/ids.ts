/** 16 hex characters from crypto.getRandomValues (the UUID helper is unavailable over LAN http). */
export function newId(): string {
  const bytes = new Uint8Array(8);
  const c = typeof globalThis.crypto !== 'undefined' ? globalThis.crypto : undefined;
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    // Last-resort fallback for environments without Web Crypto (ids only need to be unlikely to clash).
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}
