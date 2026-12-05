import './style.css';
import { IAvatarController } from './avatar/AvatarInterface';
import { VrmAvatar } from './avatar/VrmAvatar';
import { MediaPipeTracker } from './mocap/MediaPipeTracker';
import {
  BackgroundPreset,
  CameraPreset,
  StudioScene,
} from './scene/StudioScene';
import {
  EmotionId,
  EmotionOverride,
  MocapFrame,
  TrackingConfig,
} from './types/mocap';
import {
  clearCustomVrm,
  loadCustomVrm,
  saveCustomVrm,
} from './utils/vrmStorage';

const SAMPLE_VRM_URL = './models/areth.vrm';
const SAMPLE_VRM_NAME = 'Areth (VRoid 3D + Seragam)';

const EMOTION_LABELS: Record<EmotionId, string> = {
  neutral: '😐 Neutral',
  happy: '😄 Happy',
  sad: '😢 Sad',
  angry: '😠 Angry',
  scary: '😱 Scary',
};

// DOM references
const viewportEl = document.getElementById('viewport') as HTMLDivElement;
const videoEl = document.getElementById('webcam-video') as HTMLVideoElement;
const overlayCanvas = document.getElementById('overlay-canvas') as HTMLCanvasElement;
const pipEl = document.getElementById('webcam-pip') as HTMLElement;
const pipPlaceholder = document.getElementById('pip-placeholder') as HTMLDivElement;
const btnTogglePip = document.getElementById('btn-toggle-pip') as HTMLButtonElement;

const panelEl = document.getElementById('control-panel') as HTMLElement;
const btnCollapsePanel = document.getElementById('btn-collapse-panel') as HTMLButtonElement;
const btnOpenPanel = document.getElementById('btn-open-panel') as HTMLButtonElement;

const btnWebcam = document.getElementById('btn-webcam') as HTMLButtonElement;
const btnWebcamLabel = document.getElementById('btn-webcam-label') as HTMLSpanElement;
const btnCalibrate = document.getElementById('btn-calibrate') as HTMLButtonElement;
const loaderStatusEl = document.getElementById('loader-status') as HTMLDivElement;
const selectCamera = document.getElementById('select-camera') as HTMLSelectElement;

const activeAvatarNameEl = document.getElementById('active-avatar-name') as HTMLElement;
const btnUseSampleVrm = document.getElementById('btn-use-sample-vrm') as HTMLButtonElement;
const btnUploadVrm = document.getElementById('btn-upload-vrm') as HTMLButtonElement;
const inputVrm = document.getElementById('input-vrm') as HTMLInputElement;
const visorRow = document.getElementById('visor-row') as HTMLLabelElement;
const chkVisor = document.getElementById('chk-visor') as HTMLInputElement;
const dropOverlay = document.getElementById('drop-overlay') as HTMLDivElement;

const chkFace = document.getElementById('chk-face') as HTMLInputElement;
const chkMirror = document.getElementById('chk-mirror') as HTMLInputElement;
const chkSkeleton = document.getElementById('chk-skeleton') as HTMLInputElement;
const rangeSmoothing = document.getElementById('range-smoothing') as HTMLInputElement;
const valSmoothing = document.getElementById('val-smoothing') as HTMLSpanElement;

const pillMode = document.getElementById('pill-mode') as HTMLSpanElement;
const pillFace = document.getElementById('pill-face') as HTMLSpanElement;
const pillEmotion = document.getElementById('pill-emotion') as HTMLSpanElement;
const pillFps = document.getElementById('pill-fps') as HTMLSpanElement;

const barNeutral = document.getElementById('bar-emo-neutral') as HTMLDivElement;
const barHappy = document.getElementById('bar-emo-happy') as HTMLDivElement;
const barSad = document.getElementById('bar-emo-sad') as HTMLDivElement;
const barAngry = document.getElementById('bar-emo-angry') as HTMLDivElement;
const barScary = document.getElementById('bar-emo-scary') as HTMLDivElement;

