import * as THREE from 'three';
import type {
  FaceLandmarkerResult,
  HandLandmarkerResult,
  NormalizedLandmark,
  PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import {
  ArmPose,
  EmotionId,
  EmotionOverride,
  EmotionWeights,
  FaceExpressions,
  FingerCurl,
  HandPose,
  MocapFrame,
  TrackingConfig,
  Vec3,
  createNeutralMocapFrame,
} from '../types/mocap';
import {
  OneEuroFilter,
  OneEuroFilter3D,
  VelocityDampedScalar,
  applySmoothDeadZone,
  frameLerpAlpha,
  smoothstep,
} from './OneEuroFilter';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

const DEAD_ZONE = 0.015;
const EMOTION_KEYS: EmotionId[] = ['neutral', 'happy', 'sad', 'angry', 'scary'];

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-6) return { x: 0, y: -1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function subLandmark(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function mpWorldToAvatar(v: Vec3, mirror: boolean): Vec3 {
  return {
    x: mirror ? -v.x : v.x,
    y: -v.y,
    z: -v.z,
  };
}

function segmentBendAngle(p0: Vec3, p1: Vec3, p2: Vec3): number {
  const v1 = normalizeVec3(subLandmark(p1, p0));
  const v2 = normalizeVec3(subLandmark(p2, p1));
  const cosAngle = clamp(dotVec3(v1, v2), -1, 1);
  return Math.acos(cosAngle);
}

interface NeutralBaseline {
  smile: number;
  frown: number;
  jawOpen: number;
  browUp: number;
  browInnerUp: number;
  browDown: number;
  eyeWide: number;
  eyeSquint: number;
  noseSneer: number;
  blink: number;
}

function createDefaultBaseline(): NeutralBaseline {
  return {
    smile: 0.08,
    frown: 0.14,
    jawOpen: 0.05,
    browUp: 0.08,
    browInnerUp: 0.10,
    browDown: 0.08,
    eyeWide: 0.08,
    eyeSquint: 0.16,
    noseSneer: 0.06,
    blink: 0.12,
  };
}

/**
 * Classifies 5 core anime facial emotions (neutral, happy, sad, angry, scary)
 * using deltas above the user's calibrated Neutral face baseline so Neutral NEVER
 * collides with Sad, while intentional expressions reach full clarity effortlessly:
 * - Happy: smiling (mouthSmile)
 * - Angry: furrowing / sharpening eyebrows (browDown + noseSneer)
 * - Sad: squinting / narrowing eyes (eyeSquint or sustained half-closed eyes) or frown/pout
 * - Scary: opening mouth wide (jawOpen + eyeWide/browUp)
 * - Neutral: relaxed face (clean 100% neutral with zero leakage!)
 */
function classifyEmotionsFromFace(
  f: FaceExpressions,
  base: NeutralBaseline,
  sustainedEyeNarrow: number
): EmotionWeights {
  // Measure deltas cleanly above the user's own relaxed neutral face
  const dSmile = Math.max(0, f.smile - base.smile);
  const dFrown = Math.max(0, f.frown - base.frown);
  const dJaw = Math.max(0, f.jawOpen - base.jawOpen);
  const dBrowUp = Math.max(0, f.browUp - base.browUp);
  const dBrowInner = Math.max(0, f.browInnerUp - base.browInnerUp);
  const dBrowDown = Math.max(0, f.browDown - base.browDown);
  const dEyeWide = Math.max(0, f.eyeWide - base.eyeWide);
  const dEyeSquint = Math.max(0, f.eyeSquint - base.eyeSquint);
  const dNoseSneer = Math.max(0, f.noseSneer - base.noseSneer);
  const dNarrow = Math.max(0, sustainedEyeNarrow - base.blink);

  // 1. ANGRY: Alis mengkerut / menajam
  const angryRaw = clamp(
    dBrowDown * 2.1 + dNoseSneer * 0.55 - dSmile * 0.9,
    0,
    1
  );

  // 2. HAPPY: Tersenyum
  const happyRaw = clamp(
    dSmile * 1.9 - dBrowDown * 0.65 - dFrown * 0.5,
    0,
    1
  );

  // 3. SCARY: Mulut terbuka lebar (+ mata melebar / alis naik)
  const scaryRaw = clamp(
    dJaw * 1.95 + dEyeWide * 0.55 + dBrowUp * 0.25 - dSmile * 0.9 - dBrowDown * 0.7,
    0,
    1
  );

  // 4. SAD: Mata menyipit (eyeSquint ATAU kelopak menyipit ditahan >0.22s) / cemberut / alis dalam naik
  // Suppressed cleanly when smiling (Happy), furrowing brows (Angry), or wide open mouth (Scary)
  const squintSignal = Math.max(dEyeSquint * 2.25, dNarrow * 1.85);
  const sadRaw = clamp(
    squintSignal +
      dFrown * 1.15 +
      dBrowInner * 0.75 -
      dSmile * 1.35 -
      dBrowDown * 0.95 -
      dJaw * 0.75,
    0,
    1
  );

  // Crisp activation ramps: zero leak below threshold, strong clarity once triggered
  const angry = smoothstep(0.18, 0.48, angryRaw);
  const happy = smoothstep(0.18, 0.48, happyRaw);
  const scary = smoothstep(0.22, 0.54, scaryRaw);
  const sad = smoothstep(0.22, 0.52, sadRaw);

  const maxActive = Math.max(happy, angry, scary, sad);

  // Clean Neutral lock when no expression passes activation threshold (zero Sad leakage!)
  if (maxActive < 0.08) {
    return { neutral: 1, happy: 0, sad: 0, angry: 0, scary: 0 };
  }

  // Emphasize the winning active emotion cleanly so Neutral & Sad never sit muddy at 60/40
  const neutral = clamp(1 - smoothstep(0.08, 0.65, maxActive), 0, 1);

  const sum = neutral + happy + sad + angry + scary;
  if (sum < 1e-4) {
    return { neutral: 1, happy: 0, sad: 0, angry: 0, scary: 0 };
  }

  return {
    neutral: neutral / sum,
    happy: happy / sum,
    sad: sad / sum,
    angry: angry / sum,
    scary: scary / sum,
  };
}

function getDominantEmotion(w: EmotionWeights, prev: EmotionId): EmotionId {
  let best: EmotionId = prev;
  // Small hysteresis bonus (+0.07) to prevent rapid flickering at boundaries
  let bestScore = w[prev] + 0.07;
  for (const key of EMOTION_KEYS) {
    if (w[key] > bestScore) {
      bestScore = w[key];
      best = key;
    }
  }
  return best;
}

class SmoothDirection3D {
  private readonly cur = new THREE.Vector3(0, -1, 0);
  private readonly mid = new THREE.Vector3(0, -1, 0);
  private readonly dst = new THREE.Vector3(0, -1, 0);
  private readonly qStep = new THREE.Quaternion();
  private readonly qIdent = new THREE.Quaternion();
  private initialized = false;

  constructor(private readonly speedScale = 1.0) {}

  public reset(initial?: Vec3): void {
    if (initial) {
      this.cur.set(initial.x, initial.y, initial.z).normalize();
      this.mid.copy(this.cur);
      this.initialized = true;
    } else {
      this.initialized = false;
    }
  }

  public update(target: Vec3, dt: number, smoothing: number): Vec3 {
    this.dst.set(target.x, target.y, target.z);
    if (this.dst.lengthSq() < 1e-6) {
      return { x: this.cur.x, y: this.cur.y, z: this.cur.z };
    }
    this.dst.normalize();

    if (!this.initialized) {
      this.cur.copy(this.dst);
      this.mid.copy(this.dst);
      this.initialized = true;
      return { x: this.cur.x, y: this.cur.y, z: this.cur.z };
    }

    const angle = this.cur.angleTo(this.dst);
    const dz = DEAD_ZONE * (0.4 + smoothing * 0.9);
    if (angle <= dz) {
      return { x: this.cur.x, y: this.cur.y, z: this.cur.z };
    }

    const speedRatio = smoothstep(dz, 0.55, angle);
    const s = clamp(smoothing, 0, 1);
    const slowBase = clamp((0.30 - s * 0.24) * this.speedScale, 0.03, 0.45);
    const fastBase = clamp((0.62 - s * 0.32) * this.speedScale, 0.12, 0.72);
    const baseAt60 = slowBase + (fastBase - slowBase) * speedRatio;

    const a1 = frameLerpAlpha(Math.min(0.8, baseAt60 * 1.35), dt);
    const a2 = frameLerpAlpha(baseAt60, dt);

    this.stepUnitVector(this.mid, this.dst, a1);
    this.stepUnitVector(this.cur, this.mid, a2);

    return { x: this.cur.x, y: this.cur.y, z: this.cur.z };
  }

  private stepUnitVector(from: THREE.Vector3, to: THREE.Vector3, alpha: number): void {
    const dot = clamp(from.dot(to), -1, 1);
    if (dot > 0.99999) {
      from.copy(to);
      return;
    }
    if (dot < -0.9995) {
      from.lerp(to, alpha).normalize();
      return;
    }
    this.qStep.setFromUnitVectors(from, to);
    this.qIdent.identity().slerp(this.qStep, alpha);
    from.applyQuaternion(this.qIdent).normalize();
  }
}

export class MocapSolver {
  private smoothed: MocapFrame = createNeutralMocapFrame();
  private lastSolveTime = performance.now();
  private blinkTimer = 3.5;
  private blinkProgress = 0;

  // Personal Neutral face baseline calibration + sustained eye-squint tracker
  private neutralBaseline: NeutralBaseline = createDefaultBaseline();
  private calibrationFramesRemaining = 20;
  private calibrationAccum: NeutralBaseline = {
    smile: 0, frown: 0, jawOpen: 0, browUp: 0, browInnerUp: 0,
    browDown: 0, eyeWide: 0, eyeSquint: 0, noseSneer: 0, blink: 0,
  };
  private calibrationCount = 0;
  private sustainedEyeNarrow = 0;

  private readonly poseWorldFilters: OneEuroFilter3D[] = Array.from(
    { length: 33 },
    () => new OneEuroFilter3D(0.55, 0.65, 1.0, DEAD_ZONE)
  );
  private readonly pose2DFilters: OneEuroFilter3D[] = Array.from(
    { length: 33 },
    () => new OneEuroFilter3D(0.5, 0.5, 1.0, DEAD_ZONE)
  );
  private readonly leftHandFilters: OneEuroFilter3D[] = Array.from(
    { length: 21 },
    () => new OneEuroFilter3D(0.75, 0.9, 1.0, DEAD_ZONE * 0.6)
  );
  private readonly rightHandFilters: OneEuroFilter3D[] = Array.from(
    { length: 21 },
    () => new OneEuroFilter3D(0.75, 0.9, 1.0, DEAD_ZONE * 0.6)
  );

  private readonly headPitchFilter = new OneEuroFilter(0.65, 0.75, 1.0, DEAD_ZONE);
  private readonly headYawFilter = new OneEuroFilter(0.65, 0.75, 1.0, DEAD_ZONE);
  private readonly headRollFilter = new OneEuroFilter(0.65, 0.75, 1.0, DEAD_ZONE);

  private readonly faceFilters: Record<keyof FaceExpressions, OneEuroFilter> = {
    blinkLeft: new OneEuroFilter(1.6, 2.2, 1.0, 0.015),
    blinkRight: new OneEuroFilter(1.6, 2.2, 1.0, 0.015),
    jawOpen: new OneEuroFilter(1.4, 2.0, 1.0, 0.015),
    smile: new OneEuroFilter(0.9, 1.1, 1.0, 0.015),
    frown: new OneEuroFilter(0.9, 1.1, 1.0, 0.015),
    mouthFunnel: new OneEuroFilter(1.3, 1.8, 1.0, 0.015),
    mouthPucker: new OneEuroFilter(1.2, 1.6, 1.0, 0.015),
    mouthWide: new OneEuroFilter(1.0, 1.4, 1.0, 0.015),
    browUp: new OneEuroFilter(0.85, 1.0, 1.0, 0.015),
    browInnerUp: new OneEuroFilter(0.85, 1.0, 1.0, 0.015),
    browDown: new OneEuroFilter(0.85, 1.0, 1.0, 0.015),
    eyeWide: new OneEuroFilter(1.1, 1.4, 1.0, 0.015),
    eyeSquint: new OneEuroFilter(1.1, 1.4, 1.0, 0.015),
    noseSneer: new OneEuroFilter(1.0, 1.2, 1.0, 0.015),
    eyeLookX: new OneEuroFilter(1.2, 1.5, 1.0, 0.015),
    eyeLookY: new OneEuroFilter(1.2, 1.5, 1.0, 0.015),
    cheekPuff: new OneEuroFilter(0.9, 1.0, 1.0, 0.015),
  };

  private readonly headSmooth = {
    pitch: new VelocityDampedScalar(),
    yaw: new VelocityDampedScalar(),
    roll: new VelocityDampedScalar(),
  };
  private readonly spineSmooth = {
    pitch: new VelocityDampedScalar(),
    yaw: new VelocityDampedScalar(),
    roll: new VelocityDampedScalar(),
  };

  private readonly leftUpperSmooth = new SmoothDirection3D(0.95);
  private readonly leftLowerSmooth = new SmoothDirection3D(1.05);
  private readonly rightUpperSmooth = new SmoothDirection3D(0.95);
  private readonly rightLowerSmooth = new SmoothDirection3D(1.05);
  private readonly leftWristDirSmooth = new SmoothDirection3D(1.1);
  private readonly rightWristDirSmooth = new SmoothDirection3D(1.1);

  private readonly tmpMat4 = new THREE.Matrix4();
  private readonly tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly tmpQuat = new THREE.Quaternion();

  public calibrateNeutral(): void {
    this.calibrationFramesRemaining = 18;
    this.calibrationCount = 0;
    this.calibrationAccum = {
      smile: 0, frown: 0, jawOpen: 0, browUp: 0, browInnerUp: 0,
      browDown: 0, eyeWide: 0, eyeSquint: 0, noseSneer: 0, blink: 0,
    };
    this.sustainedEyeNarrow = 0;
  }

  public reset(): void {
    this.smoothed = createNeutralMocapFrame();
    this.lastSolveTime = performance.now();
    this.calibrateNeutral();

    for (const f of this.poseWorldFilters) f.reset();
    for (const f of this.pose2DFilters) f.reset();
    for (const f of this.leftHandFilters) f.reset();
    for (const f of this.rightHandFilters) f.reset();

    this.headPitchFilter.reset();
    this.headYawFilter.reset();
    this.headRollFilter.reset();
    for (const k of Object.keys(this.faceFilters) as (keyof FaceExpressions)[]) {
      this.faceFilters[k].reset();
    }

    this.headSmooth.pitch.clear();
    this.headSmooth.yaw.clear();
    this.headSmooth.roll.clear();
    this.spineSmooth.pitch.clear();
    this.spineSmooth.yaw.clear();
    this.spineSmooth.roll.clear();

    this.leftUpperSmooth.reset(this.smoothed.leftArm.upperDir);
    this.leftLowerSmooth.reset(this.smoothed.leftArm.lowerDir);
    this.rightUpperSmooth.reset(this.smoothed.rightArm.upperDir);
    this.rightLowerSmooth.reset(this.smoothed.rightArm.lowerDir);
    this.leftWristDirSmooth.reset(this.smoothed.leftHand.wristDir);
    this.rightWristDirSmooth.reset(this.smoothed.rightHand.wristDir);
  }

  /**
   * Generates lively idle demo animation (breathing, natural 3-5s blink,
   * gentle head gaze) supporting any manually selected emotion preset.
   */
  public generateDemoFrame(
    nowMs: number,
    dt: number,
    smoothing = 0.7,
    emotionOverride: EmotionOverride = 'auto'
  ): MocapFrame {
    const t = nowMs * 0.001;

    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkProgress += dt * 9.5;
      if (this.blinkProgress >= Math.PI) {
        this.blinkProgress = 0;
        this.blinkTimer = 3.0 + Math.random() * 2.0;
      }
    }
    const blink = this.blinkProgress > 0 ? Math.sin(this.blinkProgress) : 0;
    const breath = Math.sin(t * 1.75);

    const activeEmotion: EmotionId =
      emotionOverride === 'auto' ? 'neutral' : emotionOverride;

    const target = createNeutralMocapFrame();
    target.timestamp = nowMs;
    target.source = 'demo';
    target.smoothing = smoothing;
    target.emotion = activeEmotion;
    target.emotionWeights = {
      neutral: activeEmotion === 'neutral' ? 1 : 0,
      happy: activeEmotion === 'happy' ? 1 : 0,
      sad: activeEmotion === 'sad' ? 1 : 0,
      angry: activeEmotion === 'angry' ? 1 : 0,
      scary: activeEmotion === 'scary' ? 1 : 0,
    };

    // Subtle emotion-flavored head posture in Demo mode
    const emotionPitch =
      activeEmotion === 'sad' ? 0.10 : activeEmotion === 'angry' ? 0.05 : activeEmotion === 'scary' ? -0.05 : 0;
    const emotionRoll =
      activeEmotion === 'happy' ? Math.sin(t * 1.2) * 0.07 : activeEmotion === 'sad' ? -0.07 : 0;

    target.head = {
      pitch: Math.sin(t * 0.72) * 0.045 + emotionPitch,
      yaw: Math.sin(t * 0.45) * 0.14,
      roll: Math.sin(t * 0.55) * 0.045 + emotionRoll,
    };

    target.spine = {
      pitch: breath * 0.016,
      yaw: Math.sin(t * 0.45) * 0.035,
      roll: Math.sin(t * 0.5) * 0.015,
    };

    target.hipsOffset = {
      x: Math.sin(t * 0.5) * 0.006,
      y: breath * 0.007,
      z: 0,
    };

    target.face = {
      blinkLeft: activeEmotion === 'scary' ? blink * 0.25 : blink,
      blinkRight: activeEmotion === 'scary' ? blink * 0.25 : blink,
      jawOpen:
        activeEmotion === 'happy'
          ? 0.42 + Math.sin(t * 2.2) * 0.06
          : activeEmotion === 'angry'
            ? 0.48 + Math.sin(t * 3.0) * 0.08
            : activeEmotion === 'scary'
              ? 0.34 + Math.sin(t * 14.0) * 0.04
              : 0.01,
      smile: activeEmotion === 'happy' ? 0.92 : activeEmotion === 'neutral' ? 0.14 : 0,
      frown: activeEmotion === 'sad' ? 0.85 : activeEmotion === 'angry' ? 0.45 : 0,
      mouthFunnel: activeEmotion === 'scary' ? 0.4 : 0,
      mouthPucker: 0,
      mouthWide: activeEmotion === 'happy' ? 0.5 : activeEmotion === 'scary' ? 0.4 : 0,
      browUp: activeEmotion === 'scary' ? 0.85 : activeEmotion === 'happy' ? 0.2 : 0,
      browInnerUp: activeEmotion === 'sad' ? 0.9 : activeEmotion === 'scary' ? 0.8 : 0,
      browDown: activeEmotion === 'angry' ? 0.95 : 0,
      eyeWide: activeEmotion === 'scary' ? 0.95 : 0,
      eyeSquint: activeEmotion === 'angry' ? 0.55 : activeEmotion === 'happy' ? 0.45 : 0,
      noseSneer: activeEmotion === 'angry' ? 0.65 : 0,
      eyeLookX: Math.sin(t * 0.45) * 0.26,
      eyeLookY: Math.sin(t * 0.72) * 0.08,
      cheekPuff: 0,
    };

    return this.smoothToward(target, dt, smoothing, true);
  }

  public solveFromMediaPipe(
    faceResult: FaceLandmarkerResult | null,
    poseResult: PoseLandmarkerResult | null,
    handResult: HandLandmarkerResult | null,
    config: TrackingConfig
  ): MocapFrame {
    const now = performance.now();
    const dt = clamp((now - this.lastSolveTime) / 1000, 1 / 144, 0.1);
    this.lastSolveTime = now;

    const s = clamp(config.smoothing, 0, 1);

    const poseMinCutoff = lerp(2.2, 0.28, s);
    const poseBeta = lerp(1.4, 0.48, s);
    const faceMinCutoff = lerp(2.8, 0.42, s);
    const faceBeta = lerp(1.8, 0.75, s);
    const activeDeadZone = DEAD_ZONE * lerp(0.25, 1.15, s);

    const target: MocapFrame = structuredClone(this.smoothed);
    target.timestamp = now;
    target.source = 'webcam';
    target.smoothing = s;
    target.hasFace = false;
    target.hasPose = false;
    target.hasLeftHand = false;
    target.hasRightHand = false;

    const mirror = config.mirror;

    // 1. FACE: Head rotation + 52 ARKit blendshapes + 5-Emotion Classifier
    if (config.enableFace && faceResult && faceResult.faceLandmarks.length > 0) {
      target.hasFace = true;
      this.extractFace(faceResult, mirror, dt, faceMinCutoff, faceBeta, activeDeadZone, target);

      const avgBlink = (target.face.blinkLeft + target.face.blinkRight) * 0.5;
      // Slow tracker (~0.25s time constant) distinguishes deliberate eye-squinting from quick 0.12s blinks!
      const narrowAlpha = 1 - Math.exp(-4.2 * dt);
      this.sustainedEyeNarrow = lerp(this.sustainedEyeNarrow, Math.min(avgBlink, 0.85), narrowAlpha);

      // Auto-calibrate relaxed Neutral baseline on first frames or when user clicks "Kalibrasi Netral"
      if (this.calibrationFramesRemaining > 0) {
        this.calibrationAccum.smile += target.face.smile;
        this.calibrationAccum.frown += target.face.frown;
        this.calibrationAccum.jawOpen += target.face.jawOpen;
        this.calibrationAccum.browUp += target.face.browUp;
        this.calibrationAccum.browInnerUp += target.face.browInnerUp;
        this.calibrationAccum.browDown += target.face.browDown;
        this.calibrationAccum.eyeWide += target.face.eyeWide;
        this.calibrationAccum.eyeSquint += target.face.eyeSquint;
        this.calibrationAccum.noseSneer += target.face.noseSneer;
        this.calibrationAccum.blink += Math.min(avgBlink, 0.45);
        this.calibrationCount++;
        this.calibrationFramesRemaining--;

        const inv = 1 / Math.max(1, this.calibrationCount);
        this.neutralBaseline = {
          smile: clamp(this.calibrationAccum.smile * inv, 0, 0.35),
          frown: clamp(this.calibrationAccum.frown * inv, 0, 0.45),
          jawOpen: clamp(this.calibrationAccum.jawOpen * inv, 0, 0.25),
          browUp: clamp(this.calibrationAccum.browUp * inv, 0, 0.35),
          browInnerUp: clamp(this.calibrationAccum.browInnerUp * inv, 0, 0.35),
          browDown: clamp(this.calibrationAccum.browDown * inv, 0, 0.35),
          eyeWide: clamp(this.calibrationAccum.eyeWide * inv, 0, 0.35),
          eyeSquint: clamp(this.calibrationAccum.eyeSquint * inv, 0, 0.45),
          noseSneer: clamp(this.calibrationAccum.noseSneer * inv, 0, 0.3),
          blink: clamp(this.calibrationAccum.blink * inv, 0, 0.35),
        };
      }
    }

    // Emotion weights: Auto from live Face Blendshapes OR manual override
    if (config.emotionOverride !== 'auto') {
      const ov = config.emotionOverride;
      target.emotionWeights = {
        neutral: ov === 'neutral' ? 1 : 0,
        happy: ov === 'happy' ? 1 : 0,
        sad: ov === 'sad' ? 1 : 0,
        angry: ov === 'angry' ? 1 : 0,
        scary: ov === 'scary' ? 1 : 0,
      };
      target.emotion = ov;
    } else if (target.hasFace) {
      target.emotionWeights = classifyEmotionsFromFace(
        target.face,
        this.neutralBaseline,
        this.sustainedEyeNarrow
      );
      target.emotion = getDominantEmotion(target.emotionWeights, this.smoothed.emotion);
    }

    // 2. POSE (Optional when enabled; otherwise gentle subtle torso follow from head!)
    let filteredPose2D: Vec3[] | null = null;
    if (config.enablePose && poseResult && poseResult.worldLandmarks.length > 0) {
      target.hasPose = true;
      const rawWorld = poseResult.worldLandmarks[0];
      const raw2D = poseResult.landmarks[0] ?? null;

      const filteredWorld: (Vec3 & { visibility?: number })[] = rawWorld.map((lm, i) => {
        const f = this.poseWorldFilters[i]?.filter(
          lm.x,
          lm.y,
          lm.z,
          dt,
          poseMinCutoff,
          poseBeta,
          activeDeadZone
        ) ?? { x: lm.x, y: lm.y, z: lm.z };
        return { ...f, visibility: lm.visibility };
      });

      if (raw2D) {
        filteredPose2D = raw2D.map((lm, i) =>
          this.pose2DFilters[i]?.filter(
            lm.x,
            lm.y,
            lm.z,
            dt,
            poseMinCutoff * 0.9,
            poseBeta * 0.8,
            activeDeadZone
          ) ?? { x: lm.x, y: lm.y, z: lm.z }
        );
      }

      this.extractUpperBody(filteredWorld, filteredPose2D, mirror, target);
    } else {
      // Natural face-driven upper-body follow (classic Live2D VTuber feel!)
      const neutral = createNeutralMocapFrame();
      target.spine = {
        pitch: target.head.pitch * 0.22,
        yaw: target.head.yaw * 0.25,
        roll: target.head.roll * 0.22,
      };
      target.hipsOffset = {
        x: clamp(target.head.yaw * 0.035, -0.05, 0.05),
        y: clamp(-target.head.pitch * 0.02, -0.03, 0.03),
        z: 0,
      };
      target.leftArm = neutral.leftArm;
      target.rightArm = neutral.rightArm;
    }

    // 3. HANDS (Optional when enabled)
    if (config.enableHands && handResult && handResult.worldLandmarks.length > 0) {
      this.extractHands(
        handResult,
        poseResult?.landmarks?.[0] ?? null,
        mirror,
        dt,
        poseMinCutoff * 1.35,
        poseBeta * 1.25,
        activeDeadZone * 0.55,
        target
      );
    } else {
      target.leftHand.detected = false;
      target.rightHand.detected = false;
      if (!config.enableHands) {
        const neutral = createNeutralMocapFrame();
        target.leftHand = neutral.leftHand;
        target.rightHand = neutral.rightHand;
      }
    }

    return this.smoothToward(target, dt, s, false);
  }

  private extractFace(
    result: FaceLandmarkerResult,
    mirror: boolean,
    dt: number,
    minCutoff: number,
    beta: number,
    deadZone: number,
    out: MocapFrame
  ): void {
    const mat = result.facialTransformationMatrixes?.[0];
    if (mat && mat.data && mat.data.length === 16) {
      const d = mat.data;
      const isRowMajor = Math.abs(d[11]) > Math.abs(d[14]);
      if (isRowMajor) {
        this.tmpMat4.set(
          d[0], d[1], d[2], d[3],
          d[4], d[5], d[6], d[7],
          d[8], d[9], d[10], d[11],
          d[12], d[13], d[14], d[15]
        );
      } else {
        this.tmpMat4.fromArray(d);
      }

      this.tmpQuat.setFromRotationMatrix(this.tmpMat4);
      this.tmpEuler.setFromQuaternion(this.tmpQuat, 'YXZ');

      const rawPitch = clamp(this.tmpEuler.x, -0.68, 0.68);
      const rawYaw = clamp(mirror ? -this.tmpEuler.y : this.tmpEuler.y, -0.95, 0.95);
      const rawRoll = clamp(mirror ? -this.tmpEuler.z : this.tmpEuler.z, -0.55, 0.55);

      out.head = {
        pitch: this.headPitchFilter.filter(rawPitch, dt, minCutoff, beta, deadZone),
        yaw: this.headYawFilter.filter(rawYaw, dt, minCutoff, beta, deadZone),
        roll: this.headRollFilter.filter(rawRoll, dt, minCutoff, beta, deadZone),
      };
    }

    const categories = result.faceBlendshapes?.[0]?.categories;
    if (categories && categories.length > 0) {
      const bs = new Map<string, number>();
      for (const c of categories) {
        bs.set(c.categoryName, c.score);
      }

      const get = (name: string) => bs.get(name) ?? 0;

      const rawBlinkL = get('eyeBlinkLeft');
      const rawBlinkR = get('eyeBlinkRight');
      const blinkLeft = mirror ? rawBlinkR : rawBlinkL;
      const blinkRight = mirror ? rawBlinkL : rawBlinkR;

      const smile = (get('mouthSmileLeft') + get('mouthSmileRight')) * 0.5;
      const frown = (get('mouthFrownLeft') + get('mouthFrownRight')) * 0.5;
      const browInnerUp = get('browInnerUp');
      const browOuterUp = (get('browOuterUpLeft') + get('browOuterUpRight')) * 0.5;
      const browUp = clamp(browInnerUp * 0.55 + browOuterUp * 0.45, 0, 1);
      const browDown = (get('browDownLeft') + get('browDownRight')) * 0.5;
      const eyeWide = (get('eyeWideLeft') + get('eyeWideRight')) * 0.5;
      const eyeSquint = (get('eyeSquintLeft') + get('eyeSquintRight')) * 0.5;
      const noseSneer = (get('noseSneerLeft') + get('noseSneerRight')) * 0.5;

      const lookLeft = (get('eyeLookOutLeft') + get('eyeLookInRight')) * 0.5;
      const lookRight = (get('eyeLookInLeft') + get('eyeLookOutRight')) * 0.5;
      const lookUp = (get('eyeLookUpLeft') + get('eyeLookUpRight')) * 0.5;
      const lookDown = (get('eyeLookDownLeft') + get('eyeLookDownRight')) * 0.5;

      const rawEyeX = clamp((lookLeft - lookRight) * 1.45, -1, 1);
      const eyeLookY = clamp((lookUp - lookDown) * 1.45, -1, 1);
      const shapeBlink = (v: number) => clamp((v - 0.12) / 0.52, 0, 1);

      const rawFace: FaceExpressions = {
        blinkLeft: shapeBlink(blinkLeft),
        blinkRight: shapeBlink(blinkRight),
        jawOpen: clamp(get('jawOpen') * 1.35, 0, 1),
        smile: clamp(smile * 1.3, 0, 1),
        frown: clamp(frown * 1.45, 0, 1),
        mouthFunnel: clamp(get('mouthFunnel') * 1.3, 0, 1),
        mouthPucker: clamp(get('mouthPucker') * 1.2, 0, 1),
        mouthWide: clamp((get('mouthStretchLeft') + get('mouthStretchRight')) * 0.85, 0, 1),
        browUp: clamp(browUp * 1.2, 0, 1),
        browInnerUp: clamp(browInnerUp * 1.25, 0, 1),
        browDown: clamp(browDown * 1.65, 0, 1),
        eyeWide: clamp(eyeWide * 1.35, 0, 1),
        eyeSquint: clamp(eyeSquint * 1.55, 0, 1),
        noseSneer: clamp(noseSneer * 1.35, 0, 1),
        eyeLookX: mirror ? -rawEyeX : rawEyeX,
        eyeLookY,
        cheekPuff: clamp(get('cheekPuff') * 1.2, 0, 1),
      };

      const filteredFace = { ...out.face };
      for (const k of Object.keys(rawFace) as (keyof FaceExpressions)[]) {
        const isFastFeature = k === 'blinkLeft' || k === 'blinkRight' || k === 'jawOpen';
        filteredFace[k] = this.faceFilters[k].filter(
          rawFace[k],
          dt,
          isFastFeature ? minCutoff * 2.2 : minCutoff * 1.3,
          isFastFeature ? beta * 2.0 : beta * 1.2,
          deadZone
        );
      }
      out.face = filteredFace;
    }
  }

  private extractUpperBody(
    world: (Vec3 & { visibility?: number })[],
    norm2D: Vec3[] | null,
    mirror: boolean,
    out: MocapFrame
  ): void {
    const lShoulder = world[11];
    const rShoulder = world[12];
    const lElbow = world[13];
    const rElbow = world[14];
    const lWrist = world[15];
    const rWrist = world[16];
    const lHip = world[23];
    const rHip = world[24];

    if (!lShoulder || !rShoulder) return;

    const sL = mpWorldToAvatar(lShoulder, mirror);
    const sR = mpWorldToAvatar(rShoulder, mirror);

    const avatarLeftShoulder = mirror ? sR : sL;
    const avatarRightShoulder = mirror ? sL : sR;

    const shoulderAxis = normalizeVec3({
      x: avatarLeftShoulder.x - avatarRightShoulder.x,
      y: avatarLeftShoulder.y - avatarRightShoulder.y,
      z: avatarLeftShoulder.z - avatarRightShoulder.z,
    });

    const spineRoll = clamp(Math.atan2(shoulderAxis.y, Math.abs(shoulderAxis.x)), -0.4, 0.4);
    const spineYaw = clamp(Math.atan2(-shoulderAxis.z, Math.abs(shoulderAxis.x)) * 0.72, -0.5, 0.5);

    let spinePitch = 0;
    if (lHip && rHip) {
      const hL = mpWorldToAvatar(lHip, mirror);
      const hR = mpWorldToAvatar(rHip, mirror);
      const hipMid = {
        x: (hL.x + hR.x) * 0.5,
        y: (hL.y + hR.y) * 0.5,
        z: (hL.z + hR.z) * 0.5,
      };
      const shoulderMid = {
        x: (avatarLeftShoulder.x + avatarRightShoulder.x) * 0.5,
        y: (avatarLeftShoulder.y + avatarRightShoulder.y) * 0.5,
        z: (avatarLeftShoulder.z + avatarRightShoulder.z) * 0.5,
      };
      const torsoVec = normalizeVec3({
        x: shoulderMid.x - hipMid.x,
        y: shoulderMid.y - hipMid.y,
        z: shoulderMid.z - hipMid.z,
      });
      spinePitch = clamp(Math.atan2(torsoVec.z, Math.max(0.2, torsoVec.y)) * 0.6, -0.32, 0.4);
    }

    out.spine = { pitch: spinePitch, yaw: spineYaw, roll: spineRoll };

    if (norm2D && norm2D[11] && norm2D[12]) {
      const midX = (norm2D[11].x + norm2D[12].x) * 0.5;
      const midY = (norm2D[11].y + norm2D[12].y) * 0.5;
      const dx = (midX - 0.5) * (mirror ? -0.28 : 0.28);
      const dy = (0.55 - midY) * 0.14;
      out.hipsOffset = {
        x: clamp(dx, -0.16, 0.16),
        y: clamp(dy, -0.1, 0.1),
        z: 0,
      };
    }

    const solveArm = (
      shoulder: Vec3 & { visibility?: number },
      elbow: Vec3 & { visibility?: number },
      wrist: Vec3 & { visibility?: number },
      fallback: ArmPose
    ): ArmPose => {
      const visS = shoulder.visibility ?? 1;
      const visE = elbow.visibility ?? 1;
      const visW = wrist.visibility ?? 1;
      if (visS < 0.35 || visE < 0.35) {
        return { ...fallback, detected: false };
      }
      const upperDir = normalizeVec3(mpWorldToAvatar(subLandmark(elbow, shoulder), mirror));
      const lowerDir =
        visW >= 0.25
          ? normalizeVec3(mpWorldToAvatar(subLandmark(wrist, elbow), mirror))
          : upperDir;

      return { detected: true, upperDir, lowerDir };
    };

    if (mirror) {
      out.leftArm = solveArm(rShoulder, rElbow, rWrist, out.leftArm);
      out.rightArm = solveArm(lShoulder, lElbow, lWrist, out.rightArm);
    } else {
      out.leftArm = solveArm(lShoulder, lElbow, lWrist, out.leftArm);
      out.rightArm = solveArm(rShoulder, rElbow, rWrist, out.rightArm);
    }
  }

  private extractHands(
    result: HandLandmarkerResult,
    pose2D: NormalizedLandmark[] | null,
    mirror: boolean,
    dt: number,
    minCutoff: number,
    beta: number,
    deadZone: number,
    out: MocapFrame
  ): void {
    const numHands = result.worldLandmarks.length;

    for (let i = 0; i < numHands; i++) {
      const rawWorld = result.worldLandmarks[i];
      const norm = result.landmarks[i];
      if (!rawWorld || rawWorld.length < 21) continue;

      let isUserLeft = false;
      if (pose2D && pose2D[15] && pose2D[16] && norm && norm[0]) {
        const w = norm[0];
        const dLeft = Math.hypot(w.x - pose2D[15].x, w.y - pose2D[15].y);
        const dRight = Math.hypot(w.x - pose2D[16].x, w.y - pose2D[16].y);
        isUserLeft = dLeft < dRight;
      } else {
        const label = result.handedness?.[i]?.[0]?.categoryName ?? 'Left';
        isUserLeft = label === 'Right';
      }

      const targetIsAvatarLeft = mirror ? !isUserLeft : isUserLeft;
      const bank = targetIsAvatarLeft ? this.leftHandFilters : this.rightHandFilters;
      const filteredWorld: Vec3[] = rawWorld.map((lm, idx) =>
        bank[idx].filter(lm.x, lm.y, lm.z, dt, minCutoff, beta, deadZone)
      );

      const solvedHand = this.solveSingleHand(filteredWorld, mirror, targetIsAvatarLeft);
      if (targetIsAvatarLeft) {
        out.leftHand = solvedHand;
        out.hasLeftHand = true;
      } else {
        out.rightHand = solvedHand;
        out.hasRightHand = true;
      }
    }
  }

  private solveSingleHand(
    w: Vec3[],
    mirror: boolean,
    isAvatarLeft: boolean
  ): HandPose {
    const wristToMiddle = normalizeVec3(mpWorldToAvatar(subLandmark(w[9], w[0]), mirror));
    const wristToIndex = normalizeVec3(mpWorldToAvatar(subLandmark(w[5], w[0]), mirror));
    const wristToPinky = normalizeVec3(mpWorldToAvatar(subLandmark(w[17], w[0]), mirror));

    const rawNormal = crossVec3(wristToIndex, wristToPinky);
    const palmNormal = normalizeVec3(
      isAvatarLeft
        ? { x: -rawNormal.x, y: -rawNormal.y, z: -rawNormal.z }
        : rawNormal
    );

    const solveFinger = (mcp: number, pip: number, dip: number, tip: number): FingerCurl => ({
      proximal: clamp(segmentBendAngle(w[0], w[mcp], w[pip]) * 1.15, 0, 1.45),
      intermediate: clamp(segmentBendAngle(w[mcp], w[pip], w[dip]) * 1.15, 0, 1.55),
      distal: clamp(segmentBendAngle(w[pip], w[dip], w[tip]) * 1.05, 0, 1.25),
      spread: 0,
    });

    return {
      detected: true,
      wristDir: wristToMiddle,
      palmNormal,
      fingers: {
        thumb: {
          proximal: clamp(segmentBendAngle(w[0], w[1], w[2]) * 0.85, 0, 1.0),
          intermediate: clamp(segmentBendAngle(w[1], w[2], w[3]) * 1.1, 0, 1.2),
          distal: clamp(segmentBendAngle(w[2], w[3], w[4]) * 1.1, 0, 1.1),
          spread: 0,
        },
        index: solveFinger(5, 6, 7, 8),
        middle: solveFinger(9, 10, 11, 12),
        ring: solveFinger(13, 14, 15, 16),
        pinky: solveFinger(17, 18, 19, 20),
      },
    };
  }

  private smoothToward(
    target: MocapFrame,
    dt: number,
    smoothing: number,
    isDemo: boolean
  ): MocapFrame {
    const s = this.smoothed;
    const sm = clamp(smoothing, 0, 1);
    const dz = isDemo ? 0 : DEAD_ZONE * lerp(0.3, 1.0, sm);

    s.timestamp = target.timestamp;
    s.source = target.source;
    s.smoothing = sm;
    s.hasFace = target.hasFace;
    s.hasPose = target.hasPose;
    s.hasLeftHand = target.hasLeftHand;
    s.hasRightHand = target.hasRightHand;

    // Smooth 5-emotion blend weights (zero abrupt emotion popping!)
    const emoAlpha = frameLerpAlpha(clamp(0.28 - sm * 0.14, 0.10, 0.30), dt);
    s.emotionWeights = {
      neutral: lerp(s.emotionWeights.neutral, target.emotionWeights.neutral, emoAlpha),
      happy: lerp(s.emotionWeights.happy, target.emotionWeights.happy, emoAlpha),
      sad: lerp(s.emotionWeights.sad, target.emotionWeights.sad, emoAlpha),
      angry: lerp(s.emotionWeights.angry, target.emotionWeights.angry, emoAlpha),
      scary: lerp(s.emotionWeights.scary, target.emotionWeights.scary, emoAlpha),
    };
    s.emotion = target.emotion;

    // 1. Head smoothed independently
    s.head = {
      pitch: this.headSmooth.pitch.update(target.head.pitch, dt, sm, dz, 1.15),
      yaw: this.headSmooth.yaw.update(target.head.yaw, dt, sm, dz, 1.15),
      roll: this.headSmooth.roll.update(target.head.roll, dt, sm, dz, 1.0),
    };

    // 2. Torso/Spine smoothed separately
    s.spine = {
      pitch: this.spineSmooth.pitch.update(target.spine.pitch, dt, sm, dz, 0.72),
      yaw: this.spineSmooth.yaw.update(target.spine.yaw, dt, sm, dz, 0.75),
      roll: this.spineSmooth.roll.update(target.spine.roll, dt, sm, dz, 0.72),
    };

    // 3. Position exponential Lerp (~0.18 at default smoothing = 0.7) with dead-zone
    const posBaseAt60 = clamp(0.32 - sm * 0.20, 0.08, 0.35);
    const posAlpha = frameLerpAlpha(posBaseAt60, dt);
    const gx = isDemo ? target.hipsOffset.x : applySmoothDeadZone(s.hipsOffset.x, target.hipsOffset.x, dz);
    const gy = isDemo ? target.hipsOffset.y : applySmoothDeadZone(s.hipsOffset.y, target.hipsOffset.y, dz);
    const gz = isDemo ? target.hipsOffset.z : applySmoothDeadZone(s.hipsOffset.z, target.hipsOffset.z, dz);
    s.hipsOffset = {
      x: lerp(s.hipsOffset.x, gx, posAlpha),
      y: lerp(s.hipsOffset.y, gy, posAlpha),
      z: lerp(s.hipsOffset.z, gz, posAlpha),
    };

    // 4. Arms
    s.leftArm = {
      detected: target.leftArm.detected,
      upperDir: this.leftUpperSmooth.update(target.leftArm.upperDir, dt, sm),
      lowerDir: this.leftLowerSmooth.update(target.leftArm.lowerDir, dt, sm),
    };
    s.rightArm = {
      detected: target.rightArm.detected,
      upperDir: this.rightUpperSmooth.update(target.rightArm.upperDir, dt, sm),
      lowerDir: this.rightLowerSmooth.update(target.rightArm.lowerDir, dt, sm),
    };

    // 5. Hands
    const fingerAlpha = frameLerpAlpha(clamp(0.42 - sm * 0.24, 0.12, 0.45), dt);
    const smoothFinger = (cur: FingerCurl, dst: FingerCurl): FingerCurl => ({
      proximal: lerp(cur.proximal, applySmoothDeadZone(cur.proximal, dst.proximal, dz * 0.6), fingerAlpha),
      intermediate: lerp(cur.intermediate, applySmoothDeadZone(cur.intermediate, dst.intermediate, dz * 0.6), fingerAlpha),
      distal: lerp(cur.distal, applySmoothDeadZone(cur.distal, dst.distal, dz * 0.6), fingerAlpha),
      spread: lerp(cur.spread, dst.spread, fingerAlpha),
    });

    s.leftHand = {
      detected: target.leftHand.detected,
      wristDir: this.leftWristDirSmooth.update(target.leftHand.wristDir, dt, sm),
      palmNormal: target.leftHand.palmNormal,
      fingers: {
        thumb: smoothFinger(s.leftHand.fingers.thumb, target.leftHand.fingers.thumb),
        index: smoothFinger(s.leftHand.fingers.index, target.leftHand.fingers.index),
        middle: smoothFinger(s.leftHand.fingers.middle, target.leftHand.fingers.middle),
        ring: smoothFinger(s.leftHand.fingers.ring, target.leftHand.fingers.ring),
        pinky: smoothFinger(s.leftHand.fingers.pinky, target.leftHand.fingers.pinky),
      },
    };
    s.rightHand = {
      detected: target.rightHand.detected,
      wristDir: this.rightWristDirSmooth.update(target.rightHand.wristDir, dt, sm),
      palmNormal: target.rightHand.palmNormal,
      fingers: {
        thumb: smoothFinger(s.rightHand.fingers.thumb, target.rightHand.fingers.thumb),
        index: smoothFinger(s.rightHand.fingers.index, target.rightHand.fingers.index),
        middle: smoothFinger(s.rightHand.fingers.middle, target.rightHand.fingers.middle),
        ring: smoothFinger(s.rightHand.fingers.ring, target.rightHand.fingers.ring),
        pinky: smoothFinger(s.rightHand.fingers.pinky, target.rightHand.fingers.pinky),
      },
    };

    // 6. Face expressions
    const fastFaceAlpha = frameLerpAlpha(clamp(0.55 - sm * 0.25, 0.22, 0.58), dt);
    const softFaceAlpha = frameLerpAlpha(clamp(0.36 - sm * 0.20, 0.12, 0.38), dt);
    s.face = {
      blinkLeft: lerp(s.face.blinkLeft, target.face.blinkLeft, fastFaceAlpha),
      blinkRight: lerp(s.face.blinkRight, target.face.blinkRight, fastFaceAlpha),
      jawOpen: lerp(s.face.jawOpen, target.face.jawOpen, fastFaceAlpha),
      smile: lerp(s.face.smile, target.face.smile, softFaceAlpha),
      frown: lerp(s.face.frown, target.face.frown, softFaceAlpha),
      mouthFunnel: lerp(s.face.mouthFunnel, target.face.mouthFunnel, fastFaceAlpha),
      mouthPucker: lerp(s.face.mouthPucker, target.face.mouthPucker, fastFaceAlpha),
      mouthWide: lerp(s.face.mouthWide, target.face.mouthWide, softFaceAlpha),
      browUp: lerp(s.face.browUp, target.face.browUp, softFaceAlpha),
      browInnerUp: lerp(s.face.browInnerUp, target.face.browInnerUp, softFaceAlpha),
      browDown: lerp(s.face.browDown, target.face.browDown, softFaceAlpha),
      eyeWide: lerp(s.face.eyeWide, target.face.eyeWide, fastFaceAlpha),
      eyeSquint: lerp(s.face.eyeSquint, target.face.eyeSquint, softFaceAlpha),
      noseSneer: lerp(s.face.noseSneer, target.face.noseSneer, softFaceAlpha),
      eyeLookX: lerp(s.face.eyeLookX, target.face.eyeLookX, fastFaceAlpha),
      eyeLookY: lerp(s.face.eyeLookY, target.face.eyeLookY, fastFaceAlpha),
      cheekPuff: lerp(s.face.cheekPuff, target.face.cheekPuff, softFaceAlpha),
    };

    return s;
  }
}
