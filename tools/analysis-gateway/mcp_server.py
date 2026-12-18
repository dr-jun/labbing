"""
분석 게이트웨이를 MCP(Model Context Protocol) 도구 서버로 엽니다. 표준 입출력으로 JSON-RPC 를 주고받습니다.
외부 패키지 없이 표준 라이브러리만 씁니다.

Claude Code 에 붙이기: claude --mcp-config tools/analysis-gateway/claude-mcp.json ...
"""
from __future__ import annotations

import json
import sys
import traceback

import gateway

TOOLS = [
    {"name": "list_datasets", "description": "랩의 분석용 데이터셋 목록과 민감 등급, 최소 집단 크기를 봅니다. 원자료는 보이지 않습니다.",
     "inputSchema": {"type": "object", "properties": {}}},
    {"name": "describe_dataset", "description": "데이터셋의 구조(열·형식·단위), 집계 요약(분위수), 가짜 표본을 봅니다. 분석 코드를 쓰기 전에 먼저 부르십시오.",
     "inputSchema": {"type": "object", "properties": {"dataset_id": {"type": "string"}}, "required": ["dataset_id"]}},
    {"name": "run_analysis", "description": "파이썬 분석 코드를 랩 안 샌드박스(네트워크 없음)에서 원자료에 돌리고, 출구 검사를 통과한 집계 결과만 받습니다. "
     "코드는 DATA(CSV 경로)를 pandas 로 읽고 결과를 emit(사전) 으로 한 번 내보내야 합니다. numpy·pandas·scipy·statsmodels 를 쓸 수 있습니다.",
     "inputSchema": {"type": "object", "properties": {"dataset_id": {"type": "string"}, "code": {"type": "string"}, "purpose": {"type": "string", "description": "이 분석으로 알고 싶은 것"}},
                     "required": ["dataset_id", "code"]}},
]


def call(name: str, args: dict) -> dict:
    if name == "list_datasets":
        return gateway.list_datasets()
    if name == "describe_dataset":
        return gateway.describe_dataset(args["dataset_id"])
    if name == "run_analysis":
        return gateway.run_analysis(args["dataset_id"], args["code"], args.get("purpose", ""))
    raise KeyError(f"없는 도구입니다: {name}")


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        msg = json.loads(line)
        mid = msg.get("id")
        method = msg.get("method")
        if mid is None:  # 알림(notifications/initialized 등)은 답하지 않습니다.
            continue
        try:
            if method == "initialize":
                res = {"protocolVersion": msg.get("params", {}).get("protocolVersion", "2025-06-18"), "capabilities": {"tools": {}},
                       "serverInfo": {"name": "labbing-analysis", "version": "1.0.0"}}
            elif method == "tools/list":
                res = {"tools": TOOLS}
            elif method == "tools/call":
                p = msg.get("params", {})
                out = call(p["name"], p.get("arguments", {}) or {})
                res = {"content": [{"type": "text", "text": json.dumps(out, ensure_ascii=False)}], "isError": out.get("ok") is False and "blocked" not in out}
            elif method == "ping":
                res = {}
            else:
                sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": mid, "error": {"code": -32601, "message": f"없는 메서드: {method}"}}) + "\n"); sys.stdout.flush()
                continue
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": mid, "result": res}, ensure_ascii=False) + "\n")
        except Exception as e:  # 원자료가 섞일 수 있는 상세 내용 대신 종류만 알립니다.
            traceback.print_exc(file=sys.stderr)
            sys.stdout.write(json.dumps({"jsonrpc": "2.0", "id": mid, "result": {"content": [{"type": "text", "text": f"게이트웨이 오류: {type(e).__name__}"}], "isError": True}}, ensure_ascii=False) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
