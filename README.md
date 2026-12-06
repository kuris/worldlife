# SEOUL LIFE

HakoniwaCity 기반 중계동 버전은 개발 서버의 `/hakoniwa/`에서 실행합니다. `/hakoniwa/?theme=original`은 같은 지도에 원본 일본 도시 테마를 적용하고, `/hakoniwa/?upstream=1`은 원본 시작 도구로 들어갑니다. 기존 SEOUL LIFE는 `/`에 남겨 비교할 수 있습니다.

첫 화면의 **중계동 산책 시작**을 누르면 진로대림아파트 앞에서 시작합니다. 미니맵의 **경로 안내**로 안내선을 숨길 수 있으며, 은행사거리에 도착한 뒤에도 계속 이동할 수 있습니다.

전환 전 프로젝트의 소스, 데이터, 문서, 실행 산출물은 `backups/seoullife-before-hakoniwa.tar.gz`에 보관했습니다. 두 브라우저 진입점은 `npm run build`로 함께 빌드됩니다.

실제 OpenStreetMap 도로·건물 위치를 기준으로 만든 Three.js 생활형 산책 게임입니다. 첫 수직 슬라이스는 서울 노원구 중계동의 중계진로유통조합아파트 주변에서 은행사거리 방향으로 이어집니다. 현재 품질 기준은 서울트레인처럼 데스크톱 하드웨어 가속(WebGPU 우선, WebGL2 폴백) 환경입니다.

## 실행

```bash
npm install
npm run dev
```

`npm run build`, `npm run preview`, `npm test`도 제공합니다.

## 조작

WASD 이동, Shift 달리기, 마우스 드래그 카메라 회전, V 시점 전환(3인칭/1인칭/쿼터뷰), T 시간·날씨 분위기, R 시작점 복귀.

현재 단계는 독립적인 절차 생성 수직 슬라이스입니다. 원본 프로젝트는 `/private/tmp/seoullife-source`에 읽기 전용 분석 대상으로 확보했으며 이 저장소에는 복사하지 않았습니다.

지도 데이터는 OSM/ODbL을 따르며 `data/nowon/junggye/route.json`에 출처와 단순화 사실을 기록했습니다.
