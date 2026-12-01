import { CollegeStage, MODEL_FILE } from './college-stage.js';

const $ = id => document.getElementById(id);
const canvas = $('factory-canvas');
const loading = $('factory-loading');
const viewer = $('workspace-viewer');
const viewButtons = [...document.querySelectorAll('[data-view]')];
const robotButtons = [...document.querySelectorAll('[data-robot]')];
let activeRobot = null;
const floorButtons = [...document.querySelectorAll('[data-floor]')];
const controlIds = ['campus-play','campus-restart','campus-speed','zoom-in', 'zoom-out', 'view-front', 'view-top', 'view-bottom', 'fit'];
const titles = { overview: 'Campus overview', front: 'Front view', rear: 'Rear view', left: 'Left view', right: 'Right view', top: 'Top view', bottom: 'Bottom view' };
let stage, loadingNow = false, ready = false;

function status(text) { $('factory-status').textContent = text; }
function markView(name) {
  for (const button of viewButtons) button.setAttribute('aria-pressed', String(button.dataset.view === name));
  for (const key of ['front', 'top', 'bottom']) $(`view-${key}`).setAttribute('aria-pressed', String(key === name));
}
function clearRobotSelection() {
  activeRobot = null;
  for (const b of robotButtons) b.setAttribute('aria-pressed','false');
  $('robot-replay').disabled = true;
}
function voiceStatus(message) {
  if (activeRobot) status(`${activeRobot.textContent} · ${message}`);
}
function syncFloor() {
  for (const b of floorButtons) b.setAttribute('aria-pressed', String(b.dataset.floor === stage.floor));
}
function setReady(value) {
  ready = value;
  for (const id of controlIds) $(id).disabled = !value;
  for (const button of viewButtons) button.disabled = !value;
  for (const button of floorButtons) button.disabled = !value;
  for (const b of robotButtons) b.disabled = !value || !stage?.voice?.robots.has(b.dataset.robot);
  $('robot-language').disabled = !value; $('robot-mute').disabled = !value;
  $('robot-replay').disabled = !value || !activeRobot;
}
function selectView(name) {
  if (!ready) return;
  if (name === 'overview' && stage.floor !== 'campus') { stage.selectFloor('campus'); syncFloor(); }
  if (!stage?.view(name)) return;
  markView(name); status(`${titles[name]} · Drag to explore`);
}
async function loadCampus() {
  if (loadingNow) return;
  loadingNow = true; setReady(false);
  loading.hidden = false;
  $('factory-retry').hidden = true;
  $('factory-loading-title').textContent = 'Loading college campus…';
  $('factory-loading-detail').textContent = 'Preparing 3D environment';
  status('Loading campus scene…');
  try {
    if (!stage) {
      stage = new CollegeStage(canvas);
      stage.onRobotCleared = clearRobotSelection;
      stage.onManualView = () => { if (ready) { markView(''); status('Custom view · Drag to explore'); } };
    }
    await stage.load((percent, bytes) => {
      if (percent !== null) $('factory-loading-detail').textContent = `Loading model · ${percent}%`;
      else if (bytes) $('factory-loading-detail').textContent = `Loading model · ${(bytes / 1048576).toFixed(1)} MB received`;
    });
    if (stage.disposed) return;
    stage.voice.onState = voiceStatus;
    stage.voice.setLanguage($('robot-language').value);
    stage.voice.muted = $('robot-mute').getAttribute('aria-pressed') === 'true';
    loading.hidden = true; setReady(true); markView('overview');
    $('campus-play').textContent = stage.playing ? 'Pause' : 'Play';
    for (const b of floorButtons) { b.disabled = b.dataset.floor !== 'campus' && !stage.floorGroups[b.dataset.floor]; b.setAttribute('aria-pressed', String(b.dataset.floor === 'campus')); }
    status('Campus overview · Drag to explore');
  } catch (error) {
    console.error('College campus could not load:', error);
    $('factory-loading-title').textContent = 'Unable to open college model';
    $('factory-loading-detail').textContent = stage
      ? `Check models/${MODEL_FILE} and ensure it is a valid, uncompressed GLB, then try again.`
      : 'WebGL could not start. Enable hardware acceleration or try another browser.';
    $('factory-retry').hidden = false; status('Model unavailable');
  } finally { loadingNow = false; }
}
for (const b of robotButtons) b.addEventListener('click', () => {
  if (!ready || !stage.focusRobot(b.dataset.robot)) return;
  activeRobot = b;
  for (const other of robotButtons) other.setAttribute('aria-pressed', String(other === b));
  syncFloor(); markView('');
  $('robot-replay').disabled = false;
  $('campus-play').textContent = stage.playing ? 'Pause' : 'Play';
  voiceStatus(stage.voice.speak(b.dataset.robot));
});
$('robot-language').addEventListener('change', e => {
  if (!ready) return;
  stage.voice.setLanguage(e.target.value);
  if (activeRobot) voiceStatus(stage.voice.speak(activeRobot.dataset.robot));
});
$('robot-replay').addEventListener('click', () => {
  if (ready && activeRobot) voiceStatus(stage.voice.speak(activeRobot.dataset.robot));
});
$('robot-mute').addEventListener('click', () => {
  if (!ready) return;
  stage.voice.muted = !stage.voice.muted;
  $('robot-mute').setAttribute('aria-pressed', String(stage.voice.muted));
  $('robot-mute').textContent = stage.voice.muted ? 'Unmute' : 'Mute';
  if (stage.voice.muted) { stage.voice.stop(); voiceStatus('Voice muted'); }
  else if (activeRobot) voiceStatus(stage.voice.speak(activeRobot.dataset.robot));
});
for (const button of floorButtons) button.addEventListener('click', () => {
  if (!ready || !stage.selectFloor(button.dataset.floor)) return;
  for (const b of floorButtons) b.setAttribute('aria-pressed', String(b === button));
  markView(button.dataset.floor === 'campus' ? 'overview' : 'top');
  status(`${button.textContent} · Drag to explore`);
});
$('campus-play').addEventListener('click', () => { if (!ready) return; if (stage.playing) stage.pause(); else stage.play(); $('campus-play').textContent = stage.playing ? 'Pause' : 'Play'; });
$('campus-restart').addEventListener('click', () => { if (ready) stage.resetAnimation(); });
$('campus-speed').addEventListener('change', e => { if (ready) stage.setSpeed(Number(e.target.value)); });
for (const button of viewButtons) button.addEventListener('click', () => selectView(button.dataset.view));
for (const name of ['front', 'top', 'bottom']) $(`view-${name}`).addEventListener('click', () => selectView(name));
$('fit').addEventListener('click', () => selectView('overview'));
$('zoom-in').addEventListener('click', () => { if (ready) stage.zoom(0.77); });
$('zoom-out').addEventListener('click', () => { if (ready) stage.zoom(1.3); });
$('factory-retry').addEventListener('click', loadCampus);

