// 도크 · 온톨로지 작업을 따로 확인할 때 쓰는 빌드 설정입니다(0.15.0 작업 중에 연구실 화면을 다른 사람이 고치는 동안).
// LAB_STUB=1을 주면 연구실 화면을 0.14.0 판(scripts/stubs/Lab014.tsx)으로 바꿔 묶습니다. 평소 빌드(vite.config.ts)에는 영향이 없습니다.
// 사용법: LAB_STUB=1 npx vite build --config vite.dock.config.ts --outDir dist-dock
import path from 'node:path';
import { defineConfig, mergeConfig } from 'vite';
import base from './vite.config';

export default mergeConfig(base, defineConfig({
  plugins: [{
    name: 'lab-stub', enforce: 'pre',
    resolveId(source: string, importer?: string) {
      if (!process.env.LAB_STUB || !importer?.endsWith('/src/App.tsx')) return;
      if (source === './Lab') return path.resolve('scripts/stubs/Lab014.tsx');
      // 0.17.0: 틀이 왼쪽 메뉴의 숫자를 셀 때 쓰는 연구실 계산도 함께 바꿉니다.
      if (source === './lab/scene') return path.resolve('scripts/stubs/scene014.ts');
    }
  }]
}));
