export type EmotionId = 'neutral' | 'happy' | 'sad' | 'angry' | 'scary';
export type EmotionOverride = 'auto' | EmotionId;

export interface EmotionWeights {
  neutral: number;
  happy: number;
  sad: number;
  angry: number;
  scary: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface EulerAngles {
  pitch: number; // X-axis rotation (nod up/down)
  yaw: number;   // Y-axis rotation (turn left/right)
  roll: number;  // Z-axis rotation (tilt side-to-side)
}

export interface FingerCurl {
  proximal: number;
  intermediate: number;
  distal: number;
  spread: number;
}

export interface HandPose {
  detected: boolean;
  wristDir: Vec3;
  palmNormal: Vec3;
  fingers: {
    thumb: FingerCurl;
    index: FingerCurl;
    middle: FingerCurl;
    ring: FingerCurl;
    pinky: FingerCurl;
  };
}

export interface FaceExpressions {
  blinkLeft: number;   // 0..1
  blinkRight: number;  // 0..1
  jawOpen: number;     // 0..1
  smile: number;       // 0..1
  frown: number;       // 0..1
  mouthFunnel: number; // 0..1 (O/U shape)
  mouthPucker: number; // 0..1
  mouthWide: number;   // 0..1 (I/E/stretch shape)
  browUp: number;      // 0..1
  browInnerUp: number; // 0..1
  browDown: number;    // 0..1
  eyeWide: number;     // 0..1
  eyeSquint: number;   // 0..1
  noseSneer: number;   // 0..1
  eyeLookX: number;    // -1 (right) .. +1 (left)
  eyeLookY: number;    // -1 (down) .. +1 (up)
  cheekPuff: number;   // 0..1
}

export interface ArmPose {
  detected: boolean;
  upperDir: Vec3;
  lowerDir: Vec3;
}

export interface MocapFrame {
  timestamp: number;
  source: 'webcam' | 'demo';
  smoothing: number; // 0..1 (default 0.7)
  hasFace: boolean;
  hasPose: boolean;
  hasLeftHand: boolean;
  hasRightHand: boolean;
  emotion: EmotionId;
  emotionWeights: EmotionWeights;
  head: EulerAngles;
  spine: EulerAngles;
  hipsOffset: Vec3;
  leftArm: ArmPose;
  rightArm: ArmPose;
  leftHand: HandPose;
  rightHand: HandPose;
  face: FaceExpressions;
}

export interface TrackingConfig {
  enableFace: boolean;
  enablePose: boolean;
  enableHands: boolean;
  mirror: boolean;
  smoothing: number; // 0.0 (direct) .. 1.0 (ultra smooth), default 0.7
  showSkeleton: boolean;
  emotionOverride: EmotionOverride;
}

export function createNeutralFinger(): FingerCurl {
  return { proximal: 0.12, intermediate: 0.12, distal: 0.08, spread: 0 };
}

export function createNeutralHand(side: 'left' | 'right'): HandPose {
  return {
    detected: false,
    wristDir: { x: side === 'left' ? 0.15 : -0.15, y: -0.98, z: 0.05 },
    palmNormal: { x: side === 'left' ? -1 : 1, y: 0, z: 0 },
    fingers: {
      thumb: createNeutralFinger(),
      index: createNeutralFinger(),
      middle: createNeutralFinger(),
      ring: createNeutralFinger(),
      pinky: createNeutralFinger(),
    },
  };
}

export function createNeutralMocapFrame(): MocapFrame {
  return {
    timestamp: performance.now(),
    source: 'demo',
    smoothing: 0.7,
    hasFace: false,
    hasPose: false,
    hasLeftHand: false,
    hasRightHand: false,
    emotion: 'neutral',
    emotionWeights: {
      neutral: 1,
      happy: 0,
      sad: 0,
      angry: 0,
      scary: 0,
    },
    head: { pitch: 0, yaw: 0, roll: 0 },
    spine: { pitch: 0, yaw: 0, roll: 0 },
    hipsOffset: { x: 0, y: 0, z: 0 },
    leftArm: {
      detected: false,
      upperDir: { x: 0.28, y: -0.95, z: 0.06 },
      lowerDir: { x: 0.16, y: -0.96, z: 0.22 },
    },
    rightArm: {
      detected: false,
      upperDir: { x: -0.28, y: -0.95, z: 0.06 },
      lowerDir: { x: -0.16, y: -0.96, z: 0.22 },
    },
    leftHand: createNeutralHand('left'),
    rightHand: createNeutralHand('right'),
    face: {
      blinkLeft: 0,
      blinkRight: 0,
      jawOpen: 0,
      smile: 0.12,
      frown: 0,
      mouthFunnel: 0,
      mouthPucker: 0,
      mouthWide: 0,
      browUp: 0,
      browInnerUp: 0,
      browDown: 0,
      eyeWide: 0,
      eyeSquint: 0,
      noseSneer: 0,
      eyeLookX: 0,
      eyeLookY: 0,
      cheekPuff: 0,
    },
  };
}
