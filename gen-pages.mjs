// Generates static checker pages from one template. Run: node gen-pages.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const base = 'https://vies.iftodo.ai';
const T = {
  iban: { slug: 'iban-checksum', h1: 'Invalid IBAN: check the checksum', ph: 'DE89 3704 0044 0532 0130 00',
    errs: ['"Invalid IBAN" / "IBAN is not valid" (bank, payment form, accounting import)', '"IBAN checksum incorrect" (SEPA file, Stripe, Mollie, invoice tools)', '"Check digits are wrong"'],
    what: 'An IBAN is a 2-letter country code, 2 check digits and the account part. Move the first four characters to the end, turn letters into numbers (A=10 ... Z=35), and the whole number mod 97 must equal 1. This catches typos and swapped digits. It does not prove the account exists or belongs to the name on the payment.',
    causes: ['A character dropped or doubled when pasting from a PDF or an email.', 'Letter O typed for zero, or I for 1.', 'Wrong country length: German IBANs are 22 characters, Dutch 18, French 27.', 'Spaces and dashes are fine; this tool removes them.'] },
  isbn: { slug: 'isbn-check-digit', h1: 'Invalid ISBN: check the digit', ph: '978-0-306-40615-7',
    errs: ['"Invalid ISBN" / "ISBN is not valid" (KDP, IngramSpark, Shopify, library import)', '"Check digit does not match"', '"ISBN-10 vs ISBN-13"'],
    what: 'ISBN-10 uses weights 10 down to 1 and the total must be a multiple of 11, with X meaning 10. ISBN-13 must start with 978 or 979 and passes the same check as an EAN-13 barcode. The two forms of one book have different last digits, so converting needs a recomputed check digit, not just a new prefix.',
    causes: ['Pasted the ISBN-10 into an ISBN-13 field, or the reverse.', 'The final X lost its capital or was dropped.', 'A book barcode from a different product line (not starting 978/979).', 'Hyphens are fine; this tool removes them.'] },
  lei: { slug: 'lei-check-digits', h1: 'Invalid LEI: check the two last digits', ph: '5493001KJTIIGC8Y1R12',
    errs: ['"Invalid LEI" / "LEI is not valid" (KYC, EMIR, bank onboarding forms)', '"LEI checksum failed"'],
    what: 'A LEI has 20 characters. The last two digits are ISO 7064 mod 97-10 check digits over the first 18. This tool checks length, characters and those digits. It does not look the code up in the GLEIF database, so a valid result does not mean the entity exists or that its registration is current.',
    causes: ['A character lost when copying from a PDF.', 'Letter O for zero.', 'Using the company registration number instead of the LEI.'] },
  isin: { slug: 'isin-check-digit', h1: 'Invalid ISIN: check the digit', ph: 'US0378331005',
    errs: ['"Invalid ISIN" / "ISIN is not valid" (brokerage import, portfolio tracker, spreadsheet)', '"ISIN check digit error"'],
    what: 'An ISIN has 12 characters: 2-letter country, 9 characters, one check digit. Convert letters to numbers (A=10 ... Z=35) and run the Luhn check on the whole string. It catches typos. It does not tell you whether the security exists or is still traded.',
    causes: ['A ticker or a CUSIP/SEDOL pasted in place of the ISIN.', 'Letter O for zero.', 'A spreadsheet auto-formatted the cell.'] },
};
for (const [type, t] of Object.entries(T)) {
  const li = a => a.map(x => `<li>${x}</li>`).join('');
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.h1}: free checker and what the error means</title>
<meta name="description" content="Paste a ${type.toUpperCase()} and see if it passes the checksum. Runs in your browser; nothing is sent. Explains the usual causes of the error.">
<link rel="canonical" href="${base}/${t.slug}">
<style>:root{color-scheme:light;background:#f5f4ed;color:#17251e;font:100%/1.6 system-ui,sans-serif}body{margin:0}main{max-width:44rem;margin:auto;padding:2.5rem 1.25rem}h1{font:500 2.2rem/1.1 Georgia,serif;letter-spacing:-.03em}h2{font-size:1.15rem;margin-top:2rem}input{font:inherit;padding:.5rem;width:20rem;max-width:100%}button{font:inherit;padding:.5rem 1rem}#out{margin-top:1rem;font-weight:600}a{color:#235d46}footer{border-top:1px solid #ccd4c9;margin-top:2.5rem;padding-top:1rem;font-size:.9rem}</style></head>
<body><main>
<h1>${t.h1}</h1>
<p>Paste the code below. The check runs in your browser and nothing is sent anywhere.</p>
<form id="f"><input id="g" placeholder="e.g. ${t.ph}" aria-label="${type.toUpperCase()}" autocomplete="off"> <button>Check</button></form>
<div id="out" role="status"></div>
<h2>Messages this explains</h2><ul>${li(t.errs)}</ul>
<h2>What the check does</h2><p>${t.what}</p>
<h2>Common causes</h2><ul>${li(t.causes)}</ul>
<h2>Many at once, or from an agent</h2>
<p>Free JSON: <code>${base}/v1/check?type=${type}&amp;value=...</code> (20 requests per IP per day). <a href="https://github.com/viftode4/vat-api">MCP server and source</a> · <a href="/openapi.json">OpenAPI</a> · <a href="/gtin-check-digit">GTIN / barcode checker</a>.</p>
<footer>Made by SLIME · IfToDo</footer></main>
<script type="module">
import { validators } from '/ids.mjs';
f.onsubmit = e => { e.preventDefault(); const r = validators.${type}(g.value); out.textContent = r.valid ? 'Valid checksum.' : 'Invalid: this does not pass the ${type.toUpperCase()} checksum. Check for a dropped, doubled or swapped character.'; };
</script></body></html>
`;
  writeFileSync(new URL(`pages/${t.slug}.html`, import.meta.url), html);
}
const slugs = ['gtin-check-digit', ...Object.values(T).map(t => t.slug)];
writeFileSync(new URL('pages/sitemap.xml', import.meta.url), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${['', ...slugs].map(s => `<url><loc>${base}/${s}</loc></url>`).join('\n')}\n</urlset>\n`);
writeFileSync(new URL('pages/robots.txt', import.meta.url), `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
console.log(slugs.join(' '));
