import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { IAvatarController } from '../avatar/AvatarInterface';

export type BackgroundPreset = 'studio' | 'violet' | 'chroma' | 'light';
export type CameraPreset = 'upper' | 'closeup' | 'full';

export class StudioScene {
  public readonly scene = new THREE.Scene();
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly controls: OrbitControls;

  private readonly stageGroup = new THREE.Group();
  private readonly starField: THREE.Points;
  private readonly headPosScratch = new THREE.Vector3();
  private currentAvatar: IAvatarController | null = null;
  private currentBackground: BackgroundPreset = 'studio';
  private currentCameraPreset: CameraPreset = 'upper';
  private resizeObserver: ResizeObserver;

  constructor(private readonly container: HTMLElement) {
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
    this.camera.position.set(0, 1.38, 1.85);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 0.6;
    this.controls.maxDistance = 5.5;
    this.controls.maxPolarAngle = Math.PI * 0.62;
    this.controls.target.set(0, 1.28, 0);
    this.controls.update();

    this.setupLighting();
    this.setupStage();
    this.starField = this.createStarField();
    this.scene.add(this.starField);
    this.setBackgroundPreset('studio');

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private setupLighting(): void {
    // Soft ambient hemisphere
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
    this.scene.add(hemi);

    // Key light (front-right studio softbox)
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.85);
    keyLight.position.set(2.2, 3.2, 2.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.5;
    keyLight.shadow.camera.far = 10;
    keyLight.shadow.camera.left = -1.6;
    keyLight.shadow.camera.right = 1.6;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -0.4;
    keyLight.shadow.bias = -0.0005;
    this.scene.add(keyLight);

    // Cool fill light (left side)
    const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.75);
    fillLight.position.set(-2.6, 1.8, 1.6);
    this.scene.add(fillLight);

    // Rim backlight (clean silhouette separation)
    const rimLight = new THREE.DirectionalLight(0xa78bfa, 1.1);
    rimLight.position.set(-0.6, 2.4, -2.5);
    this.scene.add(rimLight);
  }

  private setupStage(): void {
    // Subtle circular platform under the avatar
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.45,
      metalness: 0.35,
    });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.74, 0.04, 48), padMat);
    pad.position.y = -0.02;
    pad.receiveShadow = true;
    this.stageGroup.add(pad);

    // Glowing ring around stage pad
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.45,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.66, 0.69, 64), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    this.stageGroup.add(ring);

    // Soft studio grid
    const grid = new THREE.GridHelper(10, 24, 0x334155, 0x1e293b);
    grid.position.y = -0.04;
    const gridMaterials = Array.isArray(grid.material) ? grid.material : [grid.material];
    for (const m of gridMaterials) {
      m.transparent = true;
      m.opacity = 0.35;
    }
    this.stageGroup.add(grid);

    this.scene.add(this.stageGroup);
  }

  public setAvatar(avatar: IAvatarController): void {
    if (this.currentAvatar) {
      this.scene.remove(this.currentAvatar.root);
      this.currentAvatar.dispose();
    }
    this.currentAvatar = avatar;
    this.scene.add(avatar.root);
    this.setBackgroundPreset(this.currentBackground);
    this.setCameraPreset(this.currentCameraPreset);
  }

  private createStarField(): THREE.Points {
    const count = 260;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 14;
      positions[i * 3 + 1] = Math.random() * 6 - 0.5;
      positions[i * 3 + 2] = -2.2 - Math.random() * 6.5;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe0f2fe,
      size: 0.032,
      transparent: true,
      opacity: 0.72,
    });
    return new THREE.Points(geo, mat);
  }

  public setBackgroundPreset(preset: BackgroundPreset): void {
    this.currentBackground = preset;
    const isVrm = this.currentAvatar?.kind === 'vrm';
    if (preset === 'studio') {
      this.scene.background = new THREE.Color(0x071529);
      this.scene.fog = new THREE.Fog(0x071529, 5.5, 13);
      this.stageGroup.visible = isVrm;
      this.starField.visible = true;
    } else if (preset === 'violet') {
      this.scene.background = new THREE.Color(0x161028);
      this.scene.fog = new THREE.Fog(0x161028, 5.0, 12);
      this.stageGroup.visible = isVrm;
      this.starField.visible = true;
    } else if (preset === 'chroma') {
      // Standard OBS Chroma Key Green
      this.scene.background = new THREE.Color(0x00b140);
      this.scene.fog = null;
      this.stageGroup.visible = false;
      this.starField.visible = false;
    } else {
      this.scene.background = new THREE.Color(0xe2e8f0);
      this.scene.fog = new THREE.Fog(0xe2e8f0, 5.5, 13);
      this.stageGroup.visible = isVrm;
      this.starField.visible = false;
    }
  }

  public setCameraPreset(preset: CameraPreset): void {
    this.currentCameraPreset = preset;
    let headY = 1.46;
    if (this.currentAvatar) {
      this.currentAvatar.getHeadWorldPosition(this.headPosScratch);
      if (Number.isFinite(this.headPosScratch.y) && this.headPosScratch.y > 0.4) {
        headY = this.headPosScratch.y;
      }
    }

    const isVrm = this.currentAvatar?.kind === 'vrm';

    if (preset === 'closeup') {
      this.controls.target.set(0.05, headY - 0.02, 0);
      this.camera.position.set(0.05, headY, isVrm ? 0.82 : 0.96);
    } else if (preset === 'upper') {
      this.controls.target.set(0.07, headY - (isVrm ? 0.16 : 0.25), 0);
      this.camera.position.set(0.07, headY - (isVrm ? 0.12 : 0.22), isVrm ? 1.52 : 1.82);
    } else {
      this.controls.target.set(0.07, isVrm ? headY * 0.56 : headY - 0.32, 0);
      this.camera.position.set(0.07, isVrm ? headY * 0.66 : headY - 0.26, isVrm ? 2.85 : 2.55);
    }
    this.controls.update();
  }

  public render(): void {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  public dispose(): void {
    this.resizeObserver.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
