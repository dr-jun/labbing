"""
Labbing 분석 게이트웨이. 외부 상위 모델(예: Claude)이 랩의 원자료를 보지 않고도 분석을 하게 합니다.

- 외부 모델이 받는 것: 데이터의 구조(열·형식·단위), 집계 요약, 가짜 표본, 그리고 출구 검사를 통과한 분석 결과(집계)
- 외부 모델이 보내는 것: 분석 코드(파이썬). 코드는 랩 안의 샌드박스에서 원자료에 돌아갑니다.
- 샌드박스
  - macOS: 커널 샌드박스(Seatbelt). 네트워크는 모두 막고, 데이터 파일은 읽기만, 결과 폴더만 쓰기.
  - Linux(공개 서비스 · Cloud Run, v2 2026-12-04): 실행마다 새 프로세스를 권한 없는 사용자(nobody)로 띄우고
    CPU 30초 · 메모리 · 파일 크기 · 열린 파일 수를 묶은 뒤, seccomp 로 네트워크와 새 프로세스 · 프로그램 실행을 커널에서 막습니다.
    원자료는 그 실행만의 임시 폴더에 읽기 전용 사본으로만 들어가고, 다른 데이터셋 폴더는 root 만 읽을 수 있습니다.
  - 랩 서버: ANALYSIS_OPENSHELL_SANDBOX 가 있으면 OpenShell 샌드박스에서 실행합니다.
  - 쓸 수 있는 샌드박스가 없으면 실행하지 않습니다.
- 재현성(v2): 실행마다 코드 · 데이터 · 매개변수 · 난수 씨앗 · 실행 환경 · 결과의 지문(SHA-256 앞 16자리)을 돌려주고,
  같은 코드와 조건으로 다시 돌려 결과 지문이 같은지 확인할 수 있습니다(verify_analysis). 등록된 분석 코드(pipelines)는
  이미지를 만들 때 계산해 둔 기준 결과와 비교합니다.
- 밖으로 나간 모든 응답은 감사 기록(audit/*.jsonl, Cloud Run 에서는 표준 출력 → Cloud Logging)에 남깁니다.
"""
from __future__ import annotations

import hashlib
import json
import os
import platform
import resource
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import egress

HERE = Path(__file__).resolve().parent
CATALOG = json.loads((HERE / "catalog.json").read_text())
AUDIT = Path(os.environ.get("ANALYSIS_AUDIT_DIR", HERE / "audit"))
REFERENCES = HERE / "pipelines" / "references.json"
# 분석 코드를 돌릴 파이썬(pandas·scipy 가 있는 것). 환경 변수로 바꿀 수 있습니다.
ANALYSIS_PY = os.environ.get("ANALYSIS_PYTHON", sys.executable)
TIMEOUT_S = 60
CPU_S = 30
MEM_BYTES = 3 * 1024 ** 3
NOBODY = 65534


def _sha(data: bytes | str) -> str:
    return hashlib.sha256(data.encode() if isinstance(data, str) else data).hexdigest()[:16]


def _canon(obj):
    """재현성 비교용 정규화: 실수는 유효숫자 6자리로 맞춥니다(부동소수점 끝자리 차이는 같은 결과로 봅니다)."""
    if isinstance(obj, float):
        return float(f"{obj:.6g}") if obj == obj and obj not in (float("inf"), float("-inf")) else str(obj)
    if isinstance(obj, dict):
        return {str(k): _canon(v) for k, v in obj.items()}
    if isinstance(obj, list):
        return [_canon(v) for v in obj]
    return obj


def result_sha(result) -> str:
    return _sha(json.dumps(_canon(result), ensure_ascii=False, sort_keys=True, separators=(",", ":")))


def _py_paths() -> tuple[Path, Path, str]:
    """분석용 파이썬 실행 파일, 설치 경로, 사용자 패키지 경로(홈 아래이지만 패키지만 들어 있는 폴더)."""
    py = Path(ANALYSIS_PY).resolve()
    out = subprocess.run([str(py), "-c", "import sys, site; print(sys.base_prefix); print(site.getusersitepackages())"], capture_output=True, text=True).stdout.split("\n")
    return py, Path(out[0].strip()), out[1].strip()


