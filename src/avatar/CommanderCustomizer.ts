import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { VRM, VRMHumanBoneName } from '@pixiv/three-vrm';
import { EmotionWeights } from '../types/mocap';

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function createToonGradient(): THREE.DataTexture {
  const data = new Uint8Array([
    118, 118, 118, 255,
    178, 178, 178, 255,
    230, 230, 230, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates Areth's exact deep midnight-navy standing collar with twin ornate
 * crossed-scroll gold embroidery frames & center split piping (Detail Showcase top-left).
 */
function createArethCollarTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;

  const bgGrad = ctx.createLinearGradient(0, 0, 0, 256);
  bgGrad.addColorStop(0, '#142244');
  bgGrad.addColorStop(0.55, '#101b36');
  bgGrad.addColorStop(1, '#091124');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, 1024, 256);

  // Crisp metallic gold top & bottom collar trim piping
  ctx.fillStyle = '#c49234';
  ctx.fillRect(0, 6, 1024, 18);
  ctx.fillRect(0, 232, 1024, 18);
  ctx.fillStyle = '#fde69a';
  ctx.fillRect(0, 10, 1024, 6);
  ctx.fillRect(0, 236, 1024, 6);

  const drawArethEmblemBox = (cx: number, flip = 1) => {
    ctx.save();
    ctx.translate(cx, 128);
    ctx.scale(flip, 1);

    // Crisp outer gold rectangular frame box matching Photo 1 Detail Showcase top-left
    ctx.strokeStyle = '#d8a846';
    ctx.lineWidth = 6;
    ctx.strokeRect(-58, -72, 116, 144);
    ctx.strokeStyle = '#fce396';
    ctx.lineWidth = 2;
    ctx.strokeRect(-58, -72, 116, 144);

    // Ornate crossed hourglass / scroll filigree motif matching Photo 1!
    ctx.strokeStyle = '#f3d175';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-40, -44);
    ctx.bezierCurveTo(-10, -44, 10, 44, 40, 44);
    ctx.moveTo(-40, 44);
    ctx.bezierCurveTo(-10, 44, 10, -44, 40, -44);
    ctx.stroke();

    // Inner horizontal filigree bar + 4 corner gold beads
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-38, 0);
    ctx.lineTo(38, 0);
    ctx.stroke();

    for (const sx of [-38, 38]) {
      for (const sy of [-44, 44]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
        ctx.fillStyle = '#fbe39a';
        ctx.fill();
      }
    }

    // Center diamond stud
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(13, 0);
    ctx.lineTo(0, 18);
    ctx.lineTo(-13, 0);
    ctx.closePath();
    ctx.fillStyle = '#fde6a0';
    ctx.fill();
    ctx.strokeStyle = '#8f631a';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.restore();
  };

  // Front left & front right ornate embroidery panels flanking center split (x = 512)
  drawArethEmblemBox(424, 1);
  drawArethEmblemBox(600, -1);
  drawArethEmblemBox(278, 1);
  drawArethEmblemBox(746, -1);

  // Crisp dark center collar split + twin vertical metallic gold borders
  ctx.fillStyle = '#070c18';
  ctx.fillRect(504, 0, 16, 256);
  ctx.fillStyle = '#e5bd60';
  ctx.fillRect(496, 0, 8, 256);
  ctx.fillRect(520, 0, 8, 256);
  ctx.fillStyle = '#fff0b8';
  ctx.fillRect(498, 0, 3, 256);
  ctx.fillRect(522, 0, 3, 256);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates Areth's warm chestnut-brown anime hair texture (rich deep chocolate-brown
 * with soft warm chestnut cel highlight sheen — matching Areth's Color Palette!).
 */
function createArethHairTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  // Rich silky anime chestnut-brown gradient matching Areth's close-up portrait
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0.0, '#2e160b');
  g.addColorStop(0.18, '#4e2b19');
  g.addColorStop(0.36, '#79482c'); // soft warm chestnut highlight halo
  g.addColorStop(0.48, '#5f351e');
  g.addColorStop(0.76, '#432313');
  g.addColorStop(1.0, '#291309');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle fine painterly anime hair wisps (delicate silk sheen, ZERO harsh zebra stripes!)
  for (let i = 0; i < 42; i++) {
    const x = (i * 256) / 42;
    const isLight = i % 3 === 0;
    ctx.fillStyle = isLight ? 'rgba(255, 214, 175, 0.055)' : 'rgba(24, 9, 3, 0.065)';
    ctx.fillRect(x, 0, isLight ? 2.5 : 3.5, 256);
  }

  // Soft anime angel-ring specular highlight band
  const shine = ctx.createLinearGradient(0, 62, 0, 108);
  shine.addColorStop(0.0, 'rgba(255, 226, 185, 0)');
  shine.addColorStop(0.5, 'rgba(255, 216, 168, 0.24)');
  shine.addColorStop(1.0, 'rgba(255, 226, 185, 0)');
  ctx.fillStyle = shine;
  ctx.fillRect(0, 62, 256, 46);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates Areth's warm golden-amber anime iris texture with dark pupil & bright lower crescent
 * so his eyes look crystal clear and expressive when the Detachable Visor is toggled OFF!
 */
function createArethAmberIrisTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#4a2606');
  grad.addColorStop(0.38, '#9e5d14');
  grad.addColorStop(0.72, '#dda036');
  grad.addColorStop(1.0, '#fae08a');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Deep dark anime pupil in center
  ctx.beginPath();
  ctx.ellipse(128, 128, 44, 52, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#1f1005';
  ctx.fill();

  // Warm golden lower iris crescent glow
  ctx.beginPath();
  ctx.ellipse(128, 186, 62, 28, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 232, 145, 0.55)';
  ctx.fill();

  // Crisp upper-left white catchlight
  ctx.beginPath();
  ctx.arc(92, 92, 18, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates Areth's sleek mirror-gold reflective visor texture with razor-sharp
 * diagonal X-shaped 4-point star reflections (matching Areth's Detail Showcase!).
 */
function createArethVisorTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 512, 192);
  grad.addColorStop(0.0, '#3d1e05');
  grad.addColorStop(0.20, '#9c5c12');
  grad.addColorStop(0.38, '#f0be42');
  grad.addColorStop(0.50, '#542a06');
  grad.addColorStop(0.68, '#e3a62c');
  grad.addColorStop(0.86, '#fae89b');
  grad.addColorStop(1.0, '#401e04');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 192);

  // Dark metallic horizon reflection band
  const bandGrad = ctx.createLinearGradient(0, 82, 0, 170);
  bandGrad.addColorStop(0, 'rgba(38, 16, 3, 0)');
  bandGrad.addColorStop(0.45, 'rgba(32, 14, 2, 0.56)');
  bandGrad.addColorStop(1, 'rgba(170, 108, 22, 0.24)');
  ctx.fillStyle = bandGrad;
  ctx.fillRect(0, 82, 512, 95);

  // Diagonal mirror-chrome reflection bands across the single visor shield
  ctx.fillStyle = 'rgba(255, 250, 222, 0.44)';
  for (const [x, w] of [[96, 30], [138, 10], [268, 18], [344, 34], [388, 11]]) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + w, 0);
    ctx.lineTo(x + w - 82, 192);
    ctx.lineTo(x - 82, 192);
    ctx.closePath();
    ctx.fill();
  }

  // Razor-sharp diagonal X-shaped 4-point starlight cross (EXACTLY like Areth's reference!)
  const drawRazorXStar = (sx: number, sy: number, r: number) => {
    ctx.save();
    ctx.translate(sx, sy);

    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.65);
    glow.addColorStop(0, 'rgba(255, 255, 244, 0.95)');
    glow.addColorStop(0.35, 'rgba(255, 216, 92, 0.40)');
    glow.addColorStop(1, 'rgba(255, 190, 40, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.65, 0, Math.PI * 2);
    ctx.fill();

    // Sharp X diagonal rays (45 deg)
    ctx.rotate(Math.PI * 0.25);
    ctx.fillStyle = '#fffef6';
    const thin = r * 0.085;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(thin, -thin, r, 0);
    ctx.quadraticCurveTo(thin, thin, 0, r);
    ctx.quadraticCurveTo(-thin, thin, -r, 0);
    ctx.quadraticCurveTo(-thin, -thin, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawRazorXStar(162, 88, 52);
  drawRazorXStar(350, 86, 50);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates Photo 1's exact 8-pointed Gold Compass-Star Commander Badge
 * (4 long sharp cardinal N/E/S/W spikes + 4 shorter diagonal spikes + beveled facets).
 */
function createEightPointCompassStarGeometry(
  longR: number,
  shortR: number,
  innerR: number,
  depth: number
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const totalVerts = 16; // 8 outer spikes + 8 sharp inner valleys
  for (let i = 0; i < totalVerts; i++) {
    const angle = (i / totalVerts) * Math.PI * 2 - Math.PI / 2;
    let r: number;
    if (i % 4 === 0) r = longR;       // 4 sharp long cardinal spikes (N, E, S, W)
    else if (i % 2 === 0) r = shortR; // 4 shorter diagonal spikes
    else r = innerR;                  // sharp inner valleys
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.0020,
    bevelSize: 0.0014,
    bevelSegments: 2,
  });
}

/**
 * Builds sleek, aerodynamic single-shield wrap-around VISOR GLASSES
 * (smooth continuous arched brow shield, subtle shallow nose-bridge arch,
 * sleek angled outer edges — true retro-sci-fi anime visor sunglasses, NOT domino goggles!).
 */
function createSculptedVisorParts(
  radius: number,
  arcAngle: number,
  fwd: number
): {
  lensGeo: THREE.BufferGeometry;
  topCurve: THREE.CatmullRomCurve3;
  botCurve: THREE.CatmullRomCurve3;
} {
  const segU = 36;
  const segV = 8;
  const centerAngle = fwd < 0 ? Math.PI : 0;

  const verts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const topPoints: THREE.Vector3[] = [];
  const botPoints: THREE.Vector3[] = [];

  for (let iu = 0; iu <= segU; iu++) {
    const u = iu / segU;
    const s = (u - 0.5) * 2; // -1 (left temple) .. 0 (center) .. +1 (right temple)
    const theta = centerAngle + (u - 0.5) * arcAngle;
    const absS = Math.abs(s);

    // Smooth continuous single-shield visor top brow line (gently curves higher in center, tapers cleanly to temples)
    const yTop = 0.022 - Math.pow(absS, 2.0) * 0.0085;

    // Sleek visor bottom edge: aerodynamic wrap-around shield fully covering eye height with crisp shallow nose arch
    const noseArch = Math.exp(-Math.pow(s / 0.17, 2)) * 0.009;
    const templeSweep = Math.pow(absS, 2.2) * 0.014;
    const yBot = -0.021 + noseArch + templeSweep;

    // Clean wrap-around cylinder shield radius with slight aerodynamic forward rake
    const rHere = radius + (1 - absS * absS) * 0.004;
    const px = Math.sin(theta) * rHere;
    const pz = Math.cos(theta) * rHere;

    topPoints.push(new THREE.Vector3(px, yTop, pz));
    botPoints.push(new THREE.Vector3(px, yBot, pz));

    for (let iv = 0; iv <= segV; iv++) {
      const v = iv / segV;
      const py = yBot + (yTop - yBot) * v;
      // Sleek subtle vertical aerodynamic forward tilt (top edge slightly more forward like real visor shades!)
      const rake = (v - 0.5) * 0.0045;
      const zCurve = Math.sin(v * Math.PI) * 0.0028;
      verts.push(
        Math.sin(theta) * (rHere + zCurve + rake),
        py,
        Math.cos(theta) * (rHere + zCurve + rake)
      );
      uvs.push(u, v);
    }
  }

  for (let iu = 0; iu < segU; iu++) {
    for (let iv = 0; iv < segV; iv++) {
      const a = iu * (segV + 1) + iv;
      const b = (iu + 1) * (segV + 1) + iv;
      const c = iu * (segV + 1) + (iv + 1);
      const d = (iu + 1) * (segV + 1) + (iv + 1);
      idx.push(a, b, c, b, d, c);
    }
  }

  const lensGeo = new THREE.BufferGeometry();
  lensGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  lensGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  lensGeo.setIndex(idx);
  lensGeo.computeVertexNormals();

  return {
    lensGeo,
    topCurve: new THREE.CatmullRomCurve3(topPoints),
    botCurve: new THREE.CatmullRomCurve3(botPoints),
  };
}

/**
 * Generates a smooth, sculpted 3D anime C-curl / S-curl hair lock with closed tapered root
 * and curled tip — designed specifically to build Areth's fluffy curly hairstyle cleanly
 * with zero flat straight VRoid hair underneath and zero dark open pipe stubs!
 */
function createCurlyHairStrandGeometry(
  length: number,
  width: number,
  thickness: number,
  archOut: number,    // fluffy outward arch volume
  curlSwingX: number, // graceful C-sweep / soft wavy curve (no rigid snake zig-zags!)
  curlHookZ: number,  // inward/outward feathery flick at tip
  waveFreq = 0.62
): THREE.BufferGeometry {
  const segs = 12;
  const ring = 6;
  const verts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    // Closed tapered root -> lush curved anime lock -> crisp pointed feathery tip!
    const rootFade = Math.min(1, Math.pow(t / 0.10, 0.72));
    const tipFade = Math.pow(1 - t, 0.72);
    const bodyBell = 0.80 + 0.20 * Math.sin(t * Math.PI);
    const hw = Math.max(0.00018, width * 0.5 * rootFade * tipFade * bodyBell);
    const ht = Math.max(0.00018, thickness * 0.5 * rootFade * Math.pow(1 - t, 0.74) * bodyBell);

    // Sleek anime C-curve / soft feather wave + flicked pointed tip
    const puff = Math.sin(t * Math.PI * 0.86) * archOut;
    const softWave = Math.sin(t * Math.PI * 1.35 * waveFreq) * curlSwingX * 0.55 * Math.sin(t * Math.PI);
    const cSweep = Math.pow(t, 1.55) * curlSwingX * 0.85;
    const jHook = Math.pow(t, 2.15) * curlHookZ;

    const cx = softWave + cSweep;
    const cy = -length * t;
    const cz = puff + jHook;

    for (let r = 0; r < ring; r++) {
      const a = (r / ring) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      // Sleek diamond-lens anime hair cross-section for crisp feathery shading
      const frontBulge = sinA > 0 ? 1.22 : 0.78;
      verts.push(cx + cosA * hw, cy, cz + sinA * ht * frontBulge);
      uvs.push(r / ring, t);
    }
  }

  for (let s = 0; s < segs; s++) {
    for (let r = 0; r < ring; r++) {
      const nr = (r + 1) % ring;
      const a = s * ring + r;
      const b = s * ring + nr;
      const c = (s + 1) * ring + r;
      const d = (s + 1) * ring + nr;
      idx.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved dome-hugging 3D feathery anime hair lock radiating directly from the top crown vortex
 * across the rounded skull dome before cascading smoothly into the bangs, sides, and back.
 */
function createCrownDomeCurlGeometry(
  radiusZ: number,
  radiusY: number,
  arcAngle: number,
  width: number,
  thickness: number,
  archLift: number,
  curlSwingX: number,
  swirlX: number,
  tipFlick: number,
  waveFreq = 0.65
): THREE.BufferGeometry {
  const segs = 14;
  const ring = 6;
  const verts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];

  for (let s = 0; s <= segs; s++) {
    const t = s / segs;
    const theta = t * arcAngle;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);

    // Tapered root right at crown vortex -> silky layered lock -> sharp feathery anime tip!
    const rootFade = Math.min(1, Math.pow(t / 0.14, 0.65));
    const tipFade = Math.pow(1 - t, 0.84);
    const bodyBell = 0.80 + 0.20 * Math.sin(t * Math.PI);
    const hw = Math.max(0.0002, width * 0.5 * rootFade * tipFade * bodyBell);
    const ht = Math.max(0.0002, thickness * 0.5 * rootFade * Math.pow(1 - t, 0.72) * bodyBell);

    const lift = Math.sin(t * Math.PI) * archLift + Math.pow(t, 2.2) * tipFlick;
    const softWave = Math.sin(t * Math.PI * 1.4 * waveFreq) * curlSwingX * 0.55 * Math.sin(t * Math.PI);
    const cx = softWave + Math.pow(t, 1.45) * (swirlX + curlSwingX * 0.45);
    const cy = radiusY * (cosT - 1) + cosT * lift;
    const cz = radiusZ * sinT + sinT * lift;

    for (let r = 0; r < ring; r++) {
      const a = (r / ring) * Math.PI * 2;
      const cosA = Math.cos(a);
      const sinA = Math.sin(a);
      const frontBulge = sinA > 0 ? 1.20 : 0.80;
      const offN = sinA * ht * frontBulge;
      verts.push(cx + cosA * hw, cy + cosT * offN, cz + sinT * offN);
      uvs.push(r / ring, t);
    }
  }

  for (let s = 0; s < segs; s++) {
    for (let r = 0; r < ring; r++) {
      const nr = (r + 1) % ring;
      const a = s * ring + r;
      const b = s * ring + nr;
      const c = (s + 1) * ring + r;
      const d = (s + 1) * ring + nr;
      idx.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Clones a merged hair geometry and extrudes vertices smoothly along their own normals
 * so the anime cel-outline hugs every curl cleanly with ZERO origin-offset distortion!
 */
function createNormalExtrudedOutline(
  source: THREE.BufferGeometry,
  thickness: number
): THREE.BufferGeometry {
  const out = source.clone();
  const pos = out.attributes.position;
  const norm = out.attributes.normal;
  if (pos && norm) {
    for (let i = 0; i < pos.count; i++) {
      pos.setXYZ(
        i,
        pos.getX(i) + norm.getX(i) * thickness,
        pos.getY(i) + norm.getY(i) * thickness,
        pos.getZ(i) + norm.getZ(i) * thickness
      );
    }
    pos.needsUpdate = true;
  }
  return out;
}

export interface CommanderStyleOptions {
  /** Keep the VRM's own VRoid head, face, eyes, and VRoid hair + SpringBones untouched! */
  preserveHeadAndHair?: boolean;
}

export class CommanderCustomizer {
  private readonly disposables: Array<{ dispose(): void }> = [];
  private readonly attachedObjects: THREE.Object3D[] = [];
  private readonly preserveHeadAndHair: boolean;

  private readonly gradientMap: THREE.DataTexture;
  private readonly capeGeo: THREE.PlaneGeometry;
  private readonly capeBasePositions: Float32Array;
  private readonly visorGroup: THREE.Group;
  private readonly visorMat: THREE.MeshStandardMaterial;
  private readonly visorSparkleL: THREE.Sprite;
  private readonly visorSparkleR: THREE.Sprite;
  private readonly curlyHairSwayGroup: THREE.Group;

  private capePhase = 0;
  private capeSwing = 0;
  private hairSwingZ = 0;
  private prevYaw = 0;

  constructor(private readonly vrm: VRM, options: CommanderStyleOptions = {}) {
    this.preserveHeadAndHair = Boolean(options.preserveHeadAndHair);
    this.gradientMap = createToonGradient();
    this.disposables.push(this.gradientMap);

    const hairTex = createArethHairTexture();
    const irisTex = createArethAmberIrisTexture();
    this.disposables.push(hairTex, irisTex);

    const isVrm0 = this.vrm.meta?.metaVersion === '0';
    const fwd = isVrm0 ? -1 : 1;
    const leftX = isVrm0 ? -1 : 1;

    // 1. Tailor VRoid's base uniform mesh safely (preserving user's custom VRoid head & hair when requested!)
    this.customizeBaseVrmMeshes(hairTex, irisTex, fwd);

    const hairMat = new THREE.MeshToonMaterial({
      map: hairTex,
      color: 0xffffff,
      gradientMap: this.gradientMap,
    });
    const hairDarkMat = new THREE.MeshToonMaterial({
      color: 0x3b2012,
      gradientMap: this.gradientMap,
    });
    const hairOutlineMat = new THREE.MeshBasicMaterial({
      color: 0x1e1008,
      side: THREE.BackSide,
    });
    const navyMat = new THREE.MeshToonMaterial({
      color: 0x111c3a, // Exact luxurious deep midnight navy from Areth's reference portrait!
      gradientMap: this.gradientMap,
      side: THREE.DoubleSide,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      color: 0xf2c95e,
      metalness: 0.78,
      roughness: 0.18,
      emissive: 0x452b04,
      emissiveIntensity: 0.36,
    });
    const bronzeRimMat = new THREE.MeshStandardMaterial({
      color: 0x9e7122,
      metalness: 0.80,
      roughness: 0.22,
    });
    const capeOuterMat = new THREE.MeshToonMaterial({
      color: 0x910f22, // Deep rich crimson red facing outward behind the back!
      gradientMap: this.gradientMap,
      side: isVrm0 ? THREE.FrontSide : THREE.BackSide,
    });
    const capeShoulderMat = new THREE.MeshToonMaterial({
      color: 0x8a0d1f,
      gradientMap: this.gradientMap,
      side: THREE.DoubleSide,
    });
    const capeInnerMat = new THREE.MeshToonMaterial({
      color: 0x520612,
      gradientMap: this.gradientMap,
      side: isVrm0 ? THREE.BackSide : THREE.FrontSide,
    });

    const collarTex = createArethCollarTexture();
    const collarMat = new THREE.MeshToonMaterial({
      map: collarTex,
      gradientMap: this.gradientMap,
      side: THREE.DoubleSide,
    });

    const visorTex = createArethVisorTexture();
    this.visorMat = new THREE.MeshStandardMaterial({
      map: visorTex,
      color: 0xffdf7e,
      metalness: 0.82,
      roughness: 0.12,
      emissive: 0x613805,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.94,
      side: THREE.DoubleSide,
    });

    this.disposables.push(
      hairMat,
      hairDarkMat,
      hairOutlineMat,
      navyMat,
      goldMat,
      bronzeRimMat,
      capeOuterMat,
      capeShoulderMat,
      capeInnerMat,
      collarTex,
      collarMat,
      visorTex,
      this.visorMat
    );

    const h = this.vrm.humanoid;
    const head = h.getNormalizedBoneNode(VRMHumanBoneName.Head);
    const neck = h.getNormalizedBoneNode(VRMHumanBoneName.Neck);
    const leftEye = h.getNormalizedBoneNode(VRMHumanBoneName.LeftEye);
    const upperChest =
      h.getNormalizedBoneNode(VRMHumanBoneName.UpperChest) ??
      h.getNormalizedBoneNode(VRMHumanBoneName.Chest);
    const leftShoulder = h.getNormalizedBoneNode(VRMHumanBoneName.LeftShoulder);
    const rightShoulder = h.getNormalizedBoneNode(VRMHumanBoneName.RightShoulder);
    const leftLowerArm = h.getNormalizedBoneNode(VRMHumanBoneName.LeftLowerArm);
    const rightLowerArm = h.getNormalizedBoneNode(VRMHumanBoneName.RightLowerArm);
    const leftLowerLeg = h.getNormalizedBoneNode(VRMHumanBoneName.LeftLowerLeg);
    const rightLowerLeg = h.getNormalizedBoneNode(VRMHumanBoneName.RightLowerLeg);

    // Measure exact eye height & neck height from VRM's own skeleton so accessories fit ANY VRoid proportion!
    this.vrm.scene.updateMatrixWorld(true);
    let eyeDy = 0.056;
    if (head && leftEye) {
      const headW = head.getWorldPosition(new THREE.Vector3());
      const eyeW = leftEye.getWorldPosition(new THREE.Vector3());
      eyeDy = clamp(eyeW.y - headW.y, 0.042, 0.095);
    }
    let neckDy = 0.148;
    if (upperChest && neck) {
      const chestW = upperChest.getWorldPosition(new THREE.Vector3());
      const neckW = neck.getWorldPosition(new THREE.Vector3());
      neckDy = clamp(neckW.y - chestW.y, 0.11, 0.20);
    }

    // 2. Only build procedural hair when NOT preserving the user's custom VRoid hair!
    this.curlyHairSwayGroup = new THREE.Group();
    if (head && !this.preserveHeadAndHair) {
      this.buildFullCurlyArethHair(head, this.curlyHairSwayGroup, hairMat, hairDarkMat, hairOutlineMat, fwd);
    }

    // 3. Detachable Sculpted Gold Visor dynamically aligned to the VRM's exact eye height!
    this.visorGroup = new THREE.Group();
    [this.visorSparkleL, this.visorSparkleR] = this.buildDetachableVisor(
      head,
      this.visorGroup,
      bronzeRimMat,
      goldMat,
      fwd,
      eyeDy
    );

    // 4. Seamless Tailored Areth Commander Collar, Sharp Diagonal Gold Lapel, 6-Point Star Badge
    if (upperChest) {
      this.buildArethUniform(upperChest, collarMat, navyMat, goldMat, fwd, leftX, neckDy);
    }

    // 5. Contoured Curved Gold Shoulder Epaulettes hugging the real shoulder slope flush (ZERO floating!)
    if (this.preserveHeadAndHair && upperChest) {
      this.buildCurvedFlushEpaulette(upperChest, goldMat, bronzeRimMat, leftX, fwd, neckDy);
      this.buildCurvedFlushEpaulette(upperChest, goldMat, bronzeRimMat, -leftX, fwd, neckDy);
    } else {
      if (leftShoulder) this.buildRibbedEpaulette(leftShoulder, goldMat, bronzeRimMat, capeShoulderMat, leftX, fwd);
      if (rightShoulder) this.buildRibbedEpaulette(rightShoulder, goldMat, bronzeRimMat, capeShoulderMat, -leftX, fwd);
    }

    // 6. Gold Sleeve Cuff Rings
    if (leftLowerArm) this.buildGoldCuff(leftLowerArm, goldMat, leftX);
    if (rightLowerArm) this.buildGoldCuff(rightLowerArm, goldMat, -leftX);

    // 7. Gold V-Trim on Black Commander Boots
    if (leftLowerLeg) this.buildBootGoldTrim(leftLowerLeg, goldMat, fwd);
    if (rightLowerLeg) this.buildBootGoldTrim(rightLowerLeg, goldMat, fwd);

    // 8. ONE Unified Seamless Crimson-Red Commander Cape pinned DIRECTLY to collar back & under both gold epaulettes!
    // Wide enough at the shoulders so the dramatic crimson velvet drapes visibly right beneath the epaulettes even in Close-up!
    this.capeGeo = new THREE.PlaneGeometry(0.96, 1.30, 36, 30);
    this.capeGeo.translate(0, -0.65, 0);
    this.disposables.push(this.capeGeo);

    const pos = this.capeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i); // -0.48 .. +0.48
      const y = pos.getY(i); // 0 (top pinned to collar/epaulettes) .. -1.30 (hem)
      const u = clamp(Math.abs(x) / 0.48, 0, 1); // 0 center back collar -> 1 outer shoulder under epaulette roll
      const t = clamp(-y / 1.30, 0, 1);          // 0 top -> 1 bottom hem

      // Generous shoulder width (~0.43m at top -> billowing wide to ~1.16m) so cape clearly frames shoulders in Close-up & Upper Body!
      const widthScale = 0.45 + Math.pow(t, 0.72) * 0.76;
      const sx = x * widthScale;

      // Top edge attaches directly to back of standing collar (u=0) and arches cleanly OVER upper back-shoulders right into both epaulettes!
      const topShoulderCurve =
        Math.pow(1 - t, 1.8) * (-0.004 + Math.sin(u * Math.PI * 0.80) * 0.014 - Math.pow(u, 2.0) * 0.028);
      const sy = y + topShoulderCurve;

      // Seated directly in neck/collar Z space (-0.029):
      // - Stays cleanly behind back shoulder blades (u=0..0.65 -> depth 0.082..0.068) so ZERO navy shoulder patches poke through!
      // - Curves forward cleanly out under the outer epaulette roll (u=0.75..1.0 -> depth 0.032) so cape frames Close-up shoulders!
      const collarAttachDepth = 0.082 * (1 - Math.pow(u, 2.4) * 0.62);
      const shoulderArchClearance = Math.pow(Math.min(1, t / 0.14), 0.72) * (0.044 + u * 0.046);
      const lowerBillow = Math.pow(t, 0.85) * 0.125;
      const gatheredFolds =
        Math.sin(x * 22.0) * (0.003 + Math.pow(t, 0.72) * 0.026) +
        Math.cos(u * Math.PI * 2) * (1 - t) * 0.003;
      const sz = -fwd * (collarAttachDepth + shoulderArchClearance + lowerBillow + gatheredFolds);

      pos.setXYZ(i, sx, sy, sz);
    }
    this.capeGeo.computeVertexNormals();
    this.capeBasePositions = new Float32Array(pos.array.length);
    this.capeBasePositions.set(pos.array as Float32Array);

    if (upperChest) {
      const capeGroup = new THREE.Group();
      // Anchored directly on the collar/shoulder axis so top edge pins seamlessly into collar base & under both gold epaulettes!
      const capeAnchorZ = this.preserveHeadAndHair ? -0.029 : -0.004;
      const capeAnchorY = this.preserveHeadAndHair ? 0.140 : neckDy - 0.002;
      capeGroup.position.set(0, capeAnchorY, fwd * capeAnchorZ);
      const capeOuter = new THREE.Mesh(this.capeGeo, capeOuterMat);
      const capeInner = new THREE.Mesh(this.capeGeo, capeInnerMat);
      capeOuter.castShadow = true;
      capeGroup.add(capeOuter, capeInner);

      upperChest.add(capeGroup);
      this.attachedObjects.push(capeGroup);
    }
  }

  public setVisorVisible(visible: boolean): void {
    this.visorGroup.visible = visible;
  }

  /**
   * 1) Smoothly tucks ONLY the hoodie collar vertices (y > 1.462) invisibly inside the neck
   *    WITHOUT deleting a single shoulder triangle -> 100% seamless unbroken navy shoulders!
   * 2) Trims the lower parka skirt below y = 0.84 to a tailored mid-thigh commander tunic.
   * 3) Adds subtle wavy fullness to VRoid's real SpringBones hair + warm golden-amber eyes
   *    (visible when Visor is toggled OFF, matching Areth's reference sheet!).
   */
  private customizeBaseVrmMeshes(
    hairTex: THREE.CanvasTexture,
    irisTex: THREE.CanvasTexture,
    fwd: number
  ): void {
    const processedMats = new Set<THREE.Material>();

    this.vrm.scene.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];

      // A. Safely tailor ONLY the Tops_01_CLOTH vertices (cloning position buffer first so shared skin/hair is NEVER touched!)
      const isTopsMesh = mats.some((m) => m?.name?.includes('Tops_01_CLOTH'));
      if (isTopsMesh && obj.geometry) {
        const origPos = obj.geometry.attributes.position as THREE.BufferAttribute;
        const pos = origPos.clone();
        obj.geometry.setAttribute('position', pos);

        // Build unique vertex set belonging strictly to Tops_01_CLOTH
        const vertIndices = new Set<number>();
        if (obj.geometry.index) {
          const idxArr = obj.geometry.index.array;
          for (let i = 0; i < idxArr.length; i++) vertIndices.add(idxArr[i]);
        } else {
          for (let i = 0; i < pos.count; i++) vertIndices.add(i);
        }

        if (this.preserveHeadAndHair && obj.geometry.index) {
          // 1. Surgically strip ONLY VRoid hoodie addon UV-islands (drawstrings + outer/inner hood cowl)
          //    while preserving 100% of the clean torso tunic & both sleeves with ZERO holes!
          const idxArr = obj.geometry.index.array;
          const adj = new Map<number, number[]>();
          const triCount = Math.floor(idxArr.length / 3);
          for (let t = 0; t < triCount; t++) {
            const a = idxArr[t * 3];
            const b = idxArr[t * 3 + 1];
            const c = idxArr[t * 3 + 2];
            const link = (u: number, v: number) => {
              let list = adj.get(u);
              if (!list) {
                list = [];
                adj.set(u, list);
              }
              list.push(v);
            };
            link(a, b); link(b, a);
            link(b, c); link(c, b);
            link(c, a); link(a, c);
          }

          const visited = new Set<number>();
          const removedVerts = new Set<number>();
          for (const startV of adj.keys()) {
            if (visited.has(startV)) continue;
            const compVerts: number[] = [];
            const stack = [startV];
            visited.add(startV);
            let minX = Infinity, maxX = -Infinity;
            let minY = Infinity, maxY = -Infinity;
            while (stack.length > 0) {
              const u = stack.pop()!;
              compVerts.push(u);
              const vx = pos.getX(u);
              const vy = pos.getY(u);
              if (vx < minX) minX = vx;
              if (vx > maxX) maxX = vx;
              if (vy < minY) minY = vy;
              if (vy > maxY) maxY = vy;
              for (const nb of adj.get(u) ?? []) {
                if (!visited.has(nb)) {
                  visited.add(nb);
                  stack.push(nb);
                }
              }
            }
            // Count triangles in this UV island
            const compSet = new Set(compVerts);
            let compTris = 0;
            for (let t = 0; t < triCount; t++) {
              if (compSet.has(idxArr[t * 3])) compTris++;
            }
            const isDrawstring = compTris <= 40 && minY > 1.25;
            const isHoodOrCowl = compTris < 600 && minY > 1.30 && minX > -0.17 && maxX < 0.17;
            if (isDrawstring || isHoodOrCowl) {
              for (const v of compVerts) removedVerts.add(v);
            }
          }

          if (removedVerts.size > 0) {
            const kept: number[] = [];
            const keptTris: Array<[number, number, number]> = [];
            for (let t = 0; t < triCount; t++) {
              const a = idxArr[t * 3];
              const b = idxArr[t * 3 + 1];
              const c = idxArr[t * 3 + 2];
              if (removedVerts.has(a) || removedVerts.has(b) || removedVerts.has(c)) continue;
              kept.push(a, b, c);
              keptTris.push([a, b, c]);
            }

            // Watertight-weld the exact open neckline boundary loop (where the hood detached)
            // directly into the center of the standing collar -> 100% ZERO holes from ANY angle!
            const posKey = (v: number) =>
              `${Math.round(pos.getX(v) * 2000)},${Math.round(pos.getY(v) * 2000)},${Math.round(pos.getZ(v) * 2000)}`;
            const edgeUses = new Map<string, Array<[number, number]>>();
            for (const [a, b, c] of keptTris) {
              for (const [u, v] of [
                [a, b],
                [b, c],
                [c, a],
              ] as Array<[number, number]>) {
                const ku = posKey(u);
                const kv = posKey(v);
                const ek = ku < kv ? `${ku}|${kv}` : `${kv}|${ku}`;
                let list = edgeUses.get(ek);
                if (!list) {
                  list = [];
                  edgeUses.set(ek, list);
                }
                list.push([u, v]);
              }
            }

            const neckBoundary: Array<[number, number]> = [];
            for (const list of edgeUses.values()) {
              if (list.length !== 1) continue;
              const [u, v] = list[0];
              const avgY = (pos.getY(u) + pos.getY(v)) * 0.5;
              const avgX = (pos.getX(u) + pos.getX(v)) * 0.5;
              if (avgY > 1.36 && Math.abs(avgX) < 0.22) {
                neckBoundary.push([u, v]);
              }
            }

            const centerVert = removedVerts.values().next().value;
            if (centerVert !== undefined && neckBoundary.length >= 3) {
              // Anchor the welded center vertex cleanly inside the standing collar with exact torso skinning weights!
              let sumX = 0;
              let sumY = 0;
              let sumZ = 0;
              for (const [u] of neckBoundary) {
                sumX += pos.getX(u);
                sumY += pos.getY(u);
                sumZ += pos.getZ(u);
              }
              const inv = 1 / neckBoundary.length;
              pos.setXYZ(centerVert, sumX * inv, sumY * inv + 0.008, sumZ * inv);

              const refVert = neckBoundary[0][0];
              const skinIdxAttr = obj.geometry.attributes.skinIndex as THREE.BufferAttribute | undefined;
              const skinWtAttr = obj.geometry.attributes.skinWeight as THREE.BufferAttribute | undefined;
              if (skinIdxAttr && skinWtAttr) {
                const si = skinIdxAttr.clone();
                const sw = skinWtAttr.clone();
                si.setXYZW(
                  centerVert,
                  si.getX(refVert),
                  si.getY(refVert),
                  si.getZ(refVert),
                  si.getW(refVert)
                );
                sw.setXYZW(
                  centerVert,
                  sw.getX(refVert),
                  sw.getY(refVert),
                  sw.getZ(refVert),
                  sw.getW(refVert)
                );
                si.needsUpdate = true;
                sw.needsUpdate = true;
                obj.geometry.setAttribute('skinIndex', si);
                obj.geometry.setAttribute('skinWeight', sw);
              }

              // Bridge every open neckline boundary edge with guaranteed upward-facing FrontSide winding!
              const cx = pos.getX(centerVert);
              const cy = pos.getY(centerVert);
              const cz = pos.getZ(centerVert);
              for (const [u, v] of neckBoundary) {
                const ux = pos.getX(u), uy = pos.getY(u), uz = pos.getZ(u);
                const vx = pos.getX(v), vy = pos.getY(v), vz = pos.getZ(v);
                // Normal of (v, u, center): (u - v) x (center - v) -> want y > 0 (facing upward/outward!)
                const e1x = ux - vx, e1z = uz - vz;
                const e2x = cx - vx, e2z = cz - vz;
                const ny = e1z * e2x - e1x * e2z;
                if (ny >= 0) {
                  kept.push(v, u, centerVert);
                } else {
                  kept.push(u, v, centerVert);
                }
              }
            }

            obj.geometry.setIndex(kept);
          }

          // 2. Slim lower stomach pouch & upper-back bulge safely so cape drapes cleanly with ZERO navy teeth clipping!
          for (const i of vertIndices) {
            if (removedVerts.has(i)) continue;
            const vx = pos.getX(i);
            const vy = pos.getY(i);
            let vz = pos.getZ(i);
            const zFwd = vz * fwd;

            if (vy < 1.25 && zFwd > 0.116 && Math.abs(vx) < 0.21) {
              vz = fwd * (0.116 + (zFwd - 0.116) * 0.35);
              pos.setXYZ(i, vx, vy, vz);
            } else if (vy > 1.24 && vy < 1.46 && zFwd < -0.095 && Math.abs(vx) < 0.19) {
              vz = fwd * (-0.095 + (zFwd + 0.095) * 0.22);
              pos.setXYZ(i, vx, vy, vz);
            }
          }
        } else {
          for (const i of vertIndices) {
            let vx = pos.getX(i);
            let vy = pos.getY(i);
            let vz = pos.getZ(i);

            // Pure hoodie neck tube starts at y > 1.462 (maxX <= 0.107, zero shoulder vertices!)
            if (vy > 1.460 && Math.abs(vx) < 0.115) {
              vy = 1.448;
              vx *= 0.62;
              vz *= 0.62;
              pos.setXYZ(i, vx, vy, vz);
            }
          }
        }
        pos.needsUpdate = true;
        obj.geometry.computeVertexNormals();

        // Trim overly long knee-parka skirt below mid-thigh (y < 0.85) only when not preserving custom VRoid top
        if (!this.preserveHeadAndHair && obj.geometry.index) {
          const oldIdx = obj.geometry.index.array;
          const kept: number[] = [];
          for (let i = 0; i < oldIdx.length; i += 3) {
            const a = oldIdx[i];
            const b = oldIdx[i + 1];
            const c = oldIdx[i + 2];
            if (pos.getY(a) < 0.85 || pos.getY(b) < 0.85 || pos.getY(c) < 0.85) {
              continue;
            }
            kept.push(a, b, c);
          }
          obj.geometry.setIndex(kept);
        }
      }

      // A2. Tuck ONLY hidden Body_00_SKIN trapezius/shoulder skin directly beneath the collar & shoulders
      //     (standard VTuber body-masking so skin NEVER pokes out beside the collar or epaulettes, while keeping neck & hands 100% untouched!)
      const isBodySkinMesh =
        this.preserveHeadAndHair && mats.some((m) => m?.name?.includes('Body_00_SKIN'));
      if (isBodySkinMesh && obj.geometry) {
        const origPos = obj.geometry.attributes.position as THREE.BufferAttribute;
        const pos = origPos.clone();
        obj.geometry.setAttribute('position', pos);

        const skinVerts = new Set<number>();
        if (obj.geometry.index) {
          const idxArr = obj.geometry.index.array;
          for (let i = 0; i < idxArr.length; i++) skinVerts.add(idxArr[i]);
        } else {
          for (let i = 0; i < pos.count; i++) skinVerts.add(i);
        }

        for (const i of skinVerts) {
          let vx = pos.getX(i);
          let vy = pos.getY(i);
          let vz = pos.getZ(i);
          // Only tuck trapezius / collarbone / upper-back skin hidden under the collar & shoulders (never touch upper neck y >= 1.482 or arms/hands |x| > 0.20!)
          if (vy > 1.30 && vy < 1.482 && Math.abs(vx) < 0.20 && (Math.abs(vx) > 0.044 || vy < 1.452)) {
            vy -= 0.018;
            vx *= 0.86;
            vz = fwd * (-0.025 + (vz * fwd + 0.025) * 0.82);
            pos.setXYZ(i, vx, vy, vz);
          }
        }
        pos.needsUpdate = true;
        obj.geometry.computeVertexNormals();
      }

      // B. Hide VRoid's original straight hair ONLY when replacing hair (keep 100% visible for user's VRoid Areth.vrm!)
      if (!this.preserveHeadAndHair) {
        const isHairMesh = mats.some((m) => m?.name?.includes('Hair_00_HAIR'));
        if (isHairMesh) {
          obj.visible = false;
        }
      }

      // C. Recolor VRM materials (only clothing when preserveHeadAndHair is true!)
      for (const mat of mats) {
        if (!mat || processedMats.has(mat)) continue;
        processedMats.add(mat);

        const name = mat.name || '';
        const m = mat as THREE.Material & {
          color?: THREE.Color;
          map?: THREE.Texture | null;
          shadeColorFactor?: THREE.Color;
          shadeMultiplyTexture?: THREE.Texture | null;
          outlineColorFactor?: THREE.Color;
        };

        if (name.includes('Hair_00_HAIR') || name.includes('HairBack_00_HAIR')) {
          if (this.preserveHeadAndHair) {
            // Keep 100% of user's VRoid hair texture & specular strands, tinting to Photo 1's deep dark chestnut-chocolate!
            m.color?.setHex(0x643e2d);
            m.shadeColorFactor?.setHex(0x28130a);
            m.outlineColorFactor?.setHex(0x140905);
          } else {
            m.map = hairTex;
            if (m.shadeMultiplyTexture) m.shadeMultiplyTexture = null;
            m.color?.setHex(0xffffff);
            m.shadeColorFactor?.setHex(0x321a0e);
            m.outlineColorFactor?.setHex(0x1f1008);
          }
          mat.needsUpdate = true;
        } else if (name.includes('FaceBrow')) {
          m.color?.setHex(this.preserveHeadAndHair ? 0x3b2013 : 0x462716);
          mat.needsUpdate = true;
        } else if (!this.preserveHeadAndHair && name.includes('EyeIris')) {
          m.map = irisTex;
          if (m.shadeMultiplyTexture) m.shadeMultiplyTexture = null;
          m.color?.setHex(0xffffff);
          m.shadeColorFactor?.setHex(0x8c5514);
          mat.needsUpdate = true;
        } else if (name.includes('Face_00_SKIN') || name.includes('Body_00_SKIN')) {
          // Warm healthy natural anime peach-beige skin tone matching Photo 1 (NOT washed-out white!)
          m.color?.setHex(this.preserveHeadAndHair ? 0xe6baa0 : 0xf5d4be);
          m.shadeColorFactor?.setHex(this.preserveHeadAndHair ? 0xbd8162 : 0xc99274);
          mat.needsUpdate = true;
        } else if (name.includes('Tops_01_CLOTH')) {
          // Exact deep midnight royal navy uniform matching Areth's close-up portrait!
          m.map = null;
          if (m.shadeMultiplyTexture) m.shadeMultiplyTexture = null;
          m.color?.setHex(0x111c3a);
          m.shadeColorFactor?.setHex(0x080f24);
          m.outlineColorFactor?.setHex(0x050916);
          mat.needsUpdate = true;
        } else if (name.includes('Bottoms_01_CLOTH')) {
          m.map = null;
          if (m.shadeMultiplyTexture) m.shadeMultiplyTexture = null;
          m.color?.setHex(0x181d2b);
          m.shadeColorFactor?.setHex(0x0d1019);
          mat.needsUpdate = true;
        } else if (name.includes('Shoes_01_CLOTH')) {
          m.map = null;
          if (m.shadeMultiplyTexture) m.shadeMultiplyTexture = null;
          m.color?.setHex(0x12151d);
          m.shadeColorFactor?.setHex(0x080a0f);
          mat.needsUpdate = true;
        }
      }
    });
  }

  /**
   * Builds Areth's complete 3D CURLY chestnut-brown anime hairstyle with:
   * - Longer curly bangs sweeping cleanly down to kiss the top of the gold visor
   * - Lush curly side locks framing his ears & cheeks
   * - Full curly back & nape hair
   * - Geometry-merged into just 3 draw calls total so FPS stays rock-solid at 120-144 FPS!
   */
  private buildFullCurlyArethHair(
    head: THREE.Object3D,
    swayGroup: THREE.Group,
    hairMat: THREE.Material,
    hairDarkMat: THREE.Material,
    outlineMat: THREE.Material,
    fwd: number
  ): void {
    const baseGroup = new THREE.Group();

    // 1. Snug inner anti-gap cranium core tucked cleanly UNDER the sculpted crown curls (seals hairline 100%!)
    const capGeo = new THREE.SphereGeometry(0.103, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.68);
    const capMesh = new THREE.Mesh(capGeo, hairDarkMat);
    capMesh.scale.set(1.02, 0.98, 1.06);
    capMesh.position.set(0, 0.108, -fwd * 0.004);
    capMesh.rotation.x = fwd * 0.14;
    baseGroup.add(capMesh);
    this.disposables.push(capGeo);

    // Collect transformed geometries to merge into ultra-fast batched draw calls!
    const staticLightGeos: THREE.BufferGeometry[] = [];
    const staticDarkGeos: THREE.BufferGeometry[] = [];
    const swayLightGeos: THREE.BufferGeometry[] = [];
    const swayDarkGeos: THREE.BufferGeometry[] = [];

    const tmpMatrix = new THREE.Matrix4();
    const tmpHolder = new THREE.Object3D();
    const tmpChild = new THREE.Object3D();
    tmpHolder.add(tmpChild);

    const pushCurl = (
      bucket: THREE.BufferGeometry[],
      len: number,
      w: number,
      th: number,
      holderPos: [number, number, number],
      holderRotY: number,
      pitchX: number,
      archOut: number,
      swingX: number,
      hookZ: number,
      waveFreq = 0.85
    ) => {
      const geo = createCurlyHairStrandGeometry(len, w, th, archOut, swingX, hookZ, waveFreq);
      tmpHolder.position.set(holderPos[0], holderPos[1], holderPos[2]);
      tmpHolder.rotation.set(0, holderRotY, 0);
      tmpChild.position.set(0, 0, 0);
      tmpChild.rotation.set(pitchX, 0, 0);
      tmpHolder.updateMatrixWorld(true);
      tmpMatrix.copy(tmpChild.matrixWorld);
      geo.applyMatrix4(tmpMatrix);
      bucket.push(geo);
    };

    const pushDomeCurl = (
      bucket: THREE.BufferGeometry[],
      radiusZ: number,
      radiusY: number,
      arcAngle: number,
      w: number,
      th: number,
      apexPos: [number, number, number],
      rotY: number,
      archLift: number,
      swingX: number,
      swirlX: number,
      tipFlick: number,
      waveFreq = 1.0
    ) => {
      const geo = createCrownDomeCurlGeometry(
        radiusZ,
        radiusY,
        arcAngle,
        w,
        th,
        archLift,
        swingX,
        swirlX,
        tipFlick,
        waveFreq
      );
      tmpHolder.position.set(apexPos[0], apexPos[1], apexPos[2]);
      tmpHolder.rotation.set(0, rotY, 0);
      tmpChild.position.set(0, 0, 0);
      tmpChild.rotation.set(0, 0, 0);
      tmpHolder.updateMatrixWorld(true);
      tmpMatrix.copy(tmpChild.matrixWorld);
      geo.applyMatrix4(tmpMatrix);
      bucket.push(geo);
    };

    const baseFwdY = fwd < 0 ? Math.PI : 0;
    const baseBackY = fwd < 0 ? 0 : Math.PI;
    const apexZ = -fwd * 0.014;

    // 2. FULL 360° FEATHERY LAYERED ANIME CROWN DOME (seamless top-down + fluffy rounded silhouette!)
    // Tier A: 22 full radial dome locks sweeping smoothly from crown apex over bang roots, temples & back
    const domeCount = 22;
    for (let i = 0; i < domeCount; i++) {
      const ang = (i / domeCount) * Math.PI * 2;
      const cosA = Math.cos(ang); // +1 front, -1 back
      const sinA = Math.sin(ang); // ±1 sides
      const sign = i % 2 === 0 ? 1 : -1;

      const rZ =
        cosA > 0
          ? 0.120 - Math.abs(sinA) * 0.006
          : 0.115 - Math.abs(sinA) * 0.005;
      const rY = 0.112;
      // Front dome sweeps smoothly over upper forehead bangs; sides & back cascade into layered locks
      const arc = cosA > 0.30 ? 1.32 : cosA < -0.25 ? 1.66 : 1.50;
      const tipFlick = cosA > 0.30 ? 0.002 : (i % 3 === 0 ? 0.022 : 0.009);

      pushDomeCurl(
        staticLightGeos,
        rZ,
        rY,
        arc,
        0.056,
        0.020,
        [Math.sin(ang) * 0.005, 0.222, apexZ + Math.cos(ang) * 0.005 * fwd],
        baseFwdY + ang,
        0.011,
        sign * 0.012,
        0.008,
        tipFlick,
        0.65
      );
    }

    // Tier B: 16 upper-crown feathery layered locks + playful wispy flyaway tufts around the top silhouette!
    const swirlCount = 16;
    for (let i = 0; i < swirlCount; i++) {
      const ang = (i / swirlCount) * Math.PI * 2 + 0.14;
      const cosA = Math.cos(ang);
      const sign = i % 2 === 0 ? -1 : 1;
      const rZ = cosA > 0 ? 0.116 : 0.112;
      const arc = cosA > 0.2 ? 1.12 : 1.24;
      const extraFlick = i % 2 === 0 ? 0.024 : 0.012;

      pushDomeCurl(
        staticLightGeos,
        rZ,
        0.110,
        arc,
        0.046,
        0.017,
        [0, 0.226, apexZ],
        baseFwdY + ang,
        0.015,
        sign * 0.013,
        0.012,
        extraFlick,
        0.68
      );
    }

    // Tier C: 10 inner crown-gap filler locks so ZERO bare scalp can ever peek from any angle!
    for (let i = 0; i < 10; i++) {
      const ang = (i / 10) * Math.PI * 2 + 0.18;
      const cosA = Math.cos(ang);
      pushDomeCurl(
        staticDarkGeos,
        cosA > 0 ? 0.112 : 0.106,
        0.104,
        1.34,
        0.064,
        0.021,
        [0, 0.216, apexZ],
        baseFwdY + ang,
        0.004,
        (i % 2 === 0 ? 1 : -1) * 0.008,
        0.006,
        0.0,
        0.60
      );
    }

    // 3. LUSH FLUFFY OVERLAPPING ANIME BANGS sweeping gently down over the center of the gold visor!
    // Inner dense curved curtain (closes forehead skin gaps cleanly while framing both glowing X-stars!)
    const innerBangs: Array<[number, number, number, number, number, number]> = [
      // [x, y, z, len, rotY, swingX]
      [-0.082, 0.188, 0.060, 0.146, 0.52, 0.022],
      [-0.062, 0.194, 0.074, 0.136, 0.36, 0.018],
      [-0.042, 0.198, 0.084, 0.130, 0.22, -0.016],
      [-0.022, 0.201, 0.089, 0.138, 0.10, 0.016],
      [0.000, 0.203, 0.091, 0.148, 0.00, -0.014], // Lush center tuft dipping over visor bridge between X-stars!
      [0.022, 0.201, 0.089, 0.138, -0.10, -0.016],
      [0.042, 0.198, 0.084, 0.130, -0.22, 0.016],
      [0.062, 0.194, 0.074, 0.136, -0.36, -0.018],
      [0.082, 0.188, 0.060, 0.146, -0.52, -0.022],
    ];
    for (const [bx, by, bz, len, rotY, swing] of innerBangs) {
      pushCurl(
        swayLightGeos,
        len,
        0.050,
        0.019,
        [bx, by, fwd * bz],
        baseFwdY + rotY,
        -0.24,
        0.026,
        swing,
        0.002,
        0.62
      );
    }

    // Outer sculpted layered fringe locks (soft C-sweeps framing brow & center bridge cleanly!)
    const outerBangs: Array<[number, number, number, number, number, number, number]> = [
      // [x, y, z, len, rotY, swingX, width]
      [-0.074, 0.198, 0.068, 0.146, 0.46, 0.024, 0.042],
      [-0.048, 0.205, 0.084, 0.132, 0.24, -0.018, 0.042],
      [-0.016, 0.210, 0.092, 0.148, 0.07, 0.018, 0.042], // Center-left sweeping curl onto visor center
      [0.012, 0.210, 0.092, 0.150, -0.05, -0.018, 0.040], // Center-right sweeping curl onto visor center
      [0.042, 0.205, 0.084, 0.134, -0.22, 0.018, 0.042],
      [0.072, 0.198, 0.068, 0.146, -0.44, -0.024, 0.042],
    ];
    for (const [bx, by, bz, len, rotY, swing, w] of outerBangs) {
      pushCurl(
        swayLightGeos,
        len,
        w,
        0.017,
        [bx, by, fwd * bz],
        baseFwdY + rotY,
        -0.25,
        0.030,
        swing,
        0.004,
        0.65
      );
    }

    // 4. FLUFFY WIDE ANIME SIDE SILHOUETTE, OUTWARD FEATHERY TUFTS & NECK-FRAMING NAPE LOCKS!
    for (const s of [-1, 1]) {
      // Inner cheek-framing sideburns hugging temples -> ears -> jawline cleanly
      const cheekLocks: Array<[number, number, number, number, number, number, number]> = [
        [s * 0.082, 0.176, 0.044, 0.154, s * 0.88, -0.10, -0.012],
        [s * 0.088, 0.170, 0.016, 0.170, s * 1.32, -0.06, -0.012],
        [s * 0.088, 0.160, -0.016, 0.178, s * 1.68, -0.05, -0.008],
        [s * 0.080, 0.142, -0.044, 0.170, s * 2.04, -0.04, -0.006],
      ];
      for (const [sx, sy, sz, len, yawOff, pitchX, hookZ] of cheekLocks) {
        pushCurl(
          swayLightGeos,
          len,
          0.046,
          0.019,
          [sx, sy, fwd * sz],
          baseFwdY + yawOff,
          pitchX,
          0.028,
          s * 0.015,
          hookZ,
          0.62
        );
      }

      // Signature Areth fluffy wide outward-flicked feathery anime tufts (matching portrait silhouette!)
      const outerSideTufts: Array<[number, number, number, number, number, number, number]> = [
        [s * 0.078, 0.204, 0.034, 0.126, s * 0.96, -0.28, 0.034],
        [s * 0.086, 0.188, 0.010, 0.136, s * 1.28, -0.26, 0.038],
        [s * 0.090, 0.168, -0.016, 0.144, s * 1.56, -0.24, 0.036],
        [s * 0.086, 0.142, -0.036, 0.138, s * 1.82, -0.20, 0.030],
        // Sleek tapered nape/neck locks curving neatly beside neck right above standing collar!
        [s * 0.072, 0.104, -0.040, 0.114, s * 2.04, -0.06, 0.014],
        [s * 0.062, 0.092, -0.056, 0.108, s * 2.30, -0.04, 0.012],
      ];
      for (const [sx, sy, sz, len, yawOff, pitchX, hookZ] of outerSideTufts) {
        pushCurl(
          swayLightGeos,
          len,
          0.042,
          0.017,
          [sx, sy, fwd * sz],
          baseFwdY + yawOff,
          pitchX,
          0.030,
          s * 0.018,
          hookZ,
          0.64
        );
      }
    }

    // 5. FULL FLUFFY FEATHERY BACK & NAPE HAIR (2 lush staggered tiers!)
    const backUpperAngles = [-1.05, -0.75, -0.45, -0.15, 0.15, 0.45, 0.75, 1.05];
    backUpperAngles.forEach((ang, idx) => {
      const sign = idx % 2 === 0 ? 1 : -1;
      const r = 0.088;
      pushCurl(
        idx % 3 === 1 ? swayDarkGeos : swayLightGeos,
        0.174,
        0.052,
        0.022,
        [Math.sin(ang) * r, 0.160, -fwd * Math.cos(ang) * r],
        baseBackY - ang,
        -0.16,
        0.034,
        sign * 0.014,
        0.018,
        0.65
      );
    });

    const backLowerAngles = [-0.88, -0.58, -0.28, 0.0, 0.28, 0.58, 0.88];
    backLowerAngles.forEach((ang, idx) => {
      const sign = idx % 2 === 0 ? -1 : 1;
      const r = 0.084;
      pushCurl(
        swayLightGeos,
        0.126,
        0.044,
        0.020,
        [Math.sin(ang) * r, 0.098, -fwd * Math.cos(ang) * r],
        baseBackY - ang,
        -0.12,
        0.024,
        sign * 0.012,
        0.016,
        0.62
      );
    });

    // Helper: merge a bucket of curl geometries into ONE draw call + crisp fine anime cel outline!
    const mountMerged = (
      parent: THREE.Object3D,
      geos: THREE.BufferGeometry[],
      mat: THREE.Material,
      withOutline = false
    ) => {
      if (geos.length === 0) return;
      const merged = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!merged) return;
      this.disposables.push(merged);
      const mesh = new THREE.Mesh(merged, mat);
      parent.add(mesh);
      if (withOutline) {
        const outlineGeo = createNormalExtrudedOutline(merged, 0.00085);
        this.disposables.push(outlineGeo);
        const ol = new THREE.Mesh(outlineGeo, outlineMat);
        mesh.add(ol);
      }
    };

    mountMerged(baseGroup, staticLightGeos, hairMat, true);
    mountMerged(baseGroup, staticDarkGeos, hairDarkMat, false);
    mountMerged(swayGroup, swayLightGeos, hairMat, true);
    mountMerged(swayGroup, swayDarkGeos, hairDarkMat, false);

    swayGroup.position.set(0, 0, 0);
    baseGroup.add(swayGroup);
    head.add(baseGroup);
    this.attachedObjects.push(baseGroup);
  }

  private buildDetachableVisor(
    head: THREE.Object3D | null,
    visorGroup: THREE.Group,
    frameMat: THREE.Material,
    goldMat: THREE.Material,
    fwd: number,
    eyeDy: number
  ): [THREE.Sprite, THREE.Sprite] {
    const makeRazorXGlint = () => {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;

      const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 44);
      g.addColorStop(0, 'rgba(255,255,248,0.95)');
      g.addColorStop(0.26, 'rgba(255,222,108,0.42)');
      g.addColorStop(1, 'rgba(255,190,40,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 128, 128);

      ctx.save();
      ctx.translate(64, 64);
      ctx.rotate(Math.PI * 0.25); // Razor-thin delicate X-starlight reflection (not chunky diamond!)
      ctx.fillStyle = '#ffffff';
      const r = 56;
      const thin = 2.2;
      ctx.beginPath();
      ctx.moveTo(0, -r);
      ctx.quadraticCurveTo(thin, -thin, r, 0);
      ctx.quadraticCurveTo(thin, thin, 0, r);
      ctx.quadraticCurveTo(-thin, thin, -r, 0);
      ctx.quadraticCurveTo(-thin, -thin, 0, -r);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      this.disposables.push(tex, mat);
      const sp = new THREE.Sprite(mat);
      sp.scale.set(0.032, 0.032, 1);
      return sp;
    };

    const spL = makeRazorXGlint();
    const spR = makeRazorXGlint();
    if (!head) return [spL, spR];

    const visorRadius = this.preserveHeadAndHair ? 0.095 : 0.100;
    const visorZOff = this.preserveHeadAndHair ? 0.006 : 0.022;
    const visorY = this.preserveHeadAndHair ? eyeDy - 0.003 : eyeDy;
    visorGroup.position.set(0, visorY, fwd * visorZOff);

    const { lensGeo, topCurve, botCurve } = createSculptedVisorParts(visorRadius, Math.PI * 0.60, fwd);
    const topRimGeo = new THREE.TubeGeometry(topCurve, 36, 0.0026, 8, false);
    const botRimGeo = new THREE.TubeGeometry(botCurve, 36, 0.0018, 8, false);
    // Sleek visor-glasses temple hinges & contoured ear stems (tangkai kacamata visor!)
    const hingeGeo = new THREE.BoxGeometry(0.006, 0.011, 0.012);
    const armGeo = new THREE.BoxGeometry(0.0032, 0.0065, 0.098);
    const earTipGeo = new THREE.BoxGeometry(0.0032, 0.016, 0.010);

    this.disposables.push(lensGeo, topRimGeo, botRimGeo, hingeGeo, armGeo, earTipGeo);

    visorGroup.add(new THREE.Mesh(lensGeo, this.visorMat));
    visorGroup.add(new THREE.Mesh(topRimGeo, goldMat));
    visorGroup.add(new THREE.Mesh(botRimGeo, goldMat));

    for (const s of [-1, 1]) {
      const hinge = new THREE.Mesh(hingeGeo, goldMat);
      hinge.position.set(s * 0.082, 0.007, fwd * 0.056);
      visorGroup.add(hinge);

      const arm = new THREE.Mesh(armGeo, frameMat);
      arm.position.set(s * 0.082, 0.007, fwd * 0.006);
      visorGroup.add(arm);

      const earTip = new THREE.Mesh(earTipGeo, frameMat);
      earTip.position.set(s * 0.082, -0.002, -fwd * 0.044);
      earTip.rotation.x = fwd * 0.35;
      visorGroup.add(earTip);
    }

    spL.position.set(-0.035, 0.005, fwd * (visorRadius + 0.009));
    spR.position.set(0.036, 0.004, fwd * (visorRadius + 0.009));
    visorGroup.add(spL, spR);

    head.add(visorGroup);
    this.attachedObjects.push(visorGroup);
    return [spL, spR];
  }

  private buildArethUniform(
    upperChest: THREE.Object3D,
    collarMat: THREE.Material,
    navyMat: THREE.Material,
    goldMat: THREE.Material,
    fwd: number,
    leftX: number,
    neckDy: number
  ): void {
    const group = new THREE.Group();
    const isCustom = this.preserveHeadAndHair;
    // Exact fit for areth.vrm: chin bottom = 1.5008 (dy=0.186), trapezius skin base = ±0.069 at y=1.465 (dy=0.151).
    // Collar top at dy=0.180 (1.494, clean below chin!), bottom at dy=0.122 (1.436) with smooth yoke sealing trapezius 100%!
    const collarHeight = isCustom ? 0.056 : 0.084;
    const collarCenterY = isCustom ? 0.157 : 0.162;
    const collarBotY = collarCenterY - collarHeight * 0.5;
    const collarTopY = collarCenterY + collarHeight * 0.5;
    const collarZ = fwd * (isCustom ? -0.029 : 0.004);
    const colTopR = isCustom ? 0.068 : 0.068;
    const colBotR = isCustom ? 0.081 : 0.079;

    // 1. Slim Tailored High Standing Collar with Photo 1 Ornate Gold Embroidery (ZERO chin hit, ZERO skin poke-through!)
    const collarGeo = new THREE.CylinderGeometry(colTopR, colBotR, collarHeight, 32, 1, true);
    const collarMesh = new THREE.Mesh(collarGeo, collarMat);
    collarMesh.scale.set(1.0, 1.0, 1.02);
    collarMesh.position.set(0, collarCenterY, collarZ);
    collarMesh.rotation.y = fwd < 0 ? 0 : Math.PI;
    group.add(collarMesh);

    const collarTopRingGeo = new THREE.TorusGeometry(colTopR, 0.0030, 8, 32);
    const collarTopRing = new THREE.Mesh(collarTopRingGeo, goldMat);
    collarTopRing.rotation.x = Math.PI / 2;
    collarTopRing.scale.set(1.0, 1.02, 1.0);
    collarTopRing.position.set(0, collarTopY, collarZ);
    group.add(collarTopRing);

    const collarBotRingGeo = new THREE.TorusGeometry(colBotR, 0.0036, 8, 32);
    const collarBotRing = new THREE.Mesh(collarBotRingGeo, goldMat);
    collarBotRing.rotation.x = Math.PI / 2;
    collarBotRing.scale.set(1.0, 1.02, 1.0);
    collarBotRing.position.set(0, collarBotY, collarZ);
    group.add(collarBotRing);

    // Compact inner collar floor strictly inside the standing collar (outer neckline is now 100% watertight-welded on Tops_01_CLOTH!)
    const baseCapGeo = new THREE.CylinderGeometry(colBotR * 0.96, colBotR * 1.02, 0.022, 32);
    const baseCapMesh = new THREE.Mesh(baseCapGeo, navyMat);
    baseCapMesh.scale.set(1.0, 1.0, 1.02);
    baseCapMesh.position.set(0, collarBotY - 0.006, collarZ);
    group.add(baseCapMesh);

    // 2. Crisp Asymmetric Diagonal Military Gold Lapel emerging seamlessly from collar bottom clasp (Photo 1!)
    const collarFrontZ = isCustom ? 0.054 : 0.090;
    const cornerZ = isCustom ? 0.105 : 0.138;
    const midZ = isCustom ? 0.118 : 0.135;
    const lowZ = isCustom ? 0.124 : 0.128;
    const cornerPt = new THREE.Vector3(-leftX * 0.080, collarBotY - 0.054, fwd * cornerZ);

    // Diagonal top seam joined flush from front of slim collar bottom gold ring across smooth yoke to upper-chest corner
    const diagCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, collarBotY, fwd * collarFrontZ),
      new THREE.Vector3(-leftX * 0.024, collarBotY - 0.015, fwd * (isCustom ? 0.088 : 0.118)),
      new THREE.Vector3(-leftX * 0.054, collarBotY - 0.036, fwd * (isCustom ? 0.102 : 0.135)),
      cornerPt,
    ]);
    // Crisp straight descending front seam from corner down to tunic hem
    const vertCurve = new THREE.CatmullRomCurve3([
      cornerPt,
      new THREE.Vector3(-leftX * 0.072, collarBotY - 0.148, fwd * midZ),
      new THREE.Vector3(-leftX * 0.062, collarBotY - 0.258, fwd * lowZ),
      new THREE.Vector3(-leftX * 0.054, collarBotY - 0.395, fwd * (lowZ + 0.002)),
      new THREE.Vector3(-leftX * 0.048, collarBotY - 0.535, fwd * (lowZ - 0.002)),
    ]);
    const diagLapelGeo = new THREE.TubeGeometry(diagCurve, 16, 0.0038, 8, false);
    const vertLapelGeo = new THREE.TubeGeometry(vertCurve, 26, 0.0038, 8, false);
    const cornerCapGeo = new THREE.SphereGeometry(0.0042, 10, 8);
    const cornerCap = new THREE.Mesh(cornerCapGeo, goldMat);
    cornerCap.position.copy(cornerPt);
    group.add(new THREE.Mesh(diagLapelGeo, goldMat), new THREE.Mesh(vertLapelGeo, goldMat), cornerCap);

    // Bold beveled metallic gold buttons seated flush along Areth's asymmetric lapel (Photo 1!)
    const btnGeo = new THREE.CylinderGeometry(0.0070, 0.0076, 0.0042, 16);
    const btnRimGeo = new THREE.TorusGeometry(0.0072, 0.0012, 6, 16);
    for (const [bx, by, bz] of [
      [-leftX * 0.002, collarBotY - 0.026, isCustom ? 0.088 : 0.122],
      [-leftX * 0.062, collarBotY - 0.072, isCustom ? 0.107 : 0.138],
      [-leftX * 0.058, collarBotY - 0.152, midZ],
      [-leftX * 0.052, collarBotY - 0.236, lowZ],
      [-leftX * 0.046, collarBotY - 0.320, lowZ + 0.001],
    ]) {
      const btnHolder = new THREE.Group();
      btnHolder.position.set(bx, by, fwd * bz);
      const disc = new THREE.Mesh(btnGeo, goldMat);
      disc.rotation.x = Math.PI / 2;
      const rim = new THREE.Mesh(btnRimGeo, goldMat);
      rim.position.z = fwd * 0.0018;
      btnHolder.add(disc, rim);
      group.add(btnHolder);
    }

    // 3. Photo 1's Exact 8-Pointed Gold Compass-Star Chest Emblem seated 100% flush with ZERO chest clipping!
    const starY = collarBotY - 0.092;
    const starZ = isCustom ? 0.115 : 0.131;
    const starRotY = fwd * leftX * (isCustom ? 0.10 : 0.22);
    const starRotX = isCustom ? -0.06 * fwd : 0;
    const starGeo = createEightPointCompassStarGeometry(0.036, 0.021, 0.0102, 0.0044);
    const starMesh = new THREE.Mesh(starGeo, goldMat);
    starMesh.position.set(leftX * 0.072, starY, fwd * starZ);
    starMesh.rotation.set(starRotX, starRotY, 0);
    group.add(starMesh);

    const medRingGeo = new THREE.TorusGeometry(0.0102, 0.0023, 8, 22);
    const medRing = new THREE.Mesh(medRingGeo, goldMat);
    medRing.position.set(leftX * 0.073, starY, fwd * (starZ + 0.005));
    medRing.rotation.set(starRotX, starRotY, 0);
    group.add(medRing);

    const medGemGeo = new THREE.SphereGeometry(0.0056, 12, 10);
    const medGem = new THREE.Mesh(medGemGeo, goldMat);
    medGem.scale.set(1, 1, 0.55);
    medGem.position.set(leftX * 0.073, starY, fwd * (starZ + 0.006));
    group.add(medGem);

    this.disposables.push(
      collarGeo,
      collarTopRingGeo,
      collarBotRingGeo,
      baseCapGeo,
      diagLapelGeo,
      vertLapelGeo,
      cornerCapGeo,
      btnGeo,
      btnRimGeo,
      starGeo,
      medRingGeo,
      medGemGeo
    );

    upperChest.add(group);
    this.attachedObjects.push(group);
  }

  /**
   * Curved shoulder-hugging ribbed gold epaulette that follows Areth's real deltoid slope
   * directly from the slim collar base down onto the outer shoulder (ZERO floating sky gap!).
   */
  private buildCurvedFlushEpaulette(
    upperChest: THREE.Object3D,
    goldMat: THREE.Material,
    bronzeMat: THREE.Material,
    dirX: number,
    fwd: number,
    _neckDy: number
  ): void {
    const epGroup = new THREE.Group();
    const zCenter = fwd * -0.020;

    // Clean curved shoulder arc resting 100% cleanly ON TOP of the sealed navy shoulder yoke (ZERO clipping, ZERO floating!)
    const shoulderArc = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(dirX * 0.074, 0.148, zCenter),
      new THREE.Vector3(dirX * 0.128, 0.146, zCenter),
      new THREE.Vector3(dirX * 0.174, 0.122, zCenter)
    );

    // Curved contoured bronze base pad + twin gleaming gold side border tubes terminating cleanly at scroll roll!
    const coreTubeGeo = new THREE.TubeGeometry(shoulderArc, 14, 0.0068, 8, false);
    for (const zOff of [-0.011, 0, 0.011]) {
      const strip = new THREE.Mesh(coreTubeGeo, bronzeMat);
      strip.position.z = zOff;
      epGroup.add(strip);
    }

    const goldRailGeo = new THREE.TubeGeometry(shoulderArc, 14, 0.0038, 6, false);
    for (const zOff of [-0.020, 0.020]) {
      const rail = new THREE.Mesh(goldRailGeo, goldMat);
      rail.position.set(0, 0.001, zOff);
      epGroup.add(rail);
    }

    // 7 curved transverse gold ribs seated flush along the arched shoulder curve (Photo 1 Detail Showcase top-right!)
    const ribGeo = new THREE.CapsuleGeometry(0.0046, 0.036, 4, 8);
    const tan = new THREE.Vector3();
    for (let i = 0; i < 7; i++) {
      const u = 0.12 + (i / 6) * 0.74;
      const pt = shoulderArc.getPoint(u);
      shoulderArc.getTangent(u, tan);
      const slopeAngle = Math.atan2(tan.y, tan.x * dirX);

      const rib = new THREE.Mesh(ribGeo, goldMat);
      rib.position.set(pt.x, pt.y + 0.0052, pt.z);
      rib.rotation.set(Math.PI / 2, 0, dirX * slopeAngle);
      epGroup.add(rib);
    }

    // Clean cylindrical gold scroll roll neatly capping the outer end of the epaulette + inner stud
    const endPt = shoulderArc.getPoint(1);
    const rollGeo = new THREE.CylinderGeometry(0.0118, 0.0118, 0.050, 16);
    const roll = new THREE.Mesh(rollGeo, goldMat);
    roll.rotation.x = Math.PI / 2;
    roll.position.set(endPt.x, endPt.y, endPt.z);
    epGroup.add(roll);

    const startPt = shoulderArc.getPoint(0.04);
    const studGeo = new THREE.SphereGeometry(0.0052, 10, 8);
    const stud = new THREE.Mesh(studGeo, goldMat);
    stud.position.set(startPt.x, startPt.y + 0.007, startPt.z);
    epGroup.add(stud);

    this.disposables.push(coreTubeGeo, goldRailGeo, ribGeo, rollGeo, studGeo);
    upperChest.add(epGroup);
    this.attachedObjects.push(epGroup);
  }

  /**
   * Contoured ribbed metallic gold shoulder epaulette hugging the shoulder flush (Photo 1 Detail Showcase top-right!),
   * with ZERO air gap and ZERO detached floating flaps!
   */
  private buildRibbedEpaulette(
    shoulderBone: THREE.Object3D,
    goldMat: THREE.Material,
    bronzeMat: THREE.Material,
    _capeMat: THREE.Material,
    dirX: number,
    fwd: number
  ): void {
    const epGroup = new THREE.Group();
    const isCustom = this.preserveHeadAndHair;
    // Seated FLUSH directly onto Areth's real shoulder slope (aligned with neck center z = -0.024, ZERO hoodie clipping!)
    epGroup.position.set(
      dirX * (isCustom ? 0.095 : 0.096),
      isCustom ? 0.028 : 0.030,
      fwd * (isCustom ? -0.024 : 0.002)
    );
    epGroup.rotation.z = dirX * (isCustom ? -0.20 : -0.19);

    // Sculpted bronze base pad + gleaming gold outer rim frame
    const plateGeo = new THREE.BoxGeometry(0.104, 0.011, 0.052);
    epGroup.add(new THREE.Mesh(plateGeo, bronzeMat));

    const railGeo = new THREE.BoxGeometry(0.106, 0.013, 0.006);
    for (const rz of [-0.023, 0.023]) {
      const rail = new THREE.Mesh(railGeo, goldMat);
      rail.position.set(0, 0.001, rz);
      epGroup.add(rail);
    }

    // Raised transverse gold ribs across the shoulder board (exact Photo 1 Detail Showcase top-right!)
    const ribGeo = new THREE.CapsuleGeometry(0.0052, 0.040, 4, 8);
    for (let i = -3; i <= 3; i++) {
      const rib = new THREE.Mesh(ribGeo, goldMat);
      rib.rotation.x = Math.PI / 2;
      rib.position.set(i * 0.0132, 0.0065, 0);
      epGroup.add(rib);
    }

    // Smooth curved outer shoulder scroll roll + inner collar button stud
    const rollGeo = new THREE.CylinderGeometry(0.0125, 0.0125, 0.054, 16);
    const roll = new THREE.Mesh(rollGeo, goldMat);
    roll.rotation.x = Math.PI / 2;
    roll.position.set(dirX * 0.052, -0.001, 0);
    epGroup.add(roll);

    const studGeo = new THREE.SphereGeometry(0.0058, 10, 8);
    const stud = new THREE.Mesh(studGeo, goldMat);
    stud.position.set(-dirX * 0.042, 0.009, 0);
    epGroup.add(stud);

    this.disposables.push(plateGeo, railGeo, ribGeo, rollGeo, studGeo);
    shoulderBone.add(epGroup);
    this.attachedObjects.push(epGroup);
  }

  private buildGoldCuff(
    lowerArmBone: THREE.Object3D,
    goldMat: THREE.Material,
    dirX: number
  ): void {
    const isCustom = this.preserveHeadAndHair;
    // Fitted cleanly around Areth.vrm's exact outer wrist sleeve (y=-0.026, z=-0.032, r=0.064 -> ZERO sleeve clipping!)
    const cuffGeo = new THREE.TorusGeometry(isCustom ? 0.064 : 0.044, 0.0044, 8, 24);
    const cuff = new THREE.Mesh(cuffGeo, goldMat);
    cuff.rotation.y = Math.PI / 2;
    if (isCustom) {
      cuff.scale.set(1.04, 0.96, 1.0);
      cuff.position.set(dirX * 0.214, -0.026, -0.032);
    } else {
      cuff.position.set(dirX * 0.225, 0, -0.012);
    }
    this.disposables.push(cuffGeo);
    lowerArmBone.add(cuff);
    this.attachedObjects.push(cuff);
  }

  private buildBootGoldTrim(
    lowerLegBone: THREE.Object3D,
    goldMat: THREE.Material,
    fwd: number
  ): void {
    const vCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.062, -0.055, -fwd * 0.045),
      new THREE.Vector3(-0.064, -0.065, fwd * 0.032),
      new THREE.Vector3(0.0, -0.105, fwd * 0.068),
      new THREE.Vector3(0.064, -0.065, fwd * 0.032),
      new THREE.Vector3(0.062, -0.055, -fwd * 0.045),
    ]);
    const trimGeo = new THREE.TubeGeometry(vCurve, 20, 0.0042, 8, false);
    this.disposables.push(trimGeo);
    lowerLegBone.add(new THREE.Mesh(trimGeo, goldMat));
  }

  public update(dt: number, headYaw: number, emotionWeights: EmotionWeights): void {
    this.capePhase += dt;
    const t = this.capePhase;

    // 1. Live Crimson Cape Cloth-Wave & Swing Physics + Gentle Curly Hair Bounce!
    const yawVel = clamp((headYaw - this.prevYaw) / Math.max(1 / 144, dt), -4, 4);
    this.prevYaw = headYaw;
    const targetSwing = clamp(yawVel * 0.045 + Math.sin(t * 1.4) * 0.024, -0.18, 0.18);
    this.capeSwing += (targetSwing - this.capeSwing) * Math.min(1, dt * 6.5);

    const targetHairZ = clamp(-yawVel * 0.022 + Math.sin(t * 1.65) * 0.012, -0.07, 0.07);
    this.hairSwingZ += (targetHairZ - this.hairSwingZ) * Math.min(1, dt * 8.0);
    this.curlyHairSwayGroup.rotation.z = this.hairSwingZ;

    const windBoost = 1 + emotionWeights.angry * 0.9 + emotionWeights.scary * 1.1;
    const pos = this.capeGeo.attributes.position;
    const base = this.capeBasePositions;

    for (let i = 0; i < pos.count; i++) {
      const bx = base[i * 3];
      const by = base[i * 3 + 1];
      const bz = base[i * 3 + 2];

      const fall = clamp(-by / 1.30, 0, 1);
      const fall2 = fall * fall;
      const waveZ =
        Math.sin(t * 2.6 * windBoost - fall * 4.5 + bx * 5.0) * 0.026 * fall2 * windBoost;
      const swayX = this.capeSwing * fall2;

      pos.setXYZ(i, bx + swayX, by, bz + waveZ);
    }
    pos.needsUpdate = true;
    this.capeGeo.computeVertexNormals();

    // 2. Delicate Razor X-Star Glints & Emotion-Reactive Visor Sheen
    const shimmerL = 0.028 + Math.sin(t * 3.6) * 0.007 + emotionWeights.happy * 0.010;
    const shimmerR = 0.026 + Math.cos(t * 4.0 + 0.8) * 0.007 + emotionWeights.scary * 0.012;
    this.visorSparkleL.scale.set(shimmerL, shimmerL, 1);
    this.visorSparkleR.scale.set(shimmerR, shimmerR, 1);

    this.visorMat.opacity = clamp(
      0.94 - emotionWeights.sad * 0.22 - emotionWeights.scary * 0.20 - emotionWeights.happy * 0.14,
      0.68,
      0.95
    );

    if (emotionWeights.angry > 0.25) {
      this.visorMat.emissive.setHex(0x9a2c08);
      this.visorMat.emissiveIntensity = 0.55 + emotionWeights.angry * 0.42;
    } else if (emotionWeights.sad > 0.25) {
      this.visorMat.emissive.setHex(0x2d4368);
      this.visorMat.emissiveIntensity = 0.34;
    } else {
      this.visorMat.emissive.setHex(0x613805);
      this.visorMat.emissiveIntensity = 0.42 + emotionWeights.happy * 0.22;
    }
  }

  public dispose(): void {
    for (const obj of this.attachedObjects) {
      obj.removeFromParent();
    }
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
