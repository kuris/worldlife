import * as THREE from 'three';

const STORAGE_KEY = 'seoul-life-tutorial-done-v1';

export const TUTORIAL_STEPS = [
  { id: 'welcome-move', title: 'STEP 1 — 동네에 오신 것을 환영합니다', prompt: '“오늘은 익숙한 동네를 조금 다르게 둘러볼까요?” WASD 또는 방향키로 이동하세요.' },
  { id: 'look-around', title: 'STEP 2 — 주변을 둘러보세요', prompt: '마우스를 드래그하여 카메라를 회전해 보세요.' },
  { id: 'alley-explore', title: 'STEP 3 — 골목길 탐험', prompt: 'Shift(달리기), Space(점프), V(시점 변경) 중 하나를 눌러 보세요.' },
  { id: 'inspect-shop', title: 'STEP 4 — 주변 상점 조사', prompt: '상가 입간판이나 소품에 다가가 [E] 키로 조사해 보세요.' },
  { id: 'board-car', title: 'STEP 5 — 자동차에 탑승하세요', prompt: '붉은 기둥이 가리키는 자동차 운전석 옆에서 [E] 키를 눌러 탑승하세요.' },
  { id: 'drive-car', title: 'STEP 6 — 자동차 운전', prompt: 'W(가속), S(제동/후진), A/D(조향)로 자동차를 운전해 보세요.' },
  { id: 'reach-goal', title: 'STEP 7 — 목적지까지 이동', prompt: '미니맵의 붉은 핀(은행사거리)까지 자유롭게 이동하세요.' },
  { id: 'exit-car', title: 'STEP 8 — 자유 탐험', prompt: '목적지에 도착했습니다! 속도를 줄이고 [E] 키로 하차하면 튜토리얼이 완료됩니다.' }
];

export function isTutorialCompleted() {
  try { return localStorage.getItem(STORAGE_KEY) === '1'; } catch { return false; }
}

export function createTutorialSystem(game, { playerVehicle, beacon, goalPos, onComplete } = {}) {
  let active = false;
  let stepIndex = 0;
  let startPos = null;
  let startCamDir = null;
  let step3Used = false;
  let step4Inspected = false;

  const banner = document.createElement('aside');
  banner.className = 'seoul-tutorial-banner';
  banner.hidden = true;
  banner.innerHTML = `
    <div class="seoul-tutorial-head">
      <strong data-tut-title></strong>
      <button type="button" data-tut-skip>건너뛰기</button>
    </div>
    <p data-tut-prompt></p>`;
  document.body.append(banner);

  function render() {
    banner.hidden = !active;
    if (!active) return;
    const step = TUTORIAL_STEPS[stepIndex];
    if (!step) return;
    banner.querySelector('[data-tut-title]').textContent = step.title;
    banner.querySelector('[data-tut-prompt]').textContent = step.prompt;
  }

  function advance() {
    stepIndex++;
    if (stepIndex >= TUTORIAL_STEPS.length) {
      complete();
      return;
    }
    const step = TUTORIAL_STEPS[stepIndex];
    if (step.id === 'look-around') {
      startCamDir = game.camera.getWorldDirection(new THREE.Vector3());
    } else if (step.id === 'board-car') {
      const car = playerVehicle?.getVehicles()?.[0];
      if (car) beacon?.setTarget(car.x, car.z);
    } else if (step.id === 'reach-goal' && goalPos) {
      beacon?.setTarget(goalPos.x, goalPos.z);
    }
    render();
  }

  function complete() {
    active = false;
    beacon?.hide();
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch {}
    banner.querySelector('[data-tut-title]').textContent = '튜토리얼 완료';
    banner.querySelector('[data-tut-prompt]').textContent = '“이제 서울 라이프의 세계를 자유롭게 탐험해 보세요.”';
    banner.querySelector('[data-tut-skip]').hidden = true;
    banner.hidden = false;
    setTimeout(() => { if (!active) banner.hidden = true; }, 5000);
    onComplete?.();
  }

  function skip() {
    active = false;
    banner.hidden = true;
    beacon?.hide();
    try { localStorage.setItem(STORAGE_KEY, '1'); } catch {}
  }

  function start(forceRestart = true) {
    if (!forceRestart && isTutorialCompleted()) return;
    active = true;
    stepIndex = 0;
    step3Used = false;
    step4Inspected = false;
    startPos = game.player.position.clone();
    startCamDir = game.camera.getWorldDirection(new THREE.Vector3());
    banner.querySelector('[data-tut-skip]').hidden = false;
    render();
  }

  banner.querySelector('[data-tut-skip]').onclick = skip;

  window.addEventListener('keydown', event => {
    if (!active) return;
    if (TUTORIAL_STEPS[stepIndex]?.id === 'alley-explore' && /^(Shift(Left|Right)|Space|KeyV)$/.test(event.code)) {
      step3Used = true;
    }
  });

  function notifyInteraction(item) {
    if (!active) return;
    if (TUTORIAL_STEPS[stepIndex]?.id === 'inspect-shop' && item?.type !== 'vehicle') {
      step4Inspected = true;
    }
  }

  function update() {
    if (!active || !game.world) return;
    const step = TUTORIAL_STEPS[stepIndex];
    if (!step) return;

    if (step.id === 'welcome-move') {
      if (startPos && Math.hypot(game.player.position.x - startPos.x, game.player.position.z - startPos.z) > 2.2) {
        advance();
      }
    } else if (step.id === 'look-around') {
      const dir = game.camera.getWorldDirection(new THREE.Vector3());
      if (startCamDir && dir.dot(startCamDir) < 0.96) {
        advance();
      }
    } else if (step.id === 'alley-explore') {
      if (step3Used) advance();
    } else if (step.id === 'inspect-shop') {
      if (step4Inspected) advance();
    } else if (step.id === 'board-car') {
      if (playerVehicle?.getDrivingVehicle()) advance();
    } else if (step.id === 'drive-car') {
      const car = playerVehicle?.getDrivingVehicle();
      if (car && Math.abs(car.speed) > 1.5) advance();
    } else if (step.id === 'reach-goal') {
      const car = playerVehicle?.getDrivingVehicle();
      const pos = car ? { x: car.x, z: car.z } : game.player.position;
      if (goalPos && Math.hypot(pos.x - goalPos.x, pos.z - goalPos.z) <= 28) {
        advance();
      }
    } else if (step.id === 'exit-car') {
      if (!playerVehicle?.getDrivingVehicle()) {
        complete();
      }
    }
  }

  return {
    start,
    skip,
    update,
    notifyInteraction,
    isActive: () => active,
    getState: () => ({ active, stepIndex, stepId: TUTORIAL_STEPS[stepIndex]?.id || null, completed: isTutorialCompleted() })
  };
}
