import { defaultCampaign, validateCampaign } from './campaign-plan.js';

export function downloadJson(name, data) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:'application/json'}));
  const link = document.createElement('a'); link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function createCampaignEditor({ getPlan, onSave, onOpen, onClose, canOpen = () => true }) {
  const el = id => document.getElementById(id), modal = el('campaign-editor'), fields = [...modal.querySelectorAll('[data-wave-field]')];
  let draft, mapIndex = 0, waveIndex = 0, opened = false, previousFocus = null;
  const wave = () => draft.maps[mapIndex].waves[waveIndex];
  function render() {
    const map = draft.maps[mapIndex]; waveIndex = Math.min(waveIndex, map.waves.length - 1);
    [...el('campaign-map').options].forEach((option, index) => { option.textContent = `${index + 1} · ${draft.maps[index].name}`; });
    el('campaign-map').value = String(mapIndex + 1); el('campaign-map-name').value = map.name;
    el('campaign-count').textContent = `${map.waves.length} / 12`; el('campaign-wave-title').textContent = `Fala ${waveIndex + 1}`;
    el('campaign-add').disabled = map.waves.length >= 12; el('campaign-remove').disabled = map.waves.length <= 1;
    const list = el('campaign-wave-list'); list.replaceChildren();
    map.waves.forEach((item, index) => {
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = `${index + 1}.  ${item.fighters + item.interceptors + item.advanced + item.shuttles} wrogów · ${item.wingmen} asysty`;
      if (index === waveIndex) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => { waveIndex = index; render(); }); list.append(button);
    });
    for (const field of fields) {
      const value = wave()[field.dataset.waveField];
      if (field.type === 'checkbox') field.checked = value; else field.value = String(value);
      if (field.dataset.waveField === 'capitalDefense') field.disabled = mapIndex === 0;
    }
  }
  function open() {
    if (opened || !canOpen()) return;
    draft = structuredClone(getPlan()); mapIndex = 0; waveIndex = 0; previousFocus = document.activeElement;
    el('campaign-status').textContent = ''; render(); opened = true; modal.hidden = false; onOpen(); el('campaign-close').focus();
  }
  function close() { if (!opened) return; opened = false; modal.hidden = true; onClose(); previousFocus?.focus?.(); }
  el('campaign-editor-open').addEventListener('click', open);
  el('campaign-open-menu').addEventListener('click', open);
  el('campaign-close').addEventListener('click', close);
  el('campaign-map').addEventListener('change', event => { mapIndex = Number(event.target.value) - 1; waveIndex = 0; render(); });
  el('campaign-map-name').addEventListener('input', event => { draft.maps[mapIndex].name = event.target.value; });
  fields.forEach(field => field.addEventListener('input', () => {
    wave()[field.dataset.waveField] = field.type === 'checkbox' ? field.checked : field.valueAsNumber;
    const check = validateCampaign(draft); el('campaign-status').textContent = check.ok ? '' : check.error;
    const count = el('campaign-wave-list').children[waveIndex];
    if (count) count.textContent = `${waveIndex + 1}.  ${wave().fighters + wave().interceptors + wave().advanced + wave().shuttles} wrogów · ${wave().wingmen} asysty`;
  }));
  el('campaign-add').addEventListener('click', () => { const waves = draft.maps[mapIndex].waves; if (waves.length < 12) { waves.push(structuredClone(wave())); waveIndex = waves.length - 1; render(); } });
  el('campaign-remove').addEventListener('click', () => { const waves = draft.maps[mapIndex].waves; if (waves.length > 1) { waves.splice(waveIndex, 1); waveIndex = Math.max(0, waveIndex - 1); render(); } });
  el('campaign-defaults').addEventListener('click', () => { draft = defaultCampaign(); mapIndex = waveIndex = 0; el('campaign-status').textContent = 'Przywrócono projekt domyślny. Zapisz, aby go zastosować.'; render(); });
  el('campaign-export').addEventListener('click', () => { const check = validateCampaign(draft); if (!check.ok) { el('campaign-status').textContent = check.error; return; } downloadJson('fale.json', draft); });
  el('campaign-import').addEventListener('click', () => el('campaign-file').click());
  el('campaign-file').addEventListener('change', async event => {
    const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
    try { if (file.size > 200000) throw Error('Plik jest za duży.'); const value = JSON.parse(await file.text()), check = validateCampaign(value); if (!check.ok) throw Error(check.error); draft = value; mapIndex = waveIndex = 0; render(); el('campaign-status').textContent = 'Wczytano projekt. Zapisz, aby go zastosować.'; }
    catch (error) { el('campaign-status').textContent = `Nie można wczytać JSON: ${error.message}`; }
  });
  el('campaign-save').addEventListener('click', async () => {
    const check = validateCampaign(draft); if (!check.ok) { el('campaign-status').textContent = check.error; return; }
    el('campaign-save').disabled = true;
    try { if (await onSave(structuredClone(draft))) close(); else el('campaign-status').textContent = 'Nie udało się zapisać danych w przeglądarce.'; }
    finally { el('campaign-save').disabled = false; }
  });
  window.addEventListener('keydown', event => {
    if (opened && event.code === 'Escape') { event.preventDefault(); event.stopImmediatePropagation(); close(); return; }
    const target = event.target;
    if (event.code !== 'KeyK' || event.repeat || event.ctrlKey || event.altKey || event.metaKey || target?.isContentEditable || ['INPUT','TEXTAREA','SELECT'].includes(target?.tagName)) return;
    if (opened) close(); else open(); event.preventDefault(); event.stopImmediatePropagation();
  }, true);
  return { open, close, get isOpen() { return opened; } };
}
