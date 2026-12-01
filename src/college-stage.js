import { CampusVoice } from './college-voice.js';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

// GLTF is Y-up. A conventional Blender export faces +Z on the web.
// Change FRONT_SIGN to -1 if your export has the entrance facing -Z.
const FRONT_SIGN = 1;
const directions = {
  overview: [0.78, 0.85, 1.35 * FRONT_SIGN],
  front: [0, 0.12, FRONT_SIGN], rear: [0, 0.12, -FRONT_SIGN],
  left: [-FRONT_SIGN, 0.12, 0], right: [FRONT_SIGN, 0.12, 0],
  top: [0, 1, 0.025 * FRONT_SIGN], bottom: [0, -1, 0.025 * FRONT_SIGN]
};

export const MODEL_FILE = 'SVVCAS_Campus_Animated_Indoor.glb';

export class CollegeStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.model = null;
    this.bounds = null;
    this.radius = 1;
    this.activeView = 'overview';
    this.frameId = 0;
    this.disposed = false;
    this.mixer = null; this.action = null; this.playing = false; this.lastFrame = 0; this.floor = 'campus';
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0xffffff, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    // Neutral tone mapping retains architectural paint colours and avoids
    // the strong highlight desaturation of the previous ACES setup.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(43, 1, 0.02, 500);
    this.camera.position.set(2, 2, 3);
    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, enablePan: true,
      screenSpacePanning: true, panSpeed: 0.95, rotateSpeed: 0.77, zoomSpeed: 1.05,
      zoomToCursor: true, minPolarAngle: 0.025, maxPolarAngle: Math.PI - 0.025 });
    this.controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE;
    this.controls.mouseButtons.MIDDLE = THREE.MOUSE.ROTATE;
    this.controls.mouseButtons.RIGHT = THREE.MOUSE.PAN;
    this.controls.touches.ONE = THREE.TOUCH.ROTATE;
    this.controls.touches.TWO = THREE.TOUCH.DOLLY_PAN;
    this.controls.update();
    this.controls.addEventListener('change', () => this.requestRender());
    this.controls.addEventListener('start', () => { this.followRobot = null; this.roomMotion = null; this.onManualView?.(); this.requestRender(); });
    // Balanced daylight: one main light, soft sky fill and modest back fill.
    // Neutral light colours preserve the GLB's original material hues.
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xa8a39a, 0.85));
    for (const [color, strength, position] of [
      [0xffffff, 1.8, [-7, 17, 11]], [0xffffff, 0.35, [7, 10, -7]], [0xffffff, 0.2, [0, 8, -12]]
    ]) {
      const light = new THREE.DirectionalLight(color, strength);
      light.position.set(...position); this.scene.add(light);
    }
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.22;
    room.dispose(); pmrem.dispose();
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas.parentElement);
    this.resize();
  }

  async load(onProgress = () => {}) {
    const url = new URL(`./models/${MODEL_FILE}`, document.baseURI).href;
    const gltf = await new GLTFLoader().loadAsync(url, event => {
      onProgress(event.lengthComputable && event.total > 0 ? Math.min(100, Math.round(event.loaded / event.total * 100)) : null, event.loaded);
    });
    // The animated campus includes one synchronized campus-life clip.
    if (this.disposed) { this.releaseModel(gltf.scene); return; }
    const model = gltf.scene;
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3();
    model.traverseVisible(obj => {
      if (obj.isMesh || obj.isLine || obj.isPoints) bounds.expandByObject(obj, false);
    });
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
    if (bounds.isEmpty() || !Number.isFinite(radius) || radius <= 0) {
      this.releaseModel(model); throw new Error('The GLB has no usable visible geometry.');
    }
    // Normalize the displayed size only, not the source GLB. This keeps the camera
    // and lighting usable regardless of whether Blender uses metres or centimetres.
    const root = new THREE.Group();
    root.name = 'Campus display root'; root.add(model);
    const scale = 20 / radius;
    root.scale.setScalar(scale);
    root.position.copy(center).multiplyScalar(-scale);
    root.updateMatrixWorld(true);
    if (this.model) { this.mixer?.stopAllAction(); this.scene.remove(this.model); this.releaseModel(this.model); }
    this.model = root;
    this.scene.add(root);
    this.bounds = bounds.clone().translate(center.clone().negate());
    this.bounds.min.multiplyScalar(scale); this.bounds.max.multiplyScalar(scale);
    this.radius = 20;
    this.controls.minDistance = this.radius * 0.012;
    this.controls.maxDistance = this.radius * 25;
    this.camera.near = this.radius * 0.0003;
    this.camera.far = this.radius * 60;
    this.camera.updateProjectionMatrix();
    this.fullBounds = this.bounds.clone(); this.fullRadius = this.radius;
    this.campusScene = model;
    this.rooms = []; model.traverse(o => { if (o.userData?.campusNavigation?.rooms) this.rooms = o.userData.campusNavigation.rooms; });
    const clean = n => n.toLowerCase().replace(/[^a-z0-9]/g, '');
    this.floorGroups = {};
    const names = { ground: 'interiorgroundfloor', first: 'interiorfirstfloor', second: 'interiorsecondfloor' };
    model.traverse(o => { for (const [key, name] of Object.entries(names)) if (clean(o.name) === name) this.floorGroups[key] = o; });
    this.siteRoot = this.floorGroups.ground?.parent || null;
    this.mixer = new THREE.AnimationMixer(model);
    this.action = gltf.animations.length ? this.mixer.clipAction(gltf.animations[0]) : null;
    if (this.action) { this.action.setLoop(THREE.LoopRepeat, Infinity); this.action.play(); }
    this.playing = !!this.action; this.lastFrame = 0;
    this.voice?.dispose(); this.voice = new CampusVoice(this.canvas, model);
    this.followRobot = null; this.selectedRobot = null;
    this.view('overview');
  }

  selectFloor(key) {
    if (!this.model || (key !== 'campus' && !this.floorGroups[key])) return false;
    if (this.siteRoot) {
      for (const obj of this.siteRoot.children) obj.visible = key === 'campus' || obj === this.floorGroups[key];
    }
    this.floor = key; this.clearRobot();
    this.model.updateMatrixWorld(true);
    this.bounds = key === 'campus' ? this.fullBounds.clone() : new THREE.Box3().setFromObject(this.floorGroups[key]);
    this.radius = key === 'campus' ? this.fullRadius : this.bounds.getBoundingSphere(new THREE.Sphere()).radius;
    this.controls.minDistance = Math.max(.035, this.radius * .012);
    this.controls.maxDistance = this.fullRadius * 25;
    this.camera.near = .005; this.camera.far = this.fullRadius * 60; this.camera.updateProjectionMatrix();
    this.view(key === 'campus' ? 'overview' : 'top');
    return true;
  }

  clearRobot() {
    this.followRobot = null; this.selectedRobot = null; this.roomMotion = null;
    this.voice?.reset(); this.onRobotCleared?.();
  }

  focusRobot(id) {
    const robot = this.voice?.robots.get(id), cue = this.voice?.cues.get(id);
    if (!robot || !cue) return false;
    if (!this.selectFloor(cue.floor)) return false;
    // Use the existing campus animation, beginning at this robot's guidance cue.
    if (this.action) {
      this.action.time = cue.start;
      this.action.paused = false; this.playing = true; this.lastFrame = 0;
      this.mixer.update(0);
    }
    this.model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(robot);
    if (box.isEmpty()) return false;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    // The actual robot meshes face local +Z. Frame at human eye level.
    const front = new THREE.Vector3(0.20, 0.10, 1).applyQuaternion(robot.getWorldQuaternion(new THREE.Quaternion())).normalize();
    const v = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const h = Math.atan(Math.tan(v) * this.camera.aspect);
    const distance = Math.max(size.y / (2 * Math.tan(v)), size.x / (2 * Math.tan(h))) * 1.65;
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false; this.controls.update();
    this.controls.minDistance = Math.max(.008, size.y * .22);
    this.controls.target.copy(center);
    if (Array.isArray(cue.cameraOffset)) {
      const off = new THREE.Vector3(...cue.cameraOffset).multiplyScalar(this.model.scale.x);
      this.camera.position.copy(center).add(off);
    } else this.camera.position.copy(center).addScaledVector(front, distance);
    this.controls.update(); this.controls.enableDamping = damping;
    this.selectedRobot = id;
    this.followRobot = { object: robot, last: robot.getWorldPosition(new THREE.Vector3()) };
    this.activeView = 'robot';
    this.requestRender();
    return true;
  }

  // Room waypoints are defined in model coordinates. Only the short doorway
  // transition is animated; switching floors is a camera jump, not pathfinding.
  roomPoint(values) { return this.campusScene.localToWorld(new THREE.Vector3(...values)); }
  guideRoom(id, mode = 'approach') {
    const room = this.rooms.find(r => r.id === id); if (!room || (room.kind==='place' && mode!=='approach')) return false;
    if (this.floor !== room.floor) { if (!this.selectFloor(room.floor)) return false; }
    else this.clearRobot();
    this.model.updateMatrixWorld(true);
    const a = this.roomPoint(room.approach), b = this.roomPoint(room.inside), target = this.roomPoint(room.look);
    const start = mode === 'back' ? b : a, end = mode === 'enter' ? b : a;
    this.controls.minDistance = .005; this.controls.maxDistance = this.fullRadius * 25;
    this.controls.target.copy(target); this.camera.position.copy(start);
    const damping=this.controls.enableDamping; this.controls.enableDamping=false; this.controls.update(); this.controls.enableDamping=damping;
    this.activeView = 'room';
    this.roomMotion = mode === 'approach' ? null : {start,end,target,at:null};
    this.requestRender(); return true;
  }
  updateRoomCamera(now) {
    const m=this.roomMotion; if(!m)return;
    if(m.at===null)m.at=now;
    const t=Math.min(1,(now-m.at)/950), ease=t*t*(3-2*t);
    this.camera.position.lerpVectors(m.start,m.end,ease); this.controls.target.copy(m.target);
    if(t>=1)this.roomMotion=null;
  }

  updateRobotCamera() {
    if (!this.followRobot) return;
    const f = this.followRobot;
    const current = f.object.getWorldPosition(new THREE.Vector3());
    const delta = current.clone().sub(f.last);
    this.camera.position.add(delta); this.controls.target.add(delta);
    f.last.copy(current);
  }

  play() { if (!this.action) return; this.action.paused = false; this.playing = true; this.lastFrame = 0; this.requestRender(); }
  pause() { if (!this.action) return; this.action.paused = true; this.playing = false; this.voice?.stop(); this.lastFrame = 0; this.requestRender(); }
  resetAnimation() { if (!this.action) return; this.action.time = 0; this.clearRobot(); this.mixer.update(0); this.requestRender(); }
  setSpeed(speed) { if (this.mixer) this.mixer.timeScale = speed; }


  fitDistance() {
    const v = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const h = Math.atan(Math.tan(v) * this.camera.aspect);
    return this.radius / Math.sin(Math.min(v, h)) * 1.14;
  }

  view(name) {
    if (!this.model || !directions[name]) return false;
    this.clearRobot();
    const center = this.bounds.getCenter(new THREE.Vector3());
    const dir = new THREE.Vector3(...directions[name]).normalize();
    // Clear pending orbit damping before snapping to a preset.
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false; this.controls.update();
    this.controls.maxDistance = Math.max(this.radius * 25, this.fitDistance() * 2);
    this.camera.far = Math.max(this.radius * 60, this.controls.maxDistance + this.radius * 5);
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(center);
    this.camera.position.copy(center).addScaledVector(dir, this.fitDistance());
    this.controls.update(); this.controls.enableDamping = damping;
    this.activeView = name;
    this.requestRender(); return true;
  }

  zoom(factor) {
    if (!this.model) return false;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const distance = THREE.MathUtils.clamp(offset.length() * factor, this.controls.minDistance, this.controls.maxDistance);
    this.camera.position.copy(this.controls.target).addScaledVector(offset.normalize(), distance);
    this.controls.update(); this.requestRender(); return true;
  }

  resize() {
    if (this.disposed) return;
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width)), h = Math.max(1, Math.round(rect.height));
    const oldAspect = this.camera.aspect;
    const oldFit = this.model ? this.fitDistance() : 0;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    // On a narrower viewport retain the current angle and zoom, but allow the
    // previously fitted campus to remain fully visible.
    if (this.model && this.camera.aspect !== oldAspect && !['robot','room'].includes(this.activeView)) {
      const offset = this.camera.position.clone().sub(this.controls.target);
      const newFit = this.fitDistance();
      this.controls.maxDistance = Math.max(this.radius * 25, newFit * 2);
      this.camera.far = Math.max(this.radius * 60, this.controls.maxDistance + this.radius * 5);
      this.camera.updateProjectionMatrix();
      const ratio = newFit / oldFit;
      if (Number.isFinite(ratio) && ratio > 0) {
        const distance = THREE.MathUtils.clamp(offset.length() * ratio, this.controls.minDistance, this.controls.maxDistance);
        this.camera.position.copy(this.controls.target).addScaledVector(offset.normalize(), distance);
      }
      this.controls.update();
    }
    this.requestRender();
  }

  requestRender() {
    if (this.frameId || this.disposed) return;
    this.frameId = requestAnimationFrame(now => {
      this.frameId = 0;
      const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, .1) : 0;
      this.lastFrame = this.playing ? now : 0;
      if (this.playing) { this.mixer?.update(dt); this.updateRobotCamera(); }
      this.updateRoomCamera(now);
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      if (this.playing || this.roomMotion) this.requestRender();
    });
  }

  releaseModel(root) {
    const geometries = new Set(), materials = new Set(), textures = new Set();
    root.traverse(obj => {
      if (obj.geometry) geometries.add(obj.geometry);
      for (const mat of [].concat(obj.material || [])) {
        materials.add(mat);
        for (const val of Object.values(mat)) if (val?.isTexture) textures.add(val);
      }
    });
    for (const item of [...geometries, ...materials, ...textures]) item.dispose();
  }

  dispose() {
    this.disposed = true; this.voice?.dispose();
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect(); this.controls.dispose(); this.mixer?.stopAllAction();
    if (this.model) this.releaseModel(this.model);
    this.environment.dispose(); this.renderer.dispose();
  }
}
