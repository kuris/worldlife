# Runtime screenshots

실제 로컬 Chrome + Playwright 캡처를 보관하는 위치다. 생성 AI 이미지나 참고 사진은 사용하지 않는다.

`npm run capture`가 다음 기본 검증 캡처를 생성한다.

- `01-start-screen.png`: 시작 화면
- `02-third-person.png`: 자동 시작된 3인칭 장면
- `03-first-person.png`: V 전환 후 1인칭 장면
- `04-quarter-view.png`: V 전환 후 쿼터뷰 장면
- `05-walked-route.png`: W 입력 후 실제 이동 장면
- `06-night.png`: T 입력 3회 후 야간 조명·간판 발광 장면

아파트·학원가·날씨별 추가 캡처는 브라우저 런타임 검증을 확장하면서 계속 추가한다.

`npm run capture -- --hakoniwa-episode`로 생성한 원본 엔진 기반 장면은 1440×900 Chrome에서 캡처했다.

- `19-hakoniwa-seoul-life-start.png` 시작 화면
- `20-hakoniwa-walk-episode.png` 은행사거리 도착 안내
- `21-hakoniwa-jinro-daelim-avatar.png` 중계로14가길 5 앞 출발 도로와 기본 GLB 캐릭터

`npm run capture -- --hakoniwa-apartment`는 같은 벽을 같은 지상 시점으로 렌더링한다.

- `22-hakoniwa-jinro-apartment-plaque.png` 진로대림아파트 명칭과 주소 표식 적용
- `23-hakoniwa-jinro-apartment-before-plaque.png` 표식을 숨겼을 때의 원본 외벽과 창호

`npm run capture -- --hakoniwa-skyline --hardware`는 Apple M4 Metal로 같은 시점의 원경을 비교한다.

- `24-hakoniwa-dem-skyline.png` 고도 기반 북동쪽 능선 적용
- `25-hakoniwa-skyline-disabled.png` 능선 메시를 숨긴 비교 장면

`npm run capture -- --hakoniwa-performance --hardware`는 Apple M4 Metal에서 같은 출발 구간을 1920×1080으로 렌더링한다.

- `26-hakoniwa-m4-day.png` 15:00
- `27-hakoniwa-m4-sunset.png` 18:30
- `28-hakoniwa-m4-night.png` 21:30

`npm run capture -- --hakoniwa-streets --hardware`는 은행사거리의 도로 연결과 버스정류장을 캡처한다.

- `29-hakoniwa-eunhaeng-crossroads.png` 네 방향 횡단보도와 한국형 중앙선
- `30-hakoniwa-eunhaeng-bus-stop.png` OSM에 등록된 은행사거리 정류장 명칭

`npm run capture -- --hakoniwa-density --hardware`는 은행사거리 동쪽에서 동일 카메라로 두 건물 데이터 구성을 비교한다.

- `31-hakoniwa-osm-density.png` OSM 건물 136개
- `32-hakoniwa-overture-density.png` Overture 보강 후 건물 239개

`npm run capture -- --hakoniwa-academy-facade --hardware`는 은행사거리 상업 건물을 동일한 거리 시점에서 비교한다.

- `33-hakoniwa-original-commercial.png` 원본 프리셋
- `34-hakoniwa-academy-facade.png` 한국형 외벽과 층별 가상 간판

`npm run capture -- --hakoniwa-audio-rain --hardware`는 M4 Chrome에서 빗줄기와 젖은 노면을 렌더링하고 오디오 출력을 확인한다.

- `35-hakoniwa-rain-walk.png` 중계로14가길에서 비 오는 날 산책

Phase 2 도시 생활감·상호작용·미스터리 테스트 M4 Chrome 검증:

- `36-hakoniwa-phase2-living-street.png` 중계동 보행자·차량·생활 소품 및 미스터리 테스트 시작
- `37-hakoniwa-phase2-npc-dialog.png` `E` 키 NPC 대화창 및 3단계 단서 안내
- `38-hakoniwa-phase2-night-traffic.png` 21:30 야간 차량 헤드라이트·후미등 및 테스트 이벤트 완료
