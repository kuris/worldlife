# Local media pipeline

SEOUL LIFE는 외부 이미지 생성·음원 API를 게임 런타임에 연결하지 않는다.

- `/hakoniwa/`는 산책 시작 이후 Web Audio로 바람, 도로 주변 저음, 맑은 낮의 새소리, 비와 표면별 발걸음을 재생한다. 원본 이동 루프에서 실제 이동 거리를 사용한다. 소리 설정에서 환경음과 배경음악 볼륨을 각각 조절하며 음소거를 저장한다.
- 로컬 엔진에서 준비한 배경음악 파일은 `public/assets/audio/`에 둔다. `data/nowon/junggye/audio.json`의 `music`에 `default`, `morning`, `day`, `evening`, `night` 키와 `assets/audio/…` 경로를 지정하면 시간대에 맞춰 재생된다. 중계동의 기본 목록은 비어 있다.
- 음성 파일과 시나리오의 연결은 향후 위치 이벤트에서 지정한다.
- 향후 이미지: 로컬엔진 결과는 참고/텍스처 사용 권한과 크기를 확인한 뒤 `public/assets/`에 추가한다. 실제 건물 배치와 이동 가능 공간은 3D 데이터가 기준이다.
- 생성 파일의 모델 버전, 프롬프트, 라이선스, 해시를 `docs/ASSET_LICENSES.md`에 기록한다.
