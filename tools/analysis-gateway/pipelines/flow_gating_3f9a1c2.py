# flow-gating 3f9a1c2 — 피부 CD45+ 중 CD4+ T 세포 비율과 세 군 비교(TSLP 원고 Figure 2B).
# 게이트웨이가 DATA(원자료 CSV 경로)와 emit(결과 사전)을 미리 정의해 둡니다. 결과는 집계만 내보냅니다.
import numpy as np
import pandas as pd
from scipy import stats


def r4(x):
    return float(f"{float(x):.4g}")


df = pd.read_csv(DATA)
df["cd4_pct"] = df.cd4_count / df.cd45_count * 100
order = ["vehicle", "MC903", "MC903+anti-TSLP"]
rows, values, errors = [], [], []
for g in order:
    v = df[df.group == g].cd4_pct
    rows.append([g, int(v.count()), r4(v.mean()), r4(v.std()), r4(v.std() / np.sqrt(v.count()))])
    values.append(r4(v.mean())); errors.append(r4(v.std() / np.sqrt(v.count())))
samples = [df[df.group == g].cd4_pct.values for g in order]
anova = stats.f_oneway(*samples)
tk = stats.tukey_hsd(*samples)
pairs = [[order[i], order[j], r4(samples[j].mean() - samples[i].mean()), r4(tk.pvalue[i, j])] for i in range(3) for j in range(i + 1, 3)]
emit({
    "title": "피부 CD4+ T 세포 비율(CD45+ 중 %)",
    "summary": f"CD45+ 중 CD4+ 비율은 vehicle {values[0]}%, MC903 {values[1]}%, MC903+anti-TSLP {values[2]}%. 일원분산분석 p={r4(anova.pvalue)}.",
    "tables": [
        {"title": "군별 비율(%)", "columns": ["군", "n", "평균", "SD", "SEM"], "rows": rows},
        {"title": "Tukey 사후 검정", "columns": ["비교 기준", "대상", "평균 차이(%p)", "p"], "rows": pairs},
    ],
    "chart": {"kind": "bar", "title": "CD4+ T 세포(CD45+ 중 %)", "unit": "%", "labels": order, "values": values, "errors": errors, "error": "SEM"},
    "stats": {"test": "one-way ANOVA + Tukey HSD", "p": r4(anova.pvalue), "F": r4(anova.statistic)},
})
