import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { fetchPackedGlb } from '../src/packed-glb.js';
import { C } from './src/surface.js';

const INTERIOR_Y = 320;
const SHOP_TYPES = [
  { name: '동네 안경원', shelf: '진열대에는 다양한 안경테와 선글라스가 정갈하게 놓여 있습니다.', clerk: '어서 오세요! 시력 검사나 안경 수리가 필요하시면 말씀해 주세요.' },
  { name: '동네 빵집', shelf: '갓 구운 소보로빵과 단팥빵이 진열대에 가득합니다.', clerk: '방금 따뜻한 식빵이 나왔어요. 천천히 둘러보세요!' },
  { name: '24시 편의점', shelf: '삼각김밥, 컵라면, 음료수가 냉장고와 매대에 정리되어 있습니다.', clerk: '안녕하세요! 필요한 물건 있으면 카운터로 가져오세요.' },
  { name: '우리동네 문구', shelf: '공책, 색연필, 학용품이 가득한 정겨운 동네 문방구입니다.', clerk: '학생, 찾는 학용품이나 준비물 있나요?' },
  { name: '느린 오후 카페', shelf: '원두 봉투와 아기자기한 머그잔이 진열되어 있습니다.', clerk: '따뜻한 아메리카노 한 잔 하시겠어요?' }
];

function makeSign(text, bg = '#1e4235', fg = '#ffffff') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 80;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 80);
  ctx.strokeStyle = '#e7d7b1';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 72);
  ctx.fillStyle = fg;
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 42);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Allows entering commercial/shop buildings into a 3D walkable shop interior
 * with a shopkeeper NPC, interactive shelves, and exit door.
 */