_ENV: dict | None = None


def environment() -> dict:
    """분석 코드가 도는 환경(파이썬 · 패키지 판, 운영체제, 샌드박스 방식). 지문의 env 는 이 값에서 서비스 판(revision)을 뺀 것입니다."""
    global _ENV
    if _ENV is None:
        probe = ("import json, sys, platform\nv = {'python': platform.python_version()}\n"
                 "for m in ('numpy', 'pandas', 'scipy', 'statsmodels'):\n"
                 "    try:\n        v[m] = __import__(m).__version__\n    except Exception:\n        pass\nprint(json.dumps(v))")
        try:
            pk = json.loads(subprocess.run([ANALYSIS_PY, "-I", "-c", probe], capture_output=True, text=True, timeout=60).stdout)
        except Exception:  # noqa: BLE001
            pk = {"python": platform.python_version()}
        _ENV = {**pk, "os": f"{platform.system()} {platform.machine()}", "sandbox": sandbox_kind()}
    return _ENV


def env_sha() -> str:
    return _sha(json.dumps(environment(), sort_keys=True))


def sandbox_kind() -> str:
    if platform.system() == "Darwin":
        return "macos-seatbelt"
    if shutil.which("openshell") and os.environ.get("ANALYSIS_OPENSHELL_SANDBOX"):
        return "openshell"
    if platform.system() == "Linux":
        return "linux-seccomp"
    return "none"


def isolation_layers() -> list[str]:
    """이번 실행에 실제로 걸리는 격리 겹. 화면과 기록에 그대로 보여 줍니다."""
    kind = sandbox_kind()
    if kind == "macos-seatbelt":
        return ["macOS 커널 샌드박스(기본 거부)", "네트워크 규칙 없음(모든 송신 차단)", "원자료 파일 하나만 읽기 · 결과 폴더만 쓰기", f"{TIMEOUT_S}초 시간 제한", "출구 검사(집계만 반출)", "감사 기록"]
    if kind == "openshell":
        return ["OpenShell 샌드박스(네트워크 없음, /data 읽기 전용)", f"{TIMEOUT_S}초 시간 제한", "출구 검사(집계만 반출)", "감사 기록"]
    if kind == "linux-seccomp":
        host = "Cloud Run 격리 실행 환경(2세대, 이 서비스 전용 컨테이너)" if os.environ.get("K_SERVICE") else "Linux 컨테이너"
        user = "실행마다 권한 없는 사용자(nobody)" if os.geteuid() == 0 else "게이트웨이와 같은 사용자(권한 낮추기 없음)"
        return [host, user, "seccomp: 네트워크 · 새 프로세스 · 프로그램 실행을 커널에서 거절",
                f"CPU {CPU_S}초 · 메모리 {MEM_BYTES // 1024 ** 3}GB · 파일 20MB · 시간 {TIMEOUT_S}초 제한",
                "그 실행만의 임시 폴더(원자료 읽기 전용 사본 · 결과 폴더만 쓰기)", "비밀값 없는 실행 환경", "출구 검사(집계만 반출)", "감사 기록"]
    return []


def _audit(tool: str, dataset: str | None, payload: dict) -> None:
    """밖으로 나가는 응답을 그대로 남깁니다(무엇이 랩 밖으로 갔는지 언제든 확인할 수 있게)."""
    line = {"at": time.strftime("%Y-%m-%dT%H:%M:%S"), "tool": tool, "dataset": dataset,
            "sha256": _sha(json.dumps(payload, ensure_ascii=False, sort_keys=True)), "payload": payload}
    text = json.dumps(line, ensure_ascii=False)
    try:
        AUDIT.mkdir(exist_ok=True)
        with (AUDIT / f"{time.strftime('%Y-%m-%d')}.jsonl").open("a") as f:
            f.write(text + "\n")
    except OSError:
        pass
    if os.environ.get("K_SERVICE"):  # Cloud Run: 표준 출력이 Cloud Logging 에 남습니다.
        print(json.dumps({"severity": "INFO", "message": f"labbing-analysis-audit {tool}", "audit": line}, ensure_ascii=False), flush=True)


