# Test report

## HakoniwaCity 기반 기준 화면

- `npm test` 21개(`tests/phone-booth.test.mjs` 포함)와 `npm run build`가 통과했다.
- M4 Metal Chrome 최종 검증에서 초기 디버그 UI 숨김(`panelHiddenByDefault: true`), NPC/주차 차량 탑승(`boardedTraffic: true`), 상가 실내 미니맵 유지(`minimapStayedOutdoor: true`), `1900`년 시대 전환(현대 차량 숨김 `traffic1900: 0`, 초가지붕·말·마차·황소·옛 간판)을 확인했으며 콘솔 오류는 0건이었다. 캡처는 `48-hakoniwa-clean-hud.png`, `49-hakoniwa-era-1900.png`다.
- M4 Metal Chrome에서 상가 출입문 21곳 배치, `[E] 들어가기`, 3D 매장 실내 이동·점원 대화·진열대 조사·`밖으로 나가기` 복귀를 확인했으며 콘솔 오류는 0건이었다. 캡처는 `47-hakoniwa-shop-interior.png`다.
- M4 Metal Chrome에서 시대전환 시나리오 `1988년의 전화` 5단계(공중전화 접근 → `1988` 시간여행 → 1988년 한정 단서 조사 → `2026` 복귀 → 은행사거리 도착 완료)를 완주했으며 콘솔 오류는 0건이었다. 캡처는 `45-hakoniwa-1988-clue.png`, `46-hakoniwa-1988-complete.png`다.
- M4 Metal Chrome 검증에서 3D 공중전화박스 배치·`[E] 수화기 들기 확인`·숫자 키패드 `1988` 입력·시간여행 후 위치 유지(`positionPreserved: true`)·미지원 연도(`2050`) 안내·`2026` 복귀를 확인했으며 콘솔 오류는 0건이었다. 캡처는 `43-hakoniwa-phone-booth.png`, `44-hakoniwa-phone-ui.png`다.
- M4 Metal Chrome 검증에서 8단계 튜토리얼(`welcome-move` → `look-around` → `alley-explore` → `inspect-shop` → `board-car` → `reach-goal`), 차량 탑승(`E`)·주행(`22 km/h`, `D`)·안전 하차·재탑승, Era Engine `1988` 전환(`1988년` 표기 및 필터)을 확인했으며 콘솔 오류는 0건이었다. 캡처는 `41-hakoniwa-vehicle-driving.png`, `42-hakoniwa-era-1988.png`다.
- 모바일 터치(390×844, `?mobile=1`) Chrome 검증에서 가상 조이스틱 이동(`moved: true`), `달리기` 토글(`runPressed: "true"`), `점프` 입력 및 NPC 한국어 음성(`minjun-letter.mp3`, `voiceOk: true`) 재생을 확인했으며 실패 요청·콘솔 오류는 0건이었다. 캡처는 `39-hakoniwa-mobile-controls.png`다.
- Phase 2 Apple M4 Metal 검증에서 보행자 NPC 48명, 차량 60대(주행+주차), 생활 소품 상호작용 15곳이 동작했고 `테스트 이벤트 — 잃어버린 편지` 4단계(버스정류장 접근 → `E` 키 NPC 대화 → `E` 키 단서 조사 → 은행사거리 도착 완료) 및 21:30 야간 차량 헤드라이트·후미등을 확인했다. 콘솔 오류는 0건이었다. 캡처는 `36-hakoniwa-phase2-living-street.png`~`38-hakoniwa-phase2-night-traffic.png`다.
- `npm run capture -- --hakoniwa-audio-rain --hardware`는 Apple M4 Metal에서 `중계동 산책 시작` 클릭 후 비(`rain`) 날씨 전환, `Rain` 파티클 및 젖은 노면(`splash`) 발걸음 사운드(`playedSteps: 1`, `rms: 0.0383`), 음소거(`rms: 0.000047`), 새로고침 후 음소거 설정 복원(`preferenceRestored: true`)을 확인했으며 콘솔 오류는 0건이었다. 캡처는 `35-hakoniwa-rain-walk.png`다.
- Playwright headless Chrome 검증(`/hakoniwa/`)에서 시작 화면(`출처 및 라이선스` 포함), `V` 키 시점 전환(`follow` → `first` → `quarter` → `orbit`), 인게임 HUD 시간·날씨·시점 표시, `F2` 개발자 모드(`지형 높이`, `FPS`, `드로우`, `폴리곤`), 기본 지역 프리셋(`서울 노원구 중계동`) 등록을 확인했으며 콘솔/페이지 오류는 0건이었다.

