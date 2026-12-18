# Labbing 공개 데모 서버. 서버는 Node 내장 모듈만 쓰므로 설치할 패키지가 없습니다.
# 화면(dist)은 올리기 전에 `npm run build`로 만들어 검증한 것을 그대로 담습니다(컨테이너 안에서 다시 빌드하지 않습니다).
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 LABBING_PUBLIC=1 LABBING_DATA_DIR=/tmp/labbing TZ=Asia/Seoul
COPY package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node shared ./shared
COPY --chown=node:node dist ./dist
USER node
EXPOSE 8080
# 메모리 2GiB 가운데 글자 · 객체에 1.3GiB까지 씁니다(풀어 놓은 연구실 기록을 몇 개 들고 있습니다).
CMD ["node", "--max-old-space-size=1300", "server/index.mjs"]
