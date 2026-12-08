import placesData from '../data/korea-places.json' with { type: 'json' };

const FAV_KEY = 'seoullife-korea-favs-v1';
const RECENT_KEY = 'seoullife-korea-recent-v1';
const USER_KEY = 'seoullife-korea-user-places-v1';

const REGIONS = ['전체', '서울', '경기·인천', '충청', '경상', '전라', '강원', '제주', '즐겨찾기', '최근 방문', '내 프리셋'];

function readJson(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
}

/**
 * Installs the Korea Places preset browser, search, dynamic loader,
 * favorites/recents, JSON import/export, and share URL generator into #panel.
 */
export function installKoreaPlaces({ game, state, localRaw, eraEngine, setQuality } = {}) {
  const panel = document.getElementById('panel');
  const placeHeading = panel?.querySelector('[data-i18n="panel.place"]');
  if (!panel || !placeHeading) return null;

  const builtIn = placesData.places || [];
  const favSet = new Set(readJson(FAV_KEY, builtIn.filter(p => p.favorite).map(p => p.id)));
  let recents = readJson(RECENT_KEY, []);
  let userPlaces = readJson(USER_KEY, []);
  const worldCache = new Map();

  // Cache local Junggye raw immediately so returning to 은행사거리 is instant
  if (localRaw) {
    worldCache.set('eunhaengsageori', localRaw);
  }

  const box = document.createElement('div');
  box.className = 'korea-places';
  box.style.cssText = 'margin:6px 0 8px;padding:8px;border:1px solid #c5d4d9;border-radius:8px;background:#f5f9fa;';
  box.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
      <strong style="font-size:12px;color:#15343d">🇰🇷 대한민국 주요 장소 (${builtIn.length}곳)</strong>
      <button type="button" data-kp-random style="padding:2px 7px;font-size:11px">🎲 랜덤</button>
    </div>
    <div class="row" style="margin-bottom:4px">
      <select data-kp-region aria-label="지역 분류" style="font-size:12px"></select>
      <input data-kp-search type="text" placeholder="장소명 (한글/영문)" aria-label="장소 검색" style="font-size:12px">
    </div>
    <div class="row" style="margin-bottom:4px">
      <select data-kp-list aria-label="장소 선택" style="font-size:12px"></select>
      <button type="button" class="primary" data-kp-go style="padding:5px 10px;font-size:12px">이동</button>
      <button type="button" data-kp-fav title="즐겨찾기" style="padding:5px 7px;font-size:12px">☆</button>
    </div>
    <div class="buttons" style="gap:4px;margin-top:4px">
      <button type="button" data-kp-save style="font-size:11px;padding:3px 6px">현재 위치 저장</button>
      <button type="button" data-kp-share style="font-size:11px;padding:3px 6px">공유 URL</button>
      <button type="button" data-kp-export style="font-size:11px;padding:3px 6px">내보내기</button>
      <label class="file" style="font-size:11px;padding:3px 6px"><span>가져오기</span><input type="file" data-kp-import accept=".json,application/json"></label>
    </div>
    <small data-kp-status role="status" style="display:block;margin-top:4px;font-size:11px;color:#3d5560"></small>
  `;
  placeHeading.insertAdjacentElement('afterend', box);

  const regionEl = box.querySelector('[data-kp-region]');
  const searchEl = box.querySelector('[data-kp-search]');
  const listEl = box.querySelector('[data-kp-list]');
  const goBtn = box.querySelector('[data-kp-go]');
  const favBtn = box.querySelector('[data-kp-fav]');
  const statusEl = box.querySelector('[data-kp-status]');

  regionEl.replaceChildren(...REGIONS.map(r => new Option(r, r)));

  function allPlaces() {
    return [...builtIn, ...userPlaces];
  }

  function filteredPlaces() {
    const reg = regionEl.value;
    const q = searchEl.value.trim().toLowerCase();
    let items = allPlaces();

    if (reg === '즐겨찾기') items = items.filter(p => favSet.has(p.id));
    else if (reg === '최근 방문') items = recents.map(id => items.find(p => p.id === id)).filter(Boolean);
    else if (reg === '내 프리셋') items = userPlaces;
    else if (reg !== '전체') items = items.filter(p => p.region === reg);

    if (q) {
      items = items.filter(p =>
        p.nameKo.toLowerCase().includes(q) ||
        p.nameEn.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    }
    return items;
  }

  function syncFavBtn() {
    const sel = filteredPlaces()[Number(listEl.value)] || null;
    favBtn.textContent = sel && favSet.has(sel.id) ? '★' : '☆';
  }

  function renderList(selectId = null) {
    const items = filteredPlaces();
    listEl.replaceChildren(...items.map((p, idx) =>
      new Option(`${favSet.has(p.id) ? '★ ' : ''}${p.nameKo} (${p.nameEn})`, String(idx))
    ));
    if (selectId) {
      const idx = items.findIndex(p => p.id === selectId);
      if (idx >= 0) listEl.value = String(idx);
    }
    goBtn.disabled = !items.length;
    favBtn.disabled = !items.length;
    syncFavBtn();
  }

  regionEl.onchange = () => renderList();
  searchEl.oninput = () => renderList();
  listEl.onchange = () => syncFavBtn();

  async function goToPlace(place, { applyRecommended = true } = {}) {
    if (!place) return false;
    statusEl.textContent = `${place.nameKo} (${place.nameEn}) 지도 준비 중...`;
    goBtn.disabled = true;

    try {
      // Track recents
      recents = [place.id, ...recents.filter(id => id !== place.id)].slice(0, 12);
      writeJson(RECENT_KEY, recents);

      if (applyRecommended) {
        const tEl = document.getElementById('time');
        const wEl = document.getElementById('weather');
        if (place.recommendedTime != null && tEl) {
          tEl.value = String(place.recommendedTime);
          tEl.dispatchEvent(new Event('input'));
        }
        if (place.recommendedWeather && wEl) {
          wEl.value = place.recommendedWeather;
        }
      }

      const latEl = document.getElementById('lat');
      const lonEl = document.getElementById('lon');
      const sizeEl = document.getElementById('size');
      const placeEl = document.getElementById('place');
      const genBtn = document.getElementById('generate');

      if (place.localPackage && localRaw) {
        // Restore instant local Junggye package
        state.raw = localRaw;
        state.scene = null;
        document.getElementById('weather')?.dispatchEvent(new Event('change'));
        setTimeout(() => {
          const [dx, dz] = place.startOffset || [-14, 16];
          game.goTo(-219.3 + dx, -117.6 + dz);
          globalThis.hakoniwa.phase2?.beacon?.hide?.();
          game.setHeading?.((place.headingDeg ?? 45) * Math.PI / 180);
          statusEl.textContent = `${place.nameKo} 이동 완료 (로컬 정적 패키지)`;
        }, 350);
        return true;
      }

      if (worldCache.has(place.id)) {
        state.raw = worldCache.get(place.id);
        state.scene = null;
        document.getElementById('weather')?.dispatchEvent(new Event('change'));
        setTimeout(() => {
          const [dx, dz] = place.startOffset || [0, 0];
          game.goTo(dx, dz);
          game.setHeading?.((place.headingDeg ?? 0) * Math.PI / 180);
          globalThis.hakoniwa.phase2?.beacon?.hide?.();
          statusEl.textContent = `${place.nameKo} (${place.region}) 캐시에서 이동 완료`;
        }, 350);
        return true;
      }

      if (latEl) latEl.value = String(place.lat);
      if (lonEl) lonEl.value = String(place.lon);
      if (sizeEl) sizeEl.value = String(place.size || 550);
      if (placeEl) placeEl.value = `${place.nameKo} (${place.nameEn})`;

      const prevWorld = game.world;
      if (genBtn) {
        genBtn.click();
      } else {
        throw new Error('월드 생성 버튼(#generate)을 찾을 수 없습니다.');
      }

      // Wait for world rebuild to complete (up to 35s for Overpass + DEM)
      const startWait = Date.now();
      while (Date.now() - startWait < 35000) {
        if (game.world && game.world !== prevWorld) {
          const c = game.world.scene?.center;
          if (c && Math.hypot(c[0] - place.lat, c[1] - place.lon) < 0.01) break;
        }
        const barStatus = document.getElementById('status')?.textContent || '';
        if (/error|fail|오류|실패|could not/i.test(barStatus)) {
          throw new Error(barStatus);
        }
        await new Promise(r => setTimeout(r, 250));
      }

      if (!game.world || Math.hypot((game.world.scene?.center?.[0] || 0) - place.lat, (game.world.scene?.center?.[1] || 0) - place.lon) > 0.02) {
        throw new Error('Overpass/고도 데이터 응답이 지연되거나 생성되지 않았습니다.');
      }

      if (state.raw) worldCache.set(place.id, state.raw);
      const [dx, dz] = place.startOffset || [0, 0];
      game.goTo(dx, dz);
      game.setHeading?.((place.headingDeg ?? 0) * Math.PI / 180);
      globalThis.hakoniwa.phase2?.beacon?.hide?.();
      statusEl.textContent = `${place.nameKo} (${place.region}) 생성 완료`;
      return true;
    } catch (err) {
      statusEl.textContent = `오류: ${err?.message || '지도 데이터를 불러올 수 없습니다.'}`;
      return false;
    } finally {
      goBtn.disabled = false;
    }
  }

  goBtn.onclick = () => {
    const sel = filteredPlaces()[Number(listEl.value)];
    if (sel) goToPlace(sel);
  };

  favBtn.onclick = () => {
    const sel = filteredPlaces()[Number(listEl.value)];
    if (!sel) return;
    if (favSet.has(sel.id)) favSet.delete(sel.id);
    else favSet.add(sel.id);
    writeJson(FAV_KEY, [...favSet]);
    renderList(sel.id);
  };

  box.querySelector('[data-kp-random]').onclick = () => {
    const pool = allPlaces();
    const pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick) {
      regionEl.value = '전체';
      searchEl.value = '';
      renderList(pick.id);
      goToPlace(pick);
    }
  };

  box.querySelector('[data-kp-save]').onclick = () => {
    const lat = Number(document.getElementById('lat')?.value) || game.world?.scene?.center?.[0];
    const lon = Number(document.getElementById('lon')?.value) || game.world?.scene?.center?.[1];
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      statusEl.textContent = '유효한 위도·경도가 없습니다.';
      return;
    }
    const label = (document.getElementById('place')?.value || '').trim() || `사용자 장소 (${lat.toFixed(4)}, ${lon.toFixed(4)})`;
    const custom = {
      id: `user-${Date.now()}`,
      nameKo: label,
      nameEn: label,
      region: '내 프리셋',
      lat,
      lon,
      headingDeg: Math.round((game.player.rotation.y || 0) * 180 / Math.PI),
      startOffset: [Math.round(game.player.position.x), Math.round(game.player.position.z)],
      size: Number(document.getElementById('size')?.value) || 550,
      zoneType: 'arterial_road',
      recommendedTime: Number(document.getElementById('time')?.value) || 12,
      recommendedWeather: document.getElementById('weather')?.value || 'clear',
      favorite: true,
    };
    userPlaces = [...userPlaces, custom];
    favSet.add(custom.id);
    writeJson(USER_KEY, userPlaces);
    writeJson(FAV_KEY, [...favSet]);
    regionEl.value = '내 프리셋';
    renderList(custom.id);
    statusEl.textContent = `'${label}' 저장됨`;
  };

  box.querySelector('[data-kp-share]').onclick = async () => {
    const sel = filteredPlaces()[Number(listEl.value)];
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('autostart', '1');
    if (sel) url.searchParams.set('place', sel.id);
    url.searchParams.set('time', document.getElementById('time')?.value || '21');
    url.searchParams.set('weather', document.getElementById('weather')?.value || 'rain');
    if (eraEngine) url.searchParams.set('era', eraEngine.getEraId());
    const qEl = document.getElementById('quality');
    if (qEl) url.searchParams.set('quality', qEl.value);
    try {
      await navigator.clipboard.writeText(url.toString());
      statusEl.textContent = '공유 URL을 클립보드에 복사했습니다.';
    } catch {
      statusEl.textContent = url.toString();
    }
  };

  box.querySelector('[data-kp-export]').onclick = () => {
    const blob = new Blob([JSON.stringify({ format: 'seoul-life-korea-places-v1', places: userPlaces, favorites: [...favSet] }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'korea-places-presets.json';
    a.click();
    URL.revokeObjectURL(a.href);
    statusEl.textContent = '프리셋 JSON을 내보냈습니다.';
  };

  box.querySelector('[data-kp-import]').onchange = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      const incoming = Array.isArray(data?.places) ? data.places : [];
      const valid = incoming.filter(p => p && typeof p.nameKo === 'string' && Number.isFinite(p.lat) && Number.isFinite(p.lon));
      userPlaces = [...userPlaces, ...valid];
      writeJson(USER_KEY, userPlaces);
      renderList();
      statusEl.textContent = `${valid.length}개 프리셋을 가져왔습니다.`;
    } catch {
      statusEl.textContent = '유효하지 않은 프리셋 JSON 파일입니다.';
    }
  };

  renderList('eunhaengsageori');

  return {
    listPlaces: () => allPlaces(),
    getById: id => allPlaces().find(p => p.id === id) || null,
    goToPlace,
    filter: (region, query = '') => {
      regionEl.value = region;
      searchEl.value = query;
      renderList();
      return filteredPlaces();
    },
  };
}
