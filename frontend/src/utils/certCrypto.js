// Exact Base62 + AES-CTR crypto implementation compatible with hexhive.neocities.org

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const enc = new TextEncoder();
const dec = new TextDecoder();

export function toBase62(buffer) {
  const bytes = new Uint8Array(buffer);
  let hex = '';
  for (const b of bytes) {
    hex += b.toString(16).padStart(2, '0');
  }
  if (!hex) return '0';
  let val = BigInt('0x' + hex);
  if (val === 0n) return '0';
  let res = '';
  const base = 62n;
  while (val > 0n) {
    res = ALPHABET[Number(val % base)] + res;
    val /= base;
  }
  return res;
}

export function fromBase62(str) {
  if (!/^[0-9A-Za-z]+$/.test(str)) {
    throw new Error('Invalid characters in Base62 code');
  }
  let val = 0n;
  const base = 62n;
  for (const c of str) {
    val = val * base + BigInt(ALPHABET.indexOf(c));
  }
  let hex = val.toString(16);
  if (hex.length % 2) hex = '0' + hex;
  const len = hex.length / 2;
  const u8 = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    u8[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return u8.buffer;
}

async function getCrypto(password) {
  const keyData = enc.encode(password);
  const keyHash = await window.crypto.subtle.digest('SHA-256', keyData);
  const key = await window.crypto.subtle.importKey(
    'raw',
    keyHash,
    { name: 'AES-CTR' },
    false,
    ['encrypt', 'decrypt']
  );

  const ivHash = await window.crypto.subtle.digest(
    'SHA-256',
    enc.encode(password + 'FIXED_IV_SALT')
  );
  const iv = new Uint8Array(ivHash).slice(0, 16);
  return { key, iv };
}

function isReadable(str) {
  return /^[\x20-\x7E]*$/.test(str);
}

/**
 * Encrypt plaintext (e.g., Certificate ID or student info) into a Base62 code.
 */
export async function encryptCertCode(text, masterKey) {
  const cleanText = (text || '').trim();
  if (!cleanText || !masterKey) return '';
  const { key, iv } = await getCrypto(masterKey);
  const encryptedBuf = await window.crypto.subtle.encrypt(
    { name: 'AES-CTR', counter: iv, length: 64 },
    key,
    enc.encode(cleanText)
  );
  return toBase62(encryptedBuf);
}

/**
 * Decrypt/verify a Base62 code using the master key.
 * Returns { valid: true, text } or { valid: false, text: '' }.
 */
export async function decryptCertCode(code, masterKey) {
  const cleanCode = (code || '').trim();
  if (!cleanCode || !masterKey) return { valid: false, text: '' };
  try {
    const { key, iv } = await getCrypto(masterKey);
    const dataBuf = fromBase62(cleanCode);
    const decryptedBuf = await window.crypto.subtle.decrypt(
      { name: 'AES-CTR', counter: iv, length: 64 },
      key,
      dataBuf
    );
    const result = dec.decode(decryptedBuf);
    if (isReadable(result) && result.length > 0) {
      return { valid: true, text: result };
    }
    return { valid: false, text: '' };
  } catch {
    return { valid: false, text: '' };
  }
}

/**
 * Process input identically to the Neocities tool:
 * computes both the Base62 encrypted code and the decrypted verification output.
 */
export async function processCertInput(input, masterKey) {
  const cleanText = (input || '').trim();
  if (!cleanText || !masterKey) {
    return { hash: '', decrypted: '', valid: null };
  }
  const hash = await encryptCertCode(cleanText, masterKey);
  const decResult = await decryptCertCode(cleanText, masterKey);
  return {
    hash,
    decrypted: decResult.valid ? decResult.text : '',
    valid: decResult.valid,
  };
}
