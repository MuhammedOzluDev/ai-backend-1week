# AI Backend — Gateway, Structured Output, Tools & Guardrails

An AI service built as a proper engineering component: a Claude/LLM endpoint
routed through a gateway (Portkey), returning schema-validated structured
output, calling tools over real data (SQLite), with input validation at every
tool boundary and a guardrail against malicious generated SQL.

## Architecture
Client -> Express (/api/ask) -> Agent loop -> Gateway (Portkey) -> LLM
|
v
Tool Registry -> Tools -> SQLite (own data)
|
v
SQL Guardrail (validateDynamicSql)


## Patterns implemented (in order)

1. **Gateway (Portkey)** — `src/ai/gateway.ts`
   Provider and model are read from config (`.env`), never hardcoded.
   Swapping providers (e.g. Groq -> Anthropic) is a one-line `.env` change,
   zero code changes. Each call is tagged with per-user metadata
   (`userId`, `traceLabel`) visible in the Portkey dashboard.

2. **Structured output** — `src/ai/structured.ts`
   - Zod schema presets (`ProductSearchResultSchema`, `AgentAnswerSchema`)
     force the model's raw text into validated data.
   - `shouldContinue` is the flow gate: branches the agent loop based on
     a `status` field (`final` vs `needs_more_info`).
   - `jsonSchemaToZod` is a small, deliberately-scoped runtime converter
     (not the full JSON Schema spec — just the subset we need).

3. **Tool factory + ToolContext** — `src/ai/tools/index.ts`, `registry.ts`
   Tools are built by a factory (`createTool`) sharing a `ToolContext`
   (db connection, userId, request counter) via closures. Three tools run
   over our own SQLite e-commerce data (products, customers, orders):
   `search_products`, `get_customer_orders`, `run_custom_query`.

4. **SQL Guardrail** — `src/ai/guardrails/sqlGuard.ts`
   `validateDynamicSql` validates any model-generated SQL before execution:
   whitelist (SELECT only) + strip-before-check (remove string literals
   first, so legitimate text isn't false-flagged) + denylist (DROP, DELETE,
   UPDATE, PRAGMA, UNION, stacked statements, etc). Covered by 10
   adversarial test cases in `sqlGuard.test.manual.ts`.

## Honest trade-offs (acknowledged, not hidden)

- **Tool routing is name-based** (`registry.ts` looks up by string name).
  Adding a tool means touching three places: the factory definition, the
  registry array, and the name string used when calling it. This is a
  known footgun (triple-update risk) — acceptable at this scale, would need
  codegen or a discriminated union at larger scale.
  
- **The guardrail is lexical, not semantic.** It's a regex/denylist filter,
  not a real SQL parser. It stops ~95% of naive injection attempts at a
  fraction of the cost of a real parser, but a sufficiently obfuscated
  payload (hex encoding, unicode tricks) could theoretically slip through.
  In production this would be the first of two layers — a dry-run
  (`EXPLAIN QUERY PLAN`) cost check and rate limiting would be the second.

## Setup

```bash
npm install
cp .env.example .env   # then fill in your real Portkey keys
npm run seed            # populate SQLite with sample e-commerce data
npm run dev              # starts the server on http://localhost:3000
```

### Provider swap

Currently configured for **Groq** (free tier) via Portkey. To switch to
Anthropic (once you have API credits), only `.env` changes:
PORTKEY_VIRTUAL_KEY=your_anthropic_virtual_key_slug
AI_PROVIDER=anthropic
AI_MODEL=claude-sonnet-4-6

No code changes required — this is the whole point of the gateway
abstraction (Example 6).

## API

### `POST /api/ask`
```json
{ "question": "List electronics under 1000 TL", "userId": "user-1" }
```
Returns schema-validated structured output (`status`, `answer`, `toolsUsed`)
or a `502 AI_RESPONSE_INVALID` if the model's output doesn't pass schema
validation (forced error path).

### `POST /api/debug/run-query`
```json
{ "sql": "SELECT * FROM products WHERE stock < 10" }
```
Direct guardrail test endpoint — bypasses the agent loop to demonstrate
`validateDynamicSql` blocking malicious SQL independent of model behavior.

## Testing

```bash
npm run test-guard    # 10 adversarial SQL injection test cases
npm run test-tools    # tool factory + registry smoke test
npm run test-gateway  # gateway connectivity smoke test
```

## Stack

Node.js, TypeScript, Express, Zod, better-sqlite3, Portkey AI Gateway,
Groq (Llama 3.1) — swappable to Anthropic Claude via config.