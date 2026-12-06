# Performance

## HakoniwaCity 기반 중계동

`npm run capture -- --hakoniwa-performance --hardware`를 로컬 Chrome headless에서 실행했다. WebGL 렌더러는 `ANGLE Metal Renderer: Apple M4`였으며, 1920×1080과 픽셀비율 1에서 원본 TakaBounce 후처리를 유지했다. 저사양 전환은 발생하지 않았다.

| 측정 항목 | 초기 OSM 장면 | 건물 및 도로 시설 보강 후 |
|---|---:|---:|
| 페이지 열기부터 산책 시작까지 | 3.54초 | 4.11초 |
| 시작 도로에서 W 이동 | 8.02초, 36.95m | 8.02초, 36.95m |
| 평균 FPS | 60.00 | 60.00 |
| 프레임 간격 중앙값 / 95백분위 | 16.70 / 16.80ms | 16.70 / 16.70ms |
| Three.js 렌더러 텍스처 / 지오메트리 | 270 / 298 | 425 / 447 |
| Chrome JS 힙 관측값 | 약 549MB | 약 679MB |

프레임 간격은 브라우저 `requestAnimationFrame` 콜백으로 측정했다. JS 힙은 Chrome이 보고한 한 시점의 값이며 전체 브라우저 메모리와 GPU 메모리는 포함하지 않는다. 은행사거리 도보 전체, 장시간 메모리 추세, 원본 대비 성능은 별도 측정 항목이다.

## 기존 비교 버전

수직 슬라이스는 정적 절차 생성, 공유 재질, 단일 렌더러, 픽셀비율 상한 1.6, 그림자 맵 1536을 사용한다.

품질 프리셋:

- 데스크톱 기본: `high` — 하드웨어 가속 WebGL2, 픽셀비율 상한 1.6, 1536 그림자 맵
- `medium` — 픽셀비율 상한 1.3, 1024 그림자 맵
- `low` fallback 코드는 남겨 두지만 현재 개발·품질 판단 범위에서는 제외한다.

실측 자동 캡처:

- 환경: 로컬 Google Chrome headless, 1440×900, deviceScaleFactor 1. 캡처 환경은 WebGPU를 사용할 수 없어 WebGL2 fallback으로 확인한다.
- 경로: `npm run capture`
- 측정: 게임 화면에서 1초간 `requestAnimationFrame` 샘플링
- 최근 결과: 캡처 성공, 콘솔/페이지 오류 0건, W 이동 판정 성공. SwiftShader headless FPS는 하드웨어 가속 최종 기준으로 사용하지 않는다. 실제 M4/Chrome GPU 가속 측정은 BrowserOS/일반 Chrome 세션에서 별도 기록한다.

이 절의 수치는 기존 진입점에서 얻은 소프트웨어 렌더링 검증값이다.