- `npm run capture -- --hakoniwa-audio-rain --hardware`는 M4 Chrome에서 사용자 입력 전 오디오가 잠긴 상태, 산책 시작 후 Web Audio 신호 출력, 비 효과 및 젖은 노면에서의 발걸음 이벤트를 확인했다. 최종 믹스의 RMS는 재생 시 약 0.0386, 음소거 후 0.00005 미만이었다. 새로고침 후 음소거 유지와 콘솔 오류 0건을 확인했다. 배경음악 파일이 등록되지 않아 음원 재생 검증은 남아 있다.

- `npm run capture -- --hakoniwa-academy-facade --hardware`는 OSM way `475801082`를 Apple M4 Metal의 동일 카메라에서 두 프리셋으로 렌더링했다. 한국형 프리셋에서만 조적 외벽 재질이 로드됐다. 실제 화면에서 캐노피가 가렸던 1층 간판을 위쪽 외벽 띠로 옮긴 뒤 읽히는 것을 확인했다. 콘솔 오류는 0건이었다.

- `npm run capture -- --hakoniwa-density --hardware`는 Apple M4 Metal에서 같은 카메라로 OSM만 사용한 장면과 Overture를 추가한 장면을 확인했다. 건물은 136개에서 239개로 늘었고 도로는 두 장면 모두 92개였다. 콘솔 오류는 0건이었다. 사진은 `31-hakoniwa-osm-density.png`와 `32-hakoniwa-overture-density.png`다.
- 건물 보강 후 `--hakoniwa-walk --hardware`에서 11개 경유점을 다시 통과했다. 도착 오차 0.295m, 복귀 오차 0m, 콘솔 오류 0건이었다. `npm test` 12개와 `npm run build`가 통과했다.

- `npm run capture -- --hakoniwa-streets --hardware`는 Apple M4 Metal에서 은행사거리 주변에 횡단보도 밴드 4개와 이름이 그려진 정류장 22곳을 확인했다. 은행사거리 정류장 표식은 OSM node `357866896`을 사용한다. 콘솔 오류는 0건이다.
- 도로 시설 추가 후 `npm run capture -- --hakoniwa-walk --hardware`에서 11개 경유점 전체를 다시 통과했다. 도착 오차 0.295m, 복귀 오차 0m, 콘솔 오류 0건이었다. 이 테스트는 시뮬레이션 이동 중 프레임 렌더링을 생략한다.

- `npm run capture -- --hakoniwa-skyline --hardware`는 Apple M4 Metal에서 동일 시점의 능선 표시와 숨김 화면을 비교했다. 원본 Skyline 렌더러에 방위별 고도각 180개를 전달했고, 1,440개 삼각형으로 렌더링됐다. 두 화면의 픽셀이 달랐고 콘솔 오류는 0건이었다.
- `npm run capture -- --hakoniwa-performance --hardware`는 1080p Metal 렌더링 중 8초간 36.95m를 걸었다. 시간 설정을 15:00에서 18:30, 21:30으로 바꾸고 실제 렌더 화면을 캡처했다. 밤에는 발광 설정이 적용된 창문 메시 166개를 확인했다. 콘솔 오류 0건이다.

- `npm run capture -- --hakoniwa-apartment`는 OSM way `1014984086`에 붙인 진로대림아파트 표식이 보이는 지상 시점을 확인했다. 같은 카메라에서 표식 표시와 숨김을 각각 렌더링했다. 콘솔 오류 0건이다. 결과는 `22-hakoniwa-jinro-apartment-plaque.png`, `23-hakoniwa-jinro-apartment-before-plaque.png`다.
- Mapzen 고도를 연결한 뒤 `--hakoniwa-walk`를 재실행했다. W 이동으로 2,793 프레임에서 11개 목표점을 통과했다. 은행사거리 도착 기준점까지 0.295m, 출발점 복귀 오차 0m, 콘솔 오류 0건이었다. 캡처의 GPU 백엔드는 SwiftShader다.

