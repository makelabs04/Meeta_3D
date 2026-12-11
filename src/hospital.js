import { HospitalStage, MODEL_FILE } from './hospital-stage.js';
const $=id=>document.getElementById(id);
const canvas=$('factory-canvas'),viewer=$('workspace-viewer'),loading=$('factory-loading');
const focusButtons=[...document.querySelectorAll('[data-focus]')];
const playback=['play','pause','stop','speed'];
const cameraControls=['zoom-in','zoom-out','view-front','view-top','view-bottom','fit'];
let stage,ready=false,busy=false;
const status=text=>{$('factory-status').textContent=text;};
function markFocus(key){for(const b of focusButtons)b.setAttribute('aria-pressed',String(b.dataset.focus===key));}
function sync(){for(const key of ['play','pause','stop'])$(key).setAttribute('aria-pressed',String(stage?.playback===({play:'playing',pause:'paused',stop:'stopped'})[key]));}
function setReady(value){ready=value;$('voice-selected').disabled=true;for(const id of [...playback,...cameraControls,'scene-focus','patient-mode'])$(id).disabled=!value;for(const b of focusButtons)b.disabled=!value;}
async function load(){
  if(busy)return;busy=true;setReady(false);loading.hidden=false;$('factory-retry').hidden=true;
  $('factory-loading-title').textContent='Loading MEETA Hospital Environment…';$('factory-loading-detail').textContent='Preparing 3D environment';
  try{
    if(!stage){stage=new HospitalStage(canvas);stage.onManual=()=>{if(ready){markFocus('');status('Custom view · Drag to explore');}};}
    const gltf=await stage.load((p,bytes)=>{$('factory-loading-detail').textContent=p!==null?`Loading model · ${p}%`:`Loading model · ${(bytes/1048576).toFixed(1)} MB received`;});
    if(!gltf)return;
    const select=$('scene-focus');select.replaceChildren(new Option('Full environment',''));
    for(const [kind,label] of [['robot','MEETA Robots'],['location','Hospital Service Locations']]){
      const group=document.createElement('optgroup');group.label=label;
      stage.targets.forEach((target,i)=>{if(target.kind===kind)group.append(new Option(target.name,String(i)));});
      if(group.children.length)select.append(group);
    }
    loading.hidden=true;setReady(true);select.disabled=!stage.targets.length;
    for(const id of playback)$(id).disabled=!stage.actions.length;
    stage.speed(Number($('speed').value));stage.setCrowd($('patient-mode').value==='full');markFocus('overview');sync();
    status(stage.actions.length?`${stage.actions.length} animation clip(s) · Overview`:'Hospital model loaded · No embedded animation clips');
  }catch(e){console.error(e);$('factory-loading-title').textContent='Unable to open hospital model';$('factory-loading-detail').textContent=stage?`Check models/${MODEL_FILE} is uploaded and valid.`:'WebGL could not start. Enable hardware acceleration or try another browser.';$('factory-retry').hidden=false;status('Model unavailable');}
  finally{busy=false;}
}
function focus(key){if(ready&&stage.focus(key)){stopVoice();$('scene-focus').value='';$('voice-selected').disabled=true;markFocus(key);status(({overview:'Full hospital environment',front:'Front view',top:'Aerial view',bottom:'Bottom view'})[key]||'Custom view');}}
for(const b of focusButtons)b.addEventListener('click',()=>focus(b.dataset.focus));
$('scene-focus').addEventListener('change',()=>{const value=$('scene-focus').value;if(value===''){focus('overview');return;}if(ready&&stage.focusTarget(Number(value))){markFocus('');const target=stage.targets[Number(value)];$('voice-selected').disabled=!voiceSupported||!target.voice;status(`Focused on ${target.name}`);sync();if(target.voice&&$('auto-voice').checked)announce(target.voice);else stopVoice();}});
$('patient-mode').addEventListener('change',()=>{if(ready)stage.setCrowd($('patient-mode').value==='full');});
$('auto-voice').addEventListener('change',()=>{if(!$('auto-voice').checked)stopVoice();else replaySelected();});
for(const key of ['play','pause','stop'])$(key).addEventListener('click',()=>{if(ready&&stage[key]()){if(key!=='play')stopVoice();sync();status(({play:'Hospital animation playing',pause:'Hospital animation paused',stop:'Hospital animation reset'})[key]);}});
$('speed').addEventListener('change',()=>stage?.speed(Number($('speed').value)));
$('zoom-in').addEventListener('click',()=>stage?.zoom(.77));$('zoom-out').addEventListener('click',()=>stage?.zoom(1.3));
for(const name of ['front','top','bottom'])$(`view-${name}`).addEventListener('click',()=>focus(name));
$('fit').addEventListener('click',()=>focus('overview'));$('factory-retry').addEventListener('click',load);