def _meta(ds_id: str) -> dict:
    meta = CATALOG["datasets"].get(ds_id)
    if not meta:
        raise KeyError(f"없는 데이터셋입니다: {ds_id}")
    return meta


def _load(ds_id: str):
    import pandas as pd  # 게이트웨이 프로세스 안(랩 안)에서만 원자료를 읽습니다.
    meta = _meta(ds_id)
    return meta, pd.read_csv(HERE / meta["file"])


def _identifiers(meta, df) -> set[str]:
    vals: set[str] = set()
    for col in meta.get("identifiers", []):
        vals.update(str(v) for v in df[col].dropna().unique())
    return vals


def list_datasets(lab: str | None = None) -> dict:
    items = [(k, m) for k, m in CATALOG["datasets"].items() if not lab or m.get("lab") == lab]
    out = {"datasets": [{"id": k, "title": m["title"], "sensitivity": m["sensitivity"], "min_cell": m["min_cell"], "description": m["description"],
                         "project": m.get("project"), "lab": m.get("lab"), "entity": m.get("entity"), "pipelines": m.get("pipelines", [])} for k, m in items],
           "pipelines": [{"name": n, **{k: v for k, v in p.items() if k != "file"}} for n, p in CATALOG.get("pipelines", {}).items()
                         if not lab or CATALOG["datasets"][p["dataset"]].get("lab") == lab],
           "sandbox": {"kind": sandbox_kind(), "layers": isolation_layers()},
           "rules": "원자료는 볼 수 없습니다. describe_dataset 로 구조와 가짜 표본을 보고, run_analysis 로 코드를 보내 집계 결과만 받으십시오."}
    _audit("list_datasets", None, {"lab": lab, "n": len(out["datasets"])})
    return out


def describe_dataset(ds_id: str) -> dict:
    """구조, 집계 요약(분위수), 가짜 표본. 식별자 열은 값을 보여 주지 않습니다."""
    import numpy as np
    meta, df = _load(ds_id)
    rng = np.random.default_rng(7)
    cols, synth = [], {}
    for c in df.columns:
        s = df[c]
        info = {"name": c, "dtype": str(s.dtype), "missing": int(s.isna().sum())}
        if c in meta.get("identifiers", []):
            info["role"] = "식별자(값은 보여 주지 않음)"
            synth[c] = [f"SYN-{i + 1:03d}" for i in range(5)]
        elif s.dtype.kind in "if":
            q = s.dropna().quantile([0.05, 0.5, 0.95]).round(2).tolist()
            info.update({"mean": round(float(s.mean()), 2), "sd": round(float(s.std()), 2), "p05_p50_p95": q})
            synth[c] = [round(float(x), 1) for x in rng.normal(s.mean(), s.std() or 1, 5)]
        else:
            vc = s.value_counts()
            if len(vc) <= 12 and (vc >= meta["min_cell"]).all():
                info["levels"] = {str(k): int(v) for k, v in vc.items()}
                synth[c] = [str(x) for x in rng.choice(vc.index.astype(str), 5)]
            else:
                info["levels"] = f"{len(vc)}개 수준(작은 집단이 있어 이름은 보여 주지 않음)"
                synth[c] = [f"L{i}" for i in range(5)]
        if meta.get("units", {}).get(c):
            info["unit"] = meta["units"][c]
        cols.append(info)
    out = {"dataset": ds_id, "title": meta["title"], "sensitivity": meta["sensitivity"], "rows": int(len(df)), "min_cell": meta["min_cell"],
           "columns": cols, "synthetic_sample": [dict(zip(synth, r)) for r in zip(*synth.values())], "pipelines": meta.get("pipelines", []),
           "how_to": "run_analysis 의 code 는 파이썬입니다. 미리 정의된 DATA(원자료 CSV 경로)를 pandas 로 읽고, 결과는 emit(사전) 으로 한 번 내보내십시오. "
                     "화면에 표와 그래프로 보이게 하려면 {'title', 'summary', 'tables': [{'title', 'columns', 'rows'}], 'chart': {'kind': 'bar', 'title', 'unit', 'labels', 'values', 'errors'}, 'stats'} 모양을 쓰십시오. "
                     "PARAMS(사전)와 SEED(난수 씨앗)도 쓸 수 있습니다. print 출력과 오류 원문은 돌려주지 않습니다. 개체·환자 단위 값, 길이 40 넘는 목록, 개수 열 없는 큰 표, "
                     f"{meta['min_cell']} 미만 집단의 값은 출구 검사에서 막힙니다. 네트워크와 다른 프로그램 실행은 쓸 수 없습니다."}
    _audit("describe_dataset", ds_id, out)
    return out


