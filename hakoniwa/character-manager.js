const STORAGE_KEY = 'seoul-life-character-v1';

export const CHARACTER_ROLES = [
  { id: 'casual', label: '캐주얼', tint: '#3b4f6e' },
  { id: 'student', label: '학생', tint: '#2b4c7e' },
  { id: 'worker', label: '직장인', tint: '#39424e' },
  { id: 'detective', label: '탐정', tint: '#6e563f' },
  { id: 'delivery', label: '배달 기사', tint: '#1f7a8c' }
];

export function installCharacterManager(game, { pedestrians, traffic } = {}) {
  let saved = { role: 'casual', name: '산책객', pedDensity: 1, carDensity: 1 };
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (raw && typeof raw === 'object') saved = { ...saved, ...raw };
  } catch {}

  const ui = document.createElement('details');
  ui.className = 'seoul-character-panel';
  ui.innerHTML = `
    <summary>캐릭터 · 도시 밀도</summary>
    <label>이름 <input type="text" data-char-name maxlength="24"></label>
    <label>복장 스타일 <select data-char-role></select></label>
    <label class="slider"><span>보행자 밀도 <output data-ped-out></output></span><input type="range" data-ped-density min="0" max="1.5" step="0.1"></label>
    <label class="slider"><span>차량 밀도 <output data-car-out></output></span><input type="range" data-car-density min="0" max="1.5" step="0.1"></label>`;
  document.getElementById('panel')?.append(ui);

  const nameInput = ui.querySelector('[data-char-name]');
  const roleSelect = ui.querySelector('[data-char-role]');
  const pedInput = ui.querySelector('[data-ped-density]');
  const carInput = ui.querySelector('[data-car-density]');
  const pedOut = ui.querySelector('[data-ped-out]');
  const carOut = ui.querySelector('[data-car-out]');

  roleSelect.replaceChildren(...CHARACTER_ROLES.map(r => new Option(r.label, r.id)));
  nameInput.value = saved.name;
  roleSelect.value = CHARACTER_ROLES.some(r => r.id === saved.role) ? saved.role : 'casual';
  pedInput.value = String(saved.pedDensity);
  carInput.value = String(saved.carDensity);

  function save() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved)); } catch {}
  }

  function applyRoleTint(roleId) {
    const role = CHARACTER_ROLES.find(r => r.id === roleId) || CHARACTER_ROLES[0];
    // Apply subtle tint to non-skin avatar materials if present
    game.player.traverse(node => {
      if (!node.isMesh || !node.material) return;
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const mat of mats) {
        if (mat.color && /jacket|hood|shirt|torso|cloth|top|body/i.test(node.name + ' ' + (mat.name || ''))) {
          mat.color.set(role.tint);
        }
      }
    });
  }

  function syncDensity() {
    pedestrians?.setDensity?.(saved.pedDensity);
    traffic?.setDensity?.(saved.carDensity);
    pedOut.textContent = `×${Number(saved.pedDensity).toFixed(1)}`;
    carOut.textContent = `×${Number(saved.carDensity).toFixed(1)}`;
  }

  nameInput.oninput = () => { saved.name = nameInput.value.trim() || '산책객'; save(); };
  roleSelect.onchange = () => { saved.role = roleSelect.value; applyRoleTint(saved.role); save(); };
  pedInput.oninput = () => { saved.pedDensity = Number(pedInput.value); syncDensity(); save(); };
  carInput.oninput = () => { saved.carDensity = Number(carInput.value); syncDensity(); save(); };

  applyRoleTint(saved.role);
  syncDensity();

  return {
    getProfile: () => ({ ...saved }),
    setRole(roleId) {
      if (!CHARACTER_ROLES.some(r => r.id === roleId)) return;
      saved.role = roleId;
      roleSelect.value = roleId;
      applyRoleTint(roleId);
      save();
    },
    reapply: () => applyRoleTint(saved.role)
  };
}