// User-triggered demonstration audio. No clinical actions or diagnosis.
const messages={
 en:{welcome:'Hello, I am MEETA. Welcome to the hospital. I can help you find reception, consultation rooms and other services. Please ask hospital staff for medical advice or urgent assistance.',wheelchair:'I am MEETA. I can help visitors find patient transport and wheelchair assistance. Please ask trained hospital staff to help move patients safely.',operation:'This is a demonstration of MEETA supporting the operation team with guidance and supply coordination. All surgical procedures and instrument handling must be supervised by qualified clinical staff.',scan:'This is the scan service demonstration. MEETA can guide patients to the diagnostic service and help explain the next administrative steps. Scan results must be reviewed and communicated by qualified medical professionals.'},
 ta:{welcome:'வணக்கம், நான் மீட்டா. மருத்துவமனைக்கு வரவேற்கிறேன். வரவேற்பு பகுதி மற்றும் மருத்துவ ஆலோசனை அறைகளுக்குச் செல்ல வழிகாட்டுகிறேன். மருத்துவ உதவிக்கு மருத்துவமனை பணியாளர்களை அணுகுங்கள்.',wheelchair:'நோயாளிகளுக்கு சக்கர நாற்காலி உதவி கிடைக்கும் இடத்தை நான் வழிகாட்டுகிறேன். நோயாளிகளைப் பாதுகாப்பாக நகர்த்த பயிற்சி பெற்ற பணியாளர்களின் உதவியைப் பெறுங்கள்.',operation:'இது அறுவை சிகிச்சைக் குழுவிற்கு வழிகாட்டுதல் மற்றும் பொருட்கள் ஒருங்கிணைப்பு செய்யும் மீட்டாவின் விளக்கக் காட்சி. அனைத்து மருத்துவச் செயல்முறைகளும் தகுதி பெற்ற மருத்துவப் பணியாளர்களின் மேற்பார்வையில் நடைபெற வேண்டும்.',scan:'இது ஸ்கேன் சேவையின் விளக்கக் காட்சி. பரிசோதனைப் பகுதிக்குச் செல்ல நான் வழிகாட்டுகிறேன். பரிசோதனை முடிவுகளைத் தகுதி பெற்ற மருத்துவ நிபுணர்கள் மதிப்பிட்டு தெரிவிக்க வேண்டும்.'}
};
// Location-specific sample visitor / MEETA conversations. No live patient records.
const conversations={
 en:{
 welcome:['Where is the registration counter?','Welcome. Please enter through the main entrance. Reception is on your right, off the main corridor.'],
 parking:['Where can I park my vehicle?','Please use the marked parking bays. Accessible parking is on the right. Keep the drop-off and emergency access clear.'],
 wheelchair:['Can you help me with a wheelchair?','Yes. I will guide you to wheelchair assistance. A trained attendant will help you transfer and move safely.'],
 reception:['I am visiting a patient. Can you tell me where to go?','Please give the reception staff the patient reference and confirm visiting permission. I can guide you to the appropriate ward after staff verification.'],
 doctor:['Where can I meet the doctor?','The consultation OPD is across the central corridor. Please register first and wait for your appointment number.'],
 operation:['MEETA, can you help prepare the instruments?','The demonstration instrument trolley is ready. Please verify the sterile packs. The surgical team remains responsible for instrument handling and procedures.'],
 scan:['Is my scan result ready?','The demonstration scan has been completed. The sample result is marked for clinician review. Your actual report must be released by the radiology team.'],
 ward:['Where is the patient ward?','The ward is on the far right side of the central corridor. Please confirm the bed number with the ward staff.'],
 pharmacy:['Where can I collect my medicines?','The pharmacy is on the left side of the entrance corridor. Please show your prescription to the pharmacist.'],
 lab:['Where should I give my blood sample?','Please visit the laboratory and show your test request. Laboratory staff will collect the sample and explain the collection process.'],
 emergency:['Where is the emergency room?','The emergency room is on the right wing. Please contact emergency staff immediately if medical help is urgent.']},
 ta:{
 welcome:['பதிவு செய்யும் இடம் எங்கே?','வணக்கம். பிரதான நுழைவாயில் வழியாக உள்ளே வாருங்கள். வரவேற்பு அறை வலதுபுறம் உள்ளது.'],
 parking:['வாகனத்தை எங்கே நிறுத்த வேண்டும்?','குறிக்கப்பட்ட வாகன நிறுத்த இடங்களைப் பயன்படுத்துங்கள். அவசரப் பாதையைத் திறந்துவையுங்கள்.'],
 wheelchair:['சக்கர நாற்காலி உதவி கிடைக்குமா?','நிச்சயமாக. பயிற்சி பெற்ற மருத்துவமனை பணியாளர் பாதுகாப்பாக உதவுவார்.'],
 reception:['நோயாளியைப் பார்க்க எங்கே செல்ல வேண்டும்?','வரவேற்புப் பணியாளரிடம் நோயாளியின் விவரத்தைக் கூறி அனுமதி பெற்ற பிறகு வார்டுக்குச் செல்லுங்கள்.'],
 doctor:['மருத்துவரை எங்கே சந்திக்கலாம்?','மைய நடைபாதைக்கு எதிரே ஆலோசனை அறை உள்ளது. முதலில் பதிவு செய்யுங்கள்.'],
 operation:['மீட்டா, கருவிகளைத் தயார் செய்ய முடியுமா?','இது விளக்கக் காட்சி. கருவிகளை மருத்துவக் குழு சரிபார்த்து பயன்படுத்த வேண்டும்.'],
 scan:['எனது ஸ்கேன் முடிவு தயாரா?','விளக்கக் காட்சியின் ஸ்கேன் முடிந்தது. உண்மையான பரிசோதனை முடிவை மருத்துவ நிபுணர் வழங்க வேண்டும்.'],
 ward:['நோயாளி வார்டு எங்கே?','மைய நடைபாதையின் வலது கடைசியில் உள்ளது. படுக்கை எண்ணை பணியாளரிடம் உறுதி செய்யுங்கள்.'],
 pharmacy:['மருந்து எங்கே வாங்கலாம்?','இடதுபுறத்தில் மருந்தகம் உள்ளது. மருந்துச் சீட்டைக் காட்டுங்கள்.'],
 lab:['பரிசோதனை மாதிரி எங்கே கொடுக்க வேண்டும்?','ஆய்வகத்திற்குச் சென்று பரிசோதனைச் சீட்டைக் காட்டுங்கள்.'],
 emergency:['அவசர சிகிச்சை அறை எங்கே?','வலது பகுதியில் உள்ளது. உடனடியாக மருத்துவப் பணியாளரை அணுகுங்கள்.']}
};
const keys=['welcome','wheelchair','operation','scan'],synth=window.speechSynthesis;
const voiceSupported=!!synth&&typeof window.SpeechSynthesisUtterance==='function';
const voiceStatus=text=>{$('voice-status').textContent=text;};
const language=document.createElement('select'),voice=document.createElement('select');
language.id='hospital-language';voice.id='hospital-voice';language.add(new Option('English','en'));language.add(new Option('தமிழ் (Tamil)','ta'));
for(const [control,text] of [[language,'Language'],[voice,'Voice']]){const label=document.createElement('label');label.htmlFor=control.id;label.textContent=text;$('voice-stop').parentElement.append(label,control);}
let voices=[],utterance=null,token=0;
function refreshVoices(){const old=voice.value;voices=voiceSupported?synth.getVoices().filter(v=>v.lang.toLowerCase().split(/[-_]/)[0]===language.value):[];voices.sort((a,b)=>Number(/natural|neural|google|female/i.test(b.name))-Number(/natural|neural|google|female/i.test(a.name)));voice.replaceChildren(new Option(voices.length?'Auto (recommended)':language.value==='ta'?'No Tamil voice found':'Browser default','auto'));for(const v of voices)voice.add(new Option(`${v.name} (${v.lang})`,v.voiceURI));if([...voice.options].some(o=>o.value===old))voice.value=old;voice.disabled=!voices.length;}
function stopVoice(){token++;if(voiceSupported)synth.cancel();utterance=null;for(const key of keys)$(`voice-${key}`).setAttribute('aria-pressed','false');voiceStatus(voiceSupported?'Voice ready · Select a MEETA robot to hear its conversation.':'Speech unavailable in this browser.');}
function announce(key){
 stopVoice();if(!voiceSupported)return;refreshVoices();if(language.value==='ta'&&!voices.length){voiceStatus('Tamil voice not found · Install or enable a Tamil speech voice.');return;}
 const current=token, selected=voices.find(v=>v.voiceURI===voice.value)||voices.find(v=>/female|zira|samantha|veena|neerja|swara|raveena|priya|kavya|pallavi|lekha/i.test(v.name))||voices[0],questionVoice=voices.find(v=>/\bmale\b|david|mark|ravi|prabhat|daniel|guy|mohan/i.test(v.name))||selected,lines=conversations[language.value][key]||conversations[language.value].welcome;
 const button=$(`voice-${key}`);button?.setAttribute('aria-pressed','true');
 function speakLine(i){if(current!==token)return;const u=new SpeechSynthesisUtterance(lines[i]);const speaker=i===0?questionVoice:selected;if(speaker)u.voice=speaker;u.lang=speaker?.lang||(language.value==='ta'?'ta-IN':'en-IN');u.rate=i===0?1:.91;u.pitch=i===0?.87:1.12;utterance=u;
  u.onstart=()=>{if(current===token)voiceStatus((i===0?'Visitor / staff: ':'MEETA: ')+lines[i]);};
  u.onend=()=>{if(current!==token)return;if(i+1<lines.length){speakLine(i+1);}else{utterance=null;button?.setAttribute('aria-pressed','false');voiceStatus('MEETA: '+lines[i]);}};
  u.onerror=e=>{if(current===token){stopVoice();voiceStatus(`Voice unavailable (${e.error||'speech error'}) · Try another voice.`);}};try{synth.speak(u);}catch{stopVoice();voiceStatus('Unable to start speech.');}
 }
 voiceStatus('Preparing dialogue…');speakLine(0);
}
function replaySelected(){const v=$('scene-focus').value;if(v!==''&&ready){const key=stage.targets[Number(v)]?.voice;if(key){announce(key);return;}}stopVoice();}
$('voice-selected').addEventListener('click',replaySelected);
for(const key of keys){$(`voice-${key}`).disabled=!voiceSupported;$(`voice-${key}`).addEventListener('click',()=>{if(ready){const index=stage.targets.findIndex(t=>t.kind==='robot'&&t.voice===key);if(index>=0){$('scene-focus').value=String(index);stage.focusTarget(index);markFocus('');sync();$('voice-selected').disabled=!voiceSupported;status(`Focused on ${stage.targets[index].name}`);}}announce(key);});}
$('voice-stop').disabled=!voiceSupported;$('voice-stop').addEventListener('click',stopVoice);language.disabled=!voiceSupported;language.addEventListener('change',()=>{stopVoice();refreshVoices();if($('auto-voice').checked)replaySelected();});voice.addEventListener('change',()=>{if($('auto-voice').checked)replaySelected();else stopVoice();});if(voiceSupported)synth.addEventListener('voiceschanged',refreshVoices);refreshVoices();stopVoice();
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