// Application state
const studio = new StudioScene(viewportEl);
const tracker = new MediaPipeTracker();

let currentAvatar: IAvatarController | null = null;

const config: TrackingConfig = {
  enableFace: true,
  enablePose: false,
  enableHands: false,
  mirror: true,
  smoothing: 0.7,
  showSkeleton: true,
  emotionOverride: 'auto',
};

let webcamRunning = false;

function showStatus(msg: string | null, isError = false): void {
  if (!msg) {
    loaderStatusEl.classList.add('hidden');
    return;
  }
  loaderStatusEl.textContent = msg;
  loaderStatusEl.classList.remove('hidden');
  loaderStatusEl.classList.toggle('error', isError);
}

function setActiveAvatarButtons(mode: 'sample-vrm' | 'custom-vrm'): void {
  btnUseSampleVrm.classList.toggle('active', mode === 'sample-vrm');
  btnUploadVrm.classList.toggle('active', mode === 'custom-vrm');
  visorRow.classList.toggle('hidden', mode !== 'sample-vrm');
}

function syncMirrorVisual(): void {
  videoEl.classList.toggle('mirrored', config.mirror);
}
syncMirrorVisual();

async function refreshCameraList(): Promise<void> {
  try {
    const cams = await tracker.listCameras();
    const prev = selectCamera.value;
    selectCamera.innerHTML = '<option value="">Kamera Default</option>';
    cams.forEach((cam, idx) => {
      const opt = document.createElement('option');
      opt.value = cam.deviceId;
      opt.textContent = cam.label || `Kamera ${idx + 1}`;
      selectCamera.appendChild(opt);
    });
    if (prev) selectCamera.value = prev;
  } catch {
    // Ignore enumerate error before permission grant
  }
}

async function startTracking(): Promise<void> {
  btnWebcam.disabled = true;
  try {
    if (!tracker.ready) {
      await tracker.initialize((msg) => showStatus(msg));
    }

    showStatus('Membuka kamera...');
    await tracker.startCamera(videoEl, selectCamera.value || undefined);
    await refreshCameraList();

    webcamRunning = true;
    pipEl.classList.remove('collapsed');
    btnTogglePip.textContent = '—';
    pipPlaceholder.classList.add('hidden');
    btnWebcam.classList.add('stop');
    btnWebcamLabel.textContent = 'Hentikan Webcam';
    pillMode.textContent = 'Live Webcam';
    pillMode.className = 'pill pill-live';
    showStatus(null);
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.message
        : 'Gagal mengakses webcam atau memuat MediaPipe.';
    showStatus(`Gagal: ${msg}`, true);
    stopTracking();
  } finally {
    btnWebcam.disabled = false;
  }
}

function stopTracking(): void {
  tracker.stopCamera(videoEl);
  webcamRunning = false;
  const ctx = overlayCanvas.getContext('2d');
  ctx?.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

  pipPlaceholder.classList.remove('hidden');
  btnWebcam.classList.remove('stop');
  btnWebcamLabel.textContent = 'Mulai Webcam Tracking';
  pillMode.textContent = 'Mode Demo';
  pillMode.className = 'pill pill-demo';
}

btnWebcam.addEventListener('click', () => {
  if (webcamRunning) {
    stopTracking();
  } else {
    void startTracking();
  }
});

btnCalibrate.addEventListener('click', () => {
  tracker.calibrateNeutral();
  showStatus('Kalibrasi wajah netral disimpan! Pertahankan wajah rileks sebentar...');
  window.setTimeout(() => showStatus(null), 1800);
});

selectCamera.addEventListener('change', () => {
  if (webcamRunning) {
    void startTracking();
  }
});

// PiP & Panel collapse toggles
btnTogglePip.addEventListener('click', () => {
  pipEl.classList.toggle('collapsed');
  btnTogglePip.textContent = pipEl.classList.contains('collapsed') ? '+' : '—';
});

btnCollapsePanel.addEventListener('click', () => {
  panelEl.classList.add('hidden');
  btnOpenPanel.classList.remove('hidden');
});

