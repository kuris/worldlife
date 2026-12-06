# Source integration study

## HakoniwaCity 기반 전환

한국형 간판 추가 작업의 원본 사본 변경은 `src/spec.js`의 OSM 건물 용도 보존, `src/buildings.js`의 지역별 문자열 선택 및 기존 간판 슬롯 활성화, `src/textures.js`의 한글 글꼴 선택이다. 지역 규칙과 어휘는 원본 사본 밖의 `hakoniwa/korean-signs.js` 및 한국형 프리셋에 있다.

진로대림아파트 표식은 원본 `buildBuildings`가 고르는 도로 방향 정면에 부착한다. 표식의 생성은 `hakoniwa/apartment-plaques.js`가 담당하고, 적용할 OSM 건물 ID와 주소는 한국형 프리셋에 둔다.

원본 `junctions.js`의 도로 끝점 탐색에 OSM 공유 노드를 연결했다. `ground.js`는 원본 노면 질감과 횡단보도 생성 규칙을 바탕으로 한국형 황색 중앙선과 우측통행 정지선을 그린다. 정류장은 원본 `scatter.js`의 메시와 도로변 배치 규칙을 재사용하고, 텍스처에 OSM 이름을 그린다.

중계동 밀도를 보강하기 위해 Overture Buildings `2026-11-18.0`의 외곽선 103개를 추가했다. 필터와 데이터 출처는 `scripts/prepare_junggye_footprints.py`와 `data/nowon/junggye/buildings-supplement.json`에 있다. 기존 HakoniwaCity의 지면·외벽·옥상·충돌 생성 경로를 사용한다. 개발자 건물 정보에는 OSM과 Overture 식별자를 구분해 표시한다.

환경음은 서울트레인 `src/audio/dsp.js`의 노이즈, 필터, 루프, 짧은 타격음 생성과 `src/audio/bank-nature.js`의 참새 합성을 직접 재사용한다. `hakoniwa/street-audio.js`가 플레이어 주변과 날씨에 따라 믹싱하며, HakoniwaCity의 `play.js`는 실제 이동 거리와 표면 유형을 전달한다. 기존 서울트레인 MP3 및 음성 에셋은 이 재사용 범위에 포함되지 않는다.

새 `/hakoniwa/` 페이지는 원본 커밋 `a3c19d095327aef0816ec8d535e0522e7f3f0c46`의 전체 `src/`에서 도시 생성, 렌더링, 이동, 충돌, 카메라와 원본 설정 UI를 실행한다. 원본 저장소는 변경하지 않았다. 로컬 사본의 `app.js`에는 임베딩 페이지가 기본 프리셋을 선택하고 추가 프리셋을 등록하는 연결점만 추가했다. HakoniwaCity는 원본 버전인 Three.js r180으로 고정했다. 기존 구현의 r187에서는 원본 차량의 정점 색 셰이더가 컴파일되지 않아 두 진입점의 Three.js 버전을 분리했다.

`hakoniwa/junggye-data.js`는 ODbL OSM 스냅샷을 원본 `hakoniwa-raw-v1` 형식으로 변환한다. 원본 좌표 변환과 클리핑을 사용하고, 920m 지역에는 정적 고도 격자와 원경 프로필을 원본 입력으로 전달한다. 원경 메시와 거리 색상은 원본 `hakoniwa/src/world.js`의 Skyline 렌더러가 처리한다. `korean-city.json`은 원본 도시 프리셋을 상속해 가상 간판 텍스트를 한글로 교체한다.

원본 MIT 라이선스와 에셋 고지는 `public/hakoniwa/`에 있다. Takanyan 캐릭터는 고지상 재사용 대상에서 제외되어 있다.

`/hakoniwa/`의 기본 캐릭터는 Worldhood에 포함된 Quaternius CC0 1.0 후드티 모델과 모션 팩이다. `hakoniwa/default-avatar.js`는 두 GLB를 불러오고, 원본 `hakoniwa/src/play.js`의 캐릭터 로더에 별도 모션을 전달한다. 크기 보정, 애니메이션 블렌딩, 이동·점프 물리, 카메라 추적은 HakoniwaCity 코드가 담당한다. 이 팩에는 Idle, Walk, Run이 있고 Jump 클립은 없다. 이 경우 원본 점프 물리와 기본 애니메이션 대체 동작을 사용한다.

## 기존 비교 버전의 직접 이식 기록

재점검 직전 런타임은 세 저장소의 구조를 참고한 자체 구현이었다. 아래 항목부터 원본 소스와 모델을 실제 런타임에서 사용한다.

| 원본 | 직접 사용 및 연결 |
|---|---|
| Seoultrain `be2587a7d87866c3bfe2b49a0dd74553eb486831` | `src/vegetation/{treegen,textures,atlas}.js` 및 `src/core/rng.js`를 `src/vendor/seoultrain/`에 보관한다. 원본 나뭇가지 메시와 잎 아틀라스를 중계동 전 구간 가로수에 사용한다. 아틀라스의 적색 채널 휘도를 현재 표준 재질용 RGB로 변환하는 연결 코드만 추가했다. |
| HakoniwaCity `a3c19d095327aef0816ec8d535e0522e7f3f0c46` | `src/style/follow-rig.mjs`를 그대로 사용한다. `src/play.js`의 GLB 로더 및 이동 루프는 렌더러, 후처리, 월드 계약과 결합되어 있어 그대로 이식하지 않았다. 현재 GLB 연결 코드는 기존 씬과 Worldhood의 별도 모션 팩을 사용한다. |
| Worldhood `6207af31e4e5f68fd86eb018ddf1b4fe95a275a4` | `public/models/people/M_Casual_Hoodie.glb.gz` 및 `anims.glb.gz` 원본을 사용한다. Worldhood `NOTICE.md`에 따르면 두 에셋은 Quaternius의 CC0 1.0 모델 및 모션이다. |

