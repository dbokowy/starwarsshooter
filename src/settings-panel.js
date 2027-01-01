import { createLexicon } from './lexicon.js';
import { BINDING_LABELS, assignKey, normalizeSettings } from './game-settings.js';

const arrowLabels = {ArrowUp:'\u2191',ArrowDown:'\u2193',ArrowLeft:'\u2190',ArrowRight:'\u2192'};
const labelKey = code => arrowLabels[code] || code?.replace(/^Key/, '').replace(/^Digit/, '').replace('ShiftLeft','Shift L').replace('ShiftRight','Shift P').replace('ControlLeft','Ctrl L').replace('ControlRight','Ctrl P').replace('Space','Spacja') || '\u2014';
export function createSettingsPanel({ initial, onChange, onOpen, onClose, onAudioPreview = () => {} }) {
  const el=id=>document.getElementById(id), modal=el('settings-modal'), list=el('settings-bindings'), status=el('settings-binding-status');
  let committed=normalizeSettings(initial), settings=normalizeSettings(initial), opened=false, capturing=null, returnFocus=null;
  const lexicon=createLexicon({getBindings:()=>settings.bindings,labelKey});
  const sliders=[['music','musicVolume'],['sfx','sfxVolume'],['brightness','brightness'],['lighting','lighting']];
  function updateHelp() {
    const pair=(a,b)=>`${labelKey(settings.bindings[a]?.[0])} / ${labelKey(settings.bindings[b]?.[0])}`;
    for (const [id,text] of [['help-pitch',pair('pitchUp','pitchDown')],['help-yaw',pair('yawLeft','yawRight')],['help-boost',labelKey(settings.bindings.boost?.[0])],['help-turbo',labelKey(settings.bindings.turbo?.[0])],['help-torpedo',labelKey(settings.bindings.torpedo?.[0])],['help-roll',pair('rollLeft','rollRight')]]) { const node=el(id);if(node)node.textContent=text; }
  }
  function renderBindings() {
    list.replaceChildren();
    for (const [action,label] of Object.entries(BINDING_LABELS)) {
      const row=document.createElement('div'),name=document.createElement('span'),button=document.createElement('button');
      row.className='binding-row';name.textContent=label;button.type='button';button.dataset.action=action;
      button.textContent=settings.bindings[action].map(labelKey).join(' / ') || 'Nie przypisano';
      button.setAttribute('aria-label',`Zmień klawisz: ${label}`);
      button.addEventListener('click',()=>{capturing=action;for(const b of list.querySelectorAll('button'))b.classList.toggle('active',b===button);status.textContent=`Naciśnij nowy klawisz: ${label}.`;});
      row.append(name,button);list.append(row);
    }
    updateHelp();
  }
  function render() {
    for (const [id,key] of sliders) {const value=Math.round(settings[key]*100);el(`setting-${id}`).value=String(value);el(`setting-${id}-value`).textContent=`${value}%`;}
    el('setting-mute').checked=settings.musicMuted;el('setting-radar').checked=settings.radarVisible;el('setting-difficulty').value=settings.difficulty;el('setting-graphics').value=settings.graphicsQuality;
  }
  function change(next,keys=false){settings=next;render();if(keys)renderBindings();}
  for(const [id,key] of sliders)el(`setting-${id}`).addEventListener('input',event=>{change({...settings,[key]:Number(event.target.value)/100});if(id==='music'||id==='sfx')onAudioPreview(settings,id)});
  el('setting-mute').addEventListener('change',event=>{change({...settings,musicMuted:event.target.checked});onAudioPreview(settings,'music')});
  el('setting-radar').addEventListener('change',event=>change({...settings,radarVisible:event.target.checked}));
  el('setting-difficulty').addEventListener('change',event=>change({...settings,difficulty:event.target.value}));
  el('setting-graphics').addEventListener('change',event=>change({...settings,graphicsQuality:event.target.value}));
  el('settings-reset').addEventListener('click',()=>{capturing=null;status.textContent='Wybrano ustawienia domyślne. Zapisz, aby je zastosować.';change(normalizeSettings({}),true);onAudioPreview(settings,'music')});
  function open(){if(opened)return;settings=normalizeSettings(committed);status.textContent='';render();renderBindings();opened=true;returnFocus=document.activeElement;modal.hidden=false;onOpen();el('settings-close').focus();}
  function showLexicon(){if(!opened)open();el('settings-view').hidden=true;el('lexicon-view').hidden=false;modal.setAttribute('aria-labelledby','lexicon-title');lexicon.open();}
  function close(){if(!opened)return;opened=false;capturing=null;settings=normalizeSettings(committed);onAudioPreview(settings,'restore');render();renderBindings();el('lexicon-view').hidden=true;el('settings-view').hidden=false;modal.setAttribute('aria-labelledby','settings-title');modal.hidden=true;onClose();if(returnFocus?.focus)returnFocus.focus();}
  function save(){if(!opened)return;committed=normalizeSettings(settings);onChange(committed);close();}
  el('lexicon-open').addEventListener('click',showLexicon);el('lexicon-close').addEventListener('click',close);
  el('settings-open').addEventListener('click',open);el('settings-close').addEventListener('click',close);el('settings-done').addEventListener('click',save);
  window.addEventListener('keydown',event=>{
    if(opened&&capturing){event.preventDefault();event.stopImmediatePropagation();
      if(event.code==='Escape'){capturing=null;status.textContent='Anulowano zmianę klawisza.';renderBindings();return;}
      const result=assignKey(settings,capturing,event.code);if(!result.ok){status.textContent=result.reason;return;}
      const action=capturing;capturing=null;status.textContent=`Zmieniono: ${BINDING_LABELS[action]}.`;change(result.settings,true);return;
    }
    if(event.code==='Escape'&&!event.repeat){event.preventDefault();event.stopImmediatePropagation();if(opened)close();else open();}
  },true);
  render();renderBindings();
  return {open,close,get isOpen(){return opened},setSettings(value){committed=normalizeSettings(value);settings=normalizeSettings(value);render();renderBindings()}};
}
