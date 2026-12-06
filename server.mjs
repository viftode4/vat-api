import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { checkFormat } from './vat.mjs';
import { validators } from './ids.mjs';

const DAILY_LIMIT = 20;
const MAX_BATCH = 100;
const MAX_BODY_BYTES = 64 * 1024;
const DAY_MS = 86_400_000;
const staticFiles = new Map([
  ['/', ['index.html', 'text/html']],
  ['/openapi.json', ['openapi.json', 'application/json']],
  ['/llms.txt', ['llms.txt', 'text/plain']],
  ['/gtin-check-digit', ['gtin.html', 'text/html']],
  ['/ids.mjs', ['ids.mjs', 'text/javascript']],
  ['/iban-checksum', ['pages/iban-checksum.html', 'text/html']],
  ['/isbn-check-digit', ['pages/isbn-check-digit.html', 'text/html']],
  ['/lei-check-digits', ['pages/lei-check-digits.html', 'text/html']],
  ['/isin-check-digit', ['pages/isin-check-digit.html', 'text/html']],
  ['/sitemap.xml', ['pages/sitemap.xml', 'application/xml']],
  ['/26a59995f988ef7cc13f1d75098f72472bc50da7f1f1cf9f.txt', ['pages/26a59995f988ef7cc13f1d75098f72472bc50da7f1f1cf9f.txt', 'text/plain']],
  ['/robots.txt', ['pages/robots.txt', 'text/plain']],
].map(([path, [file, type]]) => [
  path, [readFileSync(new URL(file, import.meta.url)), type],
]));

class RequestError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

function send(response, status, body, type = 'application/json', headers = {}) {
  response.writeHead(status, {
    'Content-Type': type + '; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...headers,
  });
  response.end(type === 'application/json' && !Buffer.isBuffer(body) ? JSON.stringify(body) : body);
}

function isVatInput(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 64;
}

async function readBatch(request) {
  const type = request.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw new RequestError(415, 'EXPECTED_JSON');
  if (Number(request.headers['content-length']) > MAX_BODY_BYTES) {
    request.resume();
    throw new RequestError(413, 'BODY_TOO_LARGE');
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      request.resume();
      throw new RequestError(413, 'BODY_TOO_LARGE');
    }
    chunks.push(chunk);
  }

  let data;
  try {
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw new RequestError(400, 'INVALID_JSON');
  }
  const numbers = data?.vatNumbers;
  if (!Array.isArray(numbers) || numbers.length < 1 || numbers.length > MAX_BATCH || !numbers.every(isVatInput)) {
    throw new RequestError(400, 'EXPECTED_1_TO_100_VAT_STRINGS');
  }
  return numbers;
}

export function makeServer({ stateFile = ':memory:', proxyKey, now = Date.now } = {}) {
  const db = new DatabaseSync(stateFile);
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE IF NOT EXISTS usage (
      day INTEGER NOT NULL,
      client TEXT NOT NULL,
      calls INTEGER NOT NULL,
      PRIMARY KEY (day, client)
    )
  `);
  const prune = db.prepare('DELETE FROM usage WHERE day < ?');
  const use = db.prepare(`
    INSERT INTO usage (day, client, calls) VALUES (?, ?, 1)
    ON CONFLICT (day, client) DO UPDATE SET calls = calls + 1
    WHERE calls < ?
    RETURNING calls
  `);
  let lastPrunedDay;

  async function handle(request, response) {
    const url = new URL(request.url, 'http://localhost');
    const file = staticFiles.get(url.pathname);
    if (file && (request.method === 'GET' || request.method === 'HEAD')) {
      send(response, 200, ...file);
      return;
    }
    const route = { '/v1/validate': 'GET', '/v1/check': 'GET', '/v1/batch': 'POST' };
    const method = Object.hasOwn(route, url.pathname) && route[url.pathname];
    if (!method) throw new RequestError(404, 'NOT_FOUND');
    if (request.method !== method) {
      send(response, 405, { error: 'METHOD_NOT_ALLOWED' }, 'application/json', { Allow: method });
      return;
    }

    const ip = proxyKey ? request.headers['x-vat-client-ip'] : request.socket.remoteAddress;
    if ((proxyKey && request.headers['x-vat-proxy-key'] !== proxyKey) || typeof ip !== 'string' || !isIP(ip)) {
      throw new RequestError(403, 'CLIENT_IP_UNVERIFIED');
    }

    const time = now();
    const day = Math.floor(time / DAY_MS);
    const resetMs = (day + 1) * DAY_MS;
    const client = createHmac('sha256', proxyKey ?? '').update(`${day}:${ip}`).digest('hex');
    if (day !== lastPrunedDay) {
      prune.run(day);
      lastPrunedDay = day;
    }
    const row = use.get(day, client, DAILY_LIMIT);
    const quota = {
      'X-RateLimit-Limit': String(DAILY_LIMIT),
      'X-RateLimit-Remaining': String(row ? DAILY_LIMIT - row.calls : 0),
      'X-RateLimit-Reset': String(resetMs / 1000),
    };
    if (!row) {
      send(response, 429, { error: 'DAILY_LIMIT', resetsAt: new Date(resetMs).toISOString() }, 'application/json', {
        ...quota,
        'Retry-After': String(Math.ceil((resetMs - time) / 1000)),
        Connection: 'close',
      });
      return;
    }

    try {
      if (method === 'POST') {
        const numbers = await readBatch(request);
        send(response, 200, { results: numbers.map(checkFormat) }, 'application/json', quota);
      } else if (url.pathname === '/v1/check') {
        const types = url.searchParams.getAll('type'), vals = url.searchParams.getAll('value');
        if (types.length !== 1 || vals.length !== 1 || !isVatInput(vals[0])) throw new RequestError(400, 'EXPECTED_TYPE_AND_VALUE');
        if (!Object.hasOwn(validators, types[0])) throw new RequestError(400, 'UNKNOWN_TYPE_USE_iban_lei_isin_gtin_isbn');
        send(response, 200, validators[types[0]](vals[0]), 'application/json', quota);
      } else {
        const inputs = url.searchParams.getAll('vat');
        if (inputs.length !== 1 || !isVatInput(inputs[0])) throw new RequestError(400, 'EXPECTED_VAT_QUERY');
        send(response, 200, checkFormat(inputs[0]), 'application/json', quota);
      }
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      send(response, error.status, { error: error.message }, 'application/json', quota);
    }
  }

  const server = createServer({ headersTimeout: 10_000, requestTimeout: 15_000 }, (request, response) => {
    handle(request, response).catch(error => {
      if (!response.destroyed) {
        const status = error instanceof RequestError ? error.status : 500;
        const code = error instanceof RequestError ? error.message : 'INTERNAL_ERROR';
        send(response, status, { error: code });
      }
      if (!(error instanceof RequestError) && !request.destroyed) console.error(error.name);
    });
  });
  server.once('close', () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  const { STATE_DIRECTORY, VAT_PROXY_KEY_FILE, PORT = '18432' } = process.env;
  const proxyKey = VAT_PROXY_KEY_FILE && readFileSync(VAT_PROXY_KEY_FILE, 'utf8').trim();
  if (VAT_PROXY_KEY_FILE && !/^[a-f0-9]{64}$/.test(proxyKey)) throw new Error('Invalid proxy key');
  const stateFile = STATE_DIRECTORY ? STATE_DIRECTORY + '/usage.sqlite' : undefined;
  makeServer({ stateFile, proxyKey }).listen(Number(PORT), '127.0.0.1');
}
