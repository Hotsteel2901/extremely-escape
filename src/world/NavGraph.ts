import * as THREE from 'three';
import { CollisionWorld } from './CollisionWorld';

export interface NavNode {
  id: string;
  pos: THREE.Vector3;
  floor: -1 | 1 | 2 | 3;
  neighbors: string[];
}

export class NavGraph {
  private nodes = new Map<string, NavNode>();

  clear(): void {
    this.nodes.clear();
  }

  addNode(id: string, x: number, y: number, z: number, floor: -1 | 1 | 2 | 3): void {
    this.nodes.set(id, { id, pos: new THREE.Vector3(x, y, z), floor, neighbors: [] });
  }

  connect(a: string, b: string): void {
    const na = this.nodes.get(a);
    const nb = this.nodes.get(b);
    if (!na || !nb) return;
    if (!na.neighbors.includes(b)) na.neighbors.push(b);
    if (!nb.neighbors.includes(a)) nb.neighbors.push(a);
  }

  findNearestNode(pos: THREE.Vector3, collision?: CollisionWorld): NavNode | null {
    let bestVisible: NavNode | null = null;
    let bestVisibleD = Infinity;
    let bestAny: NavNode | null = null;
    let bestAnyD = Infinity;

    const fromEye = new THREE.Vector3(pos.x, pos.y + 1.1, pos.z);

    for (const n of this.nodes.values()) {
      const dy = Math.abs(n.pos.y - pos.y);
      const d = n.pos.distanceToSquared(pos) + dy * dy * 14;
      if (d < bestAnyD) {
        bestAnyD = d;
        bestAny = n;
      }
      if (collision && dy < 1.2 && d < bestVisibleD) {
        const toEye = new THREE.Vector3(n.pos.x, n.pos.y + 1.1, n.pos.z);
        if (collision.hasLineOfSight(fromEye, toEye)) {
          bestVisibleD = d;
          bestVisible = n;
        }
      }
    }
    return bestVisible ?? bestAny;
  }

  hasClearWalkLine(fromPos: THREE.Vector3, toPos: THREE.Vector3, collision: CollisionWorld): boolean {
    if (Math.abs(fromPos.y - toPos.y) > 0.75) return false;
    const dx = toPos.x - fromPos.x;
    const dz = toPos.z - fromPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.25) return true;
    // Perpendicular offset rays (guard shoulder clearance) prevent corner-clipping
    const px = (-dz / dist) * 0.28;
    const pz = (dx / dist) * 0.28;
    const h = 0.85;
    const a0 = new THREE.Vector3(fromPos.x, fromPos.y + h, fromPos.z);
    const b0 = new THREE.Vector3(toPos.x, toPos.y + h, toPos.z);
    if (!collision.hasLineOfSight(a0, b0)) return false;
    const a1 = new THREE.Vector3(fromPos.x + px, fromPos.y + h, fromPos.z + pz);
    const b1 = new THREE.Vector3(toPos.x + px, toPos.y + h, toPos.z + pz);
    if (!collision.hasLineOfSight(a1, b1)) return false;
    const a2 = new THREE.Vector3(fromPos.x - px, fromPos.y + h, fromPos.z - pz);
    const b2 = new THREE.Vector3(toPos.x - px, toPos.y + h, toPos.z - pz);
    return collision.hasLineOfSight(a2, b2);
  }

  findPath(fromPos: THREE.Vector3, toPos: THREE.Vector3, collision?: CollisionWorld): THREE.Vector3[] {
    // Fast direct pursuit whenever same floor & unobstructed! Zero backtracking or spinning!
    if (collision && this.hasClearWalkLine(fromPos, toPos, collision)) {
      return [toPos.clone()];
    }

    const start = this.findNearestNode(fromPos, collision);
    const goal = this.findNearestNode(toPos, collision);
    if (!start || !goal) return [toPos.clone()];
    if (start.id === goal.id) return [toPos.clone()];

    const open = new Set<string>([start.id]);
    const cameFrom = new Map<string, string>();
    const gScore = new Map<string, number>([[start.id, 0]]);
    const fScore = new Map<string, number>([[start.id, start.pos.distanceTo(goal.pos)]]);

    while (open.size > 0) {
      let currentId = '';
      let lowestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < lowestF) {
          lowestF = f;
          currentId = id;
        }
      }

      if (currentId === goal.id) {
        const path: THREE.Vector3[] = [];
        let curr: string | undefined = currentId;
        while (curr) {
          const node = this.nodes.get(curr);
          if (node) path.unshift(node.pos.clone());
          curr = cameFrom.get(curr);
        }
        path.push(toPos.clone());
        return this.pruneBacktracking(fromPos, path, collision);
      }

      open.delete(currentId);
      const current = this.nodes.get(currentId)!;
      const gCur = gScore.get(currentId) ?? Infinity;

      for (const nbId of current.neighbors) {
        const nb = this.nodes.get(nbId);
        if (!nb) continue;
        const tentativeG = gCur + current.pos.distanceTo(nb.pos);
        if (tentativeG < (gScore.get(nbId) ?? Infinity)) {
          cameFrom.set(nbId, currentId);
          gScore.set(nbId, tentativeG);
          fScore.set(nbId, tentativeG + nb.pos.distanceTo(goal.pos));
          open.add(nbId);
        }
      }
    }

    return [toPos.clone()];
  }

  /**
   * Removes redundant start/end waypoints behind the guard or past the target
   * so re-pathing NEVER causes the guard to turn 180° and spin in place!
   */
  private pruneBacktracking(fromPos: THREE.Vector3, path: THREE.Vector3[], collision?: CollisionWorld): THREE.Vector3[] {
    // Prune leading waypoint(s) if we can walk directly to the next node OR if p0 is behind us relative to p1
    while (path.length >= 2) {
      const p0 = path[0];
      const p1 = path[1];
      if (Math.abs(p0.y - fromPos.y) > 0.7 || Math.abs(p1.y - fromPos.y) > 0.7) break;

      if (collision && this.hasClearWalkLine(fromPos, p1, collision)) {
        path.shift();
        continue;
      }

      const vToP0x = p0.x - fromPos.x;
      const vToP0z = p0.z - fromPos.z;
      const vP0ToP1x = p1.x - p0.x;
      const vP0ToP1z = p1.z - p0.z;
      const distToP0 = Math.hypot(vToP0x, vToP0z);
      if (distToP0 < 0.85 || vToP0x * vP0ToP1x + vToP0z * vP0ToP1z < 0) {
        path.shift();
        continue;
      }
      break;
    }

    // Prune trailing waypoint before toPos if toPos is directly reachable from path[len-3] or backtracks
    while (path.length >= 3) {
      const prev = path[path.length - 3];
      const lastNode = path[path.length - 2];
      const finalTarget = path[path.length - 1];
      if (Math.abs(prev.y - finalTarget.y) > 0.7) break;

      if (collision && this.hasClearWalkLine(prev, finalTarget, collision)) {
        path.splice(path.length - 2, 1);
        continue;
      }

      const d1x = lastNode.x - prev.x;
      const d1z = lastNode.z - prev.z;
      const d2x = finalTarget.x - lastNode.x;
      const d2z = finalTarget.z - lastNode.z;
      if (d1x * d2x + d1z * d2z < 0) {
        path.splice(path.length - 2, 1);
        continue;
      }
      break;
    }

    return path;
  }
}
