"""
시연용 원자료 두 개를 만듭니다(가상 데이터). 실제 랩에서는 이 자리에 원자료 경로를 catalog.json 에 적습니다.
- itch-behavior: 가려움 모델 동물 48마리의 긁기 횟수·척수 c-Fos 세포 수(약물 세 군)
- skin-biopsy: 아토피 환자·대조군 30명의 가려움 점수와 IL-31 농도(사람 유래, 최소 집단 10)
"""
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
rng = np.random.default_rng(20261114)
(HERE / "data").mkdir(exist_ok=True)

rows = []
for i in range(48):
    group = ["vehicle", "compound_A", "compound_B"][i % 3]
    base = {"vehicle": 142, "compound_A": 96, "compound_B": 121}[group]
    bouts = max(0, int(rng.normal(base, 24)))
    rows.append({"animal_id": f"M23-{i + 101:03d}", "group": group, "sex": "F" if i % 2 else "M", "batch": f"B{i // 16 + 1}",
                 "weight_g": round(float(rng.normal(24, 2.2)), 1), "scratch_bouts_30min": bouts,
                 "cfos_cells_dh": int(max(0, rng.normal(bouts * 0.42 + 8, 7)))})
pd.DataFrame(rows).to_csv(HERE / "data/itch_behavior.csv", index=False)

rows = []
for i in range(30):
    dx = "atopic_dermatitis" if i < 18 else "control"
    nrs = float(np.clip(rng.normal(6.4 if dx != "control" else 1.2, 1.6), 0, 10))
    rows.append({"patient_code": f"GAON-AD-{i + 7001}", "diagnosis": dx, "sex": "F" if i % 3 else "M", "age": int(rng.normal(34, 9)),
                 "itch_nrs": round(nrs, 1), "il31_pg_ml": round(float(max(0.5, rng.normal(18 + nrs * 4.1, 6))), 1)})
pd.DataFrame(rows).to_csv(HERE / "data/skin_biopsy.csv", index=False)
print("만들었습니다:", sorted(p.name for p in (HERE / "data").iterdir()))

# ---- 2026-12-04 데모(demo.labbing.app) 피부 면역 연구실의 원자료 두 개. 앞의 두 파일이 그대로 나오도록 난수 생성기를 따로 씁니다. ----
# - tslp-elisa(D-0379): MC903 아토피 모델 혈청 TSLP ELISA 한 판(표준 8점 + 공백, 시료 16마리, 모두 2반복)
# - skin-flow(D-1181): 피부 소화 뒤 유세포 분석(Cytek Aurora) 18마리, 세 군 · 두 배치
rng2 = np.random.default_rng(20261204)


def four_pl(x, a, b, c, d):
    return d + (a - d) / (1 + (x / c) ** b)


A, B, C, D = 2.85, 1.18, 260.0, 0.055  # 최대 OD, 기울기, EC50(pg/mL), 최소 OD
rows = []
for i, conc in enumerate([2000, 1000, 500, 250, 125, 62.5, 31.25, 15.6, 0.0]):
    od = four_pl(conc, D, B, C, A) if conc else D
    rows.append({"plate": "TEL-1958-P1", "well": f"{'ABCDEFGH'[i % 8]}{1 + i // 8}", "kind": "blank" if conc == 0 else "standard", "group": "", "mouse_id": "",
                 "std_conc_pg_ml": conc, "od450_rep1": round(float(od * rng2.normal(1, 0.025)), 4), "od450_rep2": round(float(od * rng2.normal(1, 0.025)), 4)})
for j in range(16):
    group = "vehicle" if j < 8 else "MC903"
    true = float(max(5.0, rng2.normal(32 if group == "vehicle" else 430, 9 if group == "vehicle" else 95)))
    od = four_pl(true, D, B, C, A)
    rows.append({"plate": "TEL-1958-P1", "well": f"{'ABCDEFGH'[j % 8]}{3 + j // 8}", "kind": "sample", "group": group, "mouse_id": f"S26-0605-{j + 1:02d}",
                 "std_conc_pg_ml": "", "od450_rep1": round(float(od * rng2.normal(1, 0.03)), 4), "od450_rep2": round(float(od * rng2.normal(1, 0.03)), 4)})
pd.DataFrame(rows).to_csv(HERE / "data/tslp_elisa.csv", index=False)

rows = []
for i in range(18):
    group = ["vehicle", "MC903", "MC903+anti-TSLP"][i // 6]
    # 2026-12-10: MC903군 평균이 41.2%가 되도록(데모 이야기 "같은 세포로 다시 찍었더니 41% → 18%", 사용자 의견). 예전 값 27.0 → 평균 26.2%.
    pct = {"vehicle": 11.5, "MC903": 42.0, "MC903+anti-TSLP": 16.5}[group]
    live = int(rng2.normal(182000, 21000))
    cd45 = int(live * float(np.clip(rng2.normal(0.21 if group == "vehicle" else 0.33, 0.03), 0.08, 0.6)))
    cd4 = int(cd45 * float(np.clip(rng2.normal(pct, 2.6), 3, 60)) / 100)
    rows.append({"mouse_id": f"S26-1853-{i + 1:02d}", "group": group, "batch": f"B{i % 2 + 1}", "live_cells": live, "cd45_count": cd45, "cd4_count": cd4})
pd.DataFrame(rows).to_csv(HERE / "data/skin_flow.csv", index=False)
print("데모 원자료도 만들었습니다:", "tslp_elisa.csv", "skin_flow.csv")
