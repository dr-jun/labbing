<div align="center">

# Labbing · Open Core

**3D 가상 연구실 · 16개 도메인 바이오 지식 그래프 · 멀티월 프로젝트 일정·단계 관리 · 서버 측 7×16 RBAC · 결정론적 연구실 Bot · 격리형 재현 분석 게이트웨이**

[![웹사이트](https://img.shields.io/badge/Website-labbing.app%2Fko-2563eb?style=for-the-badge)](https://labbing.app)
[![라이브 데모](https://img.shields.io/badge/Hosted_Demo-demo.labbing.app-10b981?style=for-the-badge)](https://demo.labbing.app)
[![버전](https://img.shields.io/badge/Release-v0.24.0_Open_Core-0f172a?style=for-the-badge)](#v0240-주요-업데이트)
[![라이선스: AGPL-3.0-only](https://img.shields.io/badge/License-AGPL--3.0--only-dc2626?style=for-the-badge)](./LICENSE)

[English](README.md) · **한국어**

<br />

<img src="docs/screenshots/desk-lab.png" alt="Labbing 3D 가상 연구실" width="100%" />

</div>

---

## 개요

**Labbing Open Core**(구 FlyLabs)는 연구실의 **사람, 공간(방), 장비, 시약, 프로토콜, 실험 실행, 데이터셋, 원고, 승인 기록**을 하나의 구조화된 16개 도메인 지식 그래프로 통합하고, 인터랙티브 **3D/2D 가상 연구실**과 역할별·대상별 Bot으로 운영하는 오픈코어 연구실 운영 플랫폼입니다.

기본 실행 언어는 **영어(`en`)**이며, 화면 전환 또는 `?lang=ko` 파라미터로 즉시 한국어를 사용할 수 있습니다.

## `v0.24.0` 주요 업데이트

- **영어 기본 설정 (`en` default)**: 글로벌 연구실·오픈소스 협업을 위해 기본 UI를 영어로 통일하고 한국어 전환을 유지했습니다.
- **프로젝트 멀티월 단계·마감 체크인 (`shared/phases.mjs`, `server/phases.mjs`, `src/Schedule.tsx`)**: 프로젝트별 구간·담당자·마감 임박/지연 체크인 및 기간 연장·완료 처리를 일정 화면과 결정론적 Bot 대화에서 모두 지원합니다.
- **서버 측 보안 및 거버넌스 강화**: 7개 직군 × 16개 영역 서버 필터링(`scope.mjs`), 명시적 행위 정책 게이트(`policy.mjs`), 6종 개인정보 자동 마스킹(`privacy.mjs`), 사람 승인 카드 및 원클릭 되돌리기, 외부 네트워크가 차단된 Python 3.11 재현 분석 샌드박스(`tools/analysis-gateway`)를 포함합니다.
- **Open Core 권리 보호 (`AGPL-3.0-only`)**: 핵심 웹앱·온톨로지·거버넌스·분석 게이트웨이·AI 어댑터 인터페이스는 `AGPL-3.0-only`로 공개하며, 상용 호스팅용 멀티턴 AI 오케스트레이션 프롬프트와 비전 파이프라인은 별도 상용 확장으로 보호합니다.

## 빠른 시작

```bash
git clone https://github.com/dr-jun/labbing.git
cd labbing
npm install
cp .env.example .env
npm run dev
```

- 자동 테스트 실행: `npm test`
- 타입 체크 및 프로덕션 빌드: `npm run build`
- 격리형 Python 분석 게이트웨이: `cd tools/analysis-gateway && python3 http_server.py`

## 라이선스 및 상용 권리 안내

- 본 저장소는 **GNU Affero General Public License v3.0 only (`AGPL-3.0-only`)** 라이선스를 따릅니다([`LICENSE`](./LICENSE) 및 [`NOTICE.md`](./NOTICE.md) 참고).
- `AGPL-3.0-only`에 따라 본 코드를 수정해 네트워크 서비스(SaaS·사내 웹서비스 포함)로 제공하는 경우 수정된 전체 소스 코드를 `AGPL-3.0-only`로 공개해야 합니다.
- 비공개 상용 통합·온프레미스 독점 도입 또는 상용 AI 확장 라이선스가 필요한 기관은 **강성준 박사 (`sjkang89@gmail.com`)**로 문의해 주세요.
