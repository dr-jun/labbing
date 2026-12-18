# Labbing (Open Core)

**A connected virtual lab, 16-domain lab knowledge graph, server-side RBAC, deterministic lab Bots, and isolated reproducible analysis gateway.**

[![Live Website](https://img.shields.io/badge/Website-labbing.app%2Fen-2563eb)](https://labbing.app/en)
[![Interactive Demo](https://img.shields.io/badge/Hosted_Demo-demo.labbing.app%2Fen-10b981)](https://demo.labbing.app/en)
[![User & Ops Guide](https://img.shields.io/badge/Docs-User_%26_Ops_Guide-6366f1)](https://labbing.app/en/guide/)
[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-blue)](./LICENSE)

Labbing unifies a research lab's **people, rooms, instruments, reagents, protocols, experiments, datasets, and manuscripts** into a single structured knowledge graph, rendered as an interactive **3D Virtual Lab** and operated through role- and entity-specific Bots.

This repository publishes **Labbing Open Core** under **GNU AGPL-3.0-only**: the complete runnable web application, 16-domain ontology engine, server-side 7×16 RBAC, deterministic query/lineage/check engine, PII redaction layer, human-approval workflow, and isolated Python reproducible analysis sandbox.

![Labbing 3D Virtual Lab](docs/screenshots/desk-lab.png)

---

## Try the Full Hosted Demo (No Signup Required)

- **Overview & Architecture**: [https://labbing.app/en](https://labbing.app/en)
- **Live Interactive Demo (with full hosted AI extensions)**: [https://demo.labbing.app/en](https://demo.labbing.app/en)
- **User & Operations Guide**: [https://labbing.app/en/guide/](https://labbing.app/en/guide/)

> All labs, people, records, and numbers in the built-in example workspace are **synthetic examples** created for research data security.

---

## Open Core Architecture & Scope

Labbing follows an **Open Core** model so research labs can inspect, self-host, audit, and extend the entire lab knowledge graph, access controls, and reproducibility pipeline under `AGPL-3.0-only`, while proprietary multi-agent AI orchestration and vision pipelines remain commercial/hosted extensions behind documented adapter hooks.

| Layer | Status | What Is Included |
|---|---|---|
| **Web Application & 3D Virtual Lab** (`src/`, `intro/`, `public/`) | **Open Core (`AGPL-3.0-only`)** | Interactive 3D/2D virtual lab map, room/equipment layout editor, 16-domain knowledge graph explorer, lab notebooks, approvals queue, 7×16 RBAC matrix, Bot messenger, English default + Korean toggle |
| **Ontology & Graph Core** (`shared/`) | **Open Core (`AGPL-3.0-only`)** | 16-domain biomedical lab schema, typed relationships, certification status, deterministic floorplan layout solver, 10-step onboarding state |
| **Governance & Deterministic Server** (`server/`) | **Open Core (`AGPL-3.0-only`)** | Zero-dependency Node.js 22 HTTP server, compressed SQLite store, server-side 7×16 RBAC filtering (`scope.mjs`), explicit action policy gate (`policy.mjs`), 6-pattern PII masker (`privacy.mjs`), deterministic lineage/impact/check/stock/booking engine, audit trail & one-click undo |
| **Isolated Analysis Gateway** (`tools/analysis-gateway/`) | **Open Core (`AGPL-3.0-only`)** | Sandboxed Python 3.11 analysis server (no outbound network, egress filter, SHA-256 reproducibility hashes, 15 unit tests) |
| **Pluggable AI Adapter Hooks** (`server/models.mjs`, `talk.mjs`, `extract.mjs`, `compare.mjs`, `ocr.mjs`, `floorplan.mjs`) | **Open Core interfaces** | Clean adapter interfaces (`adapter`, `talkAdapter`, `extractAdapter`, `compareAdapter`, `ocrAdapter`, `floorplanAdapter`, `judgeNoteAdapter`) so self-hosters can plug in local or custom models |
| **Hosted / Commercial AI Extensions** | **Proprietary (Hosted at `demo.labbing.app/en`)** | Multi-turn conversational Bot orchestration & tool-calling prompts, LLM-assisted structured extraction & grounding scorer, automated Europe PMC paper-vs-protocol comparison, vision notebook OCR, and vision floorplan recognition |

---

## Core Safety & Governance Principles

1. **Deterministic math & grounded records**: Totals, ratios, expiry windows, calibration status, and lineage chains are computed deterministically on the server from cited records.
2. **Server-side role-based access control (7 roles × 16 domains)**: Visibility is enforced on the server before any response reaches the browser or an external AI adapter.
3. **Human-in-the-loop approvals & one-click undo**: State mutations require explicit human confirmation via cards, are recorded in History, and support reversible undo.
4. **Isolated reproducible analysis (`tools/analysis-gateway`)**: Raw CSV datasets remain inside a restricted Python sandbox; only vetted aggregates and a SHA-256 verification hash return to the main app.
5. **PII redaction at the adapter boundary (`server/privacy.mjs`)**: Six categories of personal identifiers are automatically masked before any external AI adapter call and restored locally on return.

---

## Screenshots

| Natural-Language Check & Map | Lab Notebooks with Completeness Review |
|---|---|
| ![Check Bot Chat](docs/screenshots/desk-chat.png) | ![Lab Notebook](docs/screenshots/desk-notebook.png) |

| Human Approval Queue | 16-Domain Lab Knowledge Graph |
|---|---|
| ![Approvals](docs/screenshots/desk-approvals.png) | ![Lab Graph](docs/screenshots/who-lead.png) |

| Role-Based Permissions Matrix (7 × 16) | Bot Team & Messenger |
|---|---|
| ![Permissions](docs/screenshots/desk-access.png) | ![Bots](docs/screenshots/desk-bots.png) |

---

## Quickstart

Requires **Node.js 22.16+** (uses built-in `node:sqlite` and `node:test`).

```bash
git clone https://github.com/dr-jun/labbing.git
cd labbing
npm install
npm run build
npm test
npm start
```

Open **http://127.0.0.1:4311** in your browser.
- Works **out of the box with zero API keys** in deterministic rule mode.
- English is enabled by default; click **한** in the top bar (or open `/?lang=ko`) to switch to Korean anytime.

### Run the Isolated Analysis Gateway (Optional)

```bash
cd tools/analysis-gateway
python3 make_demo_data.py
python3 -m unittest test_gateway.py
ANALYSIS_GATEWAY_TOKEN=dev-secret PORT=8787 python3 http_server.py
```

Copy `.env.example` to `.env` and set `ANALYSIS_GATEWAY_URL=http://127.0.0.1:8787` and `ANALYSIS_GATEWAY_TOKEN=dev-secret` to enable live sandboxed reproducibility checks.

### Docker

```bash
npm run build
docker build -t labbing .
docker run -p 8080:8080 -e PORT=8080 -e LABBING_PUBLIC=1 labbing
```

---

## License & Commercial Use

- **Open Core License**: [GNU AGPL-3.0-only](./LICENSE). Anyone modifying and running Labbing Open Core as a network service must share modifications under AGPL-3.0.
- **Commercial Licensing & Hosted/On-Premise AI Extensions**: Contact `hello@labbing.app` for commercial licensing or institutional deployment of the full AI extensions.
- **Third-Party Attributions & Synthetic Data Disclosure**: See [NOTICE.md](./NOTICE.md).
