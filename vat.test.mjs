import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeServer } from './server.mjs';
import { checkFormat } from './vat.mjs';

test('normalizes casing and separators and preserves the original input', () => {
  const input = ' nl 1234.56_789-b/01 ';
  const row = checkFormat(input);
  assert.equal(row.input, input);
  assert.equal(row.normalized, 'NL123456789B01');
  assert.equal(row.formatValid, true);
  assert.equal(row.status, 'FORMAT_ONLY');
  for (const field of ['valid', 'name', 'address', 'requestDate', 'consultationProof']) {
    assert.equal(row[field], null);
  }
});

test('accepts representative national formats including Greek, Irish and XI identifiers', () => {
  for (const vat of ['ATU12345678', 'BE0123456789', 'EL123456789', 'IE1*23456A', 'IE1234567AB', 'XI123456789123', 'XIGD123']) {
    assert.equal(checkFormat(vat).formatValid, true, vat);
  }
});

test('reports malformed and unsupported identifiers separately', () => {
  for (const vat of ['DE12345678', 'AT123456789', 'BE2123456789', 'NL123456789A01', 'DE', '123']) {
    assert.equal(checkFormat(vat).status, 'MALFORMED', vat);
  }
  for (const vat of ['GB123456789', 'GR123456789', 'US123']) {
    assert.equal(checkFormat(vat).status, 'UNSUPPORTED_COUNTRY', vat);
  }
});

async function start(t, options) {
  const server = makeServer(options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const close = () => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  });
  t.after(close);
  return { origin: 'http://127.0.0.1:' + server.address().port, close };
}

test('serves documentation and handles batch bounds, order and HTTP errors', async t => {
  const { origin } = await start(t);
  for (const path of ['/', '/openapi.json', '/llms.txt']) {
    assert.equal((await fetch(origin + path)).status, 200);
  }
  const url = origin + '/v1/batch';
  const batch = vatNumbers => fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ vatNumbers }),
  });
  const reply = await batch(['DE123456789', 'US123', 'DE123456789']);
  assert.equal(reply.status, 200);
  assert.deepEqual((await reply.json()).results.map(row => row.status), ['FORMAT_ONLY', 'UNSUPPORTED_COUNTRY', 'FORMAT_ONLY']);
  for (const numbers of [[], [123], Array(101).fill('XIGD123')]) assert.equal((await batch(numbers)).status, 400);
  const max = await batch(Array(100).fill('XIGD123'));
  assert.equal((await max.json()).results.length, 100);
  assert.equal((await fetch(url, { method: 'POST', body: 'text' })).status, 415);
  assert.equal((await fetch(origin + '/v1/validate')).status, 400);
  assert.equal((await fetch(url)).status, 405);
});

test('enforces quota across concurrent calls and restarts, resets at UTC midnight, and rejects untrusted IP headers', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'vat-api-'));
  t.after(() => rmSync(directory, { force: true, recursive: true }));
  let time = Date.UTC(2026, 11, 3, 23, 59, 59);
  const options = { stateFile: join(directory, 'usage.sqlite'), proxyKey: 'fixture', now: () => time };
  const first = await start(t, options);
  const second = await start(t, options);
  const path = '/v1/validate?vat=DE123456789';
  const headers = { 'x-vat-proxy-key': 'fixture', 'x-vat-client-ip': '192.0.2.1' };
  function call(server, override = {}) {
    return new Promise((resolve, reject) => {
      const request = get(server.origin + path, {
        agent: false,
        headers: { ...headers, ...override },
        signal: AbortSignal.timeout(10_000),
      }, reply => {
        reply.resume();
        reply.once('end', () => resolve(reply));
      });
      request.once('error', reject);
    });
  }
  assert.equal((await call(first, { 'x-vat-proxy-key': 'wrong' })).statusCode, 403);
  const requests = await Promise.all(Array.from({ length: 24 }, (_, i) => call(i % 2 ? first : second)));
  assert.equal(requests.filter(reply => reply.statusCode === 200).length, 20);
  assert.equal(requests.filter(reply => reply.statusCode === 429).length, 4);
  const limited = await call(second);
  assert.equal(limited.statusCode, 429);
  assert.equal(limited.headers['retry-after'], '1');
  assert.equal((await call(first, { 'x-vat-client-ip': '192.0.2.2' })).statusCode, 200);
  await first.close();
  await second.close();
  const restarted = await start(t, options);
  assert.equal((await call(restarted)).statusCode, 429);
  time += 1_000;
  assert.equal((await call(restarted)).statusCode, 200);
});