def _darwin_cmd(code_path: Path, data_path: Path, out_dir: Path, work: Path) -> list[str]:
    py, prefix, usersite = _py_paths()
    profile = f"""(version 1)
(deny default)
(allow process-exec process-fork signal sysctl-read mach-lookup ipc-posix-shm)
(allow file-read-metadata)
(allow file-read* (literal "/") (subpath "/usr") (subpath "/System") (subpath "/Library") (subpath "/private/etc") (subpath "/dev") (subpath "{prefix}") (literal "{py}") (subpath "{usersite}")
  (literal "{data_path}") (literal "{code_path}") (literal "{work / 'params.json'}"))
(allow file-write* (subpath "{out_dir}") (literal "/dev/null"))
"""  # 네트워크 허용 규칙이 없으므로 모든 송신이 막힙니다.
    prof = work / "sandbox.sb"
    prof.write_text(profile)
    return ["/usr/bin/sandbox-exec", "-f", str(prof), str(py), "-I", "-B", str(code_path)]


def _linux_preexec():
    """자식 프로세스에서 exec 직전에 돕니다: 새 세션, 자원 제한, 권한 없는 사용자로 내리기."""
    os.setsid()
    for lim, val in ((resource.RLIMIT_CPU, CPU_S), (resource.RLIMIT_AS, MEM_BYTES), (resource.RLIMIT_FSIZE, 20 * 1024 ** 2),
                     (resource.RLIMIT_NOFILE, 256), (resource.RLIMIT_CORE, 0)):
        resource.setrlimit(lim, (val, val))
    if os.geteuid() == 0:
        os.setgroups([])
        os.setgid(NOBODY)
        os.setuid(NOBODY)


