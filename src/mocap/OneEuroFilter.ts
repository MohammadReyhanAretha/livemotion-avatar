/**
 * One Euro Filter (Casiez et al., 2012) with smooth hysteresis dead-zone
 * and velocity-adaptive damping for jitter-free, low-latency VTuber mocap.
 */

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-6, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Framerate-independent exponential lerp factor equivalent to `baseAt60Fps` at 60Hz.
 */
export function frameLerpAlpha(baseAt60Fps: number, dt: number): number {
  const c = clamp(baseAt60Fps, 0.001, 0.999);
  return 1 - Math.pow(1 - c, clamp(dt, 0.001, 0.1) * 60);
}

/**
 * Applies a smooth dead-zone relative to an anchor value so micro-jitter below
 * `threshold` produces zero movement while transitions above `threshold` ease out
 * continuously without steps or jumps.
 */
export function applySmoothDeadZone(
  anchor: number,
  sample: number,
  threshold: number
): number {
  const delta = sample - anchor;
  const absDelta = Math.abs(delta);
  if (absDelta <= threshold) {
    return anchor;
  }
  // Smooth ramp over [threshold .. threshold * 2.5] to avoid any step discontinuity
  const excess = absDelta - threshold;
  const ramp = smoothstep(threshold, threshold * 2.5, absDelta);
  const adjustedDelta = Math.sign(delta) * (excess + threshold * ramp);
  return anchor + adjustedDelta;
}

class LowPassFilter {
  private initialized = false;
  private y = 0;

  public reset(value = 0): void {
    this.y = value;
    this.initialized = true;
  }

  public clear(): void {
    this.initialized = false;
    this.y = 0;
  }

  public get lastValue(): number {
    return this.y;
  }

  public filter(value: number, alpha: number): number {
    if (!this.initialized) {
      this.initialized = true;
      this.y = value;
      return value;
    }
    this.y = this.y + alpha * (value - this.y);
    return this.y;
  }
}

export class OneEuroFilter {
  private readonly xFilter = new LowPassFilter();
  private readonly dxFilter = new LowPassFilter();
  private initialized = false;
  private lastAnchor = 0;

  constructor(
    public minCutoff = 0.65,
    public beta = 0.35,
    public dCutoff = 1.0,
    public deadZone = 0.015
  ) {}

  private static alpha(cutoff: number, dt: number): number {
    const safeCutoff = Math.max(0.01, cutoff);
    const tau = 1 / (2 * Math.PI * safeCutoff);
    return 1 / (1 + tau / Math.max(1e-4, dt));
  }

  public reset(): void {
    this.xFilter.clear();
    this.dxFilter.clear();
    this.initialized = false;
    this.lastAnchor = 0;
  }

  public filter(
    rawValue: number,
    dt: number,
    minCutoffOverride?: number,
    betaOverride?: number,
    deadZoneOverride?: number
  ): number {
    const safeDt = clamp(dt, 1 / 240, 0.1);
    const minC = minCutoffOverride ?? this.minCutoff;
    const beta = betaOverride ?? this.beta;
    const dz = deadZoneOverride ?? this.deadZone;

    if (!this.initialized) {
      this.initialized = true;
      this.lastAnchor = rawValue;
      this.xFilter.reset(rawValue);
      this.dxFilter.reset(0);
      return rawValue;
    }

    // Apply smooth dead-zone against current stabilized anchor
    const gated = dz > 0 ? applySmoothDeadZone(this.lastAnchor, rawValue, dz) : rawValue;

    const prevFiltered = this.xFilter.lastValue;
    const dx = (gated - prevFiltered) / safeDt;
    const edX = this.dxFilter.filter(dx, OneEuroFilter.alpha(this.dCutoff, safeDt));

    // Adaptive cutoff: calm at low velocity, responsive on fast motion
    const cutoff = minC + beta * Math.abs(edX);
    const filtered = this.xFilter.filter(gated, OneEuroFilter.alpha(cutoff, safeDt));
    this.lastAnchor = filtered;
    return filtered;
  }
}

export class OneEuroFilter3D {
  private readonly fx: OneEuroFilter;
  private readonly fy: OneEuroFilter;
  private readonly fz: OneEuroFilter;
  private initialized = false;
  private ax = 0;
  private ay = 0;
  private az = 0;

