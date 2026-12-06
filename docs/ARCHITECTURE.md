# Architecture

## HakoniwaCity 기반

`hakoniwa/seoul-entry.js`가 정적 서울 지역 데이터를 `junggye-data.js`를 통해 원본 입력 형식으로 변환하고 원본 앱을 부팅한다. 건물, 도시 장식, 지형 처리, 카메라, 캐릭터 입력과 렌더링은 원본 모듈이 담당한다. 한국어 간판 프리셋은 `public/hakoniwa/presets/`에 별도 보관한다. Vite는 기존 구현과 원본 기반 앱을 독립 진입점으로 빌드한다.

## 기존 구현 비교용

`data/nowon/junggye/route.json`은 위경도 기반 정적 월드 패키지다. `src/main.js`가 서울 좌표를 로컬 미터 좌표로 변환하고, 도로·건물·가로수·표지판·캐릭터를 동일 Scene에 생성한다. 카메라·입력·미니맵·HUD는 같은 프레임 루프에서 상태를 공유한다.

렌더링은 단일 `THREE.Scene`·`WebGLRenderer`·animation loop를 사용한다. 외벽·도로·보도·한글 간판은 CanvasTexture로 생성하며, 도로 스트립은 경로별 UV로 반복 표면 타일을 적용한다. OSM 핵심 건물과 구분되는 인접 맥락 건물은 익명 절차 생성으로 관리한다.

다음 단계의 분리 경계: `map-data`, `world-builders`, `player-controller`, `camera-rig`, `weather`, `ui`.

현재 카메라 모드·날씨·시간대는 `localStorage`의 `seoullife-settings`에 저장되어 다음 실행에서도 복원된다.
