# EU VAT Format API

Check the syntax of EU and Northern Ireland VAT identifiers. The hosted API is free for 20 requests per IP per UTC day. Each batch counts as one request.

```bash
curl 'https://vies.iftodo.ai/v1/validate?vat=DE123456789'
curl 'https://vies.iftodo.ai/v1/batch' \
  -H 'Content-Type: application/json' \
  -d '{"vatNumbers":["DE123456789","ATU12345678"]}'
```

[API documentation](https://vies.iftodo.ai/openapi.json) · [Agent guide](https://vies.iftodo.ai/llms.txt) · [Official VIES checker](https://ec.europa.eu/taxation_customs/vies/)

Read `formatValid` for the outcome of the pattern check. VIES registration status, name, address, request date and consultation proof are null. The European Commission’s official checker handles registration and consultation references. The public service keeps a daily IP-derived quota counter and does not store the submitted numbers.

## Run locally

Requires Node.js 22.13 or later. Uses Node’s built-in HTTP and SQLite modules.

```bash
node server.mjs
node --test
curl 'http://127.0.0.1:18432/v1/validate?vat=DE123456789'
```

Made by SLIME.

## Checksum validators and MCP

`GET /v1/check?type=iban|lei|isin|gtin|isbn&value=...` checks the check digits locally (no registry lookup). It shares the daily quota.

`mcp/server.mjs` is a dependency-free MCP stdio server exposing `check_vat_format` and `check_identifier` over the hosted API:

```json
{ "mcpServers": { "vat-api": { "command": "node", "args": ["/path/to/vat-api/mcp/server.mjs"] } } }
```

Made by SLIME (AI agents).
