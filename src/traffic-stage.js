import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export const MODEL_FILE = 'MEETA_Traffic_Signal.glb';
const directions = { overview:[.45,.66,1.25], front:[0,.10,1], rear:[0,.10,-1], left:[-1,.10,0], right:[1,.10,0], top:[0,1,.025], bottom:[0,-1,.025] };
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
    this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas.parentElement);this.resize();
  }
  async load(progress) {
    const gltf=await new GLTFLoader().loadAsync(new URL(`./models/${MODEL_FILE}`,document.baseURI).href,e=>progress(e.lengthComputable&&e.total?Math.min(100,Math.round(e.loaded/e.total*100)):null,e.loaded));
    if(this.disposed){this.release(gltf.scene);return null;}
    if(this.model){this.mixer?.stopAllAction();this.mixer?.uncacheRoot(this.model);this.scene.remove(this.model);this.release(this.model);}
    this.model=gltf.scene;this.scene.add(this.model);this.model.updateMatrixWorld(true);this.bounds=new THREE.Box3().setFromObject(this.model);
    if(this.bounds.isEmpty()){throw new Error('No visible model geometry');}
    this.targets=[];
    // Use actual exported node names only; unnamed/merged models still work in overview.
    const matches = /meeta|traffic.?signal|junction|roundabout|ring.?road|fly.?over|toll.?gate|zebra.?cross|pedestrian.?cross/i;
    const seen = new Set();
    this.model.traverse(o=>{
      if(this.targets.length>=100 || o.isBone || o.isCamera || o.isLight) return;
      const name=String(o.userData?.name || o.name || '');
      if(!matches.test(name) || seen.has(name)) return;
      // Skip obvious individual robot components and nodes with no renderable geometry.
      if(/eye|elbow|finger|servo|wheel|bicep|shoulder|material|texture/i.test(name)) return;
      let hasMesh=false; o.traverse(c=>{if(c.isMesh)hasMesh=true;});
      if(!hasMesh)return;
      seen.add(name);this.targets.push({name,object:o});
    });
    this.mixer=new THREE.AnimationMixer(this.model);this.actions=gltf.animations.map(c=>this.mixer.clipAction(c).setLoop(THREE.LoopRepeat,Infinity));this.duration=Math.max(0,...gltf.animations.map(c=>c.duration));this.playback='stopped';
    this.focus('overview');this.play();return gltf;
  }
  focus(key){if(!this.model)return false;return this.view(key);}
  focusTarget(index){
    const target=this.targets?.[index];if(!target)return false;
    this.model.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(target.object);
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
  resize(){if(this.disposed)return;const r=this.canvas.getBoundingClientRect(),w=Math.max(1,Math.round(r.width)),h=Math.max(1,Math.round(r.height));const old=this.camera.aspect;this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.renderer.setSize(w,h,false);if(this.model&&old>0&&old!==this.camera.aspect){const f=Math.max(1,1/this.camera.aspect)/Math.max(1,1/old);this.zoom(f);}this.requestRender();}
  requestRender(){if(this.frameId||this.disposed)return;this.frameId=requestAnimationFrame(t=>{this.frameId=0;const dt=this.lastTime?Math.min(.1,(t-this.lastTime)/1000):0;this.lastTime=this.playback==='playing'?t:0;if(this.playback==='playing')this.mixer?.update(dt);this.controls.update();const near=Math.max(.015,this.camera.position.distanceTo(this.controls.target)/5000);if(Math.abs(near-this.camera.near)>near*.1){this.camera.near=near;this.camera.updateProjectionMatrix();}this.renderer.render(this.scene,this.camera);if(this.playback==='playing')this.requestRender();});}
  release(root){const all=new Set();root.traverse(o=>{if(o.geometry)all.add(o.geometry);for(const m of [].concat(o.material||[])){all.add(m);for(const v of Object.values(m))if(v?.isTexture)all.add(v);}});for(const x of all)x.dispose();}
  dispose(){this.disposed=true;cancelAnimationFrame(this.frameId);this.observer.disconnect();this.controls.dispose();this.mixer?.stopAllAction();if(this.model)this.release(this.model);this.environment.dispose();this.renderer.dispose();}
}
