import './mobile-controls.css';

export function isTouchDevice() {
  if (new URLSearchParams(location.search).get('mobile') === '1') return true;
  return (window.matchMedia?.('(pointer: coarse)')?.matches || navigator.maxTouchPoints > 0);
}

/**
 * Installs a virtual joystick (left) and Run / Jump buttons (right) on mobile/touch devices.
 */
export function installMobileControls(game, { playerVehicle } = {}) {
  if (!isTouchDevice()) return null;

  const root = document.createElement('div');
  root.className = 'seoul-mobile-controls';
  root.innerHTML = `
    <div class="seoul-joystick" aria-label="이동 조이스틱">
      <div class="seoul-joystick-knob"></div>
    </div>
    <div class="seoul-mobile-actions">
      <button type="button" class="seoul-mobile-btn" data-mobile-run aria-pressed="false">달리기</button>
      <button type="button" class="seoul-mobile-btn" data-mobile-jump>점프</button>
    </div>`;
  document.body.append(root);

  const pad = root.querySelector('.seoul-joystick');
  const knob = root.querySelector('.seoul-joystick-knob');
  const runBtn = root.querySelector('[data-mobile-run]');
  const jumpBtn = root.querySelector('[data-mobile-jump]');

  let activePointer = null;
  let running = false;
  let driving = false;
  const maxRadius = 38;

  function syncModeLabels() {
    if (driving) {
      runBtn.textContent = '브레이크';
      runBtn.setAttribute('aria-pressed', 'false');
      jumpBtn.textContent = '하차';
    } else {
      runBtn.textContent = '달리기';
      runBtn.setAttribute('aria-pressed', String(running));
      jumpBtn.textContent = '점프';
    }
  }

  function resetStick() {
    activePointer = null;
    knob.style.transform = 'translate(0px, 0px)';
    game.setMoveInput(0, 0, running);
  }

  function updateStick(clientX, clientY) {
    const rect = pad.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    // +dx = right (+mx), -dy (up on screen) = forward (+mz)
    game.setMoveInput(dx / maxRadius, -dy / maxRadius, running);
  }

  pad.addEventListener('pointerdown', event => {
    event.preventDefault();
    pad.setPointerCapture(event.pointerId);
    activePointer = event.pointerId;
    updateStick(event.clientX, event.clientY);
  });
  pad.addEventListener('pointermove', event => {
    if (event.pointerId !== activePointer) return;
    event.preventDefault();
    updateStick(event.clientX, event.clientY);
  });
  pad.addEventListener('pointerup', event => {
    if (event.pointerId !== activePointer) return;
    resetStick();
  });
  pad.addEventListener('pointercancel', resetStick);

  runBtn.addEventListener('pointerdown', event => {
    event.preventDefault();
    if (driving) {
      runBtn.setAttribute('aria-pressed', 'true');
      playerVehicle?.setVirtualBrake?.(true);
      return;
    }
    running = !running;
    runBtn.setAttribute('aria-pressed', String(running));
    game.setRun(running);
  });
  const releaseBrake = () => {
    if (!driving) return;
    runBtn.setAttribute('aria-pressed', 'false');
    playerVehicle?.setVirtualBrake?.(false);
  };
  runBtn.addEventListener('pointerup', releaseBrake);
  runBtn.addEventListener('pointercancel', releaseBrake);

  const triggerJumpOrExit = event => {
    event.preventDefault();
    if (driving) {
      playerVehicle?.exit?.();
      return;
    }
    game.jump();
  };
  jumpBtn.addEventListener('pointerdown', triggerJumpOrExit);
  jumpBtn.addEventListener('click', triggerJumpOrExit);

  return {
    root,
    setDriving(nextDriving) {
      const next = Boolean(nextDriving);
      if (next === driving) return;
      driving = next;
      if (!driving) playerVehicle?.setVirtualBrake?.(false);
      syncModeLabels();
    },
    setVisible(visible) { root.hidden = !visible; }
  };
}
