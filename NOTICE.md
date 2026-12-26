# Third-Party Notices & Attributions

Copyright (c) 2026 Seong-Jun Kang, Ph.D. All rights reserved.

**Labbing Open Core (formerly FlyLabs)** is licensed under the **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)** (see [`LICENSE`](./LICENSE)).
Commercial licenses and hosted/on-premise proprietary AI extensions are available separately by contacting `sjkang89@gmail.com`.

## Design & Architecture References (No External Code Copied)
- **NVIDIA Auto Ontology** (`https://github.com/NVIDIA/auto-ontology`, Apache License 2.0): Design inspiration for ontology term definitions, certification tracking (`certified`, `partial`, `pending`), answerability checking, and verified correction feedback loops, implemented from scratch in JavaScript (`shared/schema.mjs`, `shared/graph.mjs`, `server/ontology.mjs`, `server/chat.mjs`).
- **Explicit Action Policy**: All state-mutating actions are classified in `server/policy.mjs`; unclassified actions are rejected by default.

## Icons, Visual Assets & Fonts
- **Lucide Icons** (`https://lucide.dev`, ISC License): Minimal stroke SVG paths adapted in `src/icons.tsx` and `src/bots/icons.tsx`.
- **Crystal Glass Bot Art** (`public/bots/`): Procedurally rendered sprites created without external copyrighted artwork.
- **3D Lab & People Sprites** (`public/sprites/`): Generic illustrations of fictional lab characters and generic laboratory equipment.
- **React**, **Vite**, **pdfjs-dist**, **Pretendard** (SIL OFL 1.1), and **Fraunces** (SIL OFL 1.1): Governed by their respective open-source licenses.

## Synthetic Example Data Disclosure
All labs, people, contact details, experimental records, manuscript references, grant entries, and numbers in the built-in example workspace (`server/seed*.mjs` and `tools/analysis-gateway/data/`) are **100% synthetic examples** created for demonstration and research data security.
