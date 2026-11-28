import * as THREE from 'three';
import { materialLibrary } from '../assets/MaterialLibrary';
import { BreakerRig, CameraRig, DoorRig, FluorescentHandle, propFactory } from '../assets/PropFactory';
import { CollisionWorld } from './CollisionWorld';
import { NavGraph } from './NavGraph';
import { InteractableDef, SharedBuiltWorld, WaterTrapRig } from './WorldTypes';

export type { InteractableDef, WaterTrapRig };

export interface BuiltAct1World extends SharedBuiltWorld {
  act: 1;
  watchtower: { group: THREE.Group; searchlightHead: THREE.Group; beamMat: THREE.ShaderMaterial };
  courtyardTriggerX: number;
  patrolRoutes: {
    guard2F: THREE.Vector3[];
    guard1F: THREE.Vector3[];
  };
}

export function buildAct1World(collision: CollisionWorld, nav: NavGraph): BuiltAct1World {
  collision.clear();
  nav.clear();

  const root = new THREE.Group();
  const doors = new Map<string, DoorRig>();
  const cameras: CameraRig[] = [];
  const breakers = new Map<string, BreakerRig>();
  const lights = new Map<string, FluorescentHandle>();
  const interactables: InteractableDef[] = [];
  const checkpointMeshes: THREE.Object3D[] = [];
  const palmTrees: THREE.Group[] = [];

  // Shared materials
  const wallOuterMat = materialLibrary.getPbr('concrete_damp', { repeatX: 6, repeatY: 2 });
  const wallInnerMat = materialLibrary.getPbr('plaster_peeling', { repeatX: 3, repeatY: 1 });
  const corridorFloorMat = materialLibrary.getPbr('terrazzo_corridor', { repeatX: 8, repeatY: 2 });
  const dormFloorMat = materialLibrary.getPbr('dorm_floor_tile', { repeatX: 3, repeatY: 3 });
  const washFloorMat = materialLibrary.getPbr('tile_washroom', { repeatX: 4, repeatY: 3 });
  const ceilingMat = materialLibrary.getPbr('concrete_ceiling', { repeatX: 6, repeatY: 4 });
  const asphaltMat = materialLibrary.getPbr('asphalt_wet', { repeatX: 16, repeatY: 16 });
  const barMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x2d3338, metalness: 0.82 });
  const ventMat = materialLibrary.getPbr('metal_vent_grate');

  const addSolidBox = (
    id: string,
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    mat: THREE.Material,
    opts?: { blocksVision?: boolean; surface?: 'concrete' | 'tile' | 'metal' | 'wood' | 'water' | 'gravel'; collider?: boolean },
  ): THREE.Mesh => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    mesh.position.set(cx, cy, cz);
    mesh.receiveShadow = true;
    root.add(mesh);
    if (opts?.collider !== false) {
      collision.addBox(id, cx, cy, cz, sx, sy, sz, {
        blocksVision: opts?.blocksVision ?? true,
        surface: opts?.surface ?? 'concrete',
      });
    }
    return mesh;
  };

  /** Helper: wall with a doorway opening along X axis at constant Z */
  const addWallXWithDoor = (
    prefix: string,
    x1: number,
    x2: number,
    z: number,
    yBase: number,
    h: number,
    doorX: number,
    doorW: number,
    doorH: number,
    mat: THREE.Material,
    thick = 0.22,
  ) => {
    const leftEnd = doorX - doorW / 2;
    const rightStart = doorX + doorW / 2;
    if (leftEnd - x1 > 0.05) {
      addSolidBox(`${prefix}_L`, (x1 + leftEnd) / 2, yBase + h / 2, z, leftEnd - x1, h, thick, mat);
    }
    if (x2 - rightStart > 0.05) {
      addSolidBox(`${prefix}_R`, (rightStart + x2) / 2, yBase + h / 2, z, x2 - rightStart, h, thick, mat);
    }
    const headerH = h - doorH;
    if (headerH > 0.05) {
      addSolidBox(`${prefix}_T`, doorX, yBase + doorH + headerH / 2, z, doorW, headerH, thick, mat);
    }
  };

  /** Helper: wall with a doorway opening along Z axis at constant X */
  const addWallZWithDoor = (
    prefix: string,
    z1: number,
    z2: number,
    x: number,
    yBase: number,
    h: number,
    doorZ: number,
    doorW: number,
    doorH: number,
    mat: THREE.Material,
    thick = 0.22,
  ) => {
    const northEnd = doorZ - doorW / 2;
    const southStart = doorZ + doorW / 2;
    if (northEnd - z1 > 0.05) {
      addSolidBox(`${prefix}_N`, x, yBase + h / 2, (z1 + northEnd) / 2, thick, h, northEnd - z1, mat);
    }
    if (z2 - southStart > 0.05) {
      addSolidBox(`${prefix}_S`, x, yBase + h / 2, (southStart + z2) / 2, thick, h, z2 - southStart, mat);
    }
    const headerH = h - doorH;
    if (headerH > 0.05) {
      addSolidBox(`${prefix}_T`, x, yBase + doorH + headerH / 2, doorZ, thick, headerH, doorW, mat);
    }
  };

  /** Helper: exterior wall along X with barred window looking outside */
  const addExteriorWindowWallX = (
    prefix: string,
    x1: number,
    x2: number,
    z: number,
    yBase: number,
    h: number,
    winX: number,
    winW: number,
    mat: THREE.Material,
  ) => {
    const sillH = 1.05;
    const winH = 1.45;
    const leftEnd = winX - winW / 2;
    const rightStart = winX + winW / 2;
    if (leftEnd - x1 > 0.05) addSolidBox(`${prefix}_wL`, (x1 + leftEnd) / 2, yBase + h / 2, z, leftEnd - x1, h, 0.26, mat);
    if (x2 - rightStart > 0.05) addSolidBox(`${prefix}_wR`, (rightStart + x2) / 2, yBase + h / 2, z, x2 - rightStart, h, 0.26, mat);
    // Sill & Header
    addSolidBox(`${prefix}_sill`, winX, yBase + sillH / 2, z, winW, sillH, 0.26, mat);
    addSolidBox(`${prefix}_head`, winX, yBase + sillH + winH + (h - sillH - winH) / 2, z, winW, h - sillH - winH, 0.26, mat);
    // Welded iron security bars (blocks player movement, lets searchlight & vision pass through!)
    collision.addBox(`${prefix}_bars_col`, winX, yBase + sillH + winH / 2, z, winW, winH, 0.22, { blocksVision: false });
    const count = Math.max(4, Math.floor(winW / 0.19));
    for (let i = 0; i <= count; i++) {
      const bx = leftEnd + (i / count) * winW;
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, winH, 6), barMat);
      bar.position.set(bx, yBase + sillH + winH / 2, z);
      root.add(bar);
    }
    const cross = new THREE.Mesh(new THREE.BoxGeometry(winW, 0.035, 0.035), barMat);
    cross.position.set(winX, yBase + sillH + winH * 0.5, z);
    root.add(cross);
  };

  // =========================================================================
  // 1. FLOOR SLABS & CEILINGS (1F Y=0.0, 2F Y=3.8, Roof Y=7.5)
  // =========================================================================
  // Exterior wet asphalt courtyard ground (Y = -0.05)
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 90), asphaltMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(-8, -0.04, -4);
  ground.receiveShadow = true;
  root.add(ground);

  // 1F Building Floor Slab (Y top = 0.0)
  addSolidBox('floor_1f_corridor', -2.25, -0.1, 0, 23.5, 0.2, 3.6, corridorFloorMat, { surface: 'tile' });
  addSolidBox('floor_1f_north', -2.25, -0.1, -4.9, 23.5, 0.2, 6.2, dormFloorMat, { surface: 'concrete' });
  addSolidBox('floor_1f_south', -2.25, -0.1, 4.9, 23.5, 0.2, 6.2, dormFloorMat, { surface: 'tile' });
  addSolidBox('floor_1f_stair', 11.75, -0.1, 0, 4.5, 0.2, 16.0, corridorFloorMat, { surface: 'concrete' });

  // 2F Floor Slab (Y top = 3.8, thickness 0.3 => cy = 3.65). Leaves stairwell void at X=[9.5..14.0], Z=[-8.0..-1.8] & X=[11.8..14.0], Z=[-1.8..+2.0]
  addSolidBox('slab_2f_corridor', -2.25, 3.65, 0, 23.5, 0.3, 3.6, corridorFloorMat, { surface: 'tile' });
  addSolidBox('slab_2f_north', -2.25, 3.65, -4.9, 23.5, 0.3, 6.2, dormFloorMat, { surface: 'tile' });
  addSolidBox('slab_2f_south', -2.25, 3.65, 4.9, 23.5, 0.3, 6.2, dormFloorMat, { surface: 'tile' });
  addSolidBox('slab_2f_stair_west_landing', 10.65, 3.65, 0.1, 2.3, 0.3, 3.8, corridorFloorMat, { surface: 'concrete' });
  addSolidBox('slab_2f_stair_south', 11.75, 3.65, 5.0, 4.5, 0.3, 6.0, dormFloorMat, { surface: 'concrete' });

  // Building Roof Slab (Y bottom = 7.3, top = 7.6)
  addSolidBox('roof_main', 0, 7.45, 0, 28.4, 0.3, 16.4, ceilingMat, { surface: 'concrete' });

  // =========================================================================
  // 2. EXTERIOR BUILDING SHELL (X ∈ [-14, +14], Z ∈ [-8, +8])
  // =========================================================================
  const H1 = 3.5;
  const H2 = 3.5;
  const Y2 = 3.8;

  // --- North Exterior Wall (Z = -8.0) with barred windows facing Watchtower & Yard ---
  addExteriorWindowWallX('ext_N_2f_204', -14.0, -6.5, -8.0, Y2, H2, -10.4, 2.6, wallOuterMat);
  addSolidBox('ext_N_2f_closet', -4.0, Y2 + H2 / 2, -8.0, 5.0, H2, 0.26, wallOuterMat);
  addExteriorWindowWallX('ext_N_2f_203', -1.5, 9.5, -8.0, Y2, H2, 3.0, 2.6, wallOuterMat);
  addExteriorWindowWallX('ext_N_stair', 9.5, 14.0, -8.0, 0, 7.3, 11.75, 2.2, wallOuterMat);

  addExteriorWindowWallX('ext_N_1f_boiler', -14.0, 1.5, -8.0, 0, H1, -6.5, 2.4, wallOuterMat);
  addExteriorWindowWallX('ext_N_1f_laundry', 1.5, 9.5, -8.0, 0, H1, 5.6, 2.4, wallOuterMat);

  // --- South Exterior Wall (Z = +8.0) ---
  addExteriorWindowWallX('ext_S_2f_wash', -14.0, -5.0, 8.0, Y2, H2, -9.5, 2.2, wallOuterMat);
  addExteriorWindowWallX('ext_S_2f_206', -5.0, 4.0, 8.0, Y2, H2, -0.5, 2.4, wallOuterMat);
  addSolidBox('ext_S_2f_east', 9.0, Y2 + H2 / 2, 8.0, 10.0, H2, 0.26, wallOuterMat);

  addSolidBox('ext_S_1f_west', -10.25, H1 / 2, 8.0, 7.5, H1, 0.26, wallOuterMat);
  addExteriorWindowWallX('ext_S_1f_duty', -6.5, 4.0, 8.0, 0, H1, -1.2, 2.6, wallOuterMat);
  addSolidBox('ext_S_1f_east', 9.0, H1 / 2, 8.0, 10.0, H1, 0.26, wallOuterMat);

  // --- East Exterior Wall (X = +14.0) ---
  addSolidBox('ext_E_full', 14.0, 3.65, 0, 0.26, 7.3, 16.2, wallOuterMat);

  // --- West Exterior Wall (X = -14.0) with 1F Courtyard Exit Gate at Z=0! ---
  addSolidBox('ext_W_2f', -14.0, Y2 + H2 / 2, 0, 0.26, H2, 16.2, wallOuterMat);
  addWallZWithDoor('ext_W_1f_exit', -8.0, 8.0, -14.0, 0, H1, 0, 1.8, 2.45, wallOuterMat, 0.26);

  // =========================================================================
  // 3. 2F INTERIOR WALLS, ROOMS & CROUCH VENT CRAWLSPACE (Y = 3.8)
  // =========================================================================
  // 2F Corridor North Wall (Z = -1.8) with doors for Room 204 (-8.2), Storage Closet (-3.8), Room 203 (+2.0)
  addWallXWithDoor('w2f_N_204', -14.0, -6.5, -1.8, Y2, H2, -8.2, 1.25, 2.25, wallInnerMat);
  addWallXWithDoor('w2f_N_closet', -6.5, -1.5, -1.8, Y2, H2, -3.8, 1.2, 2.25, wallInnerMat);
  addWallXWithDoor('w2f_N_203', -1.5, 9.5, -1.8, Y2, H2, 2.0, 1.25, 2.25, wallInnerMat);

  // 2F Corridor South Wall (Z = +1.8) with open entry to Washroom (-9.5), door to Room 206 (-0.5), open entry to Weak-Current Alcove (+6.5)
  addWallXWithDoor('w2f_S_wash', -14.0, -5.0, 1.8, Y2, H2, -9.5, 1.5, 2.35, wallInnerMat);
  addWallXWithDoor('w2f_S_206', -5.0, 4.0, 1.8, Y2, H2, -0.5, 1.25, 2.25, wallInnerMat);
  addWallXWithDoor('w2f_S_riser', 4.0, 9.5, 1.8, Y2, H2, 6.5, 1.5, 2.35, wallInnerMat);

  // Partition between Room 204 & 2F Utility Closet (X = -6.5, Z ∈ [-8.0, -1.8])
  // INCLUDES CROUCH VENT TUNNEL AT Z ∈ [-7.25, -6.05], height = 1.22m!
  addSolidBox('w2f_204_closet_S', -6.5, Y2 + H2 / 2, -3.9, 0.22, H2, 4.2, wallInnerMat);
  addSolidBox('w2f_204_closet_N', -6.5, Y2 + H2 / 2, -7.62, 0.22, H2, 0.76, wallInnerMat);
  addSolidBox('w2f_204_closet_vent_top', -6.5, Y2 + 1.22 + (H2 - 1.22) / 2, -6.65, 0.22, H2 - 1.22, 1.2, wallInnerMat);

  // Removable vent grate blocking the crouch duct until loosened!
  const ventGrateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.16, 1.16), ventMat);
  ventGrateMesh.position.set(-6.5, Y2 + 0.6, -6.65);
  root.add(ventGrateMesh);
  collision.addBox('vent_204_grate', -6.5, Y2 + 0.6, -6.65, 0.24, 1.18, 1.18, { blocksVision: false, surface: 'metal' });

  interactables.push({
    id: 'vent_204',
    kind: 'vent',
    title: '松动的检修通风口',
    hint: '拧开螺丝并蹲下(C)钻入隔壁储藏间',
    position: new THREE.Vector3(-6.5, Y2 + 0.65, -6.65),
    radius: 1.8,
    enabled: true,
    mesh: ventGrateMesh,
    targetId: 'vent_204_grate',
  });

  // Other 2F Room Partitions
  addSolidBox('w2f_closet_203', -1.5, Y2 + H2 / 2, -4.9, 0.22, H2, 6.2, wallInnerMat);
  addSolidBox('w2f_203_stair', 9.5, Y2 + H2 / 2, -4.9, 0.22, H2, 6.2, wallInnerMat);
  addSolidBox('w2f_wash_206', -5.0, Y2 + H2 / 2, 4.9, 0.22, H2, 6.2, wallInnerMat);
  addSolidBox('w2f_206_riser', 4.0, Y2 + H2 / 2, 4.9, 0.22, H2, 6.2, wallInnerMat);
  addSolidBox('w2f_riser_stair', 9.5, Y2 + H2 / 2, 4.9, 0.22, H2, 6.2, wallInnerMat);

  // 2F Stairwell safety railing along X=11.8 (separating 2F west landing from Flight 2 void)
  addSolidBox('stair_2f_rail_post', 11.8, Y2 + 0.55, 0.0, 0.12, 1.1, 3.6, barMat, { blocksVision: false, surface: 'metal' });

  // =========================================================================
  // 4. EAST MULTI-FLIGHT CONCRETE STAIRWELL (2F Y=3.8 <-> Mid Y=1.9 <-> 1F Y=0.0)
  // =========================================================================
  // Mid-landing at Y = 1.9: X ∈ [9.5, 14.0], Z ∈ [-7.9, -5.6]
  addSolidBox('stair_mid_landing', 11.75, 1.78, -6.75, 4.3, 0.24, 2.3, corridorFloorMat, { surface: 'concrete' });

  // Central divider wall between Flight 1 (X=9.6..11.7) and Flight 2 (X=11.8..13.8)
  addSolidBox('stair_divider', 11.75, 2.6, -3.7, 0.16, 4.2, 3.8, wallInnerMat);

  // Flight 1: Z = -1.8 (Y=3.8) down to Z = -5.6 (Y=1.9), X ∈ [9.6, 11.68]
  const stepsPerFlight = 10;
  const f1Len = 3.8;
  for (let i = 0; i < stepsPerFlight; i++) {
    const t = (i + 0.5) / stepsPerFlight;
    const z = -1.8 - t * f1Len;
    const yTop = 3.8 - (i + 1) * (1.9 / stepsPerFlight);
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.24, f1Len / stepsPerFlight + 0.04), corridorFloorMat);
    step.position.set(10.64, yTop - 0.12, z);
    step.receiveShadow = true;
    root.add(step);
  }
  collision.addRamp({
    id: 'ramp_flight_1',
    minX: 9.6,
    maxX: 11.68,
    minZ: -5.65,
    maxZ: -1.75,
    startZ: -1.8,
    endZ: -5.6,
    startY: 3.8,
    endY: 1.9,
    surface: 'concrete',
  });

  // Flight 2: Z = -5.6 (Y=1.9) down to Z = -1.8 (Y=0.0), X ∈ [11.82, 13.85]
  for (let i = 0; i < stepsPerFlight; i++) {
    const t = (i + 0.5) / stepsPerFlight;
    const z = -5.6 + t * f1Len;
    const yTop = 1.9 - (i + 1) * (1.9 / stepsPerFlight);
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.24, f1Len / stepsPerFlight + 0.04), corridorFloorMat);
    step.position.set(12.84, yTop - 0.12, z);
    step.receiveShadow = true;
    root.add(step);
  }
  collision.addRamp({
    id: 'ramp_flight_2',
    minX: 11.82,
    maxX: 13.85,
    minZ: -5.65,
    maxZ: -1.75,
    startZ: -5.6,
    endZ: -1.8,
    startY: 1.9,
    endY: 0.0,
    surface: 'concrete',
  });

  // Under-flight support block strictly below mid-landing (Y=0..1.66) so Flight 1 & Mid-Landing are 100% clear!
  addSolidBox('stair_under_f1', 10.64, 0.83, -4.85, 2.08, 1.66, 5.9, wallInnerMat);
  // Wall off unused SE 1F/2F corner behind stairwell (X ∈ [9.5, 14.0], Z = +2.0)
  addSolidBox('stair_south_wall', 11.75, 3.65, 2.0, 4.4, 7.3, 0.24, wallInnerMat);

  // =========================================================================
  // 5. 1F INTERIOR WALLS & ROOMS (Y = 0.0)
  // =========================================================================
  // 1F Corridor North Wall (Z = -1.8):
  // Boiler/Flank room (-14..-1.5) has TWO doors (-10.5 & -5.2) for flanking loop!
  // Laundry Room (+1.5..+9.5) has locked door at +5.2
  addWallXWithDoor('w1f_N_flankW', -14.0, -7.8, -1.8, 0, H1, -10.5, 1.3, 2.25, wallInnerMat);
  addWallXWithDoor('w1f_N_flankE', -7.8, 1.5, -1.8, 0, H1, -5.2, 1.3, 2.25, wallInnerMat);
  addWallXWithDoor('w1f_N_laundry', 1.5, 9.5, -1.8, 0, H1, 5.2, 1.3, 2.25, wallInnerMat);

  // 1F Corridor South Wall (Z = +1.8):
  // Storage alcove (-14..-6.5, open arch at -9.5), Guard Duty Room (-6.5..+4.0, counter opening & door at +2.6), Supply corner (+4.0..+9.5, open arch at +6.8)
  addWallXWithDoor('w1f_S_west', -14.0, -6.5, 1.8, 0, H1, -9.5, 1.6, 2.35, wallInnerMat);
  addWallXWithDoor('w1f_S_duty', -6.5, 4.0, 1.8, 0, H1, 2.6, 1.35, 2.3, wallInnerMat);
  addWallXWithDoor('w1f_S_east', 4.0, 9.5, 1.8, 0, H1, 6.8, 1.6, 2.35, wallInnerMat);

  // 1F Partitions
  addSolidBox('w1f_boiler_laundry', 1.5, H1 / 2, -4.9, 0.22, H1, 6.2, wallInnerMat);
  addSolidBox('w1f_laundry_stair', 9.5, H1 / 2, -4.9, 0.22, H1, 6.2, wallInnerMat);
  addSolidBox('w1f_S_div1', -6.5, H1 / 2, 4.9, 0.22, H1, 6.2, wallInnerMat);
  addSolidBox('w1f_S_div2', 4.0, H1 / 2, 4.9, 0.22, H1, 6.2, wallInnerMat);
  addSolidBox('w1f_S_div3', 9.5, H1 / 2, 4.9, 0.22, H1, 6.2, wallInnerMat);

  // =========================================================================
  // 6. DOORS & INTERACTIVE GATES
  // =========================================================================
  const registerDoor = (opts: Parameters<typeof propFactory.createSecurityDoor>[0], hint: string) => {
    const colId = opts.colliderId;
    const w = opts.width;
    const h = opts.height;
    const cx = opts.axis === 'x' ? opts.hingePos.x + w / 2 : opts.hingePos.x;
    const cz = opts.axis === 'z' ? opts.hingePos.z + w / 2 : opts.hingePos.z;
    const sx = opts.axis === 'x' ? w : 0.2;
    const sz = opts.axis === 'z' ? w : 0.2;

    collision.addBox(colId, cx, opts.hingePos.y + h / 2, cz, sx, h, sz, {
      blocksVision: !opts.grille,
      surface: 'metal',
      enabled: true,
    });

    const rig = propFactory.createSecurityDoor(opts);
    root.add(rig.pivot);
    doors.set(opts.id, rig);

    interactables.push({
      id: `interact_${opts.id}`,
      kind: opts.id === 'door_1f_exit' ? 'exit_gate' : 'door',
      title: opts.title,
      hint,
      position: rig.worldCenter.clone(),
      radius: 2.2,
      enabled: true,
      targetId: opts.id,
    });
  };

  registerDoor(
    {
      id: 'door_204',
      title: '204 宿舍反锁铁门',
      colliderId: 'col_door_204',
      hingePos: new THREE.Vector3(-8.82, Y2, -1.8),
      width: 1.24,
      height: 2.22,
      axis: 'x',
      openDir: 1,
      locked: true,
      lockMethod: 'lockpick',
    },
    '撬锁打开（或绕道北墙通风口）',
  );

  registerDoor(
    {
      id: 'door_2f_closet',
      title: '2F 储藏间门',
      colliderId: 'col_door_2f_closet',
      hingePos: new THREE.Vector3(-4.4, Y2, -1.8),
      width: 1.2,
      height: 2.22,
      axis: 'x',
      openDir: 1,
      locked: false,
      lockMethod: 'none',
    },
    '轻推开门进入 2F 走廊',
  );

  registerDoor(
    {
      id: 'door_203',
      title: '203 宿舍门',
      colliderId: 'col_door_203',
      hingePos: new THREE.Vector3(1.38, Y2, -1.8),
      width: 1.24,
      height: 2.22,
      axis: 'x',
      openDir: 1,
      locked: true,
      lockMethod: 'lockpick',
    },
    '需用铁丝撬锁针开启',
  );

  registerDoor(
    {
      id: 'door_206',
      title: '206 宿舍门',
      colliderId: 'col_door_206',
      hingePos: new THREE.Vector3(-1.12, Y2, 1.8),
      width: 1.24,
      height: 2.22,
      axis: 'x',
      openDir: -1,
      locked: false,
      lockMethod: 'none',
    },
    '打开 / 关闭',
  );

  registerDoor(
    {
      id: 'door_1f_laundry',
      title: '1F 物业洗衣房铁门',
      colliderId: 'col_door_1f_laundry',
      hingePos: new THREE.Vector3(4.55, 0, -1.8),
      width: 1.3,
      height: 2.22,
      axis: 'x',
      openDir: 1,
      locked: true,
      lockMethod: 'key_laundry',
      hasKeypad: false,
    },
    '需 2F 储藏间铜钥匙或撬锁',
  );

  registerDoor(
    {
      id: 'door_1f_flank_e',
      title: '1F 配电杂物间东门',
      colliderId: 'col_door_1f_flank_e',
      hingePos: new THREE.Vector3(-5.85, 0, -1.8),
      width: 1.3,
      height: 2.22,
      axis: 'x',
      openDir: 1,
      locked: false,
      lockMethod: 'none',
    },
    '打开 / 关闭',
  );

  registerDoor(
    {
      id: 'door_1f_flank_w',
      title: '1F 配电杂物间西门',
      colliderId: 'col_door_1f_flank_w',
      hingePos: new THREE.Vector3(-11.15, 0, -1.8),
      width: 1.3,
      height: 2.22,
      axis: 'x',
      openDir: 1,
      locked: false,
      lockMethod: 'none',
    },
    '打开 / 关闭',
  );

  registerDoor(
    {
      id: 'door_1f_exit',
      title: 'B栋中庭出口门禁铁门',
      colliderId: 'col_door_1f_exit',
      hingePos: new THREE.Vector3(-14.0, 0, -0.9),
      width: 1.8,
      height: 2.42,
      axis: 'z',
      openDir: -1,
      locked: true,
      lockMethod: 'keypad_or_circuit',
      grille: true,
      hasKeypad: true,
    },
    '输入值班日志密码 [7419] 或弱电短接破解',
  );

  // =========================================================================
  // 7. DETAILED PROPS, COLLECTIBLES, DOCUMENTS, LOCKERS, CHECKPOINTS
  // =========================================================================
  const placePickup = (
    id: string,
    kind: 'pickup' | 'document',
    visualKind: string,
    title: string,
    hint: string,
    targetId: string,
    x: number,
    y: number,
    z: number,
    rotY = 0,
  ) => {
    const mesh = propFactory.createPickupMesh(visualKind);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    root.add(mesh);
    interactables.push({
      id,
      kind,
      title,
      hint,
      position: new THREE.Vector3(x, y + 0.15, z),
      radius: 2.1,
      enabled: true,
      mesh,
      targetId,
    });
  };

  const placeLocker = (id: string, x: number, y: number, z: number, rotY: number) => {
    const locker = propFactory.createMetalLocker(true);
    locker.position.set(x, y, z);
    locker.rotation.y = rotY;
    root.add(locker);
    collision.addBox(`col_${id}`, x, y + 0.99, z, 0.92, 1.98, 0.62, { surface: 'metal' });

    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    interactables.push({
      id,
      kind: 'locker',
      title: '铁皮更衣柜',
      hint: '钻入柜内躲避搜查',
      position: new THREE.Vector3(x + forward.x * 0.45, y + 1.1, z + forward.z * 0.45),
      radius: 1.9,
      enabled: true,
      hidePos: new THREE.Vector3(x + forward.x * 0.12, y, z + forward.z * 0.12),
      exitPos: new THREE.Vector3(x + forward.x * 0.95, y, z + forward.z * 0.95),
      hideYaw: rotY,
    });
  };

  // --- ROOM 204 (Starting Dormitory) ---
  const b204_1 = propFactory.createBunkBed({ hasMosquitoFrame: true });
  b204_1.position.set(-13.1, Y2, -6.5);
  root.add(b204_1);
  collision.addBox('col_b204_1', -13.1, Y2 + 0.95, -6.5, 1.0, 1.9, 2.05, { blocksVision: false });

  const b204_2 = propFactory.createBunkBed({ ransacked: true, hasMosquitoFrame: true });
  b204_2.position.set(-13.1, Y2, -3.5);
  root.add(b204_2);
  collision.addBox('col_b204_2', -13.1, Y2 + 0.95, -3.5, 1.0, 1.9, 2.05, { blocksVision: false });

  const b204_3 = propFactory.createBunkBed();
  b204_3.position.set(-7.5, Y2, -3.7);
  root.add(b204_3);
  collision.addBox('col_b204_3', -7.5, Y2 + 0.95, -3.7, 1.0, 1.9, 2.05, { blocksVision: false });

  const d204 = propFactory.createDormDesk();
  d204.position.set(-10.4, Y2, -7.45);
  root.add(d204);
  collision.addBox('col_d204', -10.4, Y2 + 0.4, -7.45, 1.25, 0.8, 0.68, { blocksVision: false, surface: 'wood' });

  // Starter items in Room 204
  placePickup(
    'pk_wire_pick',
    'pickup',
    'wire_pick',
    '自制铁丝撬锁针 & 手绘图',
    '取回藏在林彻床沿的工具包',
    'wire_pick',
    -12.5,
    Y2 + 0.62,
    -6.2,
    0.4,
  );
  placePickup(
    'pk_doc_chen',
    'document',
    'document',
    '陈明留下的字条',
    '查看凌乱枕套下的字条',
    'doc_chen_note',
    -12.85,
    Y2 + 0.64,
    -3.7,
    -0.25,
  );

  // --- 2F STORAGE CLOSET (Connected via crouch vent!) ---
  const dCloset = propFactory.createDormDesk();
  dCloset.position.set(-2.6, Y2, -7.3);
  root.add(dCloset);
  collision.addBox('col_dcloset', -2.6, Y2 + 0.4, -7.3, 1.25, 0.8, 0.68, { blocksVision: false, surface: 'wood' });

  placePickup('pk_laundry_key', 'pickup', 'key', '1F 洗衣房备用铜钥匙', '拾取钥匙', 'laundry_key', -2.7, Y2 + 0.8, -7.25);
  placePickup('pk_bottle_closet', 'pickup', 'glass_bottle', '空玻璃饮料瓶', '拾取（可投掷声东击西）', 'glass_bottle', -2.25, Y2 + 0.78, -7.25);
  placePickup('pk_alcohol_closet', 'pickup', 'alcohol_bottle', '医用酒精小瓶', '拾取（合成绷带材料）', 'alcohol_bottle', -5.4, Y2 + 0.05, -3.0);

  // --- ROOM 203 ---
  const b203 = propFactory.createBunkBed({ hasMosquitoFrame: true });
  b203.position.set(4.8, Y2, -6.4);
  root.add(b203);
  collision.addBox('col_b203', 4.8, Y2 + 0.95, -6.4, 1.0, 1.9, 2.05, { blocksVision: false });

  const d203 = propFactory.createDormDesk();
  d203.position.set(0.2, Y2, -7.4);
  root.add(d203);
  collision.addBox('col_d203', 0.2, Y2 + 0.4, -7.4, 1.25, 0.8, 0.68, { blocksVision: false, surface: 'wood' });

  placeLocker('locker_203', 8.7, Y2, -4.5, -Math.PI / 2);
  placePickup('pk_doc_letter', 'document', 'document', '未寄出的家书', '阅读桌上的残缺信纸', 'doc_family_letter', 0.2, Y2 + 0.79, -7.35, 0.2);
  placePickup('pk_cloth_203', 'pickup', 'cloth_scrap', '撕碎的干净布条', '拾取（合成绷带材料）', 'cloth_scrap', 4.2, Y2 + 0.62, -6.2);

  // --- 2F WASHROOM & CHECKPOINT #1 ---
  const trough = addSolidBox('wash_trough', -13.1, Y2 + 0.48, 4.8, 0.9, 0.96, 4.2, washFloorMat, { surface: 'tile' });
  void trough;
  const cp1 = propFactory.createCheckpointStation();
  cp1.position.set(-6.0, Y2, 6.8);
  cp1.rotation.y = Math.PI;
  root.add(cp1);
  checkpointMeshes.push(cp1);
  interactables.push({
    id: 'checkpoint_2f_washroom',
    kind: 'checkpoint',
    title: '隐蔽记事本（存档点）',
    hint: '记录当前进展与路线',
    position: new THREE.Vector3(-6.0, Y2 + 0.9, 6.8),
    radius: 2.1,
    enabled: true,
    targetId: '2F 洗漱间暗格',
  });
  placePickup('pk_alcohol_wash', 'pickup', 'alcohol_bottle', '医用酒精小瓶', '拾取', 'alcohol_bottle', -12.85, Y2 + 0.98, 4.2);

  // --- ROOM 206 ---
  const b206 = propFactory.createBunkBed();
  b206.position.set(-3.8, Y2, 6.2);
  root.add(b206);
  collision.addBox('col_b206', -3.8, Y2 + 0.95, 6.2, 1.0, 1.9, 2.05, { blocksVision: false });
  placeLocker('locker_206', 3.1, Y2, 4.6, -Math.PI / 2);
  placePickup('pk_bandage_206', 'pickup', 'bandage', '消毒止血绷带', '拾取急救用品', 'bandage', -3.2, Y2 + 0.6, 5.8);

  // --- 2F CORRIDOR LOCKERS, SIGNAGE, BREAKER & CCTV JUNCTION BOX ---
  placeLocker('locker_2f_corr', -12.6, Y2, 1.35, Math.PI);
  placeLocker('locker_2f_east', 8.5, Y2, 1.35, Math.PI);

  // Compound Slogan & Rules Posters
  const posterRulesMat = materialLibrary.createSignMaterial('poster_rules', {
    width: 512,
    height: 320,
    bg: '#b92622',
    border: '#f0d878',
    header: '金隅科技园 · 封闭管理红线',
    headerColor: '#ffe37a',
    lines: ['21:30 准时落锁 · 严禁私藏手机', '严禁擅动强弱电箱 · 举报重奖'],
    textColor: '#ffffff',
  });
  const poster2f = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.15), posterRulesMat);
  poster2f.position.set(-5.6, Y2 + 1.85, 1.67);
  poster2f.rotation.y = Math.PI;
  root.add(poster2f);
  interactables.push({
    id: 'doc_rules_poster',
    kind: 'document',
    title: '园区宿舍管理十条红线',
    hint: '阅读墙上告示',
    position: new THREE.Vector3(-5.6, Y2 + 1.65, 1.65),
    radius: 2.3,
    enabled: true,
    targetId: 'doc_compound_rules',
  });

  const signB2f = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.42),
    materialLibrary.createSignMaterial('sign_b2f', {
      width: 384,
      height: 128,
      bg: '#1c2b3a',
      border: '#6ea8c8',
      lines: ['B 栋 宿 舍 区  ·  2 F'],
      textColor: '#e4f0f8',
    }),
  );
  signB2f.position.set(9.45, Y2 + 2.6, 0);
  signB2f.rotation.y = -Math.PI / 2;
  root.add(signB2f);

  const signExit1f = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.34),
    materialLibrary.createSignMaterial('sign_exit_1f', {
      width: 256,
      height: 96,
      bg: '#0c522a',
      border: '#72ff9f',
      lines: ['安全出口 EXIT ➔'],
      textColor: '#d9ffea',
      emissive: true,
    }),
  );
  signExit1f.position.set(-13.84, 2.75, 0);
  signExit1f.rotation.y = Math.PI / 2;
  root.add(signExit1f);

  // --- 1F LAUNDRY & PROPERTY GEAR ROOM ---
  for (let i = 0; i < 3; i++) {
    const wm = propFactory.createWashingMachine();
    wm.position.set(2.4 + i * 1.15, 0, -7.4);
    root.add(wm);
    collision.addBox(`col_wm_${i}`, 2.4 + i * 1.15, 0.48, -7.4, 0.8, 0.96, 0.76, { blocksVision: false, surface: 'metal' });
  }

  const uniformRack = propFactory.createUniformRack();
  uniformRack.position.set(8.2, 0, -5.2);
  uniformRack.rotation.y = -Math.PI / 2;
  root.add(uniformRack);
  collision.addBox('col_rack', 8.2, 0.85, -5.2, 0.5, 1.7, 1.4, { blocksVision: false });
  interactables.push({
    id: 'pickup_uniform_worker',
    kind: 'uniform',
    title: '物业维修蓝工服',
    hint: '换上伪装（空手状态可降低普通保安怀疑）',
    position: new THREE.Vector3(8.0, 1.1, -5.2),
    radius: 2.2,
    enabled: true,
    mesh: uniformRack,
    targetId: 'worker',
  });

  const laundryTable = propFactory.createDormDesk();
  laundryTable.position.set(6.5, 0, -7.35);
  root.add(laundryTable);
  collision.addBox('col_ltable', 6.5, 0.4, -7.35, 1.25, 0.8, 0.68, { blocksVision: false, surface: 'wood' });

  placePickup('pk_flashlight', 'pickup', 'flashlight', '物业强光手电', '拾取（按 T 随时开关）', 'flashlight', 6.2, 0.8, -7.3);
  placePickup('pk_wrench', 'pickup', 'wrench', '重型活动扳手', '拾取（近战自卫，公开手持会暴露伪装）', 'wrench', 6.75, 0.8, -7.3, 0.4);
  placePickup('pk_doc_catpool', 'document', 'document', 'A栋“猫池”夜班排班单', '阅读内部流转单', 'doc_catpool_memo', 6.5, 0.79, -7.1, -0.15);
  placePickup('pk_cloth_laundry', 'pickup', 'cloth_scrap', '干净布条', '拾取', 'cloth_scrap', 2.4, 0.96, -7.3);
  placeLocker('locker_1f_laundry', 2.2, 0, -3.2, Math.PI / 2);

  // --- 1F GUARD DUTY ROOM ---
  const dutyDesk = propFactory.createDutyDesk();
  dutyDesk.position.set(-1.4, 0, 5.2);
  dutyDesk.rotation.y = Math.PI;
  root.add(dutyDesk);
  collision.addBox('col_duty_desk', -1.4, 0.48, 5.2, 2.6, 0.96, 0.86, { blocksVision: false, surface: 'wood' });

  placePickup('pk_doc_shift', 'document', 'document', 'B栋夜班安保交接记录本', '翻阅寻找门禁密码线索', 'doc_shift_log', -2.25, 0.96, 5.05, 0.2);
  placePickup('pk_bandage_duty', 'pickup', 'bandage', '值班室急救绷带', '拾取', 'bandage', 3.1, 0.06, 6.8);
  placePickup('pk_bottle_duty', 'pickup', 'glass_bottle', '空玻璃瓶', '拾取诱饵', 'glass_bottle', -5.4, 0.05, 6.6);
  placeLocker('locker_1f_west', -10.8, 0, 6.9, Math.PI);

  // Checkpoint #2 in 1F Supply Corner (East-South Alcove)
  const cp2 = propFactory.createCheckpointStation();
  cp2.position.set(7.6, 0, 6.8);
  cp2.rotation.y = Math.PI;
  root.add(cp2);
  checkpointMeshes.push(cp2);
  interactables.push({
    id: 'checkpoint_1f_supply',
    kind: 'checkpoint',
    title: '楼梯暗格记事本（存档点）',
    hint: '记录当前进展与路线',
    position: new THREE.Vector3(7.6, 0.9, 6.8),
    radius: 2.1,
    enabled: true,
    targetId: '1F 楼梯间杂物暗格',
  });

  // =========================================================================
  // 8. LIGHTING, ELECTRICAL BREAKERS, CCTV CAMERAS & WATER-SHOCK TRAP
  // =========================================================================
  const addCeilingLight = (
    id: string,
    x: number,
    y: number,
    z: number,
    opts?: { withPointLight?: boolean; intensity?: number; distance?: number; flicker?: boolean; color?: number; rotY?: number },
  ) => {
    const fl = propFactory.createFluorescentLight({
      withPointLight: opts?.withPointLight ?? true,
      intensity: opts?.intensity ?? 2.6,
      distance: opts?.distance ?? 9.5,
      flicker: opts?.flicker ?? false,
      lightColor: opts?.color ?? 0xd8f1ff,
    });
    fl.group.position.set(x, y, z);
    if (opts?.rotY) fl.group.rotation.y = opts.rotY;
    root.add(fl.group);
    lights.set(id, fl);

    collision.addStealthLight({
      id,
      position: new THREE.Vector3(x, y - 0.25, z),
      range: opts?.distance ?? 9.5,
      intensity: (opts?.intensity ?? 2.6) / 3.0,
      enabled: true,
    });
  };

  // 2F Ceiling Lights (Y = 7.22)
  addCeilingLight('l_204', -10.4, 7.22, -4.8, { intensity: 1.4, distance: 7.5, color: 0xb6d6e8, flicker: true });
  addCeilingLight('l_2f_closet', -4.0, 7.22, -4.8, { intensity: 1.1, distance: 6.5, color: 0xffe4b8 });
  addCeilingLight('l_203', 3.0, 7.22, -4.8, { intensity: 1.3, distance: 7.5 });
  addCeilingLight('l_2f_corr_W', -9.2, 7.22, 0, { intensity: 2.8, distance: 9.5, flicker: true });
  addCeilingLight('l_2f_corr_M', -1.0, 7.22, 0, { intensity: 3.1, distance: 10.0 });
  addCeilingLight('l_2f_corr_E', 7.0, 7.22, 0, { intensity: 2.9, distance: 9.5, flicker: true });
  addCeilingLight('l_2f_wash', -9.5, 7.22, 4.8, { intensity: 1.6, distance: 7.5, color: 0xc2f0e0 });
  addCeilingLight('l_2f_riser', 6.8, 7.22, 4.8, { intensity: 1.5, distance: 7.0, color: 0xffe0a8 });

  // Stairwell light
  addCeilingLight('l_stair_mid', 11.75, 5.2, -6.5, { intensity: 2.2, distance: 9.0, color: 0xffe3b0 });

  // 1F Ceiling Lights (Y = 3.42)
  addCeilingLight('l_1f_corr_E', 7.2, 3.42, 0, { intensity: 2.9, distance: 9.5 });
  addCeilingLight('l_1f_corr_M', -1.2, 3.42, 0, { intensity: 3.1, distance: 10.0, flicker: true });
  addCeilingLight('l_1f_corr_W', -9.6, 3.42, 0, { intensity: 2.8, distance: 9.5 });
  addCeilingLight('l_1f_laundry', 5.4, 3.42, -4.8, { intensity: 2.2, distance: 8.5 });
  addCeilingLight('l_1f_boiler', -6.8, 3.42, -4.8, { intensity: 1.4, distance: 7.5, color: 0xffd79e, flicker: true });
  addCeilingLight('l_1f_duty', -1.2, 3.42, 4.9, { intensity: 2.5, distance: 8.5, color: 0xc4f0e8 });

  // Electrical Breakers (Everyday Weak-Current Stealth Lure Tools!)
  const brk2F = propFactory.createBreakerPanel(
    'breaker_2f',
    '2F 走廊照明配电箱',
    ['l_2f_corr_M', 'l_2f_corr_E'],
    new THREE.Vector3(-2.6, Y2 + 1.45, 1.66),
    Math.PI,
  );
  root.add(brk2F.root);
  breakers.set(brk2F.id, brk2F);
  interactables.push({
    id: 'interact_breaker_2f',
    kind: 'breaker',
    title: '2F 照明配电空开',
    hint: '拉断局部灯光并引开巡逻保安',
    position: brk2F.worldPos.clone(),
    radius: 2.0,
    enabled: true,
    targetId: brk2F.id,
  });

  const brk1F = propFactory.createBreakerPanel(
    'breaker_1f',
    '1F 西走廊照明空开',
    ['l_1f_corr_W', 'l_1f_corr_M'],
    new THREE.Vector3(-4.2, 1.45, -2.02),
    Math.PI,
  );
  root.add(brk1F.root);
  breakers.set(brk1F.id, brk1F);
  interactables.push({
    id: 'interact_breaker_1f',
    kind: 'breaker',
    title: '1F 走廊照明配电空开',
    hint: '拉断一楼走廊照明并引开保安',
    position: brk1F.worldPos.clone(),
    radius: 2.0,
    enabled: true,
    targetId: brk1F.id,
  });

  // 2F CCTV Weak-Current Junction Box (Located in 2F Riser Room!)
  const cctvBox = propFactory.createBreakerPanel(
    'cctv_junction_box',
    'B栋监控弱电接线盒',
    [],
    new THREE.Vector3(6.6, Y2 + 1.45, 7.82),
    Math.PI,
  );
  root.add(cctvBox.root);
  interactables.push({
    id: 'interact_cctv_junction',
    kind: 'cctv_junction',
    title: 'B栋监控弱电接线盒',
    hint: '弱电短接：冻结监控 15 秒并接入旧手机分屏',
    position: new THREE.Vector3(6.6, Y2 + 1.45, 7.6),
    radius: 2.2,
    enabled: true,
    targetId: 'cam_2f_stair',
  });

  // Security CCTV Cameras (Real RenderTarget 256x144 @ 6FPS!)
  const cam2F = propFactory.createSecurityCamera(
    'cam_2f_stair',
    'CAM-01 · B栋2F东走廊',
    new THREE.Vector3(9.1, Y2 + 3.02, -1.45),
    -Math.PI * 0.56,
    0.52,
    0.42,
    -0.34,
  );
  root.add(cam2F.root);
  cameras.push(cam2F);

  const cam1F = propFactory.createSecurityCamera(
    'cam_1f_exit',
    'CAM-02 · B栋1F中庭出口',
    new THREE.Vector3(-13.4, 3.02, -1.45),
    Math.PI * 0.48,
    0.48,
    0.38,
    -0.32,
  );
  root.add(cam1F.root);
  cameras.push(cam1F);

  // 1F Water Puddle + Exposed Weak-Current Socket Trap!
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x2a4554,
    roughness: 0.08,
    metalness: 0.42,
    transparent: true,
    opacity: 0.78,
  });
  const puddleMesh = new THREE.Mesh(new THREE.CircleGeometry(1.55, 22), puddleMat);
  puddleMesh.rotation.x = -Math.PI / 2;
  puddleMesh.position.set(-8.2, 0.025, 0.0);
  root.add(puddleMesh);

  const sparkLight = new THREE.PointLight(0x55d8ff, 0, 5.5, 2);
  sparkLight.position.set(-8.2, 0.4, 0.0);
  root.add(sparkLight);

  const trapSwitch = new THREE.Mesh(
    new THREE.BoxGeometry(0.18, 0.24, 0.1),
    materialLibrary.getEmissive('trap_sw', 0x3ec8ff, 0.55),
  );
  trapSwitch.position.set(-8.2, 1.35, -1.96);
  root.add(trapSwitch);

  const waterTrap: WaterTrapRig = {
    id: 'trap_1f_puddle',
    puddleCenter: new THREE.Vector3(-8.2, 0, 0),
    puddleRadius: 1.75,
    switchPos: new THREE.Vector3(-8.2, 1.35, -2.05),
    armed: true,
    activeTimer: 0,
    sparkLight,
    puddleMat,
  };

  interactables.push({
    id: 'interact_water_trap',
    kind: 'water_trap',
    title: '裸露弱电接线端子（积水陷阱）',
    hint: '向走廊积水瞬间通电，麻痹踏入水洼的安保',
    position: new THREE.Vector3(-8.2, 1.35, -2.1),
    radius: 2.1,
    enabled: true,
    targetId: waterTrap.id,
  });

  // =========================================================================
  // 9. RAINY EXTERIOR COMPOUND VISTA (Perimeter Wall, Watchtower, Building A, Palms, Rain)
  // =========================================================================
  // 3.5m Perimeter concrete wall + angled razor wire frames
  const perimMat = materialLibrary.getPbr('concrete_damp', { repeatX: 12, repeatY: 1 });
  const wireMat = materialLibrary.getSolid('razor_wire', 0x626b73, 0.4, 0.85);
  const addPerimWall = (cx: number, cz: number, sx: number, sz: number) => {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(sx, 3.6, sz), perimMat);
    wall.position.set(cx, 1.8, cz);
    root.add(wall);
    // Razor wire coil top silhouette
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, Math.max(sx, sz), 8, 1, true), wireMat);
    if (sx > sz) coil.rotation.z = Math.PI / 2;
    else coil.rotation.x = Math.PI / 2;
    coil.position.set(cx, 3.92, cz);
    root.add(coil);
  };
  addPerimWall(-8, -26, 70, 0.45);
  addPerimWall(-42, -4, 0.45, 52);
  addPerimWall(26, -4, 0.45, 52);

  // Corner Steel Watchtower with Sweeping Volumetric Searchlight (visible from 204 window & Main Menu!)
  const watchtower = propFactory.createWatchtower();
  watchtower.group.position.set(-22, 0, -23);
  root.add(watchtower.group);

  // Distant Building A ("金隅国际科技园" — Act 2 Cat-Pool Tower!) across West Courtyard
  const bldgA = new THREE.Group();
  bldgA.position.set(-34, 0, -2);
  const bAbody = new THREE.Mesh(new THREE.BoxGeometry(10, 14.5, 24), materialLibrary.getPbr('concrete_damp', { repeatX: 4, repeatY: 4, tint: 0x707880 }));
  bAbody.position.y = 7.25;
  bldgA.add(bAbody);

  // Glowing blue-lit "Cat-Pool" night-shift windows on Building A
  const blueWinMat = materialLibrary.getEmissive('bldgA_win', 0x56b2e8, 1.35);
  for (let floor = 0; floor < 3; floor++) {
    for (let w = 0; w < 6; w++) {
      if ((floor + w) % 5 === 2) continue; // Some dark rooms for realism
      const win = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 1.35), blueWinMat);
      win.position.set(5.05, 3.2 + floor * 3.8, -8.5 + w * 3.4);
      win.rotation.y = Math.PI / 2;
      bldgA.add(win);
    }
  }

  // Glowing Red/Gold Compound Rooftop Neon Sign
  const neonMat = materialLibrary.createSignMaterial('compound_neon', {
    width: 512,
    height: 128,
    bg: '#150809',
    border: '#ff4238',
    lines: ['金 隅 国 际 科 技 园'],
    textColor: '#ff5247',
    grime: false,
    emissive: true,
  });
  const neonSign = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.7, 9.2), neonMat);
  neonSign.position.set(5.1, 15.6, 0);
  bldgA.add(neonSign);
  root.add(bldgA);

  // Courtyard High-Pressure Sodium Lamp Pole
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 8.2, 8), barMat);
  pole.position.set(-20, 4.1, 4.2);
  root.add(pole);
  const lampHead = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.32), materialLibrary.getEmissive('sodium', 0xffae4a, 2.5));
  lampHead.position.set(-19.6, 8.1, 4.2);
  root.add(lampHead);
  const sodiumLight = new THREE.PointLight(0xffa43c, 5.2, 22, 1.4);
  sodiumLight.position.set(-19.4, 7.7, 4.2);
  root.add(sodiumLight);

  // Swaying Tropical Palm Silhouettes around Perimeter
  const palmCoords: [number, number, number][] = [
    [-16, -18, 1.05],
    [-6, -21, 0.92],
    [8, -19, 1.15],
    [-29, -15, 1.1],
    [-24, 10, 0.96],
    [-18, -11, 0.85],
  ];
  for (const [px, pz, sc] of palmCoords) {
    const palm = propFactory.createPalmTree(sc);
    palm.position.set(px, 0, pz);
    root.add(palm);
    palmTrees.push(palm);
  }

  // Falling 3D Tropical Rain Particles
  const rainCount = 1400;
  const rainPositions = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPositions[i * 3] = -36 + Math.random() * 58;
    rainPositions[i * 3 + 1] = Math.random() * 18;
    rainPositions[i * 3 + 2] = -28 + Math.random() * 44;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
  const rainMat = new THREE.PointsMaterial({
    color: 0xaec8dc,
    size: 0.12,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  root.add(rainPoints);

  // =========================================================================
  // 10. GLOBAL AMBIENT & SINGLE EXTERIOR MOON DIRECTIONAL LIGHT (Strict Shadow Budget!)
  // =========================================================================
  const hemi = new THREE.HemisphereLight(0x3a4f66, 0x16181c, 0.72);
  root.add(hemi);

  // Shadow Caster #1 (the ONLY exterior directional shadow caster; #2 is player flashlight SpotLight!)
  const moonLight = new THREE.DirectionalLight(0x7098c4, 0.95);
  moonLight.position.set(-22, 26, -18);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  moonLight.shadow.camera.near = 2;
  moonLight.shadow.camera.far = 70;
  moonLight.shadow.camera.left = -28;
  moonLight.shadow.camera.right = 28;
  moonLight.shadow.camera.top = 24;
  moonLight.shadow.camera.bottom = -24;
  moonLight.shadow.bias = -0.0008;
  root.add(moonLight);

  // =========================================================================
  // 11. ROOM ZONES & MULTI-FLOOR NAVGRAPH FOR GUARDS
  // =========================================================================
  collision.addRoom({ id: 'room204', name: 'B栋 204 宿舍', floor: 2, indoors: true, min: new THREE.Vector3(-14, 3.6, -8), max: new THREE.Vector3(-6.5, 7.3, -1.8), surface: 'tile' });
  collision.addRoom({ id: 'closet2f', name: '2F 储藏检修间', floor: 2, indoors: true, min: new THREE.Vector3(-6.5, 3.6, -8), max: new THREE.Vector3(-1.5, 7.3, -1.8), surface: 'concrete' });
  collision.addRoom({ id: 'room203', name: 'B栋 203 宿舍', floor: 2, indoors: true, min: new THREE.Vector3(-1.5, 3.6, -8), max: new THREE.Vector3(9.5, 7.3, -1.8), surface: 'tile' });
  collision.addRoom({ id: 'corr2f', name: 'B栋 2F 走廊', floor: 2, indoors: true, min: new THREE.Vector3(-14, 3.6, -1.8), max: new THREE.Vector3(9.5, 7.3, 1.8), surface: 'tile' });
  collision.addRoom({ id: 'wash2f', name: '2F 公共洗漱间', floor: 2, indoors: true, min: new THREE.Vector3(-14, 3.6, 1.8), max: new THREE.Vector3(-5.0, 7.3, 8.0), surface: 'water' });
  collision.addRoom({ id: 'room206', name: 'B栋 206 宿舍', floor: 2, indoors: true, min: new THREE.Vector3(-5.0, 3.6, 1.8), max: new THREE.Vector3(4.0, 7.3, 8.0), surface: 'tile' });
  collision.addRoom({ id: 'riser2f', name: '2F 弱电监控井室', floor: 2, indoors: true, min: new THREE.Vector3(4.0, 3.6, 1.8), max: new THREE.Vector3(9.5, 7.3, 8.0), surface: 'concrete' });
  collision.addRoom({ id: 'stairwell', name: 'B栋 东侧楼梯间', floor: 2, indoors: true, min: new THREE.Vector3(9.5, -0.2, -8.0), max: new THREE.Vector3(14.0, 7.3, 2.0), surface: 'concrete' });

  collision.addRoom({ id: 'corr1f', name: 'B栋 1F 主走廊', floor: 1, indoors: true, min: new THREE.Vector3(-14, -0.2, -1.8), max: new THREE.Vector3(9.5, 3.5, 1.8), surface: 'tile' });
  collision.addRoom({ id: 'laundry1f', name: '1F 物业洗衣房', floor: 1, indoors: true, min: new THREE.Vector3(1.5, -0.2, -8.0), max: new THREE.Vector3(9.5, 3.5, -1.8), surface: 'tile' });
  collision.addRoom({ id: 'boiler1f', name: '1F 配电杂物间', floor: 1, indoors: true, min: new THREE.Vector3(-14, -0.2, -8.0), max: new THREE.Vector3(1.5, 3.5, -1.8), surface: 'concrete' });
  collision.addRoom({ id: 'duty1f', name: '1F 安保值班室', floor: 1, indoors: true, min: new THREE.Vector3(-6.5, -0.2, 1.8), max: new THREE.Vector3(4.0, 3.5, 8.0), surface: 'tile' });
  collision.addRoom({ id: 'supply1f', name: '1F 楼梯间杂物角', floor: 1, indoors: true, min: new THREE.Vector3(4.0, -0.2, 1.8), max: new THREE.Vector3(9.5, 3.5, 8.0), surface: 'concrete' });
  collision.addRoom({ id: 'courtyard', name: '园区雨夜中庭', floor: 1, indoors: false, min: new THREE.Vector3(-42, -0.5, -26), max: new THREE.Vector3(-14.1, 14, 16), surface: 'water' });

  // NavGraph Nodes (2F, Stairwell, 1F + Doorway-Aligned Room Nodes so guards pass dead-center through every door!)
  nav.addNode('2f_wash_door', -9.5, Y2, 0, 2);
  nav.addNode('2f_r204_door', -8.2, Y2, 0, 2);
  nav.addNode('2f_closet_door', -3.8, Y2, 0, 2);
  nav.addNode('2f_r206_door', -0.5, Y2, 0, 2);
  nav.addNode('2f_r203_door', 2.0, Y2, 0, 2);
  nav.addNode('2f_riser_door', 6.5, Y2, 0, 2);
  nav.addNode('2f_r204', -8.2, Y2, -4.2, 2);
  nav.addNode('2f_closet', -3.8, Y2, -4.2, 2);
  nav.addNode('2f_r203', 2.0, Y2, -4.2, 2);
  nav.addNode('2f_r206', -0.5, Y2, 4.2, 2);
  nav.addNode('2f_wash', -9.5, Y2, 3.8, 2);
  nav.addNode('2f_riser', 6.5, Y2, 3.8, 2);
  nav.addNode('2f_stair_top', 10.6, Y2, 0, 2);
  nav.addNode('stair_mid_w', 10.6, 1.9, -6.5, 2);
  nav.addNode('stair_mid_e', 12.8, 1.9, -6.5, 1);
  nav.addNode('1f_stair_bot', 12.6, 0, 0, 1);

  nav.addNode('1f_e', 8.5, 0, 0, 1);
  nav.addNode('1f_laundry_door', 5.2, 0, 0, 1);
  nav.addNode('1f_duty_door', 2.6, 0, 0, 1);
  nav.addNode('1f_boiler_e_door', -5.2, 0, 0, 1);
  nav.addNode('1f_boiler_w_door', -10.5, 0, 0, 1);
  nav.addNode('1f_w', -12.6, 0, 0, 1);
  nav.addNode('1f_laundry', 5.2, 0, -4.2, 1);
  nav.addNode('1f_duty', 2.6, 0, 3.8, 1);
  nav.addNode('1f_boiler_e', -5.2, 0, -4.2, 1);
  nav.addNode('1f_boiler_w', -10.5, 0, -4.2, 1);

  nav.connect('2f_wash_door', '2f_wash');
  nav.connect('2f_wash_door', '2f_r204_door');
  nav.connect('2f_r204_door', '2f_r204');
  nav.connect('2f_r204_door', '2f_closet_door');
  nav.connect('2f_closet_door', '2f_closet');
  nav.connect('2f_closet_door', '2f_r206_door');
  nav.connect('2f_r206_door', '2f_r206');
  nav.connect('2f_r206_door', '2f_r203_door');
  nav.connect('2f_r203_door', '2f_r203');
  nav.connect('2f_r203_door', '2f_riser_door');
  nav.connect('2f_riser_door', '2f_riser');
  nav.connect('2f_riser_door', '2f_stair_top');
  nav.connect('2f_stair_top', 'stair_mid_w');
  nav.connect('stair_mid_w', 'stair_mid_e');
  nav.connect('stair_mid_e', '1f_stair_bot');
  nav.connect('1f_stair_bot', '1f_e');
  nav.connect('1f_e', '1f_laundry_door');
  nav.connect('1f_laundry_door', '1f_laundry');
  nav.connect('1f_laundry_door', '1f_duty_door');
  nav.connect('1f_duty_door', '1f_duty');
  nav.connect('1f_duty_door', '1f_boiler_e_door');
  nav.connect('1f_boiler_e_door', '1f_boiler_e');
  nav.connect('1f_boiler_e_door', '1f_boiler_w_door');
  nav.connect('1f_boiler_w_door', '1f_boiler_w');
  nav.connect('1f_boiler_e', '1f_boiler_w');
  nav.connect('1f_boiler_w_door', '1f_w');

  return {
    act: 1,
    root,
    doors,
    cameras,
    breakers,
    lights,
    interactables,
    waterTrap,
    checkpointMeshes,
    watchtower,
    rainPoints,
    palmTrees,
    moonLight,
    courtyardTriggerX: -14.4,
    patrolRoutes: {
      guard2F: [
        new THREE.Vector3(-9.8, Y2, 0.2),
        new THREE.Vector3(-1.5, Y2, 0.2),
        new THREE.Vector3(6.5, Y2, 0.1),
        new THREE.Vector3(6.5, Y2, 3.6),
        new THREE.Vector3(6.5, Y2, -0.2),
        new THREE.Vector3(-2.5, Y2, -0.2),
      ],
      guard1F: [
        new THREE.Vector3(7.5, 0, 0.1),
        new THREE.Vector3(2.6, 0, 0.1),
        new THREE.Vector3(2.6, 0, 3.6),
        new THREE.Vector3(2.6, 0, 0.1),
        new THREE.Vector3(-2.0, 0, 0.1),
        new THREE.Vector3(-8.2, 0, 0.0), // Passes over water puddle trap!
        new THREE.Vector3(-11.8, 0, 0.0),
        new THREE.Vector3(-2.0, 0, -0.2),
      ],
    },
  };
}