서울트레인의 `src/structures/seoul-skyline.js`, `buildkit.js`, `writer.js`를 이식했다. 지정된 아파트는 원본 `buildRiversideApartment`의 발코니·계단실·옥상 메시를 사용한다. 원본 노드 재질 전체는 아직 연결하지 않았으며, 현재 어댑터는 서울트레인 메시의 정점 색을 표준 재질에 전달한다.

Worldhood의 `src/sky.js`와 `city-style.js`를 가져와 WebGL2에서 구름·대기 셰이더를 사용한다. WebGPU에서는 Three.js SkyMesh를 사용한다. Worldhood의 `road-surface.js`는 표면 질감과 차량 진동을 조회하는 모듈이며, `crossing-markings.js`는 도로 그래프에서 횡단보도 면을 만들고 교차 구간의 연석을 자른다. 현재 간략화된 도로 데이터에 필요한 차선 연결 및 횡단보도 식별이 부족해 해당 도로 모듈은 아직 이식하지 않았다.

로컬 Overpass 응답에 건물 태그가 있는 요소 151개가 있었지만, 기존 씬은 이 응답을 건물 배치에 사용하지 않았다. 이제 닫힌 건물 way의 외곽선을 투영하고 높이 및 층수 태그를 우선 적용한다. 수동 랜드마크와 중심 위치가 중복되는 외곽선은 제외한다. 새 외곽선에는 아직 충돌체와 유형별 상세 외벽이 없다.

분석 기준 커밋:

| 프로젝트 | 커밋 | 라이선스 | 채택 방향 |
|---|---|---|---|
| HakoniwaCity | `a3c19d095327aef0816ec8d535e0522e7f3f0c46` | MIT | `src/geo.js`, `world.js`, `play.js`의 지도-월드-이동 분리 구조와 W/A/S/D·Shift·Space 경험을 기준으로 삼는다. `src/textures.js`와 `src/buildings.js`의 CanvasTexture·반복 타일·레이어드 창문/간판 패턴도 참조한다. |
| Seoultrain | `be2587a7d87866c3bfe2b49a0dd74553eb486831` | MIT | `src/render`, `src/structures`, `src/vegetation`, `src/audio`의 절차적 서울 톤·조명·날씨·인스턴싱 아이디어를 선별 이식한다. |
| Worldhood | shallow clone `HEAD` (2026-12-06 확인) | MIT | `scripts/city-*`, `scripts/build-data.mjs`, 교통·도시 데이터 파이프라인과 도시별 정적 패키징 방식을 참고한다. |

## 결론

현재 구현은 세 프로젝트를 iframe으로 연결하지 않는다. Three.js 한 개의 Scene·renderer·animation loop 안에서, HakoniwaCity의 자유 이동을 기준으로 서울트레인의 한국형 색감·절차적 건물과 Worldhood의 정적 도시 데이터 패키징 방향을 결합했다. 다음 단계에서 HakoniwaCity의 실제 `play.js` 충돌/점프 루틴과 Worldhood의 OSM 건물 footprint 변환을 모듈 단위로 이식한다.

원본 소스는 `/private/tmp/seoullife-source/`에 보관되며 이 프로젝트에는 라이선스 검토 없이 에셋을 복사하지 않았다.

서울트레인의 `src/render/pipeline.js`처럼 런타임에서 WebGPU를 우선 시도하고, 초기화 실패 또는 미지원 브라우저에서는 WebGL2로 자동 fallback하도록 `src/main.js`의 renderer factory를 구성했다. 현재 headless Chrome 캡처는 WebGL2 fallback 경로를 검증하고, 일반 M4 Chrome에서는 WebGPU 경로를 우선 사용한다.

## HakoniwaCity 건물 텍스처/텍스트 렌더링 적용 기록

HakoniwaCity의 `src/textures.js`는 외부 이미지 없이 Canvas2D로 고해상도 타일을 만들고 `THREE.SRGBColorSpace`, RepeatWrapping, anisotropy를 설정한다. `signTexture()`는 배경 그라디언트·테두리·그림자·세로쓰기까지 캔버스에서 처리하고, `windowAtlasTexture()`는 커튼·블라인드·실내등이 들어간 창문 아틀라스를 만든다. `src/buildings.js`는 이 텍스처를 한 베이/한 층 단위로 반복하며 창문 뒤 실내, 유리, 창틀, 문턱을 별도 레이어로 구성한다.

SEOUL LIFE의 `src/main.js`에는 이 중 경량 웹게임에 적합한 부분을 적용했다. 상가·학원·아파트 외벽은 2배 해상도 CanvasTexture에 색상 그라디언트, 미세 표면 편차, 창/간판 반복 패턴을 그린 뒤 RepeatWrapping으로 건물 면에 반복한다. 한글 간판은 2배 캔버스, 외곽선, 밝기 그라디언트, 시스템 한글 폰트 폴백을 사용한다. 아파트 창에는 공유 CanvasTexture 아틀라스의 커튼·소파/램프·식물·블라인드 셀을 선택해 평면 유리 레이어로 배치했다. 하코니와의 커스텀 실내 셰이더는 성능 측정 결과를 본 뒤 후속 단계에서 검토한다.
