# Labbing 분석 게이트웨이(공개 서비스용, 2026-12-04 v2).
# 패키지는 Debian bookworm 저장소의 고정된 판만 씁니다(재현성: 같은 이미지면 같은 판).
FROM debian:bookworm-slim

RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 python3-pandas python3-scipy python3-statsmodels python3-seccomp ca-certificates \
 && rm -rf /var/lib/apt/lists/*

WORKDIR /srv/gateway
COPY gateway.py egress.py http_server.py sandbox_child.py catalog.json ./
COPY pipelines ./pipelines
COPY data ./data
# 원자료 폴더는 root 만 읽습니다. 분석 코드는 그 실행에 필요한 한 파일의 읽기 전용 사본만 받습니다.
RUN chmod 755 /srv/gateway && chmod 700 data && chmod 600 data/* \
 && mkdir -p audit && chmod 700 audit \
 && python3 -B gateway.py references > /dev/null \
 && chmod 644 pipelines/*.py pipelines/references.json sandbox_child.py

ENV ANALYSIS_HOST=0.0.0.0 \
    ANALYSIS_PYTHON=/usr/bin/python3 \
    PYTHONUNBUFFERED=1
EXPOSE 8080
CMD ["python3", "-B", "http_server.py"]
