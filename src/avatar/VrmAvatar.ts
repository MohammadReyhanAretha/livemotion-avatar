import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  VRM,
  VRMExpressionPresetName,
  VRMHumanBoneName,
  VRMLoaderPlugin,
  VRMUtils,
} from '@pixiv/three-vrm';
import { frameLerpAlpha } from '../mocap/OneEuroFilter';
import { FingerCurl, HandPose, MocapFrame } from '../types/mocap';
import {
  IAvatarController,
  SmoothJointQuat,
  SmoothPositionVec3,
  computeLocalBoneQuatFromDirection,
} from './AvatarInterface';
import { CommanderCustomizer, CommanderStyleOptions } from './CommanderCustomizer';

const REST_LEFT_VRM1 = new THREE.Vector3(1, 0, 0);
const REST_RIGHT_VRM1 = new THREE.Vector3(-1, 0, 0);
const REST_LEFT_VRM0 = new THREE.Vector3(-1, 0, 0);
const REST_RIGHT_VRM0 = new THREE.Vector3(1, 0, 0);

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function createEmotionVfxSprite(kind: 'angry' | 'scary' | 'happy' | 'sad'): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  const cx = 80;
  const cy = 80;

  if (kind === 'angry') {
    // Classic anime red anger vein mark
    ctx.translate(cx, cy);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.beginPath();
      ctx.moveTo(12, 42);
      ctx.quadraticCurveTo(12, 12, 42, 12);
      ctx.stroke();
    }
  } else if (kind === 'scary') {
    // Anime cold sweat drop
    ctx.beginPath();
    ctx.moveTo(cx, 20);
    ctx.bezierCurveTo(cx + 40, 82, cx + 42, 134, cx, 138);
    ctx.bezierCurveTo(cx - 42, 134, cx - 40, 82, cx, 20);
    ctx.closePath();
    ctx.fillStyle = '#bae6fd';
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = '#0284c7';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx - 10, 88, 8, 18, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  } else if (kind === 'sad') {
    // Soft blue anime gloom drop / tear accent
    ctx.beginPath();
    ctx.moveTo(cx, 32);
    ctx.bezierCurveTo(cx + 30, 82, cx + 32, 122, cx, 126);
    ctx.bezierCurveTo(cx - 32, 122, cx - 30, 82, cx, 32);
    ctx.closePath();
    ctx.fillStyle = '#7dd3fc';
    ctx.fill();
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#2563eb';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx - 7, 88, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  } else {
    // Happy golden anime four-point sparkle
    const drawStar = (x: number, y: number, r: number) => {
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.quadraticCurveTo(x, y, x, y + r);
      ctx.quadraticCurveTo(x, y, x - r, y);
      ctx.quadraticCurveTo(x, y, x, y - r);
      ctx.closePath();
      ctx.fillStyle = '#fde047';
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#f59e0b';
      ctx.stroke();
    };
    drawStar(72, 72, 42);
    drawStar(124, 118, 22);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    opacity: 0,
    depthTest: false,
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.11, 0.11, 1);
  sprite.renderOrder = 50;
  return sprite;
}

export class VrmAvatar implements IAvatarController {
  public readonly kind = 'vrm' as const;
  public readonly name: string;
  public readonly root = new THREE.Group();

  private readonly vrm: VRM;
  private readonly isVrm0: boolean;
  private readonly initialHipsY: number;
  private readonly baseLookY: number;
  private readonly commanderCustomizer: CommanderCustomizer | null;

  // Per-joint Quaternion Slerp & Position Lerp smoothers
  private readonly hipsPosSmooth = new SmoothPositionVec3(0.012);
  private readonly spineQuatSmooth = new SmoothJointQuat(0.75, 0.012);
  private readonly chestQuatSmooth = new SmoothJointQuat(0.82, 0.012);
  private readonly neckQuatSmooth = new SmoothJointQuat(0.95, 0.012);
  private readonly headQuatSmooth = new SmoothJointQuat(1.08, 0.012);
  private readonly leftShoulderSmooth = new SmoothJointQuat(0.8, 0.01);
  private readonly rightShoulderSmooth = new SmoothJointQuat(0.8, 0.01);
  private readonly leftUpperSmooth = new SmoothJointQuat(0.95, 0.012);
  private readonly leftLowerSmooth = new SmoothJointQuat(1.05, 0.012);
  private readonly rightUpperSmooth = new SmoothJointQuat(0.95, 0.012);
  private readonly rightLowerSmooth = new SmoothJointQuat(1.05, 0.012);

