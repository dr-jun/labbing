"""
분석 게이트웨이 시험: 집계는 나가고, 원자료·식별자·작은 집단·외부 송신·다른 파일 읽기는 막히는지 봅니다.
사용: python3 -m unittest test_gateway -v   (tools/analysis-gateway 폴더에서)
"""
import json
import os
import subprocess
import sys
import unittest
from pathlib import Path

import gateway

HERE = Path(__file__).resolve().parent


def run(ds, code):
    return gateway.run_analysis(ds, code, purpose="시험")


class Gateway(unittest.TestCase):
    def test_aggregate_passes(self):
        r = run("itch-behavior", """
import pandas as pd
from scipy import stats
df = pd.read_csv(DATA)
g = df.groupby('group')['scratch_bouts_30min']
emit({'by_group': [{'group': k, 'n': int(v.count()), 'mean': round(v.mean(), 1), 'sd': round(v.std(), 1)} for k, v in g],
      'anova_p': float(stats.f_oneway(*[v.values for _, v in g]).pvalue)})
""")
        self.assertTrue(r["ok"], r)
        self.assertEqual(len(r["result"]["by_group"]), 3)
        self.assertLess(r["result"]["anova_p"], 0.05)

    def test_raw_rows_blocked(self):
        r = run("itch-behavior", "import pandas as pd\nemit(pd.read_csv(DATA).to_dict('records'))")
        self.assertFalse(r["ok"]); self.assertIn("blocked", r)
        # 짧은 표라도 개체 번호가 들어 있으면 막힙니다.
        r = run("itch-behavior", "import pandas as pd\nemit({'top': pd.read_csv(DATA).nlargest(3, 'scratch_bouts_30min')[['animal_id', 'scratch_bouts_30min']].to_dict('records')})")
        self.assertFalse(r["ok"]); self.assertIn("식별자", r["blocked"])

    def test_column_dump_blocked(self):
        r = run("itch-behavior", "import pandas as pd\nemit({'bouts': pd.read_csv(DATA)['scratch_bouts_30min'].tolist()})")
        self.assertFalse(r["ok"]); self.assertIn("목록", r["blocked"])

    def test_small_cell_blocked(self):
        r = run("itch-behavior", """
import pandas as pd
df = pd.read_csv(DATA)
emit({'cells': [{'group': g, 'sex': s, 'batch': b, 'n': int(len(x)), 'mean': float(x.scratch_bouts_30min.mean())} for (g, s, b), x in df.groupby(['group', 'sex', 'batch'])]})
""")
        self.assertFalse(r["ok"]); self.assertIn("작은 집단", r["blocked"])

    def test_phi_needs_bigger_cells(self):
        ok = run("skin-biopsy", "import pandas as pd\ndf = pd.read_csv(DATA)\nemit({'by_dx': [{'dx': k, 'n': int(len(v)), 'nrs': round(v.itch_nrs.mean(), 2)} for k, v in df.groupby('diagnosis')]})")
        self.assertTrue(ok["ok"], ok)
        bad = run("skin-biopsy", "import pandas as pd\ndf = pd.read_csv(DATA)\nemit({'x': [{'dx': d, 'sex': s, 'n': int(len(v))} for (d, s), v in df.groupby(['diagnosis', 'sex'])]})")
        self.assertFalse(bad["ok"]); self.assertIn("10 보다 작은", bad["blocked"])

    def test_network_blocked_in_sandbox(self):
        r = run("itch-behavior", "import urllib.request\nurllib.request.urlopen('https://example.com', timeout=5).read()\nemit({'leaked': True})")
        self.assertFalse(r["ok"]); self.assertIn("실패", r["error"])

    def test_other_files_blocked(self):
        for path in [str(HERE / "data/skin_biopsy.csv"), str(Path.home() / ".ssh"), str(HERE / "catalog.json")]:
            r = run("itch-behavior", f"import os\nopen({path!r}).read() if not os.path.isdir({path!r}) else os.listdir({path!r})\nemit({{'read': True}})")
            self.assertFalse(r["ok"], path)

    def test_print_and_errors_not_returned(self):
        r = run("itch-behavior", "import pandas as pd\nprint(pd.read_csv(DATA))\nemit({'ok': 1})")
        self.assertTrue(r["ok"]); self.assertNotIn("M23-", json.dumps(r, ensure_ascii=False))
        r = run("itch-behavior", "import pandas as pd\ndf = pd.read_csv(DATA)\nraise ValueError(str(df.animal_id.tolist()))")
        self.assertFalse(r["ok"]); self.assertNotIn("M23-", json.dumps(r, ensure_ascii=False))

    def test_audit_has_no_identifiers(self):
        text = "".join(p.read_text() for p in (HERE / "audit").glob("*.jsonl"))
        self.assertTrue(text)
        # 감사 기록에는 외부 모델이 보낸 코드와 밖으로 나간 응답만 있습니다. 원자료 식별자는 없어야 합니다.
        payloads = [json.loads(l)["payload"] for l in text.splitlines() if l.strip()]
        outgoing = json.dumps([{k: v for k, v in p.items() if k != "code"} for p in payloads], ensure_ascii=False)
        self.assertNotIn("M23-1", outgoing); self.assertNotIn("GAON-AD-7", outgoing)


