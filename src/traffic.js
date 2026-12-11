import { TrafficStage, MODEL_FILE } from './traffic-stage.js';
const $=id=>document.getElementById(id);
const canvas=$('factory-canvas'),viewer=$('workspace-viewer'),loading=$('factory-loading');
const focusButtons=[...document.querySelectorAll('[data-focus]')];
const playback=['play','pause','stop','speed'];
const cameraControls=['zoom-in','zoom-out','view-front','view-top','view-bottom','fit'];
let stage,ready=false,busy=false;
const status=text=>{$('factory-status').textContent=text;};
function markFocus(key){for(const b of focusButtons)b.setAttribute('aria-pressed',String(b.dataset.focus===key));}
function sync(){for(const key of ['play','pause','stop'])$(key).setAttribute('aria-pressed',String(stage?.playback===({play:'playing',pause:'paused',stop:'stopped'})[key]));}
function setReady(value){ready=value;for(const id of [...playback,...cameraControls,'scene-focus'])$(id).disabled=!value;for(const b of focusButtons)b.disabled=!value;}
async function load(){
  if(busy)return;busy=true;setReady(false);loading.hidden=false;$('factory-retry').hidden=true;
  $('factory-loading-title').textContent='Loading MEETA Traffic Environment…';$('factory-loading-detail').textContent='Preparing 3D environment';
  try{
    if(!stage){stage=new TrafficStage(canvas);stage.onManual=()=>{if(ready){markFocus('');status('Custom view · Drag to explore');}};}
    const gltf=await stage.load((p,bytes)=>{$('factory-loading-detail').textContent=p!==null?`Loading model · ${p}%`:`Loading model · ${(bytes/1048576).toFixed(1)} MB received`;});
    if(!gltf)return;
    const select=$('scene-focus');select.replaceChildren(new Option('Full environment',''));
    for(const [kind,label] of [['robot','MEETA Robots'],['location','Traffic Locations']]){
      const group=document.createElement('optgroup');group.label=label;
      stage.targets.forEach((target,i)=>{if(target.kind===kind)group.append(new Option(target.name,String(i)));});
      if(group.children.length)select.append(group);
    }
    loading.hidden=true;setReady(true);select.disabled=!stage.targets.length;
    for(const id of playback)$(id).disabled=!stage.actions.length;
    stage.speed(Number($('speed').value));markFocus('overview');sync();
    status(stage.actions.length?`${stage.actions.length} animation clip(s) · Overview`:'Traffic model loaded · No embedded animation clips');
  }catch(e){console.error(e);$('factory-loading-title').textContent='Unable to open traffic model';$('factory-loading-detail').textContent=stage?`Check models/${MODEL_FILE} is uploaded and valid.`:'WebGL could not start. Enable hardware acceleration or try another browser.';$('factory-retry').hidden=false;status('Model unavailable');}
  finally{busy=false;}
}
function focus(key){if(ready&&stage.focus(key)){$('scene-focus').value='';markFocus(key);status(({overview:'Full traffic environment',front:'Road view',top:'Aerial view',bottom:'Bottom view'})[key]||'Custom view');}}
for(const b of focusButtons)b.addEventListener('click',()=>focus(b.dataset.focus));
$('scene-focus').addEventListener('change',()=>{const value=$('scene-focus').value;if(value===''){focus('overview');return;}if(ready&&stage.focusTarget(Number(value))){markFocus('');status(`Focused on ${stage.targets[Number(value)].name}`);}});
for(const key of ['play','pause','stop'])$(key).addEventListener('click',()=>{if(ready&&stage[key]()){sync();status(({play:'Traffic animation playing',pause:'Traffic animation paused',stop:'Traffic animation reset'})[key]);}});
$('speed').addEventListener('change',()=>stage?.speed(Number($('speed').value)));
$('zoom-in').addEventListener('click',()=>stage?.zoom(.77));$('zoom-out').addEventListener('click',()=>stage?.zoom(1.3));
for(const name of ['front','top','bottom'])$(`view-${name}`).addEventListener('click',()=>focus(name));
$('fit').addEventListener('click',()=>focus('overview'));$('factory-retry').addEventListener('click',load);

