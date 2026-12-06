# Map data

출처는 OpenStreetMap Overpass API와 Nominatim이다. 시작점은 `중계로14가길 5` 주변 좌표 `37.6485385, 127.0817154`이며, 목적지 경로는 중계로17길·중계로19길·중계로20길 및 한글비석로 주변을 따라 단순화했다. OSM 응답은 ODbL 1.0이며 게임 데이터는 동일 좌표를 로컬 정적 JSON으로 패키징한다.

현재 경로는 수직 슬라이스용 단순화 데이터다. 전체 지역 확장 전에 Overpass 원본 응답을 재생성 스크립트로 저장하고, 건물 footprint·층수·횡단보도·신호등·고도 검증을 추가한다.

재생성 명령은 `npm run data:fetch`다. 이 명령은 `data/nowon/junggye/raw/`에 원본 응답과 수집 메타데이터를 저장하며, 게임 브라우저는 raw API를 직접 호출하지 않는다.

`npm run validate`는 `data/nowon/junggye/validation.json`을 생성한다. 현재 결과는 8개 경로 점의 7개 연결 구간, 시작점 도로 거리 0.05m, 종료점 도로 거리 0m, 유효하지 않은 건물 0개다. 건물은 수직 슬라이스용 단순화 footprint이므로 실제 확장 시 원본 OSM footprint polygon 검증을 추가한다.
# OSM 보조 도로망

로컬 원본 응답의 도로 96개를 장면의 보조 도로망으로 사용한다. `src/osm-roads.js`는 OSM 도로 형상과 폭 태그를 읽고, 폭이 없으면 차선 수나 도로 등급으로 추정한다. 기존 안내 경로와 기존 도로 스트립은 위에 유지한다. 교차하는 OSM 차도 위에서 안내 도로의 인도·연석·중앙선을 분리한다. 평행한 도로 중심선은 중복 가능성이 있어 분리 기준에서 제외한다. 차도 메시 자체의 합집합과 교차로 코너 형상은 아직 적용하지 않았다. 

`npm run data:fetch -- --land-use`는 기존 도로·건물 스냅샷과 별개로 공원·놀이터·주차장 면을 수집한다. 이번 응답에는 충숙근린공원과 양지근린공원, 놀이터 4곳이 있다. 지면 용도는 OSM을 따르며 수목 16그루의 개별 위치는 공원 외곽선 안에 연출한 것이다. 결과에 주차장 외곽선이 없어 빈 공간을 주차장으로 처리하지 않았다.
# 은행사거리 목적지 검증

출발지 주소는 [서울시 공동주택 통합정보마당](https://openapt.seoul.go.kr/openApt/index.do?aptCode=A13922002)의 중계진로유통조합아파트(중계진로대림아파트), 노원구 중계로14가길 5다. 게임의 시작 마커는 건물 주소 좌표 대신 아파트 앞 OSM 중계로14가길 위의 점 `37.6485385, 127.0817154`를 사용한다.

`data/nowon/junggye/terrain.json`은 920m 정사각형을 덮는 33×33 고도 격자다. 고도 범위는 33.59–94.19m이고, 원본 지형 입력에는 최저점 기준 상대 고도를 전달한다. 1각초 Mapzen Skadi 고도를 약 29m 간격의 월드 격자에 이중선형 보간했다. 오르내림의 전체 형태를 표현하는 해상도이며 연석, 계단, 보도 단차는 엔진의 별도 표현을 사용한다.

원경 프로필은 지역 중심을 기준으로 북쪽에서 시계 방향 2° 간격으로 계산한다. 900m에서 25km까지 30m마다 고도를 읽어 방향별 최대 고도각을 저장하고 HakoniwaCity의 기존 능선 렌더러에 전달한다. 시가지 가장자리 밖의 산 형태를 나타내는 실루엣이다. 멀리 있는 지형을 탐험할 수 있는 메시로 제공하는 기능은 남아 있다.

Skadi 타일 두 장을 내려받아 `node scripts/sample_junggye_terrain.mjs /경로/N37E126.hgt.gz /경로/N37E127.hgt.gz`를 실행하면 격자와 원경 프로필을 함께 다시 생성한다. 파일에 타일 URL과 SHA-256을 기록한다. 게임 실행 중에는 타일을 다운로드하지 않는다. [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)

도착 기준은 중계로 OSM way 668807296과 한글비석로 way 1067908512가 공유하는 node 436842535 (37.6506547, 127.0767397)이다. 이전 좌표는 OSM 건물 670473540 안에 있어 교체했다. 출발부는 OSM way 380903053 중계로14가길을 따라간다. 안내선은 도로 중심선을 따르며 실제 횡단보도와 인도를 경유하는 보행자 전용 경로는 아직 검증하지 않았다.

은행사거리의 공유 노드는 두 도로 모두의 중간에 있다. `hakoniwa/junggye-data.js`가 지상 도로의 공유 노드를 보존하고 원본 교차로 탐색기에 연결한다. 따라서 도로 외곽선을 쪼개거나 옮기지 않고 네 방향을 인식한다.

`npm run data:fetch -- --road-features`는 원본 건물·도로 파일과 별도로 도로 시설 스냅샷을 갱신한다. 이번 응답에는 버스정류장 27개가 있었고 횡단보도·신호등 점은 없었다. 게임은 범위 안의 정류장 좌표와 명칭을 사용하며 표시물은 도로 가장자리의 유효한 위치에 배치한다. 횡단보도와 정지선은 교차로 형상 기반 연출이다. 실제 도색 위치와 신호 운영은 별도 확인이 필요하다.

### 건물 외곽선 보강

Overture Buildings `2026-11-18.0`에서 건물 308개를 내려받아 103개를 보강용으로 채택했다. 추출 스크립트는 기존 건물과의 면적 중복, 차도·안내 경로 및 운동장 등으로의 침범, 범위 밖 좌표와 너무 작은 외곽선을 검사한다. 묶음에 Overture ID, 원천 출처 및 제공된 높이·층수를 저장한다. 원천에 높이나 층수가 없는 경우 HakoniwaCity가 추정한다. 게임에서 기본으로 활성화되며 `?buildings=osm`으로 동일한 구역을 OSM만 사용해 비교할 수 있다.

```bash
uvx --from overturemaps==2.1.1 overturemaps download --bbox=127.073,37.646,127.0845,37.654 -r 2026-11-18.0 -f geojson --type=building -o /tmp/junggye-overture.geojson
uv run --script scripts/prepare_junggye_footprints.py /tmp/junggye-overture.geojson
```

결과는 `data/nowon/junggye/buildings-supplement.json`에 저장된다. [Overture Buildings 공식 데이터 안내](https://docs.overturemaps.org/guides/buildings/)

`npm run validate`는 공유 교차점의 도로명과 위치를 원본 데이터와 대조하고, 안내선의 OSM 건물 관통을 검사한다.
