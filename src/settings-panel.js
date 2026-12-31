import { createLexicon } from './lexicon.js';
import { BINDING_LABELS, assignKey, normalizeSettings } from './game-settings.js';

const arrowLabels = {ArrowUp:'\u2191',ArrowDown:'\u2193',ArrowLeft:'\u2190',ArrowRight:'\u2192'};
const labelKey = code => arrowLabels[code] || code?.replace(/^Key/, '').replace(/^Digit/, '').replace('ShiftLeft','Shift L').replace('ShiftRight','Shift P').replace('ControlLeft','Ctrl L').replace('ControlRight','Ctrl P').replace('Space','Spacja') || '\u2014';
export function createSettingsPanel({ initial, onChange, onOpen, onClose }) {
  const el=id=>document.getElementById(id), modal=el('settings-modal'), list=el('settings-bindings'), status=el('settings-binding-status');
  let settings=initial, opened=false, capturing=null, returnFocus=null, lexiconOpened=false, lexiconOrigin='settings';
  const lexicon=createLexicon({getBindings:()=>settings.bindings,labelKey});
  const sliders=[['music','musicVolume'],['sfx','sfxVolume'],['brightness','brightness'],['lighting','lighting']];
  function updateHelp() {
    const pair=(a,b)=>`${labelKey(settings.bindings[a]?.[0])} / ${labelKey(settings.bindings[b]?.[0])}`;
    for (const [id,text] of [['help-pitch',pair('pitchUp','pitchDown')],['help-yaw',pair('yawLeft','yawRight')],['help-boost',labelKey(settings.bindings.boost?.[0])],['help-turbo',labelKey(settings.bindings.turbo?.[0])],['turbo-key',labelKey(settings.bindings.turbo?.[0])],['help-torpedo',labelKey(settings.bindings.torpedo?.[0])],['torpedo-key',labelKey(settings.bindings.torpedo?.[0])],['help-roll',pair('rollLeft','rollRight')]]) { const node=el(id);if(node)node.textContent=text; }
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
    el('setting-mute').checked=settings.musicMuted;el('setting-difficulty').value=settings.difficulty;
  }
  function change(next,keys=false){settings=next;render();if(keys)renderBindings();onChange(settings);}
  for(const [id,key] of sliders)el(`setting-${id}`).addEventListener('input',event=>change({...settings,[key]:Number(event.target.value)/100}));
  el('setting-mute').addEventListener('change',event=>change({...settings,musicMuted:event.target.checked}));
  el('setting-difficulty').addEventListener('change',event=>change({...settings,difficulty:event.target.value}));
  el('settings-reset').addEventListener('click',()=>{capturing=null;status.textContent='Przywrócono ustawienia domyślne.';change(normalizeSettings({}),true)});
  function open(){if(opened)return;opened=true;returnFocus=document.activeElement;modal.hidden=false;onOpen();el('settings-close').focus();}
  function showSettings(){lexiconOpened=false;el('lexicon-view').hidden=true;el('settings-view').hidden=false;modal.setAttribute('aria-labelledby','settings-title');el('settings-lexicon').focus();}
  function showLexicon(origin){lexiconOrigin=origin;if(!opened)open();lexiconOpened=true;el('settings-view').hidden=true;el('lexicon-view').hidden=false;modal.setAttribute('aria-labelledby','lexicon-title');lexicon.open();}
  function backFromLexicon(){if(lexiconOrigin==='hud')close();else showSettings();}
  function close(){if(!opened)return;opened=false;capturing=null;lexiconOpened=false;el('lexicon-view').hidden=true;el('settings-view').hidden=false;modal.setAttribute('aria-labelledby','settings-title');modal.hidden=true;onClose();if(returnFocus?.focus)returnFocus.focus();}
  el('lexicon-open').addEventListener('click',()=>showLexicon('hud'));el('settings-lexicon').addEventListener('click',()=>showLexicon('settings'));el('lexicon-back').addEventListener('click',backFromLexicon);el('lexicon-close').addEventListener('click',close);el('lexicon-done').addEventListener('click',close);
  el('settings-open').addEventListener('click',open);el('settings-close').addEventListener('click',close);el('settings-done').addEventListener('click',close);
  window.addEventListener('keydown',event=>{
    if(opened&&capturing){event.preventDefault();event.stopImmediatePropagation();
      if(event.code==='Escape'){capturing=null;status.textContent='Anulowano zmianę klawisza.';renderBindings();return;}
      const result=assignKey(settings,capturing,event.code);if(!result.ok){status.textContent=result.reason;return;}
      const action=capturing;capturing=null;status.textContent=`Zmieniono: ${BINDING_LABELS[action]}.`;change(result.settings,true);return;
    }
    if(event.code==='Escape'&&!event.repeat){event.preventDefault();event.stopImmediatePropagation();if(opened&&lexiconOpened)backFromLexicon();else if(opened)close();else open();}
  },true);
  render();renderBindings();
  return {open,close,get isOpen(){return opened},setSettings(value){settings=value;render();renderBindings()}};
}