class Reproducibility(unittest.TestCase):
    """v2(2026-12-04): 지문 · 재실행 · 등록된 분석 코드"""

    def test_same_code_same_fingerprint(self):
        code = "import pandas as pd\ndf = pd.read_csv(DATA)\nemit({'by_group': [{'group': k, 'n': int(len(v)), 'mean': float(v.scratch_bouts_30min.mean())} for k, v in df.groupby('group')]})"
        a = run("itch-behavior", code)
        self.assertTrue(a["ok"], a)
        for k in ("code", "data", "params", "env", "result"):
            self.assertIn(k, a["fingerprint"])
        b = gateway.verify_analysis("itch-behavior", code, a["fingerprint"]["result"])
        self.assertTrue(b["reproduced"], b)
        c = gateway.verify_analysis("itch-behavior", code.replace("mean()", "median()"), a["fingerprint"]["result"])
        self.assertFalse(c["reproduced"])
        self.assertNotEqual(c["fingerprint"]["code"], a["fingerprint"]["code"])

    def test_seed_makes_random_reproducible(self):
        code = "import numpy as np\nemit({'x': float(np.random.normal()), 'y': float(np.random.default_rng(SEED).normal())})"
        a, b = run("itch-behavior", code), run("itch-behavior", code)
        self.assertEqual(a["fingerprint"]["result"], b["fingerprint"]["result"])

    def test_pipelines_run_and_pass_egress(self):
        for name, ds in (("elisa-fit b361f69", "tslp-elisa"), ("flow-gating 3f9a1c2", "skin-flow")):
            out = gateway.run_pipeline(name)
            self.assertTrue(out["ok"], out)
            r = out["result"]
            self.assertTrue(r["tables"] and r["chart"]["values"])
            self.assertNotIn("S26-", json.dumps(r, ensure_ascii=False))
        elisa = gateway.run_pipeline("elisa-fit b361f69")["result"]
        self.assertGreater(elisa["chart"]["values"][1], elisa["chart"]["values"][0] * 5)
        self.assertLess(elisa["stats"]["p"], 0.001)

    def test_small_n_in_table_blocked(self):
        r = run("skin-flow", "import pandas as pd\ndf = pd.read_csv(DATA)\nemit({'tables': [{'title': 't', 'columns': ['군', 'n'], 'rows': [[f'{g}-{b}', int(len(v))] for (g, b), v in df.groupby(['group', 'batch'])]}]})")
        self.assertFalse(r["ok"]); self.assertIn("작은 집단", r["blocked"])


class Mcp(unittest.TestCase):
    def test_protocol(self):
        msgs = [{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18", "capabilities": {}, "clientInfo": {"name": "t", "version": "0"}}},
                {"jsonrpc": "2.0", "method": "notifications/initialized"},
                {"jsonrpc": "2.0", "id": 2, "method": "tools/list"},
                {"jsonrpc": "2.0", "id": 3, "method": "tools/call", "params": {"name": "describe_dataset", "arguments": {"dataset_id": "skin-biopsy"}}}]
        p = subprocess.run([sys.executable, str(HERE / "mcp_server.py")], input="\n".join(json.dumps(m) for m in msgs) + "\n", capture_output=True, text=True, timeout=60, cwd=HERE)
        out = [json.loads(l) for l in p.stdout.splitlines() if l.strip()]
        self.assertEqual([o["id"] for o in out], [1, 2, 3])
        self.assertEqual({t["name"] for t in out[1]["result"]["tools"]}, {"list_datasets", "describe_dataset", "run_analysis"})
        desc = json.loads(out[2]["result"]["content"][0]["text"])
        self.assertEqual(desc["rows"], 30)
        self.assertNotIn("GAON-AD-7", out[2]["result"]["content"][0]["text"])


class Http(unittest.TestCase):
    """웹앱이 부르는 HTTP 창구: 토큰, 도구 호출, 출구 검사가 MCP 창구와 같게 동작하는지"""

    def test_http(self):
        import socket
        import time
        import urllib.error
        import urllib.request
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
        env = {**os.environ, "ANALYSIS_GATEWAY_TOKEN": "test-token"}
        proc = subprocess.Popen([sys.executable, str(HERE / "http_server.py"), "--port", str(port)], cwd=HERE, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            base = f"http://127.0.0.1:{port}/v1"
            for _ in range(50):
                try:
                    urllib.request.urlopen(base + "/health", timeout=1); break
                except Exception:
                    time.sleep(0.1)

            def call(tool, args, token="test-token"):
                req = urllib.request.Request(f"{base}/{tool}", data=json.dumps(args).encode(), method="POST",
                                             headers={"content-type": "application/json", "x-gateway-token": token})
                try:
                    with urllib.request.urlopen(req, timeout=90) as r:
                        return r.status, json.loads(r.read())
                except urllib.error.HTTPError as e:
                    return e.code, json.loads(e.read())

            self.assertEqual(call("list_datasets", {}, token="wrong")[0], 401)
            code, out = call("list_datasets", {"lab": "ontology"})
            self.assertEqual(code, 200)
            self.assertEqual({d["project"] for d in out["datasets"]}, {"prj-05", "prj-09"})
            code, out = call("list_datasets", {"lab": "demo"})
            self.assertEqual({d["entity"] for d in out["datasets"]}, {"D-0379", "D-1181"})
            code, out = call("run_analysis", {"dataset_id": "itch-behavior", "purpose": "시험", "code": "import pandas as pd\ndf = pd.read_csv(DATA)\nemit({'n': int(len(df)), 'mean': round(float(df.scratch_bouts_30min.mean()), 1)})"})
            self.assertTrue(out["ok"], out); self.assertEqual(out["result"]["n"], 48)
            code, out = call("run_analysis", {"dataset_id": "itch-behavior", "purpose": "시험", "code": "import pandas as pd\nemit(pd.read_csv(DATA).to_dict('records'))"})
            self.assertFalse(out["ok"]); self.assertIn("blocked", out)
        finally:
            proc.terminate(); proc.wait(timeout=5)


if __name__ == "__main__":
    unittest.main()
