import {
  FaceLandmarker,
  FaceLandmarkerResult,
  FilesetResolver,
  HandLandmarker,
  HandLandmarkerResult,
  PoseLandmarker,
  PoseLandmarkerResult,
} from '@mediapipe/tasks-vision';
import { EmotionOverride, MocapFrame, TrackingConfig } from '../types/mocap';
import { MocapSolver } from './MocapSolver';

const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const POSE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

const FACE_KEY_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109,
  33, 133, 159, 145, 362, 263, 386, 374,
  70, 63, 105, 66, 107, 336, 296, 334, 293, 300,
  61, 291, 13, 14, 1, 4,
];

export type TrackerProgressCallback = (message: string) => void;

export class MediaPipeTracker {
  private faceLandmarker: FaceLandmarker | null = null;
  private poseLandmarker: PoseLandmarker | null = null;
  private handLandmarker: HandLandmarker | null = null;

  private isInitialized = false;
  private isInitializing = false;
  private stream: MediaStream | null = null;
  private lastVideoTime = -1;
  private lastDetectTimestamp = 0;

  private lastFaceResult: FaceLandmarkerResult | null = null;
  private lastPoseResult: PoseLandmarkerResult | null = null;
  private lastHandResult: HandLandmarkerResult | null = null;

  private readonly solver = new MocapSolver();

  public get ready(): boolean {
    return this.isInitialized;
  }

  public get active(): boolean {
    return this.stream !== null;
  }

  public async initialize(onProgress?: TrackerProgressCallback): Promise<void> {
    if (this.isInitialized || this.isInitializing) return;
    this.isInitializing = true;

    try {
      onProgress?.('Memuat MediaPipe Face Landmarker...');
      const vision = await FilesetResolver.forVisionTasks(WASM_ROOT);

      this.faceLandmarker = await this.createWithFallback((delegate) =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: FACE_MODEL_URL,
            delegate,
          },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        })
      );

      this.isInitialized = true;
      onProgress?.('MediaPipe Face & Ekspresi siap!');
    } finally {
      this.isInitializing = false;
    }
  }

  private async createWithFallback<T>(
    factory: (delegate: 'GPU' | 'CPU') => Promise<T>
  ): Promise<T> {
    try {
      return await factory('GPU');
    } catch {
      console.warn('MediaPipe GPU delegate unavailable, falling back to CPU.');
      return await factory('CPU');
    }
  }

  public async listCameras(): Promise<MediaDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((d) => d.kind === 'videoinput');
  }

  public async startCamera(
    videoEl: HTMLVideoElement,
    deviceId?: string
  ): Promise<void> {
    this.stopCamera(videoEl);

    const constraints: MediaStreamConstraints = {
      audio: false,
      video: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        width: { ideal: 640 },
        height: { ideal: 480 },
        frameRate: { ideal: 30, max: 60 },
        facingMode: deviceId ? undefined : 'user',
      },
    };

    this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    videoEl.srcObject = this.stream;
    videoEl.playsInline = true;
    videoEl.muted = true;
    await videoEl.play();
    this.lastVideoTime = -1;
    this.solver.reset();
  }

  public stopCamera(videoEl?: HTMLVideoElement): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
    }
    this.lastFaceResult = null;
    this.lastPoseResult = null;
    this.lastHandResult = null;
    this.lastVideoTime = -1;
  }

  public calibrateNeutral(): void {
    this.solver.calibrateNeutral();
  }

  public getDemoFrame(
    nowMs: number,
    dt: number,
    smoothing = 0.7,
    emotionOverride: EmotionOverride = 'auto'
  ): MocapFrame {
    return this.solver.generateDemoFrame(nowMs, dt, smoothing, emotionOverride);
  }

  public processVideoFrame(
    videoEl: HTMLVideoElement,
    overlayCanvas: HTMLCanvasElement | null,
    config: TrackingConfig
  ): MocapFrame {
    const canProcess =
      this.isInitialized &&
      this.stream !== null &&
      videoEl.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
      videoEl.videoWidth > 0;

    if (canProcess && videoEl.currentTime !== this.lastVideoTime) {
      this.lastVideoTime = videoEl.currentTime;
      const now = performance.now();
      const ts = now > this.lastDetectTimestamp ? now : this.lastDetectTimestamp + 1;
      this.lastDetectTimestamp = ts;

      if (config.enableFace && this.faceLandmarker) {
        this.lastFaceResult = this.faceLandmarker.detectForVideo(videoEl, ts);
      } else {
        this.lastFaceResult = null;
      }

      if (config.enablePose && this.poseLandmarker) {
        this.lastPoseResult = this.poseLandmarker.detectForVideo(videoEl, ts);
      } else {
        this.lastPoseResult = null;
      }

      if (config.enableHands && this.handLandmarker) {
        this.lastHandResult = this.handLandmarker.detectForVideo(videoEl, ts);
      } else {
        this.lastHandResult = null;
      }

      if (overlayCanvas) {
        this.drawOverlay(overlayCanvas, videoEl, config);
      }
    }

    return this.solver.solveFromMediaPipe(
      this.lastFaceResult,
      this.lastPoseResult,
      this.lastHandResult,
      config
    );
  }

  private drawOverlay(
    canvas: HTMLCanvasElement,
    videoEl: HTMLVideoElement,
    config: TrackingConfig
  ): void {
    const w = videoEl.videoWidth;
    const h = videoEl.videoHeight;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);
    if (!config.showSkeleton) return;

    ctx.save();
    if (config.mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }

    const face = this.lastFaceResult?.faceLandmarks?.[0];
    if (face) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.92)';
      for (const idx of FACE_KEY_INDICES) {
        const p = face[idx];
        if (!p) continue;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  public dispose(): void {
    this.stopCamera();
    this.faceLandmarker?.close();
    this.poseLandmarker?.close();
    this.handLandmarker?.close();
    this.faceLandmarker = null;
    this.poseLandmarker = null;
    this.handLandmarker = null;
    this.isInitialized = false;
  }
}

export { POSE_MODEL_URL, HAND_MODEL_URL };
