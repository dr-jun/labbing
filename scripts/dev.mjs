// 개발용: API 서버(4311)와 화면 서버(4310)를 함께 띄웁니다.
import { spawn } from 'node:child_process';
const run = (cmd, args) => spawn(cmd, args, { stdio: 'inherit', env: process.env });
const api = run('node', ['--env-file-if-exists=.env', 'server/index.mjs']), web = run('npx', ['vite']);
const stop = () => { api.kill(); web.kill(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