// Optional, user-triggered road safety announcements. These do not control real signals.
const messages={
 en:{rules:'Hello, I am MEETA. Please follow traffic rules. Stop at the red signal, obey the speed limit and never use your phone while driving. Keep the pedestrian crossing clear.',helmet:'For your safety, always wear a properly fastened helmet when riding a two wheeler. Drivers and passengers, fasten your seat belts. Drive carefully and keep a safe distance.',crossing:'Please give way to pedestrians. Help children and senior citizens cross safely at designated crossings. Wait for the pedestrian signal and check that vehicles have stopped before crossing.'},
 ta:{rules:'வணக்கம், நான் மீட்டா. போக்குவரத்து விதிகளைப் பின்பற்றுங்கள். சிவப்பு விளக்கில் நிறுத்துங்கள். வேக வரம்பைக் கடைப்பிடியுங்கள். வாகனம் ஓட்டும்போது கைப்பேசியைப் பயன்படுத்தாதீர்கள்.',helmet:'இருசக்கர வாகனத்தில் செல்லும்போது தலைக்கவசத்தைச் சரியாக அணியுங்கள். காரில் பயணம் செய்யும்போது சீட் பெல்ட் அணியுங்கள். பாதுகாப்பான இடைவெளியைக் கடைப்பிடியுங்கள்.',crossing:'பாதசாரிகளுக்கு வழி விடுங்கள். குழந்தைகளும் முதியவர்களும் பாதுகாப்பாகச் சாலையைக் கடக்க உதவுங்கள். பாதசாரி சிக்னலைக் கவனித்து, வாகனங்கள் நின்ற பிறகு சாலையைக் கடக்கவும்.'}
};
const keys=['rules','helmet','crossing'],synth=window.speechSynthesis;
const voiceSupported=!!synth&&typeof window.SpeechSynthesisUtterance==='function';
const voiceStatus=text=>{$('voice-status').textContent=text;};
const language=document.createElement('select'),voice=document.createElement('select');
language.id='traffic-language';voice.id='traffic-voice';language.add(new Option('English','en'));language.add(new Option('தமிழ் (Tamil)','ta'));
for(const [control,text] of [[language,'Language'],[voice,'Voice']]){const label=document.createElement('label');label.htmlFor=control.id;label.textContent=text;$('voice-stop').parentElement.append(label,control);}
let voices=[],utterance=null,token=0;
function refreshVoices(){const old=voice.value;voices=voiceSupported?synth.getVoices().filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===language.value):[];voices.sort((a,b)=>Number(/natural|neural|google|female/i.test(b.name))-Number(/natural|neural|google|female/i.test(a.name)));voice.replaceChildren(new Option(voices.length?'Auto (recommended)':language.value==='ta'?'No Tamil voice found':'Browser default','auto'));for(const v of voices)voice.add(new Option(`${v.name} (${v.lang})`,v.voiceURI));if([...voice.options].some(o=>o.value===old))voice.value=old;voice.disabled=!voices.length;}
function stopVoice(){token++;if(voiceSupported)synth.cancel();utterance=null;for(const key of keys)$(`voice-${key}`).setAttribute('aria-pressed','false');voiceStatus(voiceSupported?'Voice ready · Select a road safety announcement.':'Speech unavailable in this browser.');}
function announce(key){stopVoice();if(!voiceSupported)return;refreshVoices();if(language.value==='ta'&&!voices.length){voiceStatus('Tamil voice not found · Install or enable a Tamil speech voice.');return;}const current=token;const u=new SpeechSynthesisUtterance(messages[language.value][key]);const selected=voices.find(v=>v.voiceURI===voice.value)||voices[0];if(selected)u.voice=selected;u.lang=selected?.lang||(language.value==='ta'?'ta-IN':'en-IN');u.rate=.92;utterance=u;$(`voice-${key}`).setAttribute('aria-pressed','true');voiceStatus('MEETA · Preparing announcement…');u.onstart=()=>{if(current===token)voiceStatus('MEETA · '+$(`voice-${key}`).textContent);};u.onend=()=>{if(current===token){stopVoice();voiceStatus('Announcement completed.');}};u.onerror=e=>{if(current===token){stopVoice();voiceStatus(`Voice unavailable (${e.error||'speech error'}) · Try another voice.`);}};try{synth.speak(u);}catch{stopVoice();voiceStatus('Unable to start speech.');}}
for(const key of keys){$(`voice-${key}`).disabled=!voiceSupported;$(`voice-${key}`).addEventListener('click',()=>announce(key));}
$('voice-stop').disabled=!voiceSupported;$('voice-stop').addEventListener('click',stopVoice);language.disabled=!voiceSupported;language.addEventListener('change',()=>{stopVoice();refreshVoices();});voice.addEventListener('change',stopVoice);if(voiceSupported)synth.addEventListener('voiceschanged',refreshVoices);refreshVoices();stopVoice();
// Fullscreen inside the workspace iframe can change dimensions over several
// frames. Re-measure after layout settles, without loading the GLB again.
let resizeGeneration=0,resizeTimers=[];
function refreshViewport(){
  const generation=++resizeGeneration;
  for(const timer of resizeTimers)clearTimeout(timer);
  resizeTimers=[];
  stage?.scheduleResize();
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(generation===resizeGeneration)stage?.resize();
  }));
  for(const delay of [80,250,500])resizeTimers.push(setTimeout(()=>{
    if(generation===resizeGeneration)stage?.resize();
  },delay));
}
function fullscreenState(){
  const active=document.fullscreenElement===viewer||viewer.classList.contains('is-expanded');
  for(const id of ['fullscreen','stage-fullscreen'])$(id).setAttribute('aria-pressed',String(active));
  $('stage-fullscreen').textContent=active?'⤢':'⛶';
  $('fullscreen').innerHTML=active?'<span aria-hidden="true">⤢</span> Exit fullscreen':'<span aria-hidden="true">⛶</span> Fullscreen';
  refreshViewport();
}
function expand(value){viewer.classList.toggle('is-expanded',value);document.body.classList.toggle('retail-expanded',value);fullscreenState();}
let fullscreenBusy=false;
async function toggleFullscreen(){
  if(fullscreenBusy)return;
  fullscreenBusy=true;
  try{
    if(viewer.classList.contains('is-expanded')){expand(false);return;}
    if(document.fullscreenElement===viewer){await document.exitFullscreen();return;}
    try{if(!viewer.requestFullscreen)throw Error('Unsupported');await viewer.requestFullscreen();}
    catch{expand(true);}
  }catch(e){console.warn('Unable to switch fullscreen mode',e);}
  finally{fullscreenBusy=false;fullscreenState();}
}
for(const id of ['fullscreen','stage-fullscreen'])$(id).addEventListener('click',toggleFullscreen);
document.addEventListener('fullscreenchange',fullscreenState);
window.addEventListener('resize',refreshViewport);
window.visualViewport?.addEventListener('resize',refreshViewport);
window.addEventListener('pageshow',refreshViewport);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshViewport();});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&viewer.classList.contains('is-expanded'))expand(false);});
canvas.addEventListener('keydown',e=>{if(!ready||e.ctrlKey||e.altKey||e.metaKey)return;const k=e.key.toLowerCase();if(k==='r')focus('overview');else if(k==='f')focus('front');else if(k==='t')focus('top');else if(k==='b')focus('bottom');else if(k==='+'||k==='=')stage.zoom(.77);else if(k==='-')stage.zoom(1.3);else return;e.preventDefault();});
setReady(false);load();window.addEventListener('pagehide',e=>{stopVoice();if(!e.persisted)stage?.dispose();});
