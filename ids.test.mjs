import test from 'node:test'; import assert from 'node:assert/strict';
import { iban, lei, isin, gtin, isbn } from './ids.mjs';
test('known good', () => {
  assert.ok(iban('GB82 WEST 1234 5698 7654 32').valid);
  assert.ok(iban('DE89370400440532013000').valid);
  assert.ok(isin('US0378331005').valid);
  assert.ok(lei('5493001KJTIIGC8Y1R12').valid);
  assert.ok(gtin('4006381333931').valid);
  assert.ok(gtin('036000291452').valid);
  assert.ok(isbn('0-306-40615-2').valid);
  assert.ok(isbn('978-3-16-148410-0').valid);
});
test('known bad', () => {
  assert.ok(!iban('GB82 WEST 1234 5698 7654 33').valid);
  assert.ok(!isin('US0378331006').valid);
  assert.ok(!gtin('4006381333932').valid);
  assert.ok(!isbn('0306406153').valid);
  assert.ok(!lei('5493001KJTIIGC8Y1R13').valid);
});
