# Labbing Isolated Analysis Gateway

Sandboxed Python execution gateway for reproducible biomedical data analysis (licensed under `AGPL-3.0-only` as part of Labbing Open Core). Raw datasets reside only inside this isolated service; the main Labbing server receives verified summary statistics and a SHA-256 verification hash (`verify_hash`).

## Security Isolation
- Raw CSV datasets never leave the gateway container.
- Analysis pipelines run in a restricted child process (`sandbox_child.py`) with outbound network disabled, no arbitrary subprocess execution, restricted filesystem reads, and strict CPU/memory/time limits.
- Every output passes egress inspection (`egress.py`) before returning aggregates.
- Every execution computes a deterministic SHA-256 hash over code version, dataset digest, parameters, random seed, runtime environment, and output so any researcher can click **Re-run to verify** and confirm reproducibility.

## Quickstart (Local)

```bash
cd tools/analysis-gateway
python3 make_demo_data.py
python3 -m unittest test_gateway.py
ANALYSIS_GATEWAY_TOKEN=dev-secret PORT=8787 python3 http_server.py
```

Connect the Labbing Open Core server by setting `ANALYSIS_GATEWAY_URL=http://127.0.0.1:8787` and `ANALYSIS_GATEWAY_TOKEN=dev-secret`.
