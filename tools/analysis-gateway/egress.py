"""
출구 검사. 분석 결과가 랩 밖(외부 모델)으로 나가기 전에 원자료나 식별 정보가 섞였는지 봅니다.
통과하지 못하면 결과 대신 막은 이유만 돌려줍니다(이유에도 원자료 값은 넣지 않습니다).
"""
from __future__ import annotations

import json
import re

MAX_BYTES = 20_000          # 결과 크기 한도
MAX_LIST = 40               # 숫자 목록·레코드 목록의 최대 길이(넘으면 원자료를 통째로 꺼낸 것으로 봅니다)
COUNT_KEYS = re.compile(r"^(n|count|size|n_[a-z_]+|[a-z_]+_n|freq|빈도|개수|수)$", re.I)


def _walk(obj, path="$"):
    """(경로, 값) 을 깊이 우선으로 돌려줍니다."""
    yield path, obj
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from _walk(v, f"{path}.{k}")
    elif isinstance(obj, list):
        for i, v in enumerate(obj):
            yield from _walk(v, f"{path}[{i}]")


def check(result, identifiers: set[str], min_cell: int) -> tuple[bool, str]:
    """
    result: 분석 코드가 emit() 으로 낸 값
    identifiers: 원자료의 식별자 값 집합(개체 번호, 환자 코드 등)
    min_cell: 집계 칸의 최소 개체 수
    돌려주는 값: (통과 여부, 이유)
    """
    try:
        text = json.dumps(result, ensure_ascii=False, allow_nan=True)
    except (TypeError, ValueError):
        return False, "결과를 JSON 으로 바꿀 수 없습니다. 숫자·문자열·목록·사전만 emit() 하십시오."
    if len(text.encode()) > MAX_BYTES:
        return False, f"결과가 {MAX_BYTES // 1000}KB 를 넘습니다. 집계한 값만 내보내십시오."

    for path, v in _walk(result):
        # ① 식별자 값이 그대로 들어 있으면 막습니다(문자열 안에 섞여 있어도).
        if isinstance(v, str):
            for ident in identifiers:
                if ident and ident in v:
                    return False, f"{path} 에 원자료의 식별자 값이 들어 있습니다. 개체·환자 단위 값은 내보낼 수 없습니다."
        if isinstance(v, dict):
            for k in v.keys():
                if any(ident and ident in str(k) for ident in identifiers):
                    return False, f"{path} 의 키에 원자료의 식별자 값이 들어 있습니다."
            # ② 집계 칸의 개체 수가 기준보다 작으면 막습니다(숫자 하나 · 숫자 목록 모두).
            for k, x in v.items():
                if not COUNT_KEYS.match(str(k)):
                    continue
                nums = x if isinstance(x, list) else [x]
                for y in nums:
                    if isinstance(y, (int, float)) and not isinstance(y, bool) and 0 < y < min_cell:
                        return False, f"{path}.{k} 가 {min_cell} 보다 작은 집단의 값입니다. 다시 식별될 수 있어 내보낼 수 없습니다."
            # ②-1 표(columns · rows): 개수 열(n 등)의 값도 같은 기준으로 봅니다(2026-12-04).
            if isinstance(v.get("columns"), list) and isinstance(v.get("rows"), list):
                idx = [i for i, c in enumerate(v["columns"]) if COUNT_KEYS.match(str(c))]
                for r in v["rows"]:
                    if isinstance(r, list):
                        for i in idx:
                            y = r[i] if i < len(r) else None
                            if isinstance(y, (int, float)) and not isinstance(y, bool) and 0 < y < min_cell:
                                return False, f"{path} 표의 '{v['columns'][i]}' 열에 {min_cell} 보다 작은 집단이 있습니다. 다시 식별될 수 있어 내보낼 수 없습니다."
        # ③ 긴 숫자 목록이나 레코드 목록은 원자료를 통째로 꺼낸 것으로 봅니다.
        if isinstance(v, list) and len(v) > MAX_LIST:
            return False, f"{path} 가 길이 {len(v)} 의 목록입니다. 행 단위 값은 내보낼 수 없습니다. 요약 통계나 구간별 개수로 바꾸십시오."
        if isinstance(v, list) and v and all(isinstance(r, dict) for r in v):
            counted = [r for r in v if any(COUNT_KEYS.match(str(k)) for k in r.keys())]
            if len(v) > 12 and len(counted) < len(v):
                return False, f"{path} 가 개수 열 없는 표({len(v)}행)입니다. 행 단위 표는 내보낼 수 없습니다. 집단별 개수(n)와 함께 집계하십시오."
    return True, "통과"
