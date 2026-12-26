<div align="center">

# Labbing · Open Core

**Connected 3D Virtual Lab, 16-Domain Biomedical Knowledge Graph, Multi-Phase Experiment Timeline, Server-Side RBAC, Deterministic Lab Bots, and Isolated Reproducible Analysis Gateway.**

[![Website](https://img.shields.io/badge/Website-labbing.app%2Fen-2563eb?style=for-the-badge)](https://labbing.app/en)
[![Live Demo](https://img.shields.io/badge/Hosted_Demo-demo.labbing.app%2Fen-10b981?style=for-the-badge)](https://demo.labbing.app/en)
[![Version](https://img.shields.io/badge/Release-v0.24.0_Open_Core-0f172a?style=for-the-badge)](#-whats-new-in-v0240)
[![Stack](https://img.shields.io/badge/Node_22_%C2%B7_React_19_%C2%B7_Python_3.11-6366f1?style=for-the-badge)](#-architecture--open-core-scope)
[![License: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-dc2626?style=for-the-badge)](./LICENSE)

<br />

**English** · [한국어](README.ko.md)

[Live Demo](#-try-the-hosted-demo) · [Screenshots](#-interface-showcase) · [Architecture](#-architecture--open-core-scope) · [Safety & Governance](#-safety--governance-guarantees) · [Quick Start](#-quick-start) · [License & Commercial Rights](#-license--commercial-rights)

<br />

<img src="docs/screenshots/desk-lab.png" alt="Labbing 3D Virtual Lab Workspace" width="100%" />

</div>

---

<table>
  <tr>
    <td width="25%" valign="top">
      <strong>🧬 16-Domain Lab Ontology</strong><br/><br/>
      Unifies people, rooms, instruments, reagents, protocols, runs, datasets, cohorts, approvals, and manuscripts into one typed, auditable lab knowledge graph rendered in an interactive <strong>3D/2D Virtual Lab</strong>.
    </td>
    <td width="25%" valign="top">
      <strong>🗓 Multi-Phase Timelines</strong><br/><br/>
      Track multi-month project phases, owners, and deadline check-ins (<code>shared/phases.mjs</code>, <code>server/phases.mjs</code>) with deterministic status updates, schedule views, and reversible audit history.
    </td>
    <td width="25%" valign="top">
      <strong>🛡 Server-Side 7×16 RBAC</strong><br/><br/>
      Visibility is enforced on the server before data reaches any browser or external AI adapter, paired with <strong>6-category PII redaction</strong>, explicit action gates, human approval cards, and one-click undo.
    </td>
    <td width="25%" valign="top">
      <strong>🔬 Isolated Python Gateway</strong><br/><br/>
      Raw research CSVs stay inside a network-isolated <strong>Python 3.11</strong> analysis sandbox (<code>tools/analysis-gateway</code>); only vetted aggregates and <strong>SHA-256</strong> reproducibility hashes return to the app.
    </td>
  </tr>
</table>

---

## 🌐 Try the Hosted Demo

- **Product Overview & Architecture**: [https://labbing.app/en](https://labbing.app/en)
- **Interactive Hosted Demo (no signup required)**: [https://demo.labbing.app/en](https://demo.labbing.app/en)
- **User & Operations Guide**: [https://labbing.app/en/guide/](https://labbing.app/en/guide/)

> **Synthetic Example Data Notice:** All labs, people, reagents, instruments, experimental records, and numbers in the built-in example workspace are **100% synthetic examples** created for research data security.

---

## ✨ What's New in `v0.24.0`

- **English Default Experience**: Boots in English by default across browser and server paths, with seamless instant switching to Korean (`?lang=en` / `?lang=ko`).
- **Multi-Month Project Phases & Check-Ins (`shared/phases.mjs`, `server/phases.mjs`, `src/Schedule.tsx`)**: Define project milestones, assign owners, review approaching or overdue deadlines, extend timelines, and mark phases complete through both the schedule view and deterministic Bot commands.
- **Improved Onboarding, Access & Usability Workflows**: Streamlined workspace setup (`Setup.tsx`), role picker (`Choose.tsx`), 7×16 access matrix (`Access.tsx`), and anonymous usability/UMUX-Lite feedback instrumentation (`Usability.tsx`).
- **Protected Open Core Boundary under `AGPL-3.0-only`**: Clean pluggable adapter hooks for self-hosted/local LLMs while keeping commercial hosted AI orchestration prompts separate.

---

## 🖥 Interface Showcase

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/desk-chat.png"><img src="docs/screenshots/desk-chat.png" alt="Natural-Language Check and Virtual Lab Map" width="100%" /></a>
      <br/>
      <strong>Deterministic Lab Bots &amp; Grounded Citations</strong><br/>
      Ask about reagent expiry, instrument calibration, figure provenance, or project phases and trace every figure directly back to source records.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/desk-notebook.png"><img src="docs/screenshots/desk-notebook.png" alt="Lab Notebooks with Completeness Review" width="100%" /></a>
      <br/>
      <strong>Structured Lab Notebooks &amp; Review Lock</strong><br/>
      Draft, submit, and lock experimental notebooks with reviewer sign-off and automatic figure/protocol linking.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/desk-approvals.png"><img src="docs/screenshots/desk-approvals.png" alt="Human Approval Queue" width="100%" /></a>
      <br/>
      <strong>Human-in-the-Loop Approval Cards &amp; Undo</strong><br/>
      Every inventory mutation, reorder request, animal order, or calibration flag passes through explicit human confirmation and reversible audit history.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/who-lead.png"><img src="docs/screenshots/who-lead.png" alt="16-Domain Biomedical Lab Knowledge Graph" width="100%" /></a>
      <br/>
      <strong>16-Domain Biomedical Knowledge Graph</strong><br/>
      Inspect typed links across personnel, rooms, biosafety training, instruments, reagents, protocols, datasets, and manuscripts.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/desk-access.png"><img src="docs/screenshots/desk-access.png" alt="Role-Based Permissions Matrix 7 by 16" width="100%" /></a>
      <br/>
      <strong>Server-Side Role Matrix (7 Roles × 16 Domains)</strong><br/>
      Fine-grained read/write visibility per role with per-member overrides enforced server-side before serialization.
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/desk-bots.png"><img src="docs/screenshots/desk-bots.png" alt="Bot Team and Messenger" width="100%" /></a>
      <br/>
      <strong>Role &amp; Entity Bot Fleet</strong><br/>
      Dedicated role Bots, per-equipment/reagent Bots, and personal aide Bots for relay tasks and read-only guardrails.
    </td>
  </tr>
</table>

---

## 🏗 Architecture & Open Core Scope

**Labbing Open Core** (formerly FlyLabs) publishes the complete core lab operating platform under **GNU AGPL-3.0-only** so academic and biotech research groups can inspect, audit, self-host, and extend the core system freely, while proprietary hosted multi-agent orchestration and vision pipelines remain commercial extensions behind clean adapter interfaces.

| Layer | License / Scope | Included Modules |
| --- | --- | --- |
| **Web App & 3D Virtual Lab** (`src/`, `intro/`, `public/`) | **Open Core (`AGPL-3.0-only`)** | React 19 + TypeScript + Vite 8 UI, 3D/2D virtual lab map, room & equipment layout editor, multi-phase schedule (`Schedule.tsx`), 16-domain graph explorer, notebooks, approval queue, 7×16 RBAC matrix, Bot messenger, English default + Korean toggle |
| **Ontology & Phase Core** (`shared/`) | **Open Core (`AGPL-3.0-only`)** | 16-domain biomedical schema (`schema.mjs`), typed graph engine (`graph.mjs`), multi-phase timeline engine (`phases.mjs`), deterministic floorplan layout solver, 10-step onboarding state |
| **Governance & Deterministic Server** (`server/`) | **Open Core (`AGPL-3.0-only`)** | Zero-dependency Node.js 22 HTTP server, compressed SQLite store (`store.mjs`), 7×16 RBAC filter (`scope.mjs`), explicit action policy gate (`policy.mjs`), 6-category PII masker (`privacy.mjs`), deterministic lineage/impact/stock/booking/phase engine (`phases.mjs`), audit trail & one-click undo |
| **Isolated Analysis Gateway** (`tools/analysis-gateway/`) | **Open Core (`AGPL-3.0-only`)** | Network-isolated Python 3.11 analysis server, egress filter, SHA-256 verification hashes, unit test suite |
| **Pluggable AI Adapter Hooks** (`server/models.mjs`, `talk.mjs`, `extract.mjs`, `compare.mjs`, `ocr.mjs`, `floorplan.mjs`) | **Open Core Interfaces** | Clean adapter seams (`talkAdapter`, `extractAdapter`, `compareAdapter`, `ocrAdapter`, `floorplanAdapter`) for plugging in local Ollama, vLLM, or custom API models |
| **Hosted Commercial Extensions** | **Proprietary (`demo.labbing.app/en`)** | Hosted multi-turn Bot prompt orchestration, LLM grounding scorer, automated Europe PMC protocol-vs-paper diffing, vision notebook OCR, and vision floorplan parsing |

---

## 🛡 Safety & Governance Guarantees

1. **Deterministic Calculations**: Inventory counts, expiry alerts, biosafety training checks, calibration windows, phase deadlines, and lineage traversals execute deterministically on the server from cited records.
2. **Fail-Closed Action Policy (`server/policy.mjs`)**: All state-mutating operations are explicitly enumerated; unclassified actions are rejected by default.
3. **Server-Side 7×16 RBAC (`server/scope.mjs`)**: Restricted domains (grants, purchasing, IP, or clinical datasets) are stripped on the server prior to UI rendering or adapter calls.
4. **Adapter-Boundary PII Redaction (`server/privacy.mjs`)**: Six personal-identifier categories are masked before any external model invocation and restored locally on return.
5. **Reproducible Sandboxed Analytics (`tools/analysis-gateway`)**: Raw CSV tables never leave the sandboxed Python 3.11 gateway; results return with deterministic SHA-256 hashes.

---

## 🚀 Quick Start

### Prerequisites
- **Node.js `>= 22.16.0`** (uses built-in `node:sqlite` and `node:test`)
- **Python `>= 3.11`** *(optional, for the isolated reproducible analysis gateway)*

### 1. Run Locally (Web UI + Node.js 22 Server)

```bash
git clone https://github.com/dr-jun/labbing.git
cd labbing
npm install
cp .env.example .env
npm run dev
```

Open `http://localhost:5173` (defaults to English; add `?lang=ko` for Korean).

### 2. Run Automated Tests & Production Build

```bash
npm test          # Runs the full Node.js test suite (tests/*.test.mjs)
npm run build     # Type-checks with tsc --noEmit and builds production assets
```

### 3. Run the Optional Python Analysis Gateway

```bash
cd tools/analysis-gateway
python3 -m unittest test_gateway.py
python3 http_server.py
```

### 4. Run via Docker

```bash
docker build -t labbing .
docker run -p 4310:4310 labbing
```

---

## ⚖️ License & Commercial Rights

- **Open-Source License**: This repository is licensed under the **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)**. See [`LICENSE`](./LICENSE) and [`NOTICE.md`](./NOTICE.md) for full legal terms and third-party attributions.
- **Copyleft Network Protection**: Under `AGPL-3.0-only`, if you modify and deploy this software as a hosted or network service (including SaaS or internal cloud portals accessed by users), you must release the complete corresponding source code of your modified version under `AGPL-3.0-only`.
- **Commercial / Enterprise Licensing**: Organizations wishing to integrate Labbing into closed-source products, deploy without AGPL-3.0 source-disclosure obligations, or license hosted proprietary AI extensions may contact **Seong-Jun Kang, Ph.D.** (`sjkang89@gmail.com`) for a commercial license.

---

<div align="center">
  <sub>Built by <a href="https://kangseongjun.com/">Seong-Jun Kang, Ph.D.</a> · <a href="https://labbing.app/en">labbing.app</a> · Licensed under <code>AGPL-3.0-only</code></sub>
</div>
