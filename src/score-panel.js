import { rankEntries } from './game-score.js';
import { downloadJson } from './campaign-editor.js';

export function createScorePanel({ store, entries = [] }) {
  const el = id => document.getElementById(id); let ranking = rankEntries(entries), result = null, saved = false;
  function render() {
    const list = el('score-list'); list.replaceChildren();
    ranking.forEach(item => { const line = document.createElement('li'); line.textContent = `${item.name} — ${item.score} pkt · mapy ${item.maps ?? 0}, zestrzelenia ${item.kills ?? 0}, straty ${item.deaths ?? 0}, celność ${item.accuracy ?? 0}%`; list.append(line); });
    if (!ranking.length) { const line = document.createElement('li'); line.textContent = 'Brak zapisanych wyników'; list.append(line); }
  }
  el('score-form').addEventListener('submit', async event => {
    event.preventDefault(); if (!result || saved) return;
    const name = el('score-name').value.trim().slice(0, 30);
    if (!name) { el('score-status').textContent = 'Wpisz imię albo pomiń zapis.'; return; }
    const next = rankEntries([...ranking, {...result, name, date:new Date().toISOString()}]);
    if (!await store.save('ranking', next)) { el('score-status').textContent = 'Nie udało się zapisać rankingu na tym urządzeniu.'; return; }
    ranking = next; saved = true; el('score-status').textContent = 'Wynik zapisano lokalnie.'; render();
  });
  el('score-export').addEventListener('click', () => downloadJson('ranking.json', ranking));
  render();
  return { show(value) {
    result = value; saved = false; el('score-name').value = ''; el('score-status').textContent = '';
    el('score-summary').textContent = `${value.score} pkt · Mapy: ${value.maps} · Fale: ${value.waves} · Zestrzelenia: ${value.kills} · Utracone życia: ${value.deaths} · Celność działek: ${value.accuracy}% (${value.hits}/${value.shots})`;
    render();
  } };
}
