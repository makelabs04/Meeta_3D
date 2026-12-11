import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const MODEL_FILE = 'MEETA_Traffic_Signal.glb';
const directions = { overview:[.45,.66,1.25], front:[0,.10,1], rear:[0,.10,-1], left:[-1,.10,0], right:[1,.10,0], top:[0,1,.025], bottom:[0,-1,.025] };

// Use the original GLB names (Three.js may sanitize or uniquify object.name).
// A robot ID identifies its complete assembly, never its separate mesh names.
function focusName(o, parser) {
  const i=parser?.associations?.get(o)?.nodes;
  return String((i!=null ? parser?.json?.nodes?.[i]?.name : '') || o.userData?.name || o.name || '').replace(/_/g,' ').trim();
}
function robotInfo(name) {
  const m=name.match(/^\s*MEETA[\s.\-]*(?:robot[\s.\-]*)?(\d+)\b/i);
  if(!m)return null;
  const id=Number(m[1]);
  const tail=name.slice(m[0].length).replace(/^[\s/|:–—.-]+/,'').trim();
  const isRole=/\b(?:escort|assistance|assist|awareness|patrol|education|guidance|guide|help|service|safety|monitor|helmet|seatbelt|seat belt|traffic rules|traffic control)\b/i.test(tail);
  return {id,role:isRole?tail:''};
}
const locationTypes=[
  [/\b(?:four|4)[\s-]*(?:way|road|arm)[\s-]*(?:junction|intersection|crossing|signal)?\b/i,'Four-way junction'],
  [/\b(?:three|3|t)[\s-]*(?:way|road|arm|junction|intersection)[\s-]*(?:junction|intersection|crossing|signal)?\b/i,'Three-way junction'],
  [/\b(?:round[\s-]*about|rotary)\b/i,'Roundabout'],
  [/\bring[\s-]*road\b/i,'Ring road'],
  [/\b(?:fly[\s-]*over|overpass)\b/i,'Flyover'],
  [/\b(?:toll[\s-]*(?:gate|plaza|booth)|(?:national[\s-]*)?highway[\s-]*toll)\b/i,'Tollgate'],
  [/\b(?:zebra[\s-]*cross(?:ing)?|pedestrian[\s-]*cross(?:ing)?)\b/i,'Pedestrian crossing'],
  [/\b(?:junction|intersection)\b/i,'Junction'],
  [/\btraffic[\s-]*signal\b/i,'Traffic signal'],
  [/\b(?:national[\s-]*highway|highway)\b/i,'Highway']
];
function locationInfo(name) {
  // Do not interpret the names of robot components or robot roles as locations.
  if(/\bmeeta\b/i.test(name)||!name)return null;
  const prefix=name.split(/[\/|:]/)[0].trim();
  for(const [pattern,label] of locationTypes){
    const m=pattern.exec(prefix);if(!m)continue;
    const rest=prefix.slice(m.index+m[0].length);
    const before=prefix.slice(0,m.index).trim();
    // Only use explicit location identifiers, never Blender duplicate suffixes (.001).
    const number=rest.match(/^[\s-]+(?:no\.?\s*|#\s*)?(\d+|[A-Z](?=\s|$))/i)?.[1];
    const compass=rest.match(/^[\s-]+(north|south|east|west)\b/i)?.[1] || before.match(/\b(north|south|east|west)$/i)?.[1];
    const qualifier=number?( /^\d+$/.test(number)?String(Number(number)).padStart(2,'0'):number.toUpperCase() ):compass?compass[0].toUpperCase()+compass.slice(1).toLowerCase():'';
    const part=/\b(?:pole|lamp|light|bulb|lens|head|housing|cable|wire|post|stripe|marking|arrow|board|sign|barrier|kerb|curb|mesh|material|texture|paint|display|gantry|pillar|column|support|railing|beam|surface|panel|base|wheel|car|bus|truck|bike|person|pedestrian model)\b/i.test(prefix);
    // A generic traffic light component is not a useful separate destination.
    if(label==='Traffic signal' && part && !qualifier)return null;
    return {key:label+'|'+qualifier,name:label+(qualifier?' '+qualifier:''),part};
  }
  return null;
}
function collectFocusTargets(model,parser) {
  const robots=new Map(),locations=new Map(),names=new Map();
  const meshes=new Map();
  model.traverse(o=>names.set(o,focusName(o,parser)));
  function hasMesh(o){if(meshes.has(o))return meshes.get(o);const result=!!o.isMesh||o.children.some(hasMesh);meshes.set(o,result);return result;}
  function add(map,key,name,object,kind,role=''){
    let t=map.get(key);if(!t){t={name,kind,objects:[],role:''};map.set(key,t);}
    if(role&&!t.role)t.role=role;
    t.objects.push(object);
  }
  function visit(o,activeRobot=null,activeLocation=null){
    if(o.isBone||o.isLight||o.isCamera)return;
    const name=names.get(o)||'';
    const robot=robotInfo(name);
    if(robot){
      const label='MEETA '+String(robot.id).padStart(2,'0');
      if(hasMesh(o))add(robots,robot.id,label,o,'robot',robot.role);
      else if(robot.role&&robots.has(robot.id)&&!robots.get(robot.id).role)robots.get(robot.id).role=robot.role;
      activeRobot=robot.id;
    }else if(activeRobot===null){
      const loc=locationInfo(name);
      if(loc&&hasMesh(o)){
        // Prefer the outer named location. Parts inside that location do not create other menu items.
        if(!activeLocation){add(locations,loc.key,loc.name,o,'location');if(!loc.part)activeLocation=loc.key;}
      }
    }
    for(const child of o.children)visit(child,activeRobot,activeLocation);
  }
  visit(model);
  // Remove nested duplicates, retaining a group and any separately exported pieces of the same ID.
  const compact=t=>{
    const set=new Set(t.objects);
    t.objects=[...set].filter(o=>{for(let p=o.parent;p;p=p.parent)if(set.has(p))return false;return true;});
    if(t.role)t.name+=' – '+t.role;
    return t;
  };
  return [...[...robots.entries()].sort((a,b)=>a[0]-b[0]).map(([,t])=>compact(t)),
          ...[...locations.values()].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).map(compact)];
}

export class TrafficStage {
  constructor(canvas) {
    this.canvas=canvas; this.playback='stopped'; this.actions=[]; this.frameId=0; this.lastTime=0; this.disposed=false;
    this.renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,powerPreference:'high-performance'});
    this.renderer.setClearColor(0xffffff,0); this.renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
    this.renderer.outputColorSpace=THREE.SRGBColorSpace; this.renderer.toneMapping=THREE.NeutralToneMapping; this.renderer.toneMappingExposure=1;
    this.scene=new THREE.Scene(); this.camera=new THREE.PerspectiveCamera(43,1,.015,500); this.camera.position.set(18,12,23);
    this.controls=new OrbitControls(this.camera,canvas); Object.assign(this.controls,{enableDamping:true,dampingFactor:.09,enablePan:true,screenSpacePanning:true,zoomToCursor:true,rotateSpeed:.77,minPolarAngle:.025,maxPolarAngle:Math.PI-.025,minDistance:.25,maxDistance:250});
    this.controls.mouseButtons.RIGHT=THREE.MOUSE.PAN; this.controls.touches.TWO=THREE.TOUCH.DOLLY_PAN;
    this.controls.addEventListener('change',()=>this.requestRender()); this.controls.addEventListener('start',()=>this.onManual?.());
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
    this.targets=collectFocusTargets(this.model,gltf.parser);
    this.mixer=new THREE.AnimationMixer(this.model);this.actions=gltf.animations.map(c=>this.mixer.clipAction(c).setLoop(THREE.LoopRepeat,Infinity));this.duration=Math.max(0,...gltf.animations.map(c=>c.duration));this.playback='stopped';
    this.focus('overview');this.play();return gltf;
  }
  focus(key){if(!this.model)return false;return this.view(key);}
  focusTarget(index){
    const target=this.targets?.[index];if(!target)return false;
    this.model.updateMatrixWorld(true);
    const bounds=new THREE.Box3();
    for(const object of target.objects)bounds.expandByObject(object);
    if(bounds.isEmpty())return false;
    this.place(bounds,[.45,.35,1.25]);return true;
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
      if(this.playback==='playing')this.mixer?.update(dt);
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
