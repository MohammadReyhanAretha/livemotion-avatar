import * as THREE from 'three';
import {
  frameLerpAlpha,
  smoothstep,
} from '../mocap/OneEuroFilter';
import { MocapFrame, Vec3 } from '../types/mocap';

export interface IAvatarController {
  readonly kind: 'vrm';
  readonly name: string;
  readonly root: THREE.Object3D;
  applyMocap(frame: MocapFrame, dt: number): void;
  getHeadWorldPosition(target: THREE.Vector3): THREE.Vector3;
  setVisorVisible?(visible: boolean): void;
  dispose(): void;
}

const _worldDir = new THREE.Vector3();
const _localDir = new THREE.Vector3();
const _invParentQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

/**
 * Aims a bone whose rest direction in local space is `restLocalAxis` (e.g. +X or -X)
 * so that it points along `desiredAvatarDir` (in avatar-root space), given its parent's
 * current orientation in avatar-root space.
 */
export function computeLocalBoneQuatFromDirection(
  restLocalAxis: THREE.Vector3,
  desiredAvatarDir: Vec3,
  parentAvatarQuat: THREE.Quaternion,
  outQuat: THREE.Quaternion
): THREE.Quaternion {
  _worldDir.set(desiredAvatarDir.x, desiredAvatarDir.y, desiredAvatarDir.z);
  if (_worldDir.lengthSq() < 1e-6) {
    return outQuat.identity();
  }
  _worldDir.normalize();

  _invParentQuat.copy(parentAvatarQuat).invert();
  _localDir.copy(_worldDir).applyQuaternion(_invParentQuat).normalize();

  const dot = restLocalAxis.dot(_localDir);
  if (dot < -0.9995) {
    _targetQuat.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI);
  } else {
    _targetQuat.setFromUnitVectors(restLocalAxis, _localDir);
  }

  return outQuat.copy(_targetQuat);
}

/**
 * Per-joint Quaternion Slerp smoother with:
 * - Angular dead-zone (default 0.015 rad) so bones stay 100% still at rest
 * - Velocity-based damping (slow movement = extra silky, fast movement = responsive)
 * - Smooth ease-in / ease-out curve on angular speed
 * - Respects the user's Smoothing slider (0..1, default 0.7)
 */
export class SmoothJointQuat {
  public readonly current = new THREE.Quaternion();
  private readonly intermediate = new THREE.Quaternion();
  private initialized = false;

  constructor(
    private readonly jointSpeedScale = 1.0,
    private readonly deadZoneRad = 0.015
  ) {}

  public reset(q?: THREE.Quaternion): void {
    if (q) {
      this.current.copy(q);
      this.intermediate.copy(q);
      this.initialized = true;
    } else {
      this.current.identity();
      this.intermediate.identity();
      this.initialized = false;
    }
  }

  public update(
    target: THREE.Quaternion,
    dt: number,
    smoothing: number
  ): THREE.Quaternion {
    if (!this.initialized) {
      this.current.copy(target);
      this.intermediate.copy(target);
      this.initialized = true;
      return this.current;
    }

    const angle = this.current.angleTo(target);
    // Dead-zone: ignore micro-jitter below threshold
    const activeDeadZone = this.deadZoneRad * (0.35 + smoothing * 0.95);
    if (angle <= activeDeadZone) {
      return this.current;
    }

    // Smooth ease-in / ease-out ramp based on angular displacement (velocity proxy)
    const speedRatio = smoothstep(activeDeadZone, 0.55, angle);

    // At smoothing=0.7: slow motion ~0.07/frame (silky), fast motion ~0.28/frame (fluid & responsive)
    const s = Math.max(0, Math.min(1, smoothing));
    const slowBase = (0.36 - s * 0.30) * this.jointSpeedScale; // s=0.7 -> 0.15 * scale
    const fastBase = (0.68 - s * 0.38) * this.jointSpeedScale; // s=0.7 -> 0.41 * scale
    const baseAt60 = Math.max(0.03, Math.min(0.75, slowBase + (fastBase - slowBase) * speedRatio));

    // Double-stage Slerp creates natural ease-in / ease-out deceleration without snapping
    const alpha1 = frameLerpAlpha(Math.min(0.85, baseAt60 * 1.35), dt);
    const alpha2 = frameLerpAlpha(baseAt60, dt);

    this.intermediate.slerp(target, alpha1);
    this.current.slerp(this.intermediate, alpha2);
    return this.current;
  }
}

/**
 * Exponential position Lerp (base 0.18 at 60fps when smoothing = 0.7) with 3D dead-zone.
 */
export class SmoothPositionVec3 {
  public readonly current = new THREE.Vector3();
  private readonly intermediate = new THREE.Vector3();
  private initialized = false;

  constructor(private readonly deadZone = 0.015) {}

  public reset(v?: THREE.Vector3): void {
    if (v) {
      this.current.copy(v);
      this.intermediate.copy(v);
      this.initialized = true;
    } else {
      this.current.set(0, 0, 0);
      this.intermediate.set(0, 0, 0);
      this.initialized = false;
    }
  }

  public update(
    targetX: number,
    targetY: number,
    targetZ: number,
    dt: number,
    smoothing: number
  ): THREE.Vector3 {
    if (!this.initialized) {
      this.current.set(targetX, targetY, targetZ);
      this.intermediate.set(targetX, targetY, targetZ);
      this.initialized = true;
      return this.current;
    }

    const dx = targetX - this.current.x;
    const dy = targetY - this.current.y;
    const dz = targetZ - this.current.z;
    const dist = Math.hypot(dx, dy, dz);

    const activeDeadZone = this.deadZone * (0.3 + smoothing * 0.9);
    if (dist <= activeDeadZone) {
      return this.current;
    }

    const speedRatio = smoothstep(activeDeadZone, 0.14, dist);
    // Lerp ~0.18 at default smoothing (0.7), scaled by velocity
    const s = Math.max(0, Math.min(1, smoothing));
    const baseSlow = Math.max(0.05, 0.28 - s * 0.20); // s=0.7 -> 0.14
    const baseFast = Math.max(0.12, 0.42 - s * 0.22); // s=0.7 -> 0.266 (average ~0.18)
    const baseAt60 = baseSlow + (baseFast - baseSlow) * speedRatio;

    const alpha = frameLerpAlpha(baseAt60, dt);
    this.intermediate.set(
      this.intermediate.x + (targetX - this.intermediate.x) * Math.min(0.8, alpha * 1.25),
      this.intermediate.y + (targetY - this.intermediate.y) * Math.min(0.8, alpha * 1.25),
      this.intermediate.z + (targetZ - this.intermediate.z) * Math.min(0.8, alpha * 1.25)
    );
    this.current.lerp(this.intermediate, alpha);
    return this.current;
  }
}