btnOpenPanel.addEventListener('click', () => {
  panelEl.classList.remove('hidden');
  btnOpenPanel.classList.add('hidden');
});

// 5-Emotion selector buttons (Auto or manual preview)
document.querySelectorAll<HTMLButtonElement>('[data-emo]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const emo = btn.dataset.emo as EmotionOverride;
    if (!emo) return;
    config.emotionOverride = emo;
    document.querySelectorAll('[data-emo]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

chkVisor.addEventListener('change', () => {
  currentAvatar?.setVisorVisible?.(chkVisor.checked);
});

// Face tracking toggles
chkFace.addEventListener('change', () => {
  config.enableFace = chkFace.checked;
});
chkMirror.addEventListener('change', () => {
  config.mirror = chkMirror.checked;
  syncMirrorVisual();
});
chkSkeleton.addEventListener('change', () => {
  config.showSkeleton = chkSkeleton.checked;
  if (!config.showSkeleton) {
    const ctx = overlayCanvas.getContext('2d');
    ctx?.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  }
});
rangeSmoothing.addEventListener('input', () => {
  const val = Number(rangeSmoothing.value);
  config.smoothing = val;
  valSmoothing.textContent = val.toFixed(2);
});

// --- Avatar Loading Helpers ---
async function loadSampleVrm(clearSaved = false): Promise<void> {
  showStatus('Memuat karakter 3D Areth...');
  try {
    const vrmAvatar = await VrmAvatar.loadFromUrl(SAMPLE_VRM_URL, SAMPLE_VRM_NAME, {
      preserveHeadAndHair: true,
    });
    vrmAvatar.setVisorVisible(chkVisor.checked);
    currentAvatar = vrmAvatar;
    studio.setAvatar(currentAvatar);
    activeAvatarNameEl.textContent = currentAvatar.name;
    setActiveAvatarButtons('sample-vrm');
    if (clearSaved) {
      await clearCustomVrm();
    }
    showStatus(null);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memuat VRM 3D.';
    showStatus(`Gagal memuat VRM 3D: ${msg}`, true);
  }
}

async function loadVrmFile(file: File): Promise<void> {
  if (!file.name.toLowerCase().endsWith('.vrm')) {
    showStatus('Mohon unggah file dengan ekstensi .vrm', true);
    return;
  }
  showStatus(`Memuat model VRM "${file.name}"...`);
  try {
    const buffer = await file.arrayBuffer();
    const displayName = file.name.replace(/\.vrm$/i, '');
    const vrmAvatar = await VrmAvatar.loadFromBuffer(buffer, displayName);
    currentAvatar = vrmAvatar;
    studio.setAvatar(currentAvatar);
    activeAvatarNameEl.textContent = currentAvatar.name;
    setActiveAvatarButtons('custom-vrm');
    // Auto-save custom VRM in browser IndexedDB so refresh remembers it!
    await saveCustomVrm(displayName, buffer).catch(() => {});
    showStatus(`Model "${displayName}" berhasil dimuat & tersimpan otomatis!`);
    window.setTimeout(() => showStatus(null), 2200);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memuat file VRM.';
    showStatus(`Error VRM: ${msg}`, true);
  }
}

async function initializeDefaultAvatar(): Promise<void> {
  // 1. Restore user's own uploaded VRoid Studio .vrm if saved in browser
  const saved = await loadCustomVrm();
  if (saved) {
    showStatus(`Memuat VRM tersimpan "${saved.name}"...`);
    try {
      const vrmAvatar = await VrmAvatar.loadFromBuffer(saved.buffer, saved.name);
      currentAvatar = vrmAvatar;
      studio.setAvatar(currentAvatar);
      activeAvatarNameEl.textContent = currentAvatar.name;
      setActiveAvatarButtons('custom-vrm');
      showStatus(null);
      return;
    } catch {
      await clearCustomVrm();
    }
  }

  // 2. Otherwise load the built-in official male VRoid 3D sample VRM!
  await loadSampleVrm(false);
}

btnUseSampleVrm.addEventListener('click', () => {
  void loadSampleVrm(true);
});

btnUploadVrm.addEventListener('click', () => {
  inputVrm.click();
});

inputVrm.addEventListener('change', () => {
  const file = inputVrm.files?.[0];
  if (file) {
    void loadVrmFile(file);
    inputVrm.value = '';
  }
});

// Camera & Background presets
document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.cam as CameraPreset;
    studio.setCameraPreset(preset);
    document.querySelectorAll('[data-cam]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-bg]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const preset = btn.dataset.bg as BackgroundPreset;
    studio.setBackgroundPreset(preset);
    document.querySelectorAll('[data-bg]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});

// Drag & Drop .vrm anywhere in window
let dragDepth = 0;
const isFileDrag = (e: DragEvent): boolean =>
  Array.from(e.dataTransfer?.types ?? []).includes('Files');

window.addEventListener('dragenter', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth++;
  dropOverlay.classList.remove('hidden');
});
window.addEventListener('dragover', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
});
window.addEventListener('dragleave', (e) => {
  if (!isFileDrag(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) dropOverlay.classList.add('hidden');
});
window.addEventListener('drop', (e) => {
  if (!isFileDrag(e)) return;
  e.preventDefault();
  dragDepth = 0;
  dropOverlay.classList.add('hidden');
  const file = e.dataTransfer?.files?.[0];
  if (file) {
    void loadVrmFile(file);
  }
});

// Main animation loop + Web Worker background fallback (prevents freeze when OBS/Discord is fullscreen!)
let lastFrameTime = performance.now();
let lastRafTime = performance.now();
let fpsFrames = 0;
let fpsTimer = performance.now();

function updateHud(frame: MocapFrame): void {
  pillFace.classList.toggle('on', frame.hasFace);
  pillEmotion.textContent = EMOTION_LABELS[frame.emotion];

  barNeutral.style.width = `${Math.round(frame.emotionWeights.neutral * 100)}%`;
  barHappy.style.width = `${Math.round(frame.emotionWeights.happy * 100)}%`;
  barSad.style.width = `${Math.round(frame.emotionWeights.sad * 100)}%`;
  barAngry.style.width = `${Math.round(frame.emotionWeights.angry * 100)}%`;
  barScary.style.width = `${Math.round(frame.emotionWeights.scary * 100)}%`;
}

function stepFrame(now: number): void {
  const dt = Math.min(Math.max((now - lastFrameTime) / 1000, 0.001), 0.1);
  lastFrameTime = now;

  const frame = webcamRunning
    ? tracker.processVideoFrame(videoEl, overlayCanvas, config)
    : tracker.getDemoFrame(now, dt, config.smoothing, config.emotionOverride);

  currentAvatar?.applyMocap(frame, dt);
  studio.render();
  updateHud(frame);

  fpsFrames++;
  if (now - fpsTimer >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsTimer));
    pillFps.textContent = `${fps} FPS`;
    fpsFrames = 0;
    fpsTimer = now;
  }
}

function animate(now: number): void {
  requestAnimationFrame(animate);
  lastRafTime = now;
  stepFrame(now);
}

// Inline Web Worker ticker keeps webcam tracking & WebGL rendering alive at ~30 FPS
// even when Chrome pauses requestAnimationFrame because Discord/OBS is fullscreen.
function startBackgroundKeepAlive(): void {
  try {
    const workerCode = `setInterval(() => postMessage(0), 33);`;
    const blob = new Blob([workerCode], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(blob);
    const worker = new Worker(workerUrl);
    URL.revokeObjectURL(workerUrl);

    worker.onmessage = () => {
      if (!webcamRunning) return;
      const now = performance.now();
      // Only take over when requestAnimationFrame has been paused/throttled (> 90ms)
      if (document.hidden || now - lastRafTime > 90) {
        stepFrame(now);
      }
    };
  } catch {
    // Fallback if Worker is unavailable
  }
}

startBackgroundKeepAlive();
void refreshCameraList();
void initializeDefaultAvatar();
requestAnimationFrame(animate);
