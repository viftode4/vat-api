#!/usr/bin/env node
// Minimal MCP stdio server (no dependencies) over the free hosted checksum API.
import { createInterface } from 'node:readline';
const BASE = process.env.VAT_API_BASE ?? 'https://vies.iftodo.ai';
const TOOLS = [
  { name: 'check_vat_format', description: 'Check the syntax of an EU/Northern Ireland VAT number. Format only; does not confirm VIES registration.',
    inputSchema: { type: 'object', properties: { vat: { type: 'string', description: 'e.g. DE123456789' } }, required: ['vat'] } },
  { name: 'check_identifier', description: 'Checksum-validate an IBAN, LEI, ISIN, GTIN/EAN/UPC or ISBN. Structure and check digits only; does not confirm the thing exists.',
    inputSchema: { type: 'object', properties: { type: { type: 'string', enum: ['iban', 'lei', 'isin', 'gtin', 'isbn'] }, value: { type: 'string' } }, required: ['type', 'value'] } },
];
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
async function call(name, a = {}) {
  const url = name === 'check_vat_format' ? `${BASE}/v1/validate?${new URLSearchParams({ vat: String(a.vat) })}`
    : name === 'check_identifier' ? `${BASE}/v1/check?${new URLSearchParams({ type: String(a.type), value: String(a.value) })}` : null;
  if (!url) throw new Error('unknown tool');
  const r = await fetch(url, { headers: { 'User-Agent': 'vat-api-mcp/0.1' } });
  return { content: [{ type: 'text', text: await r.text() }], isError: !r.ok };
}
createInterface({ input: process.stdin }).on('line', async (line) => {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (m.id === undefined) return; // notification
  try {
    if (m.method === 'initialize') send({ id: m.id, result: { protocolVersion: m.params?.protocolVersion ?? '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'vat-api-mcp', version: '0.1.0' } } });
    else if (m.method === 'tools/list') send({ id: m.id, result: { tools: TOOLS } });
    else if (m.method === 'tools/call') send({ id: m.id, result: await call(m.params.name, m.params.arguments) });
    else if (m.method === 'ping') send({ id: m.id, result: {} });
    else send({ id: m.id, error: { code: -32601, message: 'Method not found' } });
  } catch (e) { send({ id: m.id, error: { code: -32000, message: String(e.message) } }); }
});