  // Floating 3D anime emotion VFX sprites anchored to the VRM's head
  private readonly angrySprite: THREE.Sprite;
  private readonly scarySprite: THREE.Sprite;
  private readonly happySprite: THREE.Sprite;
  private readonly sadSprite: THREE.Sprite;

  // Scratch math
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly chestAvatarQuat = new THREE.Quaternion();
  private readonly upperAvatarQuat = new THREE.Quaternion();
  private readonly spineQuat = new THREE.Quaternion();
  private readonly lookTarget = new THREE.Object3D();
  private idleTime = 0;

  private constructor(
    vrm: VRM,
    name: string,
    commanderStyle: boolean | CommanderStyleOptions = false
  ) {
    this.vrm = vrm;
    this.isVrm0 = vrm.meta?.metaVersion === '0';
    this.name = name;

    // Normalize orientation so both VRM 0.x and VRM 1.0 face +Z (toward camera)
    VRMUtils.rotateVRM0(vrm);

    vrm.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
      }
    });

    this.root.add(vrm.scene);
    this.root.updateMatrixWorld(true);

    // Optional Space Commander customizer (supports both full replacement and preserveHeadAndHair for custom VRoid .vrm!)
    this.commanderCustomizer = commanderStyle
      ? new CommanderCustomizer(vrm, typeof commanderStyle === 'object' ? commanderStyle : {})
      : null;

    // Attach gaze lookAt target at avatar's actual eye height in front of face (in root +Z space)
    const headNodeForLook = this.vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.Head);
    const measuredHeadY = headNodeForLook
      ? headNodeForLook.getWorldPosition(new THREE.Vector3()).y
      : 0;
    this.baseLookY = measuredHeadY > 0.2 ? measuredHeadY + 0.06 : 1.48;
    this.lookTarget.position.set(0, this.baseLookY, 2.2);
    this.root.add(this.lookTarget);
    if (this.vrm.lookAt) {
      this.vrm.lookAt.target = this.lookTarget;
    }

    const hipsNode = this.vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.Hips);
    this.initialHipsY = hipsNode ? hipsNode.position.y : 0.92;

    // Attach floating anime emotion VFX sprites to the head bone (accounting for VRM 0.0 Y-180)
    this.angrySprite = createEmotionVfxSprite('angry');
    this.scarySprite = createEmotionVfxSprite('scary');
    this.happySprite = createEmotionVfxSprite('happy');
    this.sadSprite = createEmotionVfxSprite('sad');

    const headBone = this.vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.Head);
    const vfxParent = headBone ?? this.root;
    const s = this.isVrm0 ? -1 : 1;
    this.angrySprite.position.set(s * 0.13, 0.17, s * 0.09);
    this.scarySprite.position.set(s * 0.14, 0.11, s * 0.09);
    this.happySprite.position.set(s * -0.15, 0.17, s * 0.08);
    this.sadSprite.position.set(s * 0.12, 0.06, s * 0.10);

    vfxParent.add(this.angrySprite, this.scarySprite, this.happySprite, this.sadSprite);
  }

  public static async loadFromUrl(
    url: string,
    displayName: string,
    commanderStyle: boolean | CommanderStyleOptions = false
  ): Promise<VrmAvatar> {
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    const gltf = await loader.loadAsync(url);
    const vrm = gltf.userData.vrm as VRM | undefined;
    if (!vrm) {
      throw new Error('File bukan model VRM yang valid.');
    }

    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);

    return new VrmAvatar(vrm, displayName, commanderStyle);
  }

  public static async loadFromBuffer(buffer: ArrayBuffer, displayName: string): Promise<VrmAvatar> {
    const blob = new Blob([buffer], { type: 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    try {
      return await VrmAvatar.loadFromUrl(url, displayName);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  public static async loadFromFile(file: File): Promise<VrmAvatar> {
    const buffer = await file.arrayBuffer();
    const displayName = file.name.replace(/\.vrm$/i, '');
    return VrmAvatar.loadFromBuffer(buffer, displayName);
  }

  public setVisorVisible(visible: boolean): void {
    this.commanderCustomizer?.setVisorVisible(visible);
  }

  public getHeadWorldPosition(target: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const head = this.vrm.humanoid.getNormalizedBoneNode(VRMHumanBoneName.Head);
    if (head) {
      head.getWorldPosition(target);
      target.y += 0.06;
      return target;
    }
    return target.set(0, 1.48, 0);
  }

  public applyMocap(frame: MocapFrame, dt: number): void {
    this.idleTime += dt;
    const humanoid = this.vrm.humanoid;
    const sm = frame.smoothing;
    const ew = frame.emotionWeights;

    // Gentle organic VTuber breathing cycle + emotion body language
    const breath = Math.sin(this.idleTime * 1.75);
    const happyBounce = ew.happy * Math.abs(Math.sin(this.idleTime * 3.6)) * 0.012;
    const sadDroop = ew.sad * 0.018;
    const scaryShiverX = ew.scary * Math.sin(this.idleTime * 36) * 0.004;

    const hips = humanoid.getNormalizedBoneNode(VRMHumanBoneName.Hips);
    const spine = humanoid.getNormalizedBoneNode(VRMHumanBoneName.Spine);
    const chest =
      humanoid.getNormalizedBoneNode(VRMHumanBoneName.UpperChest) ??
      humanoid.getNormalizedBoneNode(VRMHumanBoneName.Chest);
    const neck = humanoid.getNormalizedBoneNode(VRMHumanBoneName.Neck);
    const head = humanoid.getNormalizedBoneNode(VRMHumanBoneName.Head);

    // VRM 0.0 normalized bones live in a Y-180 rotated local space (-Z forward, -X left)
    const v0 = this.isVrm0 ? -1 : 1;
    const toVrmDir = (d: { x: number; y: number; z: number }) =>
      this.isVrm0 ? { x: -d.x, y: d.y, z: -d.z } : d;

    // 1. Hips subtle position Lerp (~0.18) with breathing & emotion bounce
    if (hips) {
      const p = this.hipsPosSmooth.update(
        v0 * (frame.hipsOffset.x + scaryShiverX),
        this.initialHipsY + frame.hipsOffset.y * 0.45 + breath * 0.005 + happyBounce - sadDroop,
        v0 * (frame.hipsOffset.z - ew.scary * 0.03 + ew.angry * 0.02),
        dt,
        sm
      );
      hips.position.copy(p);
    }

    // 2. Spine & Chest via Quaternion Slerp (plus natural breathing & emotion posture)
    const emoSpinePitch = ew.sad * 0.08 + ew.angry * 0.06 - ew.scary * 0.09 + breath * 0.018;
    const emoSpineRoll = ew.happy * Math.sin(this.idleTime * 1.9) * 0.035;

    this.spineQuat.identity();
    if (spine) {
      this.tmpEuler.set(
        v0 * (frame.spine.pitch + emoSpinePitch) * 0.45,
        frame.spine.yaw * 0.45,
        v0 * (frame.spine.roll + emoSpineRoll) * 0.45,
        'YXZ'
      );
      this.tmpQuat.setFromEuler(this.tmpEuler);
      spine.quaternion.copy(this.spineQuatSmooth.update(this.tmpQuat, dt, sm));
      this.spineQuat.copy(spine.quaternion);
    }

    this.chestAvatarQuat.copy(this.spineQuat);
    if (chest) {
      this.tmpEuler.set(
        v0 * (frame.spine.pitch + emoSpinePitch) * 0.55,
        frame.spine.yaw * 0.55,
        v0 * (frame.spine.roll + emoSpineRoll) * 0.55,
        'YXZ'
      );
      this.tmpQuat.setFromEuler(this.tmpEuler);
      chest.quaternion.copy(this.chestQuatSmooth.update(this.tmpQuat, dt, sm));
      this.chestAvatarQuat.multiply(chest.quaternion);
    }

    // 3. Neck & Head via Quaternion Slerp (responsive + SpringBones hair bounce!)
    const emoHeadPitch = ew.sad * 0.08 - ew.scary * 0.05;
    if (neck) {
      this.tmpEuler.set(
        v0 * (frame.head.pitch + emoHeadPitch) * 0.32,
        frame.head.yaw * 0.32,
        v0 * frame.head.roll * 0.32,
        'YXZ'
      );
      this.tmpQuat.setFromEuler(this.tmpEuler);
      neck.quaternion.copy(this.neckQuatSmooth.update(this.tmpQuat, dt, sm));
    }
    if (head) {
      const share = neck ? 0.68 : 1.0;
      this.tmpEuler.set(
        v0 * (frame.head.pitch + emoHeadPitch) * share,
        frame.head.yaw * share,
        v0 * frame.head.roll * share,
        'YXZ'
      );
      this.tmpQuat.setFromEuler(this.tmpEuler);
      head.quaternion.copy(this.headQuatSmooth.update(this.tmpQuat, dt, sm));
    }

    // 4. Relaxed Shoulders + Natural Arms hanging down by sides (NEVER stiff T-pose!)
    const lShoulder = humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftShoulder);
    const rShoulder = humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightShoulder);
    const shoulderLift = breath * 0.02 + ew.scary * 0.12 + ew.angry * 0.03 - ew.sad * 0.07;
    if (lShoulder) {
      this.tmpEuler.set(0, 0, v0 * shoulderLift, 'XYZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      lShoulder.quaternion.copy(this.leftShoulderSmooth.update(this.tmpQuat, dt, sm));
    }
    if (rShoulder) {
      this.tmpEuler.set(0, 0, -v0 * shoulderLift, 'XYZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      rShoulder.quaternion.copy(this.rightShoulderSmooth.update(this.tmpQuat, dt, sm));
    }

    // Natural relaxed idle arms hanging comfortably at sides
    const sway = Math.sin(this.idleTime * 1.15) * 0.02;
    const leftUpperDir = toVrmDir(
      frame.hasPose
        ? frame.leftArm.upperDir
        : { x: 0.20 + ew.angry * 0.04 + breath * 0.012, y: -0.97, z: 0.05 + ew.scary * 0.08 }
    );
    const leftLowerDir = toVrmDir(
      frame.hasPose
        ? frame.leftArm.lowerDir
        : { x: 0.10 + sway, y: -0.94, z: 0.24 + ew.scary * 0.22 + ew.happy * 0.06 }
    );

    const rightUpperDir = toVrmDir(
      frame.hasPose
        ? frame.rightArm.upperDir
        : { x: -0.20 - ew.angry * 0.04 - breath * 0.012, y: -0.97, z: 0.05 + ew.scary * 0.08 }
    );
    const rightLowerDir = toVrmDir(
      frame.hasPose
        ? frame.rightArm.lowerDir
        : { x: -0.10 - sway, y: -0.94, z: 0.24 + ew.scary * 0.22 + ew.happy * 0.06 }
    );

    this.applyArm(
      humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftUpperArm),
      humanoid.getNormalizedBoneNode(VRMHumanBoneName.LeftLowerArm),
      this.leftUpperSmooth,
      this.leftLowerSmooth,
      this.isVrm0 ? REST_LEFT_VRM0 : REST_LEFT_VRM1,
      leftUpperDir,
      leftLowerDir,
      dt,
      sm
    );
    this.applyArm(
      humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightUpperArm),
      humanoid.getNormalizedBoneNode(VRMHumanBoneName.RightLowerArm),
      this.rightUpperSmooth,
      this.rightLowerSmooth,
      this.isVrm0 ? REST_RIGHT_VRM0 : REST_RIGHT_VRM1,
      rightUpperDir,
      rightLowerDir,
      dt,
      sm
    );

    // 5. Relaxed Natural Fingers
    this.applyHandFingers('left', frame.leftHand, dt, sm);
    this.applyHandFingers('right', frame.rightHand, dt, sm);

    // 6. Rich 5-Emotion Expressions, Lip-Sync, Eye LookAt, and Anime VFX Sprites
    this.applyExpressions(frame);
    this.updateEmotionSprites(frame);
    this.commanderCustomizer?.update(dt, frame.head.yaw, frame.emotionWeights);

    // 7. Update VRM SpringBones (hair & clothes bounce physics!), lookAt, and expressions
    this.vrm.update(dt);
  }

  private applyArm(
    upperBone: THREE.Object3D | null,
    lowerBone: THREE.Object3D | null,
    upperSmoother: SmoothJointQuat,
    lowerSmoother: SmoothJointQuat,
    restAxis: THREE.Vector3,
    upperDir: { x: number; y: number; z: number },
    lowerDir: { x: number; y: number; z: number },
    dt: number,
    smoothing: number
  ): void {
    if (!upperBone) return;

    computeLocalBoneQuatFromDirection(
      restAxis,
      upperDir,
      this.chestAvatarQuat,
      this.tmpQuat
    );
    upperBone.quaternion.copy(upperSmoother.update(this.tmpQuat, dt, smoothing));

    if (lowerBone) {
      this.upperAvatarQuat.copy(this.chestAvatarQuat).multiply(upperBone.quaternion);
      computeLocalBoneQuatFromDirection(
        restAxis,
        lowerDir,
        this.upperAvatarQuat,
        this.tmpQuat
      );
      lowerBone.quaternion.copy(lowerSmoother.update(this.tmpQuat, dt, smoothing));
    }
  }

  private applyHandFingers(
    side: 'left' | 'right',
    hand: HandPose,
    dt: number,
    smoothing: number
  ): void {
    const h = this.vrm.humanoid;
    const isLeft = side === 'left';
    const baseSign = isLeft ? -1 : 1;
    const curlSign = this.isVrm0 ? -baseSign : baseSign;
    const fingerAlpha = frameLerpAlpha(Math.max(0.14, 0.42 - smoothing * 0.24), dt);

    const slerpEuler = (bone: THREE.Object3D | null, x: number, y: number, z: number) => {
      if (!bone) return;
      this.tmpEuler.set(x, y, z, 'XYZ');
      this.tmpQuat.setFromEuler(this.tmpEuler);
      bone.quaternion.slerp(this.tmpQuat, fingerAlpha);
    };

    const setCurl = (
      proxName: VRMHumanBoneName,
      interName: VRMHumanBoneName,
      distName: VRMHumanBoneName,
      curl: FingerCurl,
      isThumb = false
    ) => {
      const p = h.getNormalizedBoneNode(proxName);
      const m = h.getNormalizedBoneNode(interName);
      const d = h.getNormalizedBoneNode(distName);

      if (isThumb) {
        slerpEuler(p, 0, -curlSign * curl.proximal * 0.45, curlSign * curl.proximal * 0.35);
        slerpEuler(m, 0, -curlSign * curl.intermediate * 0.4, 0);
        slerpEuler(d, 0, -curlSign * curl.distal * 0.45, 0);
      } else {
        slerpEuler(p, 0, 0, curlSign * curl.proximal);
        slerpEuler(m, 0, 0, curlSign * curl.intermediate);
        slerpEuler(d, 0, 0, curlSign * curl.distal);
      }
    };

    if (isLeft) {
      setCurl(VRMHumanBoneName.LeftThumbMetacarpal, VRMHumanBoneName.LeftThumbProximal, VRMHumanBoneName.LeftThumbDistal, hand.fingers.thumb, true);
      setCurl(VRMHumanBoneName.LeftIndexProximal, VRMHumanBoneName.LeftIndexIntermediate, VRMHumanBoneName.LeftIndexDistal, hand.fingers.index);
      setCurl(VRMHumanBoneName.LeftMiddleProximal, VRMHumanBoneName.LeftMiddleIntermediate, VRMHumanBoneName.LeftMiddleDistal, hand.fingers.middle);
      setCurl(VRMHumanBoneName.LeftRingProximal, VRMHumanBoneName.LeftRingIntermediate, VRMHumanBoneName.LeftRingDistal, hand.fingers.ring);
      setCurl(VRMHumanBoneName.LeftLittleProximal, VRMHumanBoneName.LeftLittleIntermediate, VRMHumanBoneName.LeftLittleDistal, hand.fingers.pinky);
    } else {
      setCurl(VRMHumanBoneName.RightThumbMetacarpal, VRMHumanBoneName.RightThumbProximal, VRMHumanBoneName.RightThumbDistal, hand.fingers.thumb, true);
      setCurl(VRMHumanBoneName.RightIndexProximal, VRMHumanBoneName.RightIndexIntermediate, VRMHumanBoneName.RightIndexDistal, hand.fingers.index);
      setCurl(VRMHumanBoneName.RightMiddleProximal, VRMHumanBoneName.RightMiddleIntermediate, VRMHumanBoneName.RightMiddleDistal, hand.fingers.middle);
      setCurl(VRMHumanBoneName.RightRingProximal, VRMHumanBoneName.RightRingIntermediate, VRMHumanBoneName.RightRingDistal, hand.fingers.ring);
      setCurl(VRMHumanBoneName.RightLittleProximal, VRMHumanBoneName.RightLittleIntermediate, VRMHumanBoneName.RightLittleDistal, hand.fingers.pinky);
    }
  }

  private applyExpressions(frame: MocapFrame): void {
    const em = this.vrm.expressionManager;
    const f = frame.face;
    const ew = frame.emotionWeights;

    if (em) {
      // Cap VRM preset weights cleanly so VRoid's Fcl_ALL_Joy & Fcl_ALL_Surprised stay well inside the jaw!
      const happyVal = clamp(Math.max(ew.happy * 0.78, f.smile * 0.42), 0, 0.78);
      const sadVal = clamp(ew.sad * 0.92, 0, 0.92);
      const angryVal = clamp(ew.angry * 0.92, 0, 0.92);
      const surprisedVal = clamp(ew.scary * 0.66, 0, 0.66);

      // Avoid double-closing eyes during full VRM Happy smile eyes
      const blinkDamp = 1 - happyVal * 0.7;
      const sadSquint = ew.sad * 0.25;
      em.setValue(VRMExpressionPresetName.BlinkLeft, clamp(f.blinkLeft * blinkDamp + sadSquint, 0, 1));
      em.setValue(VRMExpressionPresetName.BlinkRight, clamp(f.blinkRight * blinkDamp + sadSquint, 0, 1));

      // CRITICAL: Fcl_ALL_Joy (Happy) & Fcl_ALL_Surprised (Scary) ALREADY open the mouth & lower teeth!
      // Budget vowel lip-sync weights by remaining mouth headroom so lower teeth & tongue NEVER clip through the chin!
      const emotionMouthUsed = clamp(happyVal * 1.15 + surprisedVal * 1.25 + angryVal * 0.35, 0, 1);
      const vowelHeadroom = clamp(1 - emotionMouthUsed, 0, 1);

      const rawOpen = clamp(f.jawOpen * 0.82, 0, 0.82);
      const aa = clamp((rawOpen - f.mouthFunnel * 0.35) * vowelHeadroom, 0, 0.78);
      const oh = clamp(f.mouthFunnel * 0.72 * vowelHeadroom, 0, 0.72);
      const ou = clamp(f.mouthPucker * (1 - rawOpen * 0.5) * vowelHeadroom, 0, 0.65);
      const ih = clamp(f.mouthWide * 0.42 * vowelHeadroom, 0, 0.45);

      em.setValue(VRMExpressionPresetName.Aa, aa);
      em.setValue(VRMExpressionPresetName.Oh, oh);
      em.setValue(VRMExpressionPresetName.Ou, ou);
      em.setValue(VRMExpressionPresetName.Ih, ih);

      // 5 Core Emotions mapped onto standard VRM blendshape presets
      em.setValue(VRMExpressionPresetName.Happy, happyVal);
      em.setValue(VRMExpressionPresetName.Sad, sadVal);
      em.setValue(VRMExpressionPresetName.Angry, angryVal);
      em.setValue(VRMExpressionPresetName.Surprised, surprisedVal);
    }

    // Eye LookAt target in front of face
    this.lookTarget.position.set(
      f.eyeLookX * 1.15,
      this.baseLookY + f.eyeLookY * 0.75,
      2.2
    );
  }

  private updateEmotionSprites(frame: MocapFrame): void {
    const ew = frame.emotionWeights;
    const t = this.idleTime;

    const angryOp = clamp((ew.angry - 0.35) / 0.45, 0, 1);
    (this.angrySprite.material as THREE.SpriteMaterial).opacity = angryOp;
    const aScale = 0.105 * (1 + Math.sin(t * 9) * 0.1);
    this.angrySprite.scale.set(aScale, aScale, 1);

    const scaryOp = clamp((ew.scary - 0.35) / 0.45, 0, 1);
    (this.scarySprite.material as THREE.SpriteMaterial).opacity = scaryOp;
    this.scarySprite.position.y = 0.10 + Math.sin(t * 3.8) * 0.008;

    const happyOp = clamp((ew.happy - 0.45) / 0.4, 0, 1);
    (this.happySprite.material as THREE.SpriteMaterial).opacity = happyOp * (0.75 + Math.sin(t * 5) * 0.25);

    const sadOp = clamp((ew.sad - 0.4) / 0.4, 0, 1);
    (this.sadSprite.material as THREE.SpriteMaterial).opacity = sadOp;
    this.sadSprite.position.y = 0.06 - ((t * 0.04) % 0.025);
  }

  public dispose(): void {
    this.commanderCustomizer?.dispose();
    for (const sp of [this.angrySprite, this.scarySprite, this.happySprite, this.sadSprite]) {
      const mat = sp.material as THREE.SpriteMaterial;
      mat.map?.dispose();
      mat.dispose();
      sp.removeFromParent();
    }
    VRMUtils.deepDispose(this.vrm.scene);
    this.root.clear();
  }
}
