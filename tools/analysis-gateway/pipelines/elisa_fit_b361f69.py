# elisa-fit b361f69 — ELISA 4PL 표준곡선 적합과 군 비교(TSLP 원고 Figure 1A).
# 게이트웨이가 DATA(원자료 CSV 경로)와 emit(결과 사전)을 미리 정의해 둡니다. 결과는 집계만 내보냅니다.
import numpy as np
import pandas as pd
from scipy import optimize, stats


def r4(x):
    return float(f"{float(x):.4g}")


def four_pl(x, a, b, c, d):
    return d + (a - d) / (1 + (x / c) ** b)


df = pd.read_csv(DATA)
df["od"] = df[["od450_rep1", "od450_rep2"]].mean(axis=1)
std = df[df.kind.isin(["standard", "blank"])].copy()
std["conc"] = std.std_conc_pg_ml.astype(float)
p0 = [std.od.min(), 1.0, float(std.conc[std.conc > 0].median()), std.od.max()]
(a, b, c, d), _ = optimize.curve_fit(four_pl, std.conc.values, std.od.values, p0=p0, maxfev=20000)
fit = four_pl(std.conc.values, a, b, c, d)
r2 = 1 - float(np.sum((std.od - fit) ** 2) / np.sum((std.od - std.od.mean()) ** 2))

smp = df[df.kind == "sample"].copy()
y = smp.od.clip(lower=a * 1.001, upper=d * 0.999)
smp["conc"] = c * ((a - d) / (y - d) - 1) ** (1 / b)
groups = ["vehicle", "MC903"]
rows, labels, values, errors, ns = [], [], [], [], []
for g in groups:
    v = smp[smp.group == g].conc
    rows.append([g, int(v.count()), r4(v.mean()), r4(v.std()), r4(v.std() / np.sqrt(v.count()))])
    labels.append(g); values.append(r4(v.mean())); errors.append(r4(v.std() / np.sqrt(v.count()))); ns.append(int(v.count()))
t = stats.ttest_ind(smp[smp.group == "MC903"].conc, smp[smp.group == "vehicle"].conc, equal_var=False)
fold = smp[smp.group == "MC903"].conc.mean() / smp[smp.group == "vehicle"].conc.mean()
emit({
    "title": "혈청 TSLP 농도(4PL 표준곡선)",
    "summary": f"MC903 군 TSLP {r4(values[1])} pg/mL, vehicle {r4(values[0])} pg/mL(약 {r4(fold)}배, Welch t-검정 p={r4(t.pvalue)}). 표준곡선 R²={r4(r2)}.",
    "tables": [
        {"title": "군별 농도(pg/mL)", "columns": ["군", "n", "평균", "SD", "SEM"], "rows": rows},
        {"title": "4PL 표준곡선", "columns": ["최소 OD", "기울기", "EC50(pg/mL)", "최대 OD", "R²"], "rows": [[r4(a), r4(b), r4(c), r4(d), r4(r2)]]},
    ],
    "chart": {"kind": "bar", "title": "혈청 TSLP", "unit": "pg/mL", "labels": labels, "values": values, "errors": errors, "error": "SEM"},
    "stats": {"test": "Welch t-test", "p": r4(t.pvalue), "t": r4(t.statistic), "fold_change": r4(fold)},
})
