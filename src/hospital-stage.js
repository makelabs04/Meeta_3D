import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const MODEL_FILE = 'MEETA_Hospital.glb';
const directions = { overview:[.35,1.45,1.2], front:[0,.10,1], rear:[0,.10,-1], left:[-1,.10,0], right:[1,.10,0], top:[0,1,.025], bottom:[0,-1,.025] };

// Use the original GLB names (Three.js may sanitize or uniquify object.name).
// A robot ID identifies its complete assembly, never its separate mesh names.
function focusName(o, parser) {
  const i=parser?.associations?.get(o)?.nodes;
  return String((i!=null ? parser?.json?.nodes?.[i]?.name : '') || o.userData?.name || o.name || '').replace(/_/g,' ').trim();
}
// Group numbered robot assemblies; keep body meshes out of the menu.
const partPattern=/\b(?:chest|neck|shoulder|elbow|bicep|wrist|hand|face|eye|ear|head|hip|triangle|base|wheel|servo|joint|mesh|material|texture|panel|plate|screw|bolt|display|screen|text|door|window|wall|roof|floor|ceiling|pillar|column|chair|table|sign|light|lamp|frame|handle|tool|instrument)\b/i;
const zones=[
 [/\b(?:operation(?:\s+theatre|\s+theater|\s+room|\s+support)?|surgical(?:\s+support)?|surgery|ot\s+zone)\b/i,'Operation support','operation'],
 [/\b(?:scan(?:ner|ning)?|radiology|diagnostic(?:s)?|mri|ct\s+scan|x[\s-]?ray)\b/i,'Scan service','scan'],
 [/\b(?:wheel[\s-]*chair|patient\s+(?:assist(?:ance)?|escort|transport|support)|mobility)\b/i,'Patient assistance','wheelchair'],
 [/\b(?:parking|car\s+park|drop[\s-]*off)\b/i,'Parking / drop-off','wheelchair'],
 [/\b(?:emergency|ambulance)\b/i,'Emergency area','welcome'],
 [/\b(?:reception|registration|information\s+desk|help\s+desk|enquir(?:y|ies))\b/i,'Reception / information','welcome'],
 [/\b(?:entrance|main\s+gate|entry|welcome)\b/i,'Entrance','welcome'],
 [/\b(?:opd|outpatient|consultation|doctor(?:s)?\s+(?:room|assistance|support))\b/i,'Consultation / OPD','welcome'],
 [/\b(?:waiting(?:\s+hall|\s+area|\s+room)?|lobby)\b/i,'Waiting area','welcome'],
 [/\bpharmacy\b/i,'Pharmacy','welcome'], [/\b(?:laboratory|lab\s+service)\b/i,'Laboratory','scan'],
 [/\b(?:patient\s+ward|ward|inpatient)\b/i,'Patient ward','wheelchair'], [/\bcorridor\b/i,'Corridor','welcome'],
 [/\bdischarge\b/i,'Discharge','welcome'], [/\b(?:outdoor|outside|garden)\b/i,'Outdoor area','wheelchair']
];
const markerPattern=/\b(?:audio|voice|speech|announcement|sound)[\s-]*(?:marker|point|anchor|trigger|zone)?\b/i;
function serviceInfo(name){for(const [pattern,label,voice] of zones){if(pattern.test(name))return {label,voice};}return null;}
function robotInfo(name){
 const m=name.match(/^\s*MEETA[\s.\-]*(?:(?:hospital|robot)[\s.\-]*)*(\d+)\b/i);
 if(!m)return null;
 const tail=name.slice(m[0].length).replace(/^[\s/|:–—.-]+/,'').trim();
 const info=serviceInfo(tail);
 const role=info&&!partPattern.test(tail)?info.label:'';
 return {id:Number(m[1]),role,voice:role?info.voice:''};
}
function locationInfo(name){
 if(!name||/\bmeeta\b/i.test(name)||markerPattern.test(name))return null;
 const prefix=name.split(/[\/|:]/)[0].trim();const info=serviceInfo(prefix);if(!info)return null;
 // Explicit service-zone objects are preferred over furnishings and components.
 const explicit=/\b(?:zone|area|station|room|hall|desk|entrance|ward|parking|corridor|reception|theatre|theater)\b/i.test(prefix);
 if(partPattern.test(prefix)&&!explicit)return null;
 return {...info,part:partPattern.test(prefix)&&!explicit};
}
export function collectFocusTargets(model,parser){
 // New hospital model carries explicit focus metadata; use it instead of guessing
 // from hundreds of furnishing names. Keep legacy fallback for older GLBs.
 const explicit=[], named=new Map();model.traverse(o=>named.set(focusName(o,parser),o));model.traverse(o=>{const d=o.userData||{};
  if(d.focus&&d.hospitalService)explicit.push({name:focusName(o,parser),kind:'robot',objects:[o],voice:d.voiceKey,focusRadius:1.75,actors:(d.interactionActors||[]).map(n=>named.get(n)).filter(Boolean),cueStart:d.animationStart||0});
  else if(d.hospitalLocation)explicit.push({name:d.hospitalLocation,kind:'location',objects:[o],markerOnly:true,voice:d.voiceKey,focusRadius:d.focusRadius||3,actors:(d.interactionActors||[]).map(n=>named.get(n)).filter(Boolean)});
 });
 if(explicit.length)return explicit.sort((a,b)=>a.kind===b.kind?a.name.localeCompare(b.name):a.kind==='robot'?-1:1);
 const robots=new Map(),locations=new Map(),markers=new Map(),names=new Map(),meshes=new Map();
 model.traverse(o=>names.set(o,focusName(o,parser)));
 function hasMesh(o){if(meshes.has(o))return meshes.get(o);const v=!!o.isMesh||o.children.some(hasMesh);meshes.set(o,v);return v;}
 function add(map,key,name,o,kind,role='',voice=''){
  let t=map.get(key);if(!t){t={name,kind,objects:[],role:'',voice:''};map.set(key,t);}
  if(role&&!t.role)t.role=role;if(voice&&!t.voice)t.voice=voice;if(o)t.objects.push(o);return t;
 }
 function visit(o,activeRobot=null,activeLocation=null){
  if(o.isBone||o.isLight||o.isCamera)return;
  const name=names.get(o)||'';const robot=robotInfo(name);
  if(markerPattern.test(name)){
   const info=serviceInfo(name);if(info)add(markers,info.label,info.label,o,'location','',info.voice);
   else if(activeRobot===null){const label=name.replace(markerPattern,'').replace(/^[\s/|:–—.-]+|[\s/|:–—.-]+$/g,'').replace(/\.\d{3}$/,'').trim();if(label&&!partPattern.test(label))add(markers,label,label,o,'location','','welcome');}
  } else if(robot){
   const label='MEETA '+String(robot.id).padStart(2,'0');add(robots,robot.id,label,hasMesh(o)?o:null,'robot',robot.role,robot.voice);activeRobot=robot.id;
  } else if(activeRobot===null&&!activeLocation){
   const info=locationInfo(name);if(info&&hasMesh(o)){add(locations,info.label,info.label,o,'location','',info.voice);activeLocation=info.label;}
  }
  for(const child of o.children)visit(child,activeRobot,activeLocation);
 }
 visit(model);
 function compact(t){const set=new Set(t.objects);t.objects=[...set].filter(o=>{for(let p=o.parent;p;p=p.parent)if(set.has(p))return false;return true;});if(t.role)t.name+=' – '+t.role;return t;}
 // An audio marker can be an empty GLB node. Keep it as a point of interest
 // and use its world position if no visible geometry defines that service zone.
 for(const [key,t] of markers){if(!locations.has(key)){t.markerOnly=true;locations.set(key,t);}else locations.get(key).voice=t.voice;}
 return [...[...robots.entries()].sort((a,b)=>a[0]-b[0]).map(([,t])=>compact(t)).filter(t=>t.objects.length),...[...locations.values()].sort((a,b)=>a.name.localeCompare(b.name)).map(compact)];
}