- `npm run capture -- --hakoniwa-episode`는 서울특별시 노원구 중계로14가길 5 앞 도로에서 시작해 임시 캐릭터가 숨겨지고 62개 본의 GLB 캐릭터가 표시되는 것을 확인했다. 은행사거리로 이동한 뒤 도착 안내와 W 입력으로 계속 걷는 동작을 확인했고, Chrome 페이지·콘솔 오류는 0건이었다. 이 검증은 도착 안내를 확인할 때 좌표 이동을 사용했다. 별도로 실행한 전체 보행 검증은 아래에 기록되어 있다. 해당 소스의 `npm test` 10개와 `npm run build`도 통과했다.

- 한국형 프리셋 통합 실행에서 학원 문구 3종과 생활 상가 문구 3종의 간판 재질이 만들어졌고, 출발점 복귀 오차는 0m였다.

- `npm run capture -- --hakoniwa-walk`는 현재 OSM 경로의 목표점 11곳을 원본 엔진의 W 이동, 충돌 및 지면 이동으로 통과했다. 테스트 중 렌더링만 일시 생략하고 끝에서 다시 그렸다. 마지막 목표까지 0.29m, 콘솔 오류 0건이다. 경로는 도로 중심선이며, 교차로 모서리까지의 실제 보행 안전성이나 모든 골목의 통행 여부를 증명하지 않는다. 캡처는 `11-hakoniwa-walk.png`다.

- `npm run capture -- --hakoniwa`는 중계동의 동일한 출발 위치와 시간에 한국어 간판 프리셋과 원본 프리셋을 각각 렌더링했다. 두 실행 모두 건물 136개, 도로 92개, W 입력 이동을 확인했으며 앱·콘솔 오류가 없었다.
- 원본 Three.js r180으로 차량 셰이더가 정상 동작했다. 캡처는 1440×900 헤드리스 Chrome SwiftShader 환경이며 원본 경량 모드가 자동으로 켜졌다. M4 GPU의 본래 품질과 성능, 전체 경로 자유 보행은 이 결과로 검증되지 않는다.
- 원본 저장소의 스모크 테스트와 프로젝트 테스트 5개가 통과했다. 프로젝트의 비교 테스트는 두 프리셋이 같은 지도의 건물과 도로 기하를 보존하는지 확인한다.

- `npm test`: 4 smoke tests pass: route metadata, Korean landmarks, packaged raw OSM evidence, and geometry validation output.
- `npm run build`: Vite production build.
- `npm run data:fetch`: Overpass raw response saved successfully; 247 OSM elements recorded on 2026-12-06.
- Chrome UI smoke check: start screen, 3D scene, start-button audio activation, W movement, Space jump input, and V camera input were observed. The first movement pass exposed an incorrect default yaw; it was corrected to face the first route segment.
- Development verification URL: `/?autostart=1` bypasses the overlay for input testing without changing the normal start-screen flow.
- BrowserOS Neo host was unavailable in the current session. Chrome fallback exposed the initial start screen and 3D scene, but the corrected render requires a fresh browser-host capture.
- `npm run capture`: local Chrome + Playwright verified the start overlay, Three.js renderer, HUD, W movement, and V camera cycling. Captures are stored in `docs/screenshots/01-start-screen.png` through `06-night.png`; the final run reported `movementObserved: true` and `errors: []`. SwiftShader frame timing is diagnostic only.
- The same capture now includes `06-night.png`; three `T` inputs reached `야간 · 21:30`, updating sun/moon balance, street-lamp PointLights, sign emissive intensity, fog, and the night tone. SwiftShader frame timing remains diagnostic only because the target runtime uses hardware acceleration.
- Latest headless capture reported `rendererBackend: WebGL2`, `movementObserved: true`, `missionComplete: true`, `nightLabel: 야간 · 21:30`, `completionToast: 익숙한 거리에도 새로운 풍경이 있습니다.`, and `errors: []`. The renderer factory attempts WebGPU first; this environment's `WebGPURenderer` selected its WebGL2 backend fallback.
