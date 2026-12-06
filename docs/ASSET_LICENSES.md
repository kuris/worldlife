# Asset licenses

- HakoniwaCity: MIT, 커밋 `a3c19d0`.
- Seoultrain: MIT, 커밋 `be2587a`.
- Worldhood: MIT, 2026-12-06 shallow clone.
- 지도: OpenStreetMap contributors, ODbL 1.0.
- 캐릭터·건물·간판·식생: 현재 코드로 생성. 첨부 사진과 로드뷰 이미지는 텍스처로 사용하지 않음.
- 이미지 생성·BGM·음성은 향후 기존 자체 로컬 엔진을 우선 사용한다. 로컬 엔진 산출물은 생성 스크립트, 모델/음원 라이선스, 파일 크기를 함께 기록한 뒤 `public/assets`에 추가한다.
- 중계동 고도 격자는 2026-12-06에 받은 Mapzen Terrain Tiles Skadi `N37E127`에서 보간한다. 원경 프로필은 `N37E126`과 `N37E127`에서 계산한다. 게임의 출처 표시는 “SRTM data courtesy of the U.S. Geological Survey”를 포함한다. [데이터 등록](https://registry.opendata.aws/terrain-tiles/) · [Mapzen 원천별 고지](https://github.com/tilezen/joerd/blob/master/docs/attribution.md#srtm)
- 추가 건물 외곽선 데이터 묶음은 Overture Buildings `2026-11-18.0`에서 추출하고 필터링했으며 ODbL 1.0을 적용한다. 채택된 103개 중 2개는 OpenStreetMap, 101개는 Qian Shi, Jiajun Zhu, Zhengyu Liu, Haonan Guo, Mengxi Liu, Zihong Liu, Xiaoping Liu의 East Asian Buildings가 원천이다. East Asian Buildings는 Overture 레코드에 CC BY 4.0으로 명시되어 있다. 두 제공자와 원천의 출처를 게임 화면에 표시한다. [Overture Buildings](https://docs.overturemaps.org/guides/buildings/) · [East Asian Buildings](https://zenodo.org/records/8174931) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) · [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- 로컬 미디어 교체 규칙은 `docs/LOCAL_MEDIA.md`에 기록한다.
# Directly reused assets

The bundled `public/assets/vehicles/{sedan,hatchback}.glb` are original Worldhood vehicle models, MIT, from commit `6207af31e4e5f68fd86eb018ddf1b4fe95a275a4`. The original vehicle notice is in the [Worldhood asset notice](https://github.com/worldhood/worldhood/blob/6207af31e4e5f68fd86eb018ddf1b4fe95a275a4/NOTICE.md), with a local copy of the MIT license in `src/vendor/worldhood/LICENSE`. The vehicles are staged on the OSM road and do not mark mapped parking spaces.

The bundled `public/assets/people/{M_Casual_2,M_Suit,M_Worker,W_Casual,W_Suit,W_Worker}.glb.gz` and `anims*.glb.gz` are Quaternius character assets under CC0 1.0, distributed by Worldhood commit `6207af31e4e5f68fd86eb018ddf1b4fe95a275a4`. Both the legacy entry and the HakoniwaCity-based entry use the assets. See the [Worldhood asset notice](https://github.com/worldhood/worldhood/blob/6207af31e4e5f68fd86eb018ddf1b4fe95a275a4/NOTICE.md).

- `public/assets/audio/junggye-walk.mp3` (2.8 MB, 138.8s, 48 kHz MP3) 및 시대별 BGM `public/assets/audio/junggye-1988.mp3`, `public/assets/audio/junggye-1900.mp3`: 로컬 `YuE2 Studio` (`YuE2-3B`, `ar_lora_inst_v3abc` + `nar_lora_joint_v4`)로 생성한 산책·시대별 배경음악입니다. YuE2-3B 모델 가중치 및 VAE는 **CC BY-NC 4.0 (비상업 전용)**이므로 상업적 출시 전에는 별도 라이선스 음원으로 교체해야 합니다.
- `public/assets/audio/voices/{minjun-letter,npc-student,npc-resident,npc-worker}.mp3`: 로컬 나이트 시리즈 음성합성 시스템(`korean-tts-lab`, `Fun-CosyVoice3-0.5B-2512` Apache-2.0, 참조 음색 `Zeroth-Korean` CC BY 4.0)으로 합성·정규화한 NPC 한국어 대사 음성입니다.
- `public/assets/era1900/{horse,ox,house1,house2,stable}.glb`: Quaternius Animals Pack & Medieval Village Pack (`CC0 1.0`, `trebeljahr/quaternius-showcase` GLB 변환본) 말·황소·전통 가옥/마구간 3D 모델입니다.

The Seoultrain vegetation modules and HakoniwaCity follow rig retain their upstream MIT notices in `src/vendor/`.

The Seoultrain `dsp.js` and `bank-nature.js` sources in `src/vendor/seoultrain/audio/` use the same upstream MIT notice. Their procedural environmental sounds require no recorded audio files. This release includes no soundtrack or voice files copied from Seoultrain.
