import * as THREE from 'three';
import { SurfaceType } from '../core/EventBus';

export interface BoxCollider {
  id: string;
  min: THREE.Vector3;
  max: THREE.Vector3;
  enabled: boolean;
  blocksVision: boolean;
  surface: SurfaceType;
}

export interface RampCollider {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Y at startZ and endZ (linear ramp along Z) */
  startZ: number;
  endZ: number;
  startY: number;
  endY: number;
  surface: SurfaceType;
}

export interface RoomZone {
  id: string;
  name: string;
  floor: -1 | 1 | 2 | 3;
  indoors: boolean;
  min: THREE.Vector3;
  max: THREE.Vector3;
  surface: SurfaceType;
}

export interface SmokeCloud {
  center: THREE.Vector3;
  radius: number;
  remaining: number;
}

export interface StealthLightSample {
  id: string;
  position: THREE.Vector3;
  range: number;
  intensity: number;
  enabled: boolean;
}

export class CollisionWorld {
  colliders: BoxCollider[] = [];
  ramps: RampCollider[] = [];
  rooms: RoomZone[] = [];
  stealthLights: StealthLightSample[] = [];
  smokeClouds: SmokeCloud[] = [];
  minFloorY = 0;

  clear(): void {
    this.colliders = [];
    this.ramps = [];
    this.rooms = [];
    this.stealthLights = [];
    this.smokeClouds = [];
    this.minFloorY = 0;
  }

  addSmokeCloud(center: THREE.Vector3, radius: number, duration: number): void {
    this.smokeClouds.push({ center: center.clone(), radius, remaining: duration });
  }