  constructor(
    minCutoff = 0.55,
    beta = 0.45,
    dCutoff = 1.0,
    public deadZone = 0.015
  ) {
    // Individual axes run without per-axis dead-zone; we apply true 3D radial dead-zone below
    this.fx = new OneEuroFilter(minCutoff, beta, dCutoff, 0);
    this.fy = new OneEuroFilter(minCutoff, beta, dCutoff, 0);
    this.fz = new OneEuroFilter(minCutoff, beta, dCutoff, 0);
  }

  public reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
    this.initialized = false;
  }

  public filter(
    x: number,
    y: number,
    z: number,
    dt: number,
    minCutoff?: number,
    beta?: number,
    deadZoneOverride?: number
  ): { x: number; y: number; z: number } {
    const dz = deadZoneOverride ?? this.deadZone;

    if (!this.initialized) {
      this.initialized = true;
      this.ax = x;
      this.ay = y;
      this.az = z;
      return {
        x: this.fx.filter(x, dt, minCutoff, beta, 0),
        y: this.fy.filter(y, dt, minCutoff, beta, 0),
        z: this.fz.filter(z, dt, minCutoff, beta, 0),
      };
    }

    // Radial 3D dead-zone so standing still freezes micro-jitter isotropically
    let gx = x;
    let gy = y;
    let gz = z;
    if (dz > 0) {
      const dx = x - this.ax;
      const dy = y - this.ay;
      const dzVal = z - this.az;
      const dist = Math.hypot(dx, dy, dzVal);
      if (dist <= dz) {
        gx = this.ax;
        gy = this.ay;
        gz = this.az;
      } else {
        const ramp = smoothstep(dz, dz * 2.5, dist);
        const scale = ((dist - dz) + dz * ramp) / dist;
        gx = this.ax + dx * scale;
        gy = this.ay + dy * scale;
        gz = this.az + dzVal * scale;
      }
    }

    const outX = this.fx.filter(gx, dt, minCutoff, beta, 0);
    const outY = this.fy.filter(gy, dt, minCutoff, beta, 0);
    const outZ = this.fz.filter(gz, dt, minCutoff, beta, 0);

    this.ax = outX;
    this.ay = outY;
    this.az = outZ;

    return { x: outX, y: outY, z: outZ };
  }
}

/**
 * Velocity-adaptive damped scalar smoother with ease-in / ease-out curve.
 * Slow movement -> extra smooth; fast movement -> responsive without overshoot.
 */
export class VelocityDampedScalar {
  private value = 0;
  private velocity = 0;
  private initialized = false;

  public reset(v = 0): void {
    this.value = v;
    this.velocity = 0;
    this.initialized = true;
  }

  public clear(): void {
    this.initialized = false;
    this.value = 0;
    this.velocity = 0;
  }

  public update(
    target: number,
    dt: number,
    smoothing: number,
    deadZone = 0.015,
    speedScale = 1.0
  ): number {
    if (!this.initialized) {
      this.initialized = true;
      this.value = target;
      this.velocity = 0;
      return target;
    }

    const gatedTarget = applySmoothDeadZone(this.value, target, deadZone);
    const delta = gatedTarget - this.value;
    const absDelta = Math.abs(delta);

    // Velocity-based adaptive response with smoothstep ease-in / ease-out
    const speedRatio = smoothstep(deadZone, 0.35, absDelta);
    const slowBase = (1 - smoothing * 0.85) * 0.16 * speedScale;
    const fastBase = (1 - smoothing * 0.55) * 0.45 * speedScale;
    const baseAt60 = clamp(slowBase + (fastBase - slowBase) * speedRatio, 0.025, 0.65);

    const alpha = frameLerpAlpha(baseAt60, dt);
    const desiredStep = delta * alpha;

    // Slight velocity momentum blend for gentle ease-in / ease-out
    const velBlend = frameLerpAlpha(clamp(0.28 + speedRatio * 0.35, 0.2, 0.7), dt);
    this.velocity = this.velocity + (desiredStep / Math.max(1e-4, dt) - this.velocity) * velBlend;

    const next = this.value + this.velocity * dt;
    // Prevent overshoot past target
    if ((delta > 0 && next > gatedTarget) || (delta < 0 && next < gatedTarget)) {
      this.value = gatedTarget;
      this.velocity = 0;
    } else {
      this.value = next;
    }

    return this.value;
  }
}
