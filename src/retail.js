import { RetailStage, MODEL_FILE } from './retail-stage.js';
const $=id=>document.getElementById(id),canvas=$('factory-canvas'),viewer=$('workspace-viewer'),loading=$('factory-loading');
const focusButtons=[...document.querySelectorAll('[data-focus]')];
const controls=['play','pause','stop','zoom-in','zoom-out','view-front','view-top','view-bottom','fit','cutaway','speed'];
let stage,ready=false,busy=false,voiceToken=0;
// Use the browser's available speech voices instead of the original WAV recordings.
const synth = window.speechSynthesis;
const voiceSupported = !!synth && typeof window.SpeechSynthesisUtterance === 'function';
const announcements = {
  en: {
    outdoor: 'Hello, and welcome to Style Mart! I am Meeta, your shopping assistant. Come inside and discover our latest designs, new arrivals, and exciting offers. We would love to help you find something special.',
    indoor: 'Welcome to Style Mart. I am here to help you shop. Explore our latest collections, ask me about offers, or let me guide you to the section you are looking for. Enjoy your shopping experience!'
  },
  ta: {
    outdoor: 'வணக்கம்! ஸ்டைல் மார்ட் கடைக்கு உங்களை அன்புடன் வரவேற்கிறேன். நான் மீட்டா, உங்கள் ஷாப்பிங் உதவியாளர். புதிய ஆடை வடிவமைப்புகள், புதிய வரவுகள் மற்றும் சிறப்புத் தள்ளுபடிகளைக் காண உள்ளே வாருங்கள். உங்களுக்குப் பிடித்த ஆடைகளைத் தேர்வு செய்ய நான் உதவுகிறேன்.',
    indoor: 'ஸ்டைல் மார்ட்டிற்கு வருக! நான் மீட்டா. எங்களிடம் உள்ள புதிய ஆடை வகைகளையும் சிறப்புச் சலுகைகளையும் பாருங்கள். உங்களுக்கு விருப்பமான ஆடைகள், விலை மற்றும் தள்ளுபடி பற்றிய தகவல்களை என்னிடம் கேளுங்கள். நீங்கள் தேடும் பகுதிக்கு வழிகாட்ட நான் தயாராக இருக்கிறேன். இனிய ஷாப்பிங் அனுபவம் அமைய வாழ்த்துகள்!'
  }
};
let currentUtterance = null;
let voiceList = [];
const voicePreferences = {en:'auto',ta:'auto'};
const languageSelect = document.createElement('select');
languageSelect.id = 'retail-language-choice';
languageSelect.setAttribute('aria-label','MEETA speaking language');
languageSelect.add(new Option('English','en'));
languageSelect.add(new Option('தமிழ் (Tamil)','ta'));
const languageLabel = document.createElement('label');
languageLabel.htmlFor = languageSelect.id;
languageLabel.textContent = 'Language';
const voiceSelect = document.createElement('select');
voiceSelect.id = 'retail-voice-choice';
voiceSelect.setAttribute('aria-label', 'MEETA speaking voice');
const voiceLabel = document.createElement('label');
voiceLabel.htmlFor = voiceSelect.id;
voiceLabel.textContent = 'Voice';
$('voice-stop').parentElement.append(languageLabel,languageSelect,voiceLabel,voiceSelect);
function voiceRank(v) {
  const name = v.name.toLowerCase();
  const lang = v.lang.toLowerCase().replace('_','-');
  let score = /^(en|ta)-in$/.test(lang) ? 35 : lang.startsWith('en-gb') ? 16 : lang.startsWith('en-us') ? 15 : 5;
  if (/natural|neural|online|premium|enhanced/.test(name)) score += 60;
  if (/google/.test(name)) score += 35;
  if (/zira|samantha|heera|neerja|jenny|aria|female|sonia|pallavi/.test(name)) score += 8;
  if (/espeak|festival|compact/.test(name)) score -= 30;
  return score;
}
function refreshVoices() {
  const lang = languageSelect.value || 'en';
  voiceList = voiceSupported ? synth.getVoices().filter(v => v.lang.toLowerCase().replace(/_/g,'-').split('-')[0]===lang).sort((a,b)=>voiceRank(b)-voiceRank(a)) : [];
  voiceSelect.replaceChildren();
  voiceSelect.add(new Option(voiceList.length ? 'Auto (recommended)' : lang==='ta' ? 'No Tamil voice found' : 'Auto (browser default)', 'auto'));
  for (const v of voiceList) voiceSelect.add(new Option(`${v.name} (${v.lang})`, v.voiceURI));
  const pref=voicePreferences[lang];
  voiceSelect.value=[...voiceSelect.options].some(o=>o.value===pref)?pref:'auto';
  voiceSelect.disabled=!voiceSupported || !voiceList.length;
  languageSelect.disabled=!voiceSupported;
}
if (voiceSupported) { refreshVoices(); synth.addEventListener('voiceschanged', refreshVoices); }
else refreshVoices();
voiceSelect.addEventListener('change',()=>{voicePreferences[languageSelect.value]=voiceSelect.value;stopVoice();});
languageSelect.addEventListener('change',()=>{stopVoice();refreshVoices();if(languageSelect.value==='ta' && !voiceList.length)voiceStatus('Tamil voice not found · Enable a Tamil speech voice on this device or try another browser.');else voiceStatus(languageSelect.value==='ta'?'தமிழ் குரல் தயார் · Press Play or select an announcement.':'English voice ready · Press Play or select an announcement.');});
const status=s=>{$('factory-status').textContent=s;};
const voiceStatus=s=>{$('voice-status').textContent=s;};
function markFocus(key){for(const b of focusButtons)b.setAttribute('aria-pressed',String(b.dataset.focus===key));}
function sync(){for(const key of ['play','pause','stop'])$(key).setAttribute('aria-pressed',String(stage?.playback===({play:'playing',pause:'paused',stop:'stopped'})[key]));$('cutaway').setAttribute('aria-pressed',String(!!stage?.cutaway));$('cutaway').textContent=stage?.cutaway?'Show exterior':'Show interiors';}
function setReady(value){ready=value;for(const id of controls)$(id).disabled=!value;for(const b of focusButtons)b.disabled=!value;}
async function load(){if(busy)return;busy=true;setReady(false);loading.hidden=false;$('factory-retry').hidden=true;$('factory-loading-title').textContent='Loading MEETA Retail Complex…';$('factory-loading-detail').textContent='Preparing 3D environment';try{if(!stage){stage=new RetailStage(canvas);stage.onManual=()=>{if(ready){markFocus('');status('Custom view · Drag to explore');}};}const gltf=await stage.load((p,bytes)=>{$('factory-loading-detail').textContent=p!==null?`Loading model · ${p}%`:`Loading model · ${(bytes/1048576).toFixed(1)} MB received`;});if(!gltf)return;loading.hidden=true;setReady(true);for(const b of focusButtons)if(['outdoor','indoor'].includes(b.dataset.focus))b.disabled=!stage.groups[b.dataset.focus];$('cutaway').disabled=!(stage.groups.roofs||stage.groups.glass);for(const id of ['play','pause','stop','speed'])$(id).disabled=!stage.actions.length;stage.speed(Number($('speed').value));markFocus('overview');sync();status(stage.actions.length?`${Math.round(stage.duration)}-second animation · Overview`:'Retail model loaded · Overview');}catch(e){console.error(e);$('factory-loading-title').textContent='Unable to open retail model';$('factory-loading-detail').textContent=stage?`Check models/${MODEL_FILE} is uploaded and valid.`:'WebGL could not start. Enable hardware acceleration or try another browser.';$('factory-retry').hidden=false;status('Model unavailable');}finally{busy=false;}}
const labels={overview:'Overview',outdoor:'Outdoor MEETA · Customer welcome',indoor:'Indoor MEETA · Shop assistance',shops:'Five shop interiors'};
function focus(key){if(ready&&stage.focus(key)){markFocus(key);sync();status(labels[key]);}}
for(const b of focusButtons)b.addEventListener('click',()=>focus(b.dataset.focus));
for(const key of ['play','pause','stop'])$(key).addEventListener('click',()=>{if(ready&&stage[key]()){sync();status({play:'Retail animation playing',pause:'Retail animation paused',stop:'Retail animation reset'}[key]);if(key==='play')startVoice(['outdoor','indoor']);else stopVoice();}});
$('speed').addEventListener('change',()=>stage?.speed(Number($('speed').value)));
$('cutaway').addEventListener('click',()=>{if(ready){stage.setCutaway(!stage.cutaway);sync();markFocus('');status(stage.cutaway?'Interior cutaway · Roof and glass hidden':'Exterior restored');}});
$('zoom-in').addEventListener('click',()=>stage?.zoom(.77));$('zoom-out').addEventListener('click',()=>stage?.zoom(1.3));
for(const name of ['front','top','bottom'])$(`view-${name}`).addEventListener('click',()=>{if(ready&&stage.view(name)){markFocus('');status(`${name[0].toUpperCase()+name.slice(1)} view`);}});
$('fit').addEventListener('click',()=>focus('overview'));$('factory-retry').addEventListener('click',load);
function stopVoice(){
  voiceToken++;
  if (voiceSupported) synth.cancel();
  currentUtterance = null;
  for(const id of ['voice-outdoor','voice-indoor'])$(id).setAttribute('aria-pressed','false');
  voiceStatus(voiceSupported ? 'Voice ready · Press Play or select an announcement.' : 'Speech unavailable in this browser. Try Chrome or Edge.');
}
function startVoice(queue, changeView=false){
  stopVoice(); const token=voiceToken;
  if (!voiceSupported) return;
  refreshVoices();
  const language=languageSelect.value || 'en';
  if(language==='ta' && !voiceList.length){
    voiceStatus('Tamil voice not found · Enable a Tamil speech voice on this device or try another browser. English voice is still available.');
    return;
  }
  function next(index){
    if(token!==voiceToken)return;
    if(index>=queue.length){stopVoice();voiceStatus('Announcements completed · Press Play to hear again.');return;}
    const key=queue[index];
    if(changeView && ready)focus(key);
    for(const k of ['outdoor','indoor'])$(`voice-${k}`).setAttribute('aria-pressed',String(k===key));
    const u=new window.SpeechSynthesisUtterance(announcements[language][key]);
    const selected=voiceList.find(v=>v.voiceURI===voiceSelect.value) || voiceList[0];
    if(selected) u.voice=selected;
    u.lang=selected?.lang || (language==='ta'?'ta-IN':'en-IN');
    u.rate=language==='ta'?.90:.92; u.pitch=1.02; u.volume=1;
    currentUtterance=u; // Retain a reference throughout speech.
    const who=(key==='outdoor'?'Outdoor welcome and special offers':'Indoor shopping assistance')+ (language==='ta'?' · Tamil':' · English');
    voiceStatus(`MEETA · Preparing ${who.toLowerCase()}…`);
    u.onstart=()=>{if(token===voiceToken)voiceStatus(`MEETA · ${who} · ${selected?.name || 'Default voice'}`);};
    u.onend=()=>{if(token===voiceToken){currentUtterance=null;next(index+1);}};
    u.onerror=e=>{
      if(token!==voiceToken)return;
      stopVoice();
      voiceStatus(`Voice unavailable (${e.error || 'speech error'}) · Choose another voice and try again.`);
    };
    try{synth.speak(u);}catch(e){if(token===voiceToken){stopVoice();voiceStatus('Unable to start speech · Try another browser or voice.');}}
  }
  next(0);
}
function announce(key){startVoice([key],true);}
$('voice-outdoor').addEventListener('click',()=>announce('outdoor'));$('voice-indoor').addEventListener('click',()=>announce('indoor'));$('voice-stop').addEventListener('click',stopVoice);
function fullscreenState(){const active=document.fullscreenElement===viewer||viewer.classList.contains('is-expanded');for(const id of ['fullscreen','stage-fullscreen'])$(id).setAttribute('aria-pressed',String(active));$('stage-fullscreen').textContent=active?'⤢':'⛶';$('fullscreen').innerHTML=active?'<span aria-hidden="true">⤢</span> Exit fullscreen':'<span aria-hidden="true">⛶</span> Fullscreen';stage?.resize();}
function expand(value){viewer.classList.toggle('is-expanded',value);document.body.classList.toggle('retail-expanded',value);fullscreenState();}
async function toggleFullscreen(){if(viewer.classList.contains('is-expanded')){expand(false);return;}if(document.fullscreenElement===viewer){await document.exitFullscreen();return;}try{if(!viewer.requestFullscreen)throw Error('Unsupported');await viewer.requestFullscreen();}catch{expand(true);}}
for(const id of ['fullscreen','stage-fullscreen'])$(id).addEventListener('click',toggleFullscreen);document.addEventListener('fullscreenchange',fullscreenState);document.addEventListener('keydown',e=>{if(e.key==='Escape'&&viewer.classList.contains('is-expanded'))expand(false);});
canvas.addEventListener('keydown',e=>{if(!ready||e.ctrlKey||e.altKey||e.metaKey)return;const k=e.key.toLowerCase();if(k==='r')focus('overview');else if(k==='f')$('view-front').click();else if(k==='t')$('view-top').click();else if(k==='b')$('view-bottom').click();else if(k==='+'||k==='=')stage.zoom(.77);else if(k==='-')stage.zoom(1.3);else return;e.preventDefault();});
for(const id of ['voice-outdoor','voice-indoor','voice-stop'])$(id).disabled=false;
voiceStatus(voiceSupported ? 'Voice ready · Choose a voice and press Play.' : 'Speech unavailable in this browser. Try Chrome or Edge.');
setReady(false);load();window.addEventListener('pagehide',e=>{stopVoice();if(!e.persisted)stage?.dispose();});