function updateFullscreen() {
  const active = document.fullscreenElement === viewer || viewer.classList.contains('is-expanded');
  for (const id of ['fullscreen', 'stage-fullscreen']) $(id).setAttribute('aria-pressed', String(active));
  $('fullscreen').innerHTML = active ? '<span aria-hidden="true">⤢</span> Exit fullscreen' : '<span aria-hidden="true">⛶</span> Fullscreen';
  $('stage-fullscreen').textContent = active ? '⤢' : '⛶';
  $('stage-fullscreen').setAttribute('aria-label', active ? 'Exit viewer fullscreen' : 'Enter viewer fullscreen');
  stage?.resize();
}
function expanded(value) {
  viewer.classList.toggle('is-expanded', value);
  document.body.classList.toggle('campus-expanded', value);
  updateFullscreen();
}
async function toggleFullscreen() {
  if (viewer.classList.contains('is-expanded')) { expanded(false); return; }
  if (document.fullscreenElement === viewer) { await document.exitFullscreen(); return; }
  try {
    if (!viewer.requestFullscreen) throw new Error('Fullscreen API unavailable');
    await viewer.requestFullscreen();
  } catch { expanded(true); }
}
for (const id of ['fullscreen', 'stage-fullscreen']) $(id).addEventListener('click', toggleFullscreen);
document.addEventListener('fullscreenchange', updateFullscreen);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && viewer.classList.contains('is-expanded')) expanded(false); });
canvas.addEventListener('keydown', e => {
  if (!ready || e.ctrlKey || e.altKey || e.metaKey) return;
  const key = e.key.toLowerCase();
  const map = { f: 'front', t: 'top', b: 'bottom', r: 'overview', l: 'left', v: 'right' };
  if (map[key]) selectView(map[key]);
  else if (key === '+' || key === '=') stage.zoom(0.77);
  else if (key === '-') stage.zoom(1.3);
  else return;
  e.preventDefault();
});
setReady(false); loadCampus();
window.addEventListener('pagehide', e => { if (!e.persisted) stage?.dispose(); });
