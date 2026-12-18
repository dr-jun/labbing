"""
분석 게이트웨이의 HTTP 창구. 웹앱(Labbing 서버)의 라비가 원자료 분석 도구(analysis_*)를 부를 때 씁니다.

- 랩 안에서만 엽니다: 기본 주소는 127.0.0.1 입니다. 다른 기기에서 부르게 하려면 랩 내부망 주소로만 엽니다.
- 토큰: ANALYSIS_GATEWAY_TOKEN 을 두면 요청 머리말 x-gateway-token 이 같아야 합니다(웹앱 .dev.vars 에도 같은 값).
- 하는 일은 MCP 창구(mcp_server.py)와 같습니다: 데이터셋 목록, 구조 설명, 샌드박스 실행 + 출구 검사 + 감사 기록.
  원자료는 이 프로세스와 샌드박스 밖으로 나가지 않고, 출구 검사를 통과한 집계만 응답합니다.

사용: python3 http_server.py [--port 8765] [--host 127.0.0.1]
"""
from __future__ import annotations

import argparse
import hmac
import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import gateway

TOOLS = {
    "list_datasets": lambda a: gateway.list_datasets(a.get("lab")),
    "describe_dataset": lambda a: gateway.describe_dataset(str(a["dataset_id"])),
    "run_analysis": lambda a: gateway.run_analysis(str(a["dataset_id"]), str(a["code"]), str(a.get("purpose", "")), a.get("params") or {}, int(a.get("seed") or 0)),
    # v2(2026-12-04): 재현성
    "verify_analysis": lambda a: gateway.verify_analysis(str(a["dataset_id"]), str(a["code"]), str(a["expected"]), str(a.get("purpose", "")), a.get("params") or {}, int(a.get("seed") or 0)),
    "run_pipeline": lambda a: gateway.run_pipeline(str(a["name"]), str(a.get("purpose", ""))),
    "pipeline_code": lambda a: gateway.pipeline_code(str(a["name"])),
}
MAX_BODY = 128_000


class Handler(BaseHTTPRequestHandler):
    server_version = "labbing-analysis-gateway"

    def _send(self, code: int, obj: dict) -> None:
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("content-type", "application/json; charset=utf-8")
        self.send_header("content-length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        want = os.environ.get("ANALYSIS_GATEWAY_TOKEN", "")
        return not want or hmac.compare_digest(self.headers.get("x-gateway-token", ""), want)

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/v1/health":
            return self._send(200, {"ok": True, "datasets": len(gateway.CATALOG["datasets"]), "sandbox": gateway.sandbox_kind(),
                                    "layers": gateway.isolation_layers(), "environment": gateway.environment(), "env": gateway.env_sha(),
                                    "revision": os.environ.get("K_REVISION", "local")})
        self._send(404, {"error": "없는 경로입니다."})

    def do_POST(self) -> None:  # noqa: N802
        if not self._authorized():
            return self._send(401, {"error": "게이트웨이 토큰이 맞지 않습니다."})
        tool = self.path.removeprefix("/v1/")
        if tool not in TOOLS:
            return self._send(404, {"error": f"없는 도구입니다: {tool}"})
        n = int(self.headers.get("content-length") or 0)
        if n > MAX_BODY:
            return self._send(413, {"error": "요청이 너무 큽니다."})
        try:
            args = json.loads(self.rfile.read(n) or b"{}")
            self._send(200, TOOLS[tool](args))
        except KeyError as e:
            self._send(400, {"error": f"필요한 값이 없거나 없는 데이터셋입니다: {e}"})
        except Exception as e:  # 원문에는 데이터 값이 섞일 수 있어 종류만 돌려줍니다.
            self._send(500, {"error": f"처리 중 오류({type(e).__name__})"})

    def log_message(self, fmt: str, *args) -> None:  # 요청 본문(코드)은 감사 기록에만 남깁니다.
        print(f"[gateway] {self.address_string()} {fmt % args}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default=os.environ.get("ANALYSIS_HOST", "127.0.0.1"))
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", "8765")))
    a = ap.parse_args()
    srv = ThreadingHTTPServer((a.host, a.port), Handler)
    print(f"분석 게이트웨이 HTTP 창구: http://{a.host}:{a.port}/v1 (토큰 {'사용' if os.environ.get('ANALYSIS_GATEWAY_TOKEN') else '없음'})")
    try:
        srv.serve_forever()
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