export function createShopInteriorSystem(game, { eraEngine, onAudioCue } = {}) {
  let currentWorld = null;
  let doors = [];
  let matGroup = null;
  let interiorGroup = null;
  let inside = null;
  let outdoorReturn = null;
  let clerkMixer = null;

  const badge = document.createElement('aside');
  badge.className = 'seoul-tutorial-banner';
  badge.style.top = '86px';
  badge.hidden = true;
  badge.innerHTML = `<div class="seoul-tutorial-head"><strong data-shop-title></strong><button type="button" data-shop-exit>밖으로 나가기</button></div><p>WASD로 매장 안을 걸어 다니며 점원·진열대·출입문과 [E]로 상호작용할 수 있습니다.</p>`;
  document.body.append(badge);

  function buildInteriorRoom() {
    if (interiorGroup) return interiorGroup;
    const room = new THREE.Group();
    room.name = 'SeoulShopInteriorRoom';
    room.position.set(0, INTERIOR_Y, 0);

    const floorMat = new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.78 });
    const wallMat = new THREE.MeshStandardMaterial({ color: '#f3efe4', roughness: 0.85, side: THREE.DoubleSide });
    const woodMat = new THREE.MeshStandardMaterial({ color: '#7a5233', roughness: 0.72 });
    const shelfMat = new THREE.MeshStandardMaterial({ color: '#475561', roughness: 0.6 });
    const itemColors = ['#e76f51', '#2a9d8f', '#e9c46a', '#457b9d', '#f4a261'];

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 9.6), wallMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = 3.4;

    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 3.4), wallMat);
    backWall.position.set(0, 1.7, -4.8);
    const frontWall = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 3.4), wallMat);
    frontWall.position.set(0, 1.7, 4.8);
    frontWall.rotation.y = Math.PI;
    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 3.4), wallMat);
    leftWall.position.set(-4.8, 1.7, 0);
    leftWall.rotation.y = Math.PI / 2;
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 3.4), wallMat);
    rightWall.position.set(4.8, 1.7, 0);
    rightWall.rotation.y = -Math.PI / 2;

    // Counter at back (-Z)
    const counter = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.02, 0.82), woodMat);
    counter.position.set(0, 0.51, -2.2);
    counter.castShadow = true;
    counter.receiveShadow = true;

    // Shelves along left & right walls
    for (const sx of [-3.9, 3.9]) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.9, 4.4), shelfMat);
      rack.position.set(sx, 0.95, -0.3);
      rack.castShadow = true;
      room.add(rack);
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 5; col++) {
          const item = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.28, 0.36),
            new THREE.MeshStandardMaterial({ color: itemColors[(row + col) % itemColors.length], roughness: 0.6 })
          );
          item.position.set(sx + (sx < 0 ? 0.16 : -0.16), 0.5 + row * 0.55, -1.8 + col * 0.78);
          room.add(item);
        }
      }
    }

    // Exit door on front wall (+Z)
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.35, 0.14), woodMat);
    doorFrame.position.set(0, 1.175, 4.72);
    const exitSign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.1, 0.34),
      new THREE.MeshBasicMaterial({ map: makeSign('출입구 · 나가기', '#204e3d') })
    );
    exitSign.position.set(0, 2.6, 4.66);
    exitSign.rotation.y = Math.PI;

    // Warm interior lighting
    const hemi = new THREE.HemisphereLight('#fff6e5', '#a88c6d', 1.4);
    const lamp1 = new THREE.PointLight('#ffe8bd', 2.4, 14, 1.2);
    lamp1.position.set(0, 3.0, -1.2);
    const lamp2 = new THREE.PointLight('#ffe8bd', 1.8, 12, 1.2);
    lamp2.position.set(0, 3.0, 2.2);

    room.add(floor, ceiling, backWall, frontWall, leftWall, rightWall, counter, doorFrame, exitSign, hemi, lamp1, lamp2);

    // Shopkeeper Quaternius GLB behind counter
    const loader = new GLTFLoader();
    const root = `${import.meta.env.BASE_URL}assets/people/`;
    Promise.all([
      fetchPackedGlb(`${root}W_Worker.glb.gz`).then(b => loader.parseAsync(b, '')),
      fetchPackedGlb(`${root}anims_w.glb.gz`).then(b => loader.parseAsync(b, ''))
    ]).then(([charGltf, animGltf]) => {
      const box = new THREE.Box3().setFromObject(charGltf.scene);
      const scale = 1.66 / Math.max(0.1, box.max.y - box.min.y);
      charGltf.scene.scale.setScalar(scale);
      charGltf.scene.position.set(0, -box.min.y * scale, -3.1);
      charGltf.scene.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
      room.add(charGltf.scene);
      const idle = animGltf.animations.find(c => /idle/i.test(c.name)) || animGltf.animations[0];
      if (idle) {
        clerkMixer = new THREE.AnimationMixer(charGltf.scene);
        clerkMixer.clipAction(idle).play();
      }
    }).catch(() => {});

    interiorGroup = room;
    return room;
  }

  function scanDoors(world) {
    if (matGroup && matGroup.parent) matGroup.parent.remove(matGroup);
    doors = [];
    currentWorld = world;
    if (!world?.scene) return;

    matGroup = new THREE.Group();
    matGroup.name = 'SeoulShopDoors';
    const matMaterial = new THREE.MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    const matGeo = new THREE.PlaneGeometry(1.3, 0.75);
    let idx = 0;

    const scoreSurface = cls => (cls === C.SIDEWALK ? 4 : cls === C.PLAZA ? 3 : cls === C.PATH ? 2 : cls === C.ROAD ? 1 : 0);

    for (const b of world.scene.buildings || []) {
      const ring = b.rings?.[0];
      if (!ring || ring.length < 3) continue;

      let bestPt = null;
      let bestScore = -1;
      for (let i = 0; i < ring.length; i++) {
        const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
        const len = Math.hypot(bx - ax, bz - az);
        if (len < 3.0) continue;
        const mx = (ax + bx) * 0.5, mz = (az + bz) * 0.5;
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (const s of [1.4, -1.4]) {
          const tx = mx + nx * s, tz = mz + nz * s;
          const cls = world.surface.classAt(tx, tz);
          if (cls === C.BUILDING || cls === C.WATER) continue;
          if (!world.surface.canWalk(tx, tz, null, 'free')) continue;
          const sc = scoreSurface(cls) * 100 + Math.min(len, 40);
          if (sc > bestScore) {
            bestScore = sc;
            bestPt = { x: tx, z: tz, yaw: Math.atan2(nx * s, nz * s) };
          }
        }
      }
      if (!bestPt) continue;

      const y = world.surface.heightAt(bestPt.x, bestPt.z);
      const pad = new THREE.Mesh(matGeo, matMaterial);
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = -bestPt.yaw;
      pad.position.set(bestPt.x, y + 0.04, bestPt.z);
      matGroup.add(pad);

      const isShop = b.kind === 'shop' || b.osmUse === 'commercial' || b.osmUse === 'retail' || b.tags?.includes?.('shop');
      const shopMeta = isShop
        ? SHOP_TYPES[idx % SHOP_TYPES.length]
        : (b.kind === 'apartment' || (b.levels && b.levels >= 5))
          ? { name: b.name || '아파트 단지 로비', shelf: '우편함과 엘리베이터 안내판, 동네 공지사항이 붙어 있습니다.', clerk: '안녕하세요! 오늘도 좋은 하루 보내세요.' }
          : { name: b.name || '동네 상가 · 주택', shelf: '단정한 실내 가구와 생활 소품들이 놓여 있습니다.', clerk: '어서 오세요! 잠시 쉬었다 가세요.' };
      doors.push({
        id: `shop-door-${idx + 1}`,
        x: bestPt.x,
        y,
        z: bestPt.z,
        shop: shopMeta
      });
      idx++;
    }

    world.city.add(matGroup);
    world.city.add(buildInteriorRoom());
  }

  function enterShop(door) {
    if (inside || !game.world) return;
    outdoorReturn = { x: game.player.position.x, z: game.player.position.z };
    inside = door.shop;
    game.setInteriorBounds({ cx: 0, cz: 0, halfW: 3.6, halfD: 3.9, y: INTERIOR_Y });
    badge.querySelector('[data-shop-title]').textContent = `${inside.name} (실내)`;
    badge.hidden = false;
    onAudioCue?.('door');
  }

  function exitShop() {
    if (!inside || !outdoorReturn) return;
    const ret = outdoorReturn;
    inside = null;
    outdoorReturn = null;
    badge.hidden = true;
    game.setInteriorBounds(null);
    game.goTo(ret.x, ret.z);
    onAudioCue?.('door');
  }

  badge.querySelector('[data-shop-exit]').onclick = exitShop;

  function update(dt = 0.016) {
    if (game.world && game.world !== currentWorld) {
      scanDoors(game.world);
    }
    if (inside) clerkMixer?.update(dt);
  }

  function getInteractables() {
    if (!game.world) return [];
    if (inside) {
      const eraYear = eraEngine?.getEraId?.() ?? '2026';
      const eraNote = eraYear === '1988' ? ' (1988년 특별 물품 진열 중)' : '';
      return [
        {
          id: 'interior-clerk',
          type: 'npc',
          name: `${inside.name} 점원`,
          x: 0,
          y: INTERIOR_Y,
          z: -2.0,
          detail: inside.clerk,
          voice: 'assets/audio/voices/npc-resident.mp3'
        },
        {
          id: 'interior-shelf-left',
          type: 'shop',
          name: '매장 진열대',
          x: -3.1,
          y: INTERIOR_Y,
          z: -0.3,
          detail: `${inside.shelf}${eraNote}`
        },
        {
          id: 'interior-shelf-right',
          type: 'shop',
          name: '매장 진열대',
          x: 3.1,
          y: INTERIOR_Y,
          z: -0.3,
          detail: `${inside.shelf}${eraNote}`
        },
        {
          id: 'interior-exit',
          type: 'shop-exit',
          name: '밖으로 나가기',
          x: 0,
          y: INTERIOR_Y,
          z: 4.1,
          detail: '거리로 나갑니다.',
          onInteract() { exitShop(); }
        }
      ];
    }

    return doors.map(door => ({
      id: door.id,
      type: 'shop-door',
      name: `${door.shop.name} 들어가기`,
      x: door.x,
      y: door.y,
      z: door.z,
      detail: `${door.shop.name} 안으로 들어왔습니다.`,
      onInteract() { enterShop(door); }
    }));
  }

  return {
    update,
    enterShop,
    exitShop,
    isInside: () => Boolean(inside),
    getOutdoorPosition: () => outdoorReturn ? { ...outdoorReturn } : null,
    getDoors: () => doors,
    getInteractables
  };
}