export class HospitalStage {
  constructor(canvas) {
    this.canvas=canvas; this.playback='stopped'; this.actions=[]; this.frameId=0; this.lastTime=0; this.disposed=false;
    this.renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
    this.renderer.setClearColor(0xffffff,0); this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace; this.renderer.toneMapping=THREE.NeutralToneMapping; this.renderer.toneMappingExposure=1;
    this.scene=new THREE.Scene(); this.camera=new THREE.PerspectiveCamera(43,1,.015,500); this.camera.position.set(18,12,23);
    this.controls=new OrbitControls(this.camera,canvas); Object.assign(this.controls,{enableDamping:true,dampingFactor:.09,enablePan:true,screenSpacePanning:true,zoomToCursor:true,rotateSpeed:.77,minPolarAngle:.025,maxPolarAngle:Math.PI-.025,minDistance:.25,maxDistance:250});
    this.controls.mouseButtons.RIGHT=THREE.MOUSE.PAN; this.controls.touches.TWO=THREE.TOUCH.DOLLY_PAN;
    this.controls.addEventListener('change',()=>this.requestRender()); this.controls.addEventListener('start',()=>{this.follow=null;this.onManual?.();});
    this.scene.add(new THREE.HemisphereLight(0xffffff,0xa8a39a,.85));
    for(const [strength,pos] of [[1.8,[-7,17,11]],[.35,[7,10,-7]],[.2,[0,8,-12]]]) {const l=new THREE.DirectionalLight(0xffffff,strength);l.position.set(...pos);this.scene.add(l);}
    const room=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(this.renderer); this.environment=pmrem.fromScene(room,.04); this.scene.environment=this.environment.texture;this.scene.environmentIntensity=.22;room.dispose();pmrem.dispose();
    this.viewportWidth=0;this.viewportHeight=0;this.viewportVisible=false;
    this.resizeFrame=0;this.contextLost=false;
    this.onContextLost=e=>{e.preventDefault();this.contextLost=true;this.lastTime=0;cancelAnimationFrame(this.frameId);this.frameId=0;};
    this.onContextRestored=()=>{
      if(this.disposed)return;
      this.contextLost=false;this.viewportWidth=0;this.viewportHeight=0;
      // Three restores its renderer state; regenerate the GPU-only lighting map.
      const room=new RoomEnvironment(),pmrem=new THREE.PMREMGenerator(this.renderer);
      this.environment?.dispose();this.environment=pmrem.fromScene(room,.04);
      this.scene.environment=this.environment.texture;room.dispose();pmrem.dispose();
      this.resize();this.scheduleResize();
    };
    canvas.addEventListener('webglcontextlost',this.onContextLost);
    canvas.addEventListener('webglcontextrestored',this.onContextRestored);
    this.observer=new ResizeObserver(()=>this.scheduleResize());this.observer.observe(canvas.parentElement);this.resize();
  }
  async load(progress) {
    const gltf=await new GLTFLoader().loadAsync(new URL(`./models/${MODEL_FILE}`,document.baseURI).href,e=>progress(e.lengthComputable&&e.total?Math.min(100,Math.round(e.loaded/e.total*100)):null,e.loaded));
    if(this.disposed){this.release(gltf.scene);return null;}
    if(this.model){this.mixer?.stopAllAction();this.mixer?.uncacheRoot(this.model);this.scene.remove(this.model);this.release(this.model);}
    this.model=gltf.scene;this.scene.add(this.model);this.model.updateMatrixWorld(true);this.bounds=new THREE.Box3().setFromObject(this.model);
    if(this.bounds.isEmpty()){throw new Error('No visible model geometry');}
    this.targets=collectFocusTargets(this.model,gltf.parser);this.crowd=[];this.model.traverse(o=>{if(o.userData?.hospitalPatient&&(/^(Corridor|Lobby)/.test(o.name)))this.crowd.push(o);});
    this.mixer=new THREE.AnimationMixer(this.model);this.actions=gltf.animations.map(c=>this.mixer.clipAction(c).setLoop(THREE.LoopRepeat,Infinity));this.duration=Math.max(0,...gltf.animations.map(c=>c.duration));this.playback='stopped';
    this.focus('overview');this.play();return gltf;
  }
  focus(key){if(!this.model)return false;this.follow=null;return this.view(key);}
  setCrowd(value){for(const o of this.crowd||[])o.visible=value;this.requestRender();}
  restartCue(t=0){if(!this.actions.length)return;for(const a of this.actions){a.reset().play();a.time=t;a.paused=false;}this.mixer.update(0);this.playback='playing';this.lastTime=0;this.requestRender();}
  focusTarget(index){
    const target=this.targets?.[index];if(!target)return false;this.follow=null;
    if(target.kind==='robot')this.restartCue(target.cueStart||0);
    this.model.updateMatrixWorld(true);
    const bounds=new THREE.Box3();
    for(const object of target.objects){
      if(target.markerOnly){const p=object.getWorldPosition(new THREE.Vector3());const half=target.focusRadius||Math.max(.15,Math.min(3,this.bounds.getSize(new THREE.Vector3()).length()*.025));bounds.expandByPoint(p.clone().addScalar(-half));bounds.expandByPoint(p.clone().addScalar(half));}
      else {bounds.expandByObject(object);if(target.focusRadius){const p=object.getWorldPosition(new THREE.Vector3());p.y+=.8;const r=target.focusRadius;bounds.expandByPoint(p.clone().add(new THREE.Vector3(-r,-.8,-r)));bounds.expandByPoint(p.clone().add(new THREE.Vector3(r,1.3,r)));}}
    }
    for(const object of target.actors||[]){if(object.visible)bounds.expandByObject(object);}
    if(bounds.isEmpty())return false;
    this.place(bounds,[.35,1.65,1.20]);
    if(target.kind==='robot'){const object=target.objects[0];this.follow={object,last:object.getWorldPosition(new THREE.Vector3())};}
    return true;
  }
  place(b,dir){const center=b.getCenter(new THREE.Vector3()),r=Math.max(.3,b.getBoundingSphere(new THREE.Sphere()).radius);const v=THREE.MathUtils.degToRad(this.camera.fov)/2;const h=Math.atan(Math.tan(v)*this.camera.aspect);const dist=r/Math.sin(Math.min(v,h))*1.08;this.controls.maxDistance=Math.max(250,dist*2);this.camera.far=Math.max(500,dist*4,this.bounds.getBoundingSphere(new THREE.Sphere()).radius*6);this.camera.updateProjectionMatrix();const damp=this.controls.enableDamping;this.controls.enableDamping=false;this.controls.update();this.controls.target.copy(center);this.camera.position.copy(center).addScaledVector(new THREE.Vector3(...dir).normalize(),dist);this.controls.update();this.controls.enableDamping=damp;this.requestRender();}
  view(name){if(!this.model||!directions[name])return false;this.place(this.bounds,directions[name]);return true;}
  zoom(factor){if(!this.model)return;const offset=this.camera.position.clone().sub(this.controls.target);this.camera.position.copy(this.controls.target).addScaledVector(offset.normalize(),THREE.MathUtils.clamp(offset.length()*factor,this.controls.minDistance,this.controls.maxDistance));this.controls.update();this.requestRender();}
  play(){if(!this.actions.length)return false;for(const a of this.actions){if(this.playback==='stopped')a.reset().play();a.paused=false;}this.playback='playing';this.lastTime=0;this.requestRender();return true;}
  pause(){if(!this.actions.length)return false;for(const a of this.actions)a.paused=true;this.playback='paused';this.lastTime=0;this.requestRender();return true;}
  stop(){if(!this.actions.length)return false;for(const a of this.actions){a.reset().play();a.time=0;a.paused=true;}this.mixer.update(0);this.playback='stopped';this.lastTime=0;this.requestRender();return true;}
  speed(v){if(this.mixer)this.mixer.timeScale=v;}
  // Ignore transient hidden/zero-sized iframe and fullscreen layouts. Never
  // change the selected camera position or orbit target just because of resize.
  resize(){
    if(this.disposed||this.contextLost)return false;
    const r=this.canvas.parentElement.getBoundingClientRect();
    const w=Math.round(r.width),h=Math.round(r.height);
    if(!Number.isFinite(w)||!Number.isFinite(h)||w<2||h<2){
      this.viewportVisible=false;this.lastTime=0;return false;
    }
    this.viewportVisible=true;
    const ratio=Math.min(window.devicePixelRatio||1,1.5);
    if(this.viewportWidth!==w||this.viewportHeight!==h||this.renderer.getPixelRatio()!==ratio){
      this.viewportWidth=w;this.viewportHeight=h;
      if(this.renderer.getPixelRatio()!==ratio)this.renderer.setPixelRatio(ratio);
      this.renderer.setSize(w,h,false);
    }
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.requestRender();return true;
  }
  scheduleResize(){
    if(this.disposed||this.resizeFrame)return;
    this.resizeFrame=requestAnimationFrame(()=>{this.resizeFrame=0;this.resize();});
  }
  requestRender(){
    if(this.frameId||this.disposed||this.contextLost||!this.viewportVisible)return;
    this.frameId=requestAnimationFrame(t=>{
      this.frameId=0;
      if(this.disposed||this.contextLost||!this.viewportVisible)return;
      const dt=this.lastTime?Math.min(.1,(t-this.lastTime)/1000):0;
      this.lastTime=this.playback==='playing'?t:0;
      if(this.playback==='playing'){this.mixer?.update(dt);if(this.follow){this.model.updateMatrixWorld(true);const p=this.follow.object.getWorldPosition(new THREE.Vector3()),delta=p.clone().sub(this.follow.last);this.controls.target.add(delta);this.camera.position.add(delta);this.follow.last.copy(p);}}
      this.controls.update();
      const near=Math.max(.015,this.camera.position.distanceTo(this.controls.target)/5000);
      if(Math.abs(near-this.camera.near)>near*.1){this.camera.near=near;this.camera.updateProjectionMatrix();}
      this.renderer.render(this.scene,this.camera);
      if(this.playback==='playing')this.requestRender();
    });
  }
  release(root){const all=new Set();root.traverse(o=>{if(o.geometry)all.add(o.geometry);for(const m of [].concat(o.material||[])){all.add(m);for(const v of Object.values(m))if(v?.isTexture)all.add(v);}});for(const x of all)x.dispose();}
  dispose(){this.disposed=true;cancelAnimationFrame(this.frameId);cancelAnimationFrame(this.resizeFrame);this.canvas.removeEventListener('webglcontextlost',this.onContextLost);this.canvas.removeEventListener('webglcontextrestored',this.onContextRestored);this.observer.disconnect();this.controls.dispose();this.mixer?.stopAllAction();if(this.model)this.release(this.model);this.environment.dispose();this.renderer.dispose();}
}