def _execute(ds_id: str, code: str, params: dict, seed: int) -> tuple[dict, int, str]:
    """샌드박스에서 코드를 돌립니다. (결과 또는 오류, 걸린 ms, 데이터 지문)"""
    meta = _meta(ds_id)
    src = (HERE / meta["file"]).resolve()
    data_sha = _sha(src.read_bytes())
    work = Path(tempfile.mkdtemp(prefix="labbing-agw-")).resolve()
    out_dir = work / "out"; out_dir.mkdir()
    started = time.time()
    try:
        kind = sandbox_kind()
        (work / "params.json").write_text(json.dumps(params, ensure_ascii=False))
        if kind == "linux-seccomp":
            data_path = work / src.name
            shutil.copyfile(src, data_path)
            code_path = work / "analysis.py"; code_path.write_text(code)
            for p in (data_path, code_path, work / "params.json"):
                os.chmod(p, 0o444)
            if os.geteuid() == 0:
                os.chown(out_dir, NOBODY, NOBODY)
                os.chmod(work, 0o755)
            cmd = [ANALYSIS_PY, "-I", "-B", str(HERE / "sandbox_child.py"), str(code_path), str(data_path), str(out_dir), str(seed), str(work / "params.json")]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=TIMEOUT_S, cwd=str(out_dir), preexec_fn=_linux_preexec,
                                  env={"PATH": "/usr/bin:/bin", "HOME": str(out_dir), "MPLCONFIGDIR": str(out_dir), "PYTHONHASHSEED": "0",
                                       "OPENBLAS_NUM_THREADS": "1", "OMP_NUM_THREADS": "1", "MKL_NUM_THREADS": "1", "LANG": "C.UTF-8"})
        elif kind in ("macos-seatbelt", "openshell"):
            data_path = src
            usersite = _py_paths()[2]
            harness = (
                "import json, sys, random\n"
                f"sys.path.append({usersite!r})  # 사용자 패키지 경로(격리 모드에서 빠지므로 직접 더함)\n"
                f"DATA = {str(data_path)!r}\n"
                f"_OUT = {str(out_dir / 'result.json')!r}\n"
                f"PARAMS = json.load(open({str(work / 'params.json')!r}))\n"
                f"SEED = {int(seed)}\n"
                "random.seed(SEED)\n"
                "try:\n    import numpy as _np; _np.random.seed(SEED)\nexcept Exception:\n    pass\n"
                "_done = []\n"
                "def emit(obj):\n"
                "    if _done: raise RuntimeError('emit 은 한 번만 쓸 수 있습니다')\n"
                "    _done.append(1)\n"
                "    open(_OUT, 'w').write(json.dumps(obj, ensure_ascii=False, default=lambda o: o.item() if hasattr(o, 'item') else str(o)))\n"
                "# ---- 외부 모델이 보낸 코드 ----\n"
            )
            code_path = work / "analysis.py"
            code_path.write_text(harness + code)
            cmd = _darwin_cmd(code_path, data_path, out_dir, work) if kind == "macos-seatbelt" else \
                ["openshell", "sandbox", "exec", os.environ["ANALYSIS_OPENSHELL_SANDBOX"], "--", "python3", "-I", "-B", str(code_path)]
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=TIMEOUT_S,
                                  env={"PATH": "/usr/bin:/bin", "HOME": str(work), "MPLCONFIGDIR": str(out_dir), "PYTHONHASHSEED": "0"})
        else:
            raise RuntimeError("이 기기에서 쓸 수 있는 샌드박스가 없습니다(macOS 커널 샌드박스 · Linux seccomp · OpenShell 중 하나 필요). 샌드박스 없이는 실행하지 않습니다.")
        ms = int((time.time() - started) * 1000)
        res_file = out_dir / "result.json"
        if proc.returncode != 0 or not res_file.exists():
            last = (proc.stderr.strip().splitlines() or ["알 수 없는 오류"])[-1]
            kind_err = "SandboxError" if proc.returncode == 97 else last.split(":", 1)[0][:80]
            if proc.returncode < 0:
                kind_err = f"신호 {-proc.returncode}(자원 제한)"
            return {"ok": False, "error": f"분석 코드가 실패했습니다({kind_err}). 원문은 원자료 값이 섞일 수 있어 보여 주지 않습니다. 열 이름과 형식을 describe_dataset 로 다시 확인하십시오."}, ms, data_sha
        return {"ok": True, "result": json.loads(res_file.read_text())}, ms, data_sha
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": f"{TIMEOUT_S}초 안에 끝나지 않았습니다."}, int((time.time() - started) * 1000), data_sha
    finally:
        shutil.rmtree(work, ignore_errors=True)


def run_analysis(ds_id: str, code: str, purpose: str = "", params: dict | None = None, seed: int = 0, _tool: str = "run_analysis") -> dict:
    meta, df = _load(ds_id)
    params = params or {}
    out, ms, data_sha = _execute(ds_id, code, params, int(seed))
    fp = {"code": _sha(code), "data": data_sha, "params": _sha(json.dumps(params, sort_keys=True, ensure_ascii=False)), "seed": int(seed),
          "env": env_sha(), "environment": environment(), "revision": os.environ.get("K_REVISION", "local")}
    if out["ok"]:
        ok, why = egress.check(out["result"], _identifiers(meta, df), meta["min_cell"])
        if ok:
            fp["result"] = result_sha(out["result"])
            out = {"ok": True, "result": out["result"]}
        else:
            out = {"ok": False, "blocked": why}
    out.update({"ms": ms, "fingerprint": fp, "isolation": isolation_layers(), "dataset": ds_id})
    _audit(_tool, ds_id, {"purpose": purpose, "code": code, **out})
    return out


