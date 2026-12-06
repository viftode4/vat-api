// Checksum-only validators. Pure computation: no upstream registry, no restricted data.
const clean = (s) => String(s).replace(/[\s-]/g, '').toUpperCase();
const mod97 = (digits) => { let r = 0; for (const c of digits) r = (r * 10 + +c) % 97; return r; };
const expand = (s) => [...s].map((c) => (c >= 'A' && c <= 'Z' ? c.charCodeAt(0) - 55 : c)).join('');

export function iban(input) {
  const s = clean(input);
  const ok = /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) && mod97(expand(s.slice(4) + s.slice(0, 4))) === 1;
  return { type: 'iban', input, normalized: s, valid: ok, country: ok ? s.slice(0, 2) : null };
}
export function lei(input) {
  const s = clean(input);
  const ok = /^[A-Z0-9]{18}\d{2}$/.test(s) && mod97(expand(s)) === 1;
  return { type: 'lei', input, normalized: s, valid: ok };
}
function luhn(digits) {
  let sum = 0, alt = false;
  for (let i = digits.length - 1; i >= 0; i--) { let d = +digits[i]; if (alt) { d *= 2; if (d > 9) d -= 9; } sum += d; alt = !alt; }
  return sum % 10 === 0;
}
export function isin(input) {
  const s = clean(input);
  const ok = /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(s) && luhn(expand(s));
  return { type: 'isin', input, normalized: s, valid: ok, country: ok ? s.slice(0, 2) : null };
}
export function gtin(input) {
  const s = clean(input);
  let ok = /^\d{8}$|^\d{12,14}$/.test(s);
  if (ok) {
    const d = [...s].map(Number), check = d.pop();
    const sum = d.reverse().reduce((a, x, i) => a + x * (i % 2 ? 1 : 3), 0);
    ok = (10 - (sum % 10)) % 10 === check;
  }
  return { type: 'gtin', input, normalized: s, valid: ok, length: s.length };
}
export function isbn(input) {
  const s = clean(input);
  let ok = false;
  if (/^\d{9}[\dX]$/.test(s)) ok = [...s].reduce((a, c, i) => a + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11 === 0;
  else if (/^\d{13}$/.test(s)) ok = gtin(s).valid && /^97[89]/.test(s);
  return { type: 'isbn', input, normalized: s, valid: ok };
}
export const validators = { iban, lei, isin, gtin, isbn };
