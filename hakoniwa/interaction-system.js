/**
 * Proximity-based E-key interaction system for NPCs, street props, bus stops, and mystery clues.
 */
export function installInteractionSystem(game, providers = [], { onVoice, onTrigger } = {}) {
  const promptEl = document.createElement('aside');
  promptEl.className = 'seoul-interact-prompt';
  promptEl.hidden = true;
  promptEl.innerHTML = `<button type="button" data-interact-btn><kbd>E</kbd> <span data-interact-label></span></button>`;
  document.body.append(promptEl);

  const dialogEl = document.createElement('aside');
  dialogEl.className = 'seoul-interact-dialog';
  dialogEl.hidden = true;
  dialogEl.innerHTML = `<strong data-dialog-title></strong><p data-dialog-body></p><button type="button" data-dialog-close>닫기</button>`;
  document.body.append(dialogEl);

  const labelEl = promptEl.querySelector('[data-interact-label]');
  const titleEl = dialogEl.querySelector('[data-dialog-title]');
  const bodyEl = dialogEl.querySelector('[data-dialog-body]');
  let nearest = null;
  let dialogTimer = null;

  function findNearest() {
    if (!game.world) return null;
    const p = game.player.position;
    let best = null;
    let bestDist = 5.2;
    for (const provider of providers) {
      for (const item of provider.getInteractables?.() || []) {
        const d = Math.hypot(p.x - item.x, p.z - item.z);
        if (d < bestDist) {
          bestDist = d;
          best = item;
        }
      }
    }
    return best;
  }

  function trigger(item = nearest) {
    if (!item) return;
    item.onInteract?.();
    onTrigger?.(item);
    if (item.voice) onVoice?.(item.voice);
    if (item.type === 'payphone' || item.type === 'shop-exit') return;
    titleEl.textContent = item.name;
    bodyEl.textContent = item.detail || '';
    dialogEl.hidden = false;
    clearTimeout(dialogTimer);
    dialogTimer = setTimeout(() => { dialogEl.hidden = true; }, 6500);
  }

  function update() {
    nearest = findNearest();
    promptEl.hidden = !nearest;
    if (nearest) labelEl.textContent = `${nearest.name} 확인`;
  }

  promptEl.querySelector('[data-interact-btn]').onclick = () => trigger();
  dialogEl.querySelector('[data-dialog-close]').onclick = () => { dialogEl.hidden = true; };

  window.addEventListener('keydown', event => {
    if (event.code !== 'KeyE' || event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (nearest) {
      event.preventDefault();
      trigger(nearest);
    }
  });

  return {
    update,
    trigger,
    getNearest: () => nearest
  };
}
