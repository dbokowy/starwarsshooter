import { LEXICON_ENTRIES } from './lexicon-data.js';

const normalize = text => text.toLocaleLowerCase('pl').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]/g, '');

export function createLexicon({ getBindings, labelKey }) {
  const list = document.getElementById('lexicon-list');
  const detail = document.getElementById('lexicon-detail');
  const search = document.getElementById('lexicon-search');
  let selected = LEXICON_ENTRIES[0].id;
  const element = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  const withKeys = text => text.replace(/\{(\w+)\}/g, (_, key) => labelKey(getBindings()[key]?.[0]));
  function show(entry) {
    selected = entry.id;
    detail.replaceChildren();
    detail.append(element('div', entry.category, 'lexicon-eyebrow'), element('h3', entry.title), element('p', entry.summary, 'lexicon-summary'));
    if (entry.stats?.length) {
      const stats = element('ul', '', 'lexicon-stats');
      entry.stats.forEach(stat => stats.append(element('li', stat)));
      detail.append(stats);
    }
    for (const image of entry.images || []) {
      const figure = element('figure', '', 'lexicon-figure');
      const img = document.createElement('img');
      img.src = `${import.meta.env.BASE_URL}assets/lexicon/${image.file}`;
      img.alt = `Model z gry: ${image.title}`;
      img.loading = 'lazy';
      figure.append(img);
      const caption = document.createElement('figcaption');
      caption.append(document.createTextNode(`Ujęcie modelu z gry: ${image.title}${image.author ? ` — ${image.author}. ` : '.'}`));
      if (image.author) {
        const source = element('a', 'Źródło'); source.href = image.source; source.target = '_blank'; source.rel = 'noopener noreferrer';
        const license = element('a', image.license); license.href = image.licenseUrl; license.target = '_blank'; license.rel = 'noopener noreferrer';
        caption.append(source, document.createTextNode(' · '), license);
      }
      figure.append(caption); detail.append(figure);
    }
    entry.paragraphs.forEach(text => detail.append(element('p', withKeys(text))));
    detail.scrollTop = 0;
    for (const button of list.querySelectorAll('button[data-entry]')) {
      if (button.dataset.entry === selected) button.setAttribute('aria-current', 'true');
      else button.removeAttribute('aria-current');
    }
  }
  function renderList() {
    const term = normalize(search.value.trim());
    const matches = LEXICON_ENTRIES.filter(entry => normalize([entry.title, entry.category, entry.summary, ...entry.paragraphs].join(' ')).includes(term));
    list.replaceChildren();
    let category = '';
    for (const entry of matches) {
      if (category !== entry.category) { category = entry.category; list.append(element('h3', category, 'lexicon-group')); }
      const button = element('button', entry.title, 'lexicon-item');
      button.type = 'button'; button.dataset.entry = entry.id;
      if (entry.id === selected) button.setAttribute('aria-current', 'true');
      button.addEventListener('click', () => show(entry));
      list.append(button);
    }
    if (!matches.length) { list.append(element('p', 'Nie znaleziono has\u0142a. Spr\u00f3buj innego s\u0142owa.', 'lexicon-no-results')); detail.replaceChildren(element('p', 'Brak wynik\u00f3w wyszukiwania.')); }
    else show(matches.find(entry => entry.id === selected) || matches[0]);
  }
  search.addEventListener('input', renderList);
  return { open() { search.value = ''; renderList(); show(LEXICON_ENTRIES.find(entry => entry.id === selected) || LEXICON_ENTRIES[0]); search.focus(); }, refresh() { const entry = LEXICON_ENTRIES.find(item => item.id === selected); if (entry) show(entry); } };
}