  updateSmokeClouds(dt: number): void {
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      this.smokeClouds[i].remaining -= dt;
      if (this.smokeClouds[i].remaining <= 0) {
        this.smokeClouds.splice(i, 1);
      }
    }
  }

  addBox(
    id: string,
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    opts?: { blocksVision?: boolean; surface?: SurfaceType; enabled?: boolean },
  ): BoxCollider {
    const c: BoxCollider = {
      id,
      min: new THREE.Vector3(cx - sx / 2, cy - sy / 2, cz - sz / 2),
      max: new THREE.Vector3(cx + sx / 2, cy + sy / 2, cz + sz / 2),
      enabled: opts?.enabled ?? true,
      blocksVision: opts?.blocksVision ?? true,
      surface: opts?.surface ?? 'concrete',
    };
    this.colliders.push(c);
    return c;
  }

  addRamp(ramp: RampCollider): void {
    this.ramps.push(ramp);
  }

  addRoom(room: RoomZone): void {
    this.rooms.push(room);
  }

  addStealthLight(light: StealthLightSample): void {
    this.stealthLights.push(light);
  }

  setColliderEnabled(id: string, enabled: boolean): void {
    for (const c of this.colliders) {
      if (c.id === id) c.enabled = enabled;
    }
  }

  /**
   * Resolves a vertical capsule (feet at pos.y, top at pos.y + height, radius r)
   * against all enabled boxes and stair ramps. Returns grounded flag & surface type.
   */
  resolveCapsule(
    pos: THREE.Vector3,
    radius: number,
    height: number,
    velY: number,
    dt: number,
  ): { grounded: boolean; surface: SurfaceType; newVelY: number } {
    let grounded = false;
    let surface: SurfaceType = 'concrete';
    let newVelY = velY;

    // 1. Horizontal circle-vs-AABB resolution with gentle step-up check
    const stepAllowance = 0.34;
    for (let pass = 0; pass < 2; pass++) {
      for (const box of this.colliders) {
        if (!box.enabled) continue;
        // Skip floors/ceilings cleanly outside vertical overlap
        if (pos.y + height <= box.min.y + 0.02 || pos.y >= box.max.y - 0.02) continue;

        // If the obstacle top is within step-up height and player isn't blocked overhead, allow stepping up
        const overlapTop = box.max.y - pos.y;
        if (overlapTop > 0 && overlapTop <= stepAllowance && velY <= 0.5) {
          // Check horizontal overlap first
          if (
            pos.x + radius > box.min.x &&
            pos.x - radius < box.max.x &&
            pos.z + radius > box.min.z &&
            pos.z - radius < box.max.z
          ) {
            if (!this.hasCeilingOverlap(pos.x, box.max.y, pos.z, radius * 0.85, height, box.id)) {
              pos.y = box.max.y;
              grounded = true;
              surface = box.surface;
              newVelY = Math.max(0, newVelY);
              continue;
            }
          }
        }

        const closestX = Math.max(box.min.x, Math.min(pos.x, box.max.x));
        const closestZ = Math.max(box.min.z, Math.min(pos.z, box.max.z));
        const dx = pos.x - closestX;
        const dz = pos.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            pos.x += (dx / dist) * push;
            pos.z += (dz / dist) * push;
          } else {
            // Center inside AABB — push out along shallowest horizontal axis
            const px1 = pos.x - box.min.x;
            const px2 = box.max.x - pos.x;
            const pz1 = pos.z - box.min.z;
            const pz2 = box.max.z - pos.z;
            const minP = Math.min(px1, px2, pz1, pz2);
            if (minP === px1) pos.x = box.min.x - radius;
            else if (minP === px2) pos.x = box.max.x + radius;
            else if (minP === pz1) pos.z = box.min.z - radius;
            else pos.z = box.max.z + radius;
          }
        }
      }
    }

    // 2. Vertical integration & floor/ramp/ceiling landing
    const prevY = pos.y;
    pos.y += newVelY * dt;

    // Check stair ramps first (smooth stair climb without jitter)
    for (const r of this.ramps) {
      if (pos.x >= r.minX - radius * 0.3 && pos.x <= r.maxX + radius * 0.3 && pos.z >= r.minZ && pos.z <= r.maxZ) {
        const t = Math.max(0, Math.min(1, (pos.z - r.startZ) / (r.endZ - r.startZ)));
        const rampY = r.startY + (r.endY - r.startY) * t;
        // Snap if near ramp surface (prevents airborne bouncing going downstairs)
        if (prevY >= rampY - 0.45 && pos.y <= rampY + 0.36 && newVelY <= 1.2) {
          pos.y = rampY;
          grounded = true;
          newVelY = 0;
          surface = r.surface;
        }
      }
    }

    // Check box floors & ceilings
    for (const box of this.colliders) {
      if (!box.enabled) continue;
      if (
        pos.x + radius * 0.85 <= box.min.x ||
        pos.x - radius * 0.85 >= box.max.x ||
        pos.z + radius * 0.85 <= box.min.z ||
        pos.z - radius * 0.85 >= box.max.z
      ) {
        continue;
      }

      // Landing on top of box
      if (newVelY <= 0 && prevY >= box.max.y - 0.25 && pos.y <= box.max.y + 0.05) {
        pos.y = box.max.y;
        grounded = true;
        newVelY = 0;
        surface = box.surface;
      }
      // Hitting head on ceiling
      if (newVelY > 0 && prevY + height <= box.min.y + 0.15 && pos.y + height >= box.min.y) {
        pos.y = box.min.y - height;
        newVelY = 0;
      }
    }

    // Ground safety floor (configurable for B1 underground levels!)
    if (pos.y < this.minFloorY) {
      pos.y = this.minFloorY;
      grounded = true;
      newVelY = 0;
    }

    return { grounded, surface, newVelY };
  }

  canStandUp(pos: THREE.Vector3, radius: number, standHeight: number): boolean {
    return !this.hasCeilingOverlap(pos.x, pos.y + 0.2, pos.z, radius * 0.85, standHeight - 0.2);
  }

  private hasCeilingOverlap(
    x: number,
    yMin: number,
    z: number,
    radius: number,
    h: number,
    ignoreId?: string,
  ): boolean {
    const yMax = yMin + h;
    for (const box of this.colliders) {
      if (!box.enabled || box.id === ignoreId) continue;
      if (yMax <= box.min.y + 0.01 || yMin >= box.max.y - 0.01) continue;
      if (x + radius > box.min.x && x - radius < box.max.x && z + radius > box.min.z && z - radius < box.max.z) {
        return true;
      }
    }
    return false;
  }

  /** Fast slab ray-vs-AABB occlusion test for AI vision & audio muffling */
  hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3, ignoreIds?: Set<string>): boolean {
    const dir = new THREE.Vector3().subVectors(to, from);
    const maxDist = dir.length();
    if (maxDist < 0.05) return true;
    dir.multiplyScalar(1 / maxDist);

    const invX = Math.abs(dir.x) > 1e-6 ? 1 / dir.x : 1e9;
    const invY = Math.abs(dir.y) > 1e-6 ? 1 / dir.y : 1e9;
    const invZ = Math.abs(dir.z) > 1e-6 ? 1 / dir.z : 1e9;

    for (const box of this.colliders) {
      if (!box.enabled || !box.blocksVision) continue;
      if (ignoreIds && ignoreIds.has(box.id)) continue;

      const t1 = (box.min.x - from.x) * invX;
      const t2 = (box.max.x - from.x) * invX;
      const t3 = (box.min.y - from.y) * invY;
      const t4 = (box.max.y - from.y) * invY;
      const t5 = (box.min.z - from.z) * invZ;
      const t6 = (box.max.z - from.z) * invZ;

      const tmin = Math.max(Math.min(t1, t2), Math.min(t3, t4), Math.min(t5, t6));
      const tmax = Math.min(Math.max(t1, t2), Math.max(t3, t4), Math.max(t5, t6));

      if (tmax >= 0 && tmin <= tmax && tmin > 0.05 && tmin < maxDist - 0.15) {
        return false;
      }
    }
    // Dynamic smoke clouds physically block AI & CCTV line-of-sight!
    for (const sc of this.smokeClouds) {
      const toCloud = new THREE.Vector3().subVectors(sc.center, from);
      const proj = THREE.MathUtils.clamp(toCloud.dot(dir), 0, maxDist);
      const closest = from.clone().addScaledVector(dir, proj);
      if (closest.distanceToSquared(sc.center) < sc.radius * sc.radius) {
        return false;
      }
    }

    return true;
  }

  findRoomAt(pos: THREE.Vector3): RoomZone | null {
    for (const r of this.rooms) {
      if (
        pos.x >= r.min.x &&
        pos.x <= r.max.x &&
        pos.y >= r.min.y - 0.2 &&
        pos.y <= r.max.y + 0.2 &&
        pos.z >= r.min.z &&
        pos.z <= r.max.z
      ) {
        return r;
      }
    }
    return null;
  }

  /** Samples ambient + nearby active lights for stealth visibility (0..1) */
  sampleLightExposure(pos: THREE.Vector3, flashlightOn: boolean): number {
    let exposure = 0.12; // Base night ambient
    if (flashlightOn) exposure += 0.62;

    const samplePt = new THREE.Vector3(pos.x, pos.y + 1.1, pos.z);
    for (const l of this.stealthLights) {
      if (!l.enabled) continue;
      const dist = samplePt.distanceTo(l.position);
      if (dist >= l.range) continue;
      const atten = Math.pow(1 - dist / l.range, 1.5) * l.intensity;
      if (atten > 0.03 && this.hasLineOfSight(l.position, samplePt)) {
        exposure += atten * 0.55;
      }
    }
    return Math.max(0.08, Math.min(1.0, exposure));
  }
}
