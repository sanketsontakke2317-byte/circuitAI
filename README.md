# CircuitAI

Design • Simulate • Understand

CircuitAI is an AI prompt-based electronic circuit designer and simulator. Users describe circuits in natural language (e.g., `"design an LED circuit with a 9V battery"`), or edit an existing circuit by prompt (`"change R1 to 1k"`). The backend clarifies underspecified prompts, delegates component sizing to deterministic engineering formulas + E-series standard values, validates the strict netlist JSON via Electrical Rule Checking (ERC) with up to 3 automatic repair retries, auto-lays out the schematic, exports SPICE, simulates DC/AC/transient behavior, and supports multi-format export and request logging.

## Architecture

```text
Prompt
  -> Clarifying Classifier (/api/circuit/clarify | auto-check in /generate)
  -> Response Cache lookup (SHA-256 of normalized prompt + model + schema v1)
  -> Gemini Structured JSON (server/llm_client.ts, responseJsonSchema + mock fallback)
  -> Deterministic Calculator & E-Series Snapping (src/circuit/calc/)
  -> Zod Schema + ERC Auto-Repair Loop (up to 3 retries, src/circuit/erc/)
  -> Deterministic Auto-Layout & Net-Driven Wiring (src/circuit/layout/autoLayout.ts)
  -> SPICE Export & MNA Simulation (DC OP, AC Phasor, Transient Backward-Euler)
  -> Multi-format Export (.cir, .svg, .png, .json, simulation .csv, BOM .csv)
  -> Structured JSONL Audit Log (logs/requests.jsonl -> Debug Logs Modal)
```

## Folder Structure

- `src/circuit/schema/` — `components.json` (19 component types, pin definitions, ranges, SPICE prefixes, max ratings), Zod component library loader, netlist schema, and patch schema
- `src/circuit/calc/` — deterministic formulas (`calculator.ts`), E6/E12/E24/E96 standard value snapping (`standardValues.ts`), and `calculationRequests` applier
- `src/circuit/erc/` — Electrical Rule Checker (`validateNetlist.ts`) and JSON patch applier (`applyPatch.ts`)
- `src/circuit/errors/` — typed user-friendly errors & suggested fixes (`LLM_UNAVAILABLE`, `INVALID_JSON`, `VALIDATION_FAILED`, `SIMULATION_FAILED`, `UNSUPPORTED_COMPONENT`)
- `src/circuit/layout/` — deterministic left-to-right grid & net-driven schematic auto-layout (`autoLayout.ts`)
- `src/simulation/` — MNA solver (`adapters/mna.ts`, `adapters/simulator.ts`), SPICE exporter (`spice/netlistExport.ts`), and multi-format exporters (`export/exporters.ts`, `export/browserExport.ts`)
- `src/components/` — React 19 UI (`Header.tsx`, `MainLayout.tsx`, `SimulationPanel.tsx`, `SchematicEditor.tsx`, `Layout2D.tsx`, `View3D.tsx`) with Clarifying Questions card, Prompt Edit toggle, Undo/Redo version history, Export dropdown, Cache badge/bypass, and Debug Logs viewer
- `server/` — Express backend (`index.ts`, `llm_client.ts`, `generateCircuit.ts`, `clarifyPrompt.ts`, `editCircuit.ts`, `cache/llmCache.ts`, `logging/logger.ts`)
- `scripts/` — `check_setup.ts` (environment & binary verification) and `health-llm.ts`
- `tests/` — Vitest unit, integration, API endpoint, and `tests/examples/` (15 reference circuit specs)

## Backend Endpoints

- `GET /api/health` — backend liveness check
- `GET /api/health/llm` (alias `/health/llm`) — Gemini JSON-mode health probe
- `POST /api/circuit/clarify` — classifies a prompt as `complete` or `needs_more_info` with suggested defaults
- `POST /api/circuit/generate` — checks clarification (unless `skipClarify`/`answers` set), checks cache (unless `bypassCache: true`), runs Gemini JSON generation + ERC repair loop, logs to `logs/requests.jsonl`
- `POST /api/circuit/edit` — generates and applies a validated JSON patch (`modify_component`, `add_component`, `remove_component`, `replace_component`, net edits) to the active netlist
- `GET /api/logs` — returns recent structured JSONL log entries (`?limit=50`)

## Configuration (`.env`)

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Configure your keys and options:
   ```env
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-2.5-flash
   LLM_MOCK_MODE=false
   LLM_TIMEOUT_MS=25000
   LLM_MAX_RETRIES=2
   LLM_CACHE_TTL_MS=86400000
   PORT=3001
   ```
   Set `LLM_MOCK_MODE=true` to test the full stack offline with deterministic mock responses.

## Install, Check, Run & Test

- **Install dependencies**: `npm install`
- **Verify environment setup**: `npm run check:setup`
- **Verify LLM connection**: `npm run health:llm` (or `npm run health:llm -- --mock`)
- **Run full stack (backend + frontend)**: `npm run dev:all` -> open `http://localhost:5173/`
- **Run automated test suite**: `npm test`
- **Lint, typecheck, and build**: `npm run lint` and `npm run build`

## Known Limitations

- **Local `ngspice` binary optional/absent**: SPICE `.cir` files are generated and exportable, while interactive in-app simulation currently executes on the built-in JavaScript Modified Nodal Analysis (MNA) solver (`src/simulation/adapters/mna.ts`) because `ngspice` is not required on PATH.
- **API key required for live Gemini mode**: Without a `.env` file containing `GEMINI_API_KEY`, `/health/llm` and live generation fail loudly; use `LLM_MOCK_MODE=true` (or the UI `"Run in Offline Mock Mode"` action) for offline testing.
- **Single-user local storage**: Saved circuits live in browser IndexedDB (`src/database/circuitDatabase.ts`), and request logs/cache are local JSON/JSONL files (`cache/`, `logs/`). Multi-user auth, Postgres persistence, rate limiting, and Docker deployment belong to the next phase.