def verify_analysis(ds_id: str, code: str, expected: str, purpose: str = "", params: dict | None = None, seed: int = 0) -> dict:
    """같은 코드 · 데이터 · 조건으로 다시 돌려 결과 지문이 expected 와 같은지 봅니다."""
    out = run_analysis(ds_id, code, purpose or "재현 확인", params, seed, _tool="verify_analysis")
    got = out.get("fingerprint", {}).get("result")
    out["reproduced"] = bool(out.get("ok") and got == expected)
    out["expected"] = expected
    return out


def _references() -> dict:
    try:
        return json.loads(REFERENCES.read_text())
    except (OSError, ValueError):
        return {}


def run_pipeline(name: str, purpose: str = "") -> dict:
    """등록된 분석 코드(코드 버전)를 그 데이터셋에 다시 돌리고, 기준 결과와 같은지 봅니다."""
    p = CATALOG.get("pipelines", {}).get(name)
    if not p:
        raise KeyError(f"없는 분석 코드입니다: {name}")
    code = (HERE / p["file"]).read_text()
    out = run_analysis(p["dataset"], code, purpose or f"등록된 분석 코드 재실행: {name}", _tool="run_pipeline")
    ref = _references().get(name)
    out["pipeline"] = {"name": name, "title": p["title"], "result": p.get("result"), "figure": p.get("figure"), "code_lines": code.count("\n") + 1}
    if ref:
        got = out.get("fingerprint", {}).get("result")
        out["reference"] = ref
        out["reproduced"] = bool(out.get("ok") and got == ref.get("result") and out["fingerprint"]["code"] == ref.get("code") and out["fingerprint"]["data"] == ref.get("data"))
    return out


def pipeline_code(name: str) -> dict:
    p = CATALOG.get("pipelines", {}).get(name)
    if not p:
        raise KeyError(f"없는 분석 코드입니다: {name}")
    code = (HERE / p["file"]).read_text()
    return {"name": name, "dataset": p["dataset"], "title": p["title"], "code": code, "code_sha": _sha(code)}


def make_references() -> dict:
    """이미지를 만들 때 한 번: 등록된 분석 코드의 기준 결과 지문을 계산해 pipelines/references.json 에 남깁니다."""
    refs = {}
    for name in CATALOG.get("pipelines", {}):
        out = run_pipeline(name, "기준 결과 만들기")
        if not out.get("ok"):
            raise RuntimeError(f"{name} 기준 실행 실패: {out.get('error') or out.get('blocked')}")
        f = out["fingerprint"]
        refs[name] = {"code": f["code"], "data": f["data"], "env": f["env"], "result": f["result"], "environment": f["environment"], "at": time.strftime("%Y-%m-%dT%H:%M:%S")}
    REFERENCES.write_text(json.dumps(refs, ensure_ascii=False, indent=1) + "\n")
    return refs


if __name__ == "__main__":  # 손으로 시험할 때: python3 gateway.py describe itch-behavior
    cmd = sys.argv[1] if len(sys.argv) > 1 else "list"
    if cmd == "list": print(json.dumps(list_datasets(sys.argv[2] if len(sys.argv) > 2 else None), ensure_ascii=False, indent=1))
    elif cmd == "describe": print(json.dumps(describe_dataset(sys.argv[2]), ensure_ascii=False, indent=1))
    elif cmd == "run": print(json.dumps(run_analysis(sys.argv[2], Path(sys.argv[3]).read_text()), ensure_ascii=False, indent=1))
    elif cmd == "pipeline": print(json.dumps(run_pipeline(sys.argv[2]), ensure_ascii=False, indent=1))
    elif cmd == "references": print(json.dumps(make_references(), ensure_ascii=False, indent=1))
