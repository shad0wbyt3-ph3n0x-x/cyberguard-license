// License-key formatting helpers.
// Mask grammar:
//   X = random uppercase hex char (0-9, A-F)
//   N = random digit (0-9)
//   A = random uppercase letter (A-Z)
//   *  = random alphanumeric (0-9, A-Z)
// Any other character is kept literally (e.g. "-", "/").
export const DEFAULT_PREFIX = "STNL";
export const DEFAULT_MASK = "XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXXXXXXX";
export const MAX_PREFIX = 16;
export const MAX_MASK = 128;

const HEX = "0123456789ABCDEF";
const DIGIT = "0123456789";
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const ALNUM = ALPHA + DIGIT;

function pick(set: string): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return set[buf[0] % set.length];
}

export function applyMask(mask: string): string {
  let out = "";
  for (const c of mask) {
    if (c === "X") out += pick(HEX);
    else if (c === "N") out += pick(DIGIT);
    else if (c === "A") out += pick(ALPHA);
    else if (c === "*") out += pick(ALNUM);
    else out += c;
  }
  return out;
}

export function generateKey(prefix: string, mask: string): string {
  const p = (prefix || "").trim();
  const m = mask || DEFAULT_MASK;
  const body = applyMask(m);
  return p ? `${p}-${body}` : body;
}

export function previewKey(prefix: string, mask: string): string {
  return generateKey(prefix || DEFAULT_PREFIX, mask || DEFAULT_MASK);
}

export function validatePrefix(prefix: string): string | null {
  if (prefix.length > MAX_PREFIX) return `prefix max ${MAX_PREFIX} chars`;
  if (prefix && !/^[A-Za-z0-9_]+$/.test(prefix)) return "prefix: letters, digits, _ only";
  return null;
}

export function validateMask(mask: string): string | null {
  if (!mask) return "mask required";
  if (mask.length > MAX_MASK) return `mask max ${MAX_MASK} chars`;
  if (!/[XNA*]/.test(mask)) return "mask must contain at least one X / N / A / *";
  return null;
}
