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

export const MODEL_FILE = 'SVVCAS_Campus_Final.glb';

export class CollegeStage {
  constructor(canvas) {
    this.canvas = canvas;
    this.model = null;
    this.bounds = null;
    this.radius = 1;
    this.activeView = 'overview';
    this.frameId = 0;
    this.disposed = false;
    this.renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0xffffff, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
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
    this.controls.addEventListener('start', () => { this.onManualView?.(); this.requestRender(); });
    this.scene.add(new THREE.HemisphereLight(0xf4fbff, 0xaaa397, 1.6));
    for (const [color, strength, position] of [
      [0xfff5e6, 2.3, [-7, 17, 11]], [0xd9edff, 1.05, [7, 10, -7]], [0xffffff, 0.65, [0, 8, -12]]
    ]) {
      const light = new THREE.DirectionalLight(color, strength);
      light.position.set(...position); this.scene.add(light);
    }
    const room = new RoomEnvironment();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.environment = pmrem.fromScene(room, 0.04);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.65;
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
    // Intentionally do not create an AnimationMixer, even if the GLB has tracks.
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
    if (this.model) { this.scene.remove(this.model); this.releaseModel(this.model); }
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
    this.view('overview');
  }

  fitDistance() {
    const v = THREE.MathUtils.degToRad(this.camera.fov) / 2;
    const h = Math.atan(Math.tan(v) * this.camera.aspect);
    return this.radius / Math.sin(Math.min(v, h)) * 1.14;
  }

  view(name) {
    if (!this.model || !directions[name]) return false;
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
    if (this.model && this.camera.aspect !== oldAspect) {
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
    this.frameId = requestAnimationFrame(() => {
      this.frameId = 0;
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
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
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    this.resizeObserver.disconnect(); this.controls.dispose();
    if (this.model) this.releaseModel(this.model);
    this.environment.dispose(); this.renderer.dispose();
  }
}
