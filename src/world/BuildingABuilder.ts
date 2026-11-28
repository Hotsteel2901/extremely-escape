import * as THREE from 'three';
import { materialLibrary } from '../assets/MaterialLibrary';
import { BreakerRig, CameraRig, DoorRig, FluorescentHandle, propFactory } from '../assets/PropFactory';
import { NoirNpcRig } from '../assets/CharacterRig';
import { CollisionWorld } from './CollisionWorld';
import { NavGraph } from './NavGraph';
import { InteractableDef, SharedBuiltWorld, WaterTrapRig } from './WorldTypes';

export interface BuiltAct2World extends SharedBuiltWorld {
  act: 2;
  suQingNpc: NoirNpcRig;
  baoGeDeskPos: THREE.Vector3;
  signalZoneCenter: THREE.Vector3;
  patrolRoutes: {
    guard1F: THREE.Vector3[];
    guard2F: THREE.Vector3[];
    guard3F: THREE.Vector3[];
    baoGe: THREE.Vector3[];
  };
}

export function buildAct2World(collision: CollisionWorld, nav: NavGraph): BuiltAct2World {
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

  const wallOuterMat = materialLibrary.getPbr('concrete_damp', { repeatX: 7, repeatY: 3 });
  const wallInnerMat = materialLibrary.getPbr('plaster_peeling', { repeatX: 3, repeatY: 1, tint: 0xdce4ea });
  const floor1Mat = materialLibrary.getPbr('terrazzo_corridor', { repeatX: 10, repeatY: 6 });
  const floor2Mat = materialLibrary.getPbr('dorm_floor_tile', { repeatX: 10, repeatY: 6, tint: 0x9aa8b4 });
  const floor3Mat = materialLibrary.getPbr('terrazzo_corridor', { repeatX: 10, repeatY: 6, tint: 0xb6bec4 });
  const ceilingMat = materialLibrary.getPbr('concrete_ceiling', { repeatX: 8, repeatY: 6 });
  const asphaltMat = materialLibrary.getPbr('asphalt_wet', { repeatX: 14, repeatY: 14 });
  const barMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x2d3338, metalness: 0.82 });

  const Y1 = 0.0;
  const Y2 = 3.8;
  const Y3 = 7.6;
  const H = 3.5;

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
    if (leftEnd - x1 > 0.05) addSolidBox(`${prefix}_L`, (x1 + leftEnd) / 2, yBase + h / 2, z, leftEnd - x1, h, thick, mat);
    if (x2 - rightStart > 0.05) addSolidBox(`${prefix}_R`, (rightStart + x2) / 2, yBase + h / 2, z, x2 - rightStart, h, thick, mat);
    if (h - doorH > 0.05) addSolidBox(`${prefix}_T`, doorX, yBase + doorH + (h - doorH) / 2, z, doorW, h - doorH, thick, mat);
  };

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
    if (northEnd - z1 > 0.05) addSolidBox(`${prefix}_N`, x, yBase + h / 2, (z1 + northEnd) / 2, thick, h, northEnd - z1, mat);
    if (z2 - southStart > 0.05) addSolidBox(`${prefix}_S`, x, yBase + h / 2, (southStart + z2) / 2, thick, h, z2 - southStart, mat);
    if (h - doorH > 0.05) addSolidBox(`${prefix}_T`, x, yBase + doorH + (h - doorH) / 2, doorZ, thick, h - doorH, doorW, mat);
  };

  // =========================================================================
  // 1. FLOOR SLABS (1F Y=0.0, 2F Y=3.8, 3F Y=7.6, Roof Y=11.3)
  // Building Footprint: X ∈ [-16, +16], Z ∈ [-10, +10]
  // East Stairwell Shaft: X ∈ [+11.5, +16.0], Z ∈ [-10.0, +2.0]
  // =========================================================================
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 90), asphaltMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.05, 0);
  root.add(ground);

  // 1F Full Floor
  addSolidBox('a_floor_1f', 0, -0.1, 0, 32.2, 0.2, 20.2, floor1Mat, { surface: 'tile' });

  // 2F Floor Slab (leaves East Stairwell void at X=[11.5..16], Z=[-10..-1.8])
  addSolidBox('a_slab_2f_main', -2.25, Y2 - 0.15, 0, 27.5, 0.3, 20.2, floor2Mat, { surface: 'tile' });
  addSolidBox('a_slab_2f_stair_land', 13.75, Y2 - 0.15, 4.1, 4.5, 0.3, 11.8, floor2Mat, { surface: 'concrete' });

  // 3F Floor Slab (leaves exact same East Stairwell void at X=[11.5..16], Z=[-10..-1.8])
  addSolidBox('a_slab_3f_main', -2.25, Y3 - 0.15, 0, 27.5, 0.3, 20.2, floor3Mat, { surface: 'tile' });
  addSolidBox('a_slab_3f_stair_land', 13.75, Y3 - 0.15, 4.1, 4.5, 0.3, 11.8, floor3Mat, { surface: 'concrete' });

  // Roof Slab
  addSolidBox('a_roof', 0, 11.25, 0, 32.4, 0.3, 20.4, ceilingMat);

  // Exterior Perimeter Shell of Building A (Height 11.1m)
  addSolidBox('a_ext_N', 0, 5.55, -10.0, 32.2, 11.1, 0.26, wallOuterMat);
  addSolidBox('a_ext_S', 0, 5.55, 10.0, 32.2, 11.1, 0.26, wallOuterMat);
  addSolidBox('a_ext_E', 16.0, 5.55, 0, 0.26, 11.1, 20.2, wallOuterMat);
  addSolidBox('a_ext_W', -16.0, 5.55, 0, 0.26, 11.1, 20.2, wallOuterMat);

  // =========================================================================
  // 2. THREE-STORY STACKED SWITCHBACK CONCRETE STAIRWELL (1F <-> 2F <-> 3F)
  // Shaft X ∈ [11.5..16.0], Z ∈ [-10.0..+2.0]
  // West flight (X ∈ [11.6..13.68]) climbs North (-1.8 -> -6.2)
  // Mid-landing (Z ∈ [-9.85..-6.2])
  // East flight (X ∈ [13.82..15.85]) climbs South (-6.2 -> -1.8)
  // =========================================================================
  // Separation wall between main floors and stairwell north void (Z ∈ [-10..-1.8] at X=11.5)
  addSolidBox('a_stair_west_wall', 11.5, 5.55, -5.9, 0.22, 11.1, 8.2, wallInnerMat);
  // South enclosure wall behind stairwell shaft at Z = +2.0 (X ∈ [11.5..16.0]) on 1F & 2F (on 3F it connects to freight exit!)
  addSolidBox('a_stair_south_12', 13.75, 3.65, 2.0, 4.4, 7.3, 0.22, wallInnerMat);
  addWallXWithDoor('a_stair_south_3', 11.5, 16.0, 2.0, Y3, H, 13.7, 1.5, 2.35, wallInnerMat);

  // Central stair core divider along X = 13.75, Z ∈ [-6.2..-1.8]
  addSolidBox('a_stair_core', 13.75, 5.55, -4.0, 0.16, 10.8, 4.4, wallInnerMat);

  const buildStairLevel = (levelIdx: number, baseY: number) => {
    const midY = baseY + 1.9;
    const topY = baseY + 3.8;

    // Mid-landing slab at midY
    addSolidBox(`a_stair_mid_${levelIdx}`, 13.75, midY - 0.12, -8.0, 4.25, 0.24, 3.65, floor1Mat, { surface: 'concrete' });

    const steps = 11;
    const len = 4.4;
    // Flight A: West lane climbs North (Z = -1.8 -> -6.2, baseY -> midY)
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const z = -1.8 - t * len;
      const yTop = baseY + ((i + 1) / steps) * 1.9;
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, len / steps + 0.05), floor1Mat);
      step.position.set(12.64, yTop - 0.11, z);
      root.add(step);
    }
    collision.addRamp({
      id: `a_ramp_${levelIdx}A`,
      minX: 11.6,
      maxX: 13.68,
      minZ: -6.25,
      maxZ: -1.75,
      startZ: -1.8,
      endZ: -6.2,
      startY: baseY,
      endY: midY,
      surface: 'concrete',
    });

    // Flight B: East lane climbs South (Z = -6.2 -> -1.8, midY -> topY)
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      const z = -6.2 + t * len;
      const yTop = midY + ((i + 1) / steps) * 1.9;
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.22, len / steps + 0.05), floor1Mat);
      step.position.set(14.84, yTop - 0.11, z);
      root.add(step);
    }
    collision.addRamp({
      id: `a_ramp_${levelIdx}B`,
      minX: 13.82,
      maxX: 15.86,
      minZ: -6.25,
      maxZ: -1.75,
      startZ: -6.2,
      endZ: -1.8,
      startY: midY,
      endY: topY,
      surface: 'concrete',
    });
  };

  buildStairLevel(1, Y1);
  buildStairLevel(2, Y2);

  // Protective guardrail on 3F stair landing edge (Z = -1.8, X ∈ [11.6..13.7]) so player can't walk off 3F into Flight 2A void from the wrong side
  addSolidBox('a_stair_3f_guard', 12.65, Y3 + 0.55, -1.82, 2.05, 1.1, 0.12, barMat, { blocksVision: false });

  // =========================================================================
  // 3. 1F LAYOUT (打卡安检大厅 · 北侧后勤绕行廊 · 东南配电间)
  // =========================================================================
  // North flank corridor wall at Z = -5.6 (X ∈ [-16..+11.5]) with two open/doorways so player can bypass turnstile!
  addWallXWithDoor('a1f_north_W', -16.0, -5.0, -5.6, Y1, H, -11.5, 1.4, 2.3, wallInnerMat);
  addWallXWithDoor('a1f_north_E', -5.0, 11.5, -5.6, Y1, H, 5.5, 1.4, 2.3, wallInnerMat);

  // South 1F partition for SE Server/Checkpoint Room (X ∈ [+3.5..+11.5], Z ∈ [+2.5..+10])
  addWallXWithDoor('a1f_south_se', 3.5, 11.5, 2.5, Y1, H, 7.5, 1.5, 2.35, wallInnerMat);
  addSolidBox('a1f_south_div', 3.5, Y1 + H / 2, 6.25, 0.22, H, 7.5, wallInnerMat);

  // Security Turnstile Gate blocking direct Lobby rush at X = -6.0, Z ∈ [-5.4..+9.8]
  addSolidBox('a1f_glass_N', -6.0, 0.65, -3.5, 0.14, 1.3, 4.0, barMat, { blocksVision: false });
  addSolidBox('a1f_glass_S', -6.0, 0.65, 5.5, 0.14, 1.3, 8.6, barMat, { blocksVision: false });
  const ts1 = propFactory.createTurnstileGate();
  ts1.position.set(-6.0, 0, -0.4);
  ts1.rotation.y = Math.PI / 2;
  root.add(ts1);
  collision.addBox('col_turnstile', -6.0, 0.65, -0.4, 1.2, 1.3, 2.4, { blocksVision: false, surface: 'metal' });

  // 1F Reception Security Desk
  const desk1F = propFactory.createDutyDesk();
  desk1F.position.set(-1.5, 0, 5.2);
  desk1F.rotation.y = Math.PI;
  root.add(desk1F);
  collision.addBox('col_a1f_desk', -1.5, 0.48, 5.2, 2.6, 0.96, 0.86, { blocksVision: false });

  // 1F Pantry Table & Loot (Chili Powder + Spray Bottle -> Craft Pepper Spray! + Fire Extinguisher!)
  const pantryDesk = propFactory.createDormDesk();
  pantryDesk.position.set(-8.2, 0, -8.8);
  root.add(pantryDesk);
  collision.addBox('col_a1f_pantry', -8.2, 0.4, -8.8, 1.25, 0.8, 0.68, { blocksVision: false });

  const registerPickup = (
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
      radius: 2.2,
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
    const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
    interactables.push({
      id,
      kind: 'locker',
      title: '铁皮更衣柜',
      hint: '钻入柜内躲避巡逻',
      position: new THREE.Vector3(x + fwd.x * 0.45, y + 1.1, z + fwd.z * 0.45),
      radius: 1.9,
      enabled: true,
      hidePos: new THREE.Vector3(x + fwd.x * 0.12, y, z + fwd.z * 0.12),
      exitPos: new THREE.Vector3(x + fwd.x * 0.95, y, z + fwd.z * 0.95),
      hideYaw: rotY,
    });
  };

  registerPickup('a_pk_chili', 'pickup', 'chili_powder', '高辣度辣椒粉包', '拾取（与喷瓶合成辣椒水喷雾）', 'chili_powder', -8.4, 0.8, -8.75);
  registerPickup('a_pk_spray', 'pickup', 'spray_bottle', '清洁塑料喷壶', '拾取（按 [B] 与辣椒粉合成辣椒喷雾）', 'spray_bottle', -7.9, 0.8, -8.75);
  registerPickup('a_pk_ext1', 'pickup', 'fire_extinguisher', '干粉灭火器', '拾取（左键喷射浓烟盲化安保与监控！）', 'fire_extinguisher', -14.2, 0.02, -8.8);
  registerPickup('a_doc_shift', 'document', 'document', 'A栋内线分机与巡逻备忘', '翻阅了解内线电话与豹哥习惯', 'doc_security_shift_a', -2.1, 0.95, 5.1);

  placeLocker('a_locker_1f_N', 2.2, 0, -9.2, 0);
  placeLocker('a_locker_1f_S', 4.4, 0, 8.8, Math.PI);

  // 1F Checkpoint #1
  const cpA1 = propFactory.createCheckpointStation();
  cpA1.position.set(10.2, 0, 8.6);
  cpA1.rotation.y = Math.PI;
  root.add(cpA1);
  checkpointMeshes.push(cpA1);
  interactables.push({
    id: 'cp_a_1f',
    kind: 'checkpoint',
    title: '隐蔽记事本（存档点）',
    hint: '记录 A栋 1F 潜入进展',
    position: new THREE.Vector3(10.2, 0.9, 8.6),
    radius: 2.1,
    enabled: true,
    targetId: 'A栋 1F 配电杂物间',
  });

  // 1F Intercom Phone (Everyday Weak-Current Lure!)
  const ic1 = propFactory.createIntercomPhone();
  ic1.position.set(-4.2, 1.4, -5.82);
  ic1.rotation.y = Math.PI;
  root.add(ic1);
  interactables.push({
    id: 'intercom_a_1f',
    kind: 'intercom',
    title: '1F 内线分机接线盒',
    hint: '弱电短接拨响 1F 东侧前台电话，调离巡逻保安',
    position: new THREE.Vector3(-4.2, 1.4, -6.0),
    radius: 2.0,
    enabled: true,
    ringTargetPos: new THREE.Vector3(8.2, 0.6, 5.5),
  });

  // 1F AC Drain Water Puddle Electric Trap!
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x264455,
    roughness: 0.08,
    metalness: 0.45,
    transparent: true,
    opacity: 0.78,
  });
  const puddleMesh = new THREE.Mesh(new THREE.CircleGeometry(1.65, 22), puddleMat);
  puddleMesh.rotation.x = -Math.PI / 2;
  puddleMesh.position.set(7.5, 0.025, 0.0);
  root.add(puddleMesh);

  const sparkLight = new THREE.PointLight(0x55d8ff, 0, 5.5, 2);
  sparkLight.position.set(7.5, 0.4, 0.0);
  root.add(sparkLight);

  const waterTrap: WaterTrapRig = {
    id: 'trap_a_1f_puddle',
    puddleCenter: new THREE.Vector3(7.5, 0, 0),
    puddleRadius: 1.85,
    switchPos: new THREE.Vector3(7.5, 1.35, -5.3),
    armed: true,
    activeTimer: 0,
    sparkLight,
    puddleMat,
  };
  interactables.push({
    id: 'interact_a_water_trap',
    kind: 'water_trap',
    title: '空调排水弱电端子（积水陷阱）',
    hint: '向大厅水洼通电麻痹巡逻保安',
    position: new THREE.Vector3(7.5, 1.35, -5.3),
    radius: 2.2,
    enabled: true,
    targetId: waterTrap.id,
  });

  // 1F Compound Motivational Propaganda Banner
  const banner1F = new THREE.Mesh(
    new THREE.PlaneGeometry(5.2, 1.35),
    materialLibrary.createSignMaterial('a_banner_1f', {
      width: 512,
      height: 160,
      bg: '#9e1b18',
      border: '#f0cf65',
      header: '金隅国际科技园 · A栋业务中心',
      headerColor: '#ffe074',
      lines: ['高业绩就是通行证 · 严禁携带个人手机上楼'],
      textColor: '#ffffff',
    }),
  );
  banner1F.position.set(-1.5, 2.55, 9.82);
  banner1F.rotation.y = Math.PI;
  root.add(banner1F);

  // =========================================================================
  // 4. 2F LAYOUT — 大型“猫池”电诈开放大厅 (InstancedMesh 256 Glowing Phones + 16 Cubicles!)
  // =========================================================================
  // South rooms on 2F (Z ∈ [+5.0..+10.0]): Tea Room (West) & Storage (East)
  addWallXWithDoor('a2f_south_tea', -16.0, -2.0, 5.0, Y2, H, -9.0, 1.4, 2.3, wallInnerMat);
  addWallXWithDoor('a2f_south_stor', -2.0, 11.5, 5.0, Y2, H, 5.2, 1.4, 2.3, wallInnerMat);
  addSolidBox('a2f_south_div', -2.0, Y2 + H / 2, 7.5, 0.22, H, 5.0, wallInnerMat);

  // 8 Towering "猫池" Cat-Pool Phone Racks (256 glowing smartphones!) along North Wall & Spine
  const catPoolPlacements = [
    { x: -13.0, y: Y2, z: -9.2, rotY: 0 },
    { x: -9.5, y: Y2, z: -9.2, rotY: 0 },
    { x: -6.0, y: Y2, z: -9.2, rotY: 0 },
    { x: -2.5, y: Y2, z: -9.2, rotY: 0 },
    { x: 1.5, y: Y2, z: -9.2, rotY: 0 },
    { x: 5.0, y: Y2, z: -9.2, rotY: 0 },
    { x: 8.5, y: Y2, z: -9.2, rotY: 0 },
    { x: -14.8, y: Y2, z: -4.2, rotY: Math.PI / 2 },
  ];
  root.add(propFactory.createCatPoolBatch(catPoolPlacements));
  catPoolPlacements.forEach((p, idx) => {
    const sx = Math.abs(p.rotY) > 0.5 ? 0.5 : 1.55;
    const sz = Math.abs(p.rotY) > 0.5 ? 1.55 : 0.5;
    collision.addBox(`col_catpool_${idx}`, p.x, p.y + 1.05, p.z, sx, 2.1, sz, { surface: 'metal' });
  });

  // 16 Scam Cubicles (InstancedMesh, waist-high 1.18m crouch stealth cover!)
  const cubiclePlacements: { x: number; y: number; z: number; rotY: number }[] = [];
  const rowXs = [-11.5, -7.5, -3.5, 0.5, 4.5, 8.2];
  for (const cx of rowXs) {
    cubiclePlacements.push({ x: cx, y: Y2, z: -5.4, rotY: 0 });
    cubiclePlacements.push({ x: cx, y: Y2, z: -1.4, rotY: Math.PI });
  }
  for (const cx of [-11.5, -6.5, -1.5, 3.5]) {
    cubiclePlacements.push({ x: cx, y: Y2, z: 2.3, rotY: 0 });
  }
  root.add(propFactory.createCubicleBatch(cubiclePlacements));
  cubiclePlacements.forEach((c, idx) => {
    // Low crouch cover collider: blocks movement & blocks vision ONLY at crouch level cleanly!
    collision.addBox(`col_cub_${idx}`, c.x, c.y + 0.58, c.z, 1.52, 1.16, 0.74, {
      blocksVision: true,
      surface: 'wood',
    });
  });

  // Overhead Cat-Pool Hall Banner
  const banner2F = new THREE.Mesh(
    new THREE.PlaneGeometry(6.4, 1.25),
    materialLibrary.createSignMaterial('a_banner_2f', {
      width: 512,
      height: 128,
      bg: '#0c233a',
      border: '#4fc3ff',
      header: '欧美盘夜班攻坚 · 320 路猫池群控大厅',
      headerColor: '#6be0ff',
      lines: ['今夜指标 180 万 · 完不成任务自觉去体罚区'],
      textColor: '#ffffff',
      emissive: true,
    }),
  );
  banner2F.position.set(-2.5, Y2 + 2.75, -9.8);
  root.add(banner2F);

  // 2F Tea Room & Cat-Pool Loot
  const teaDesk = propFactory.createDormDesk();
  teaDesk.position.set(-13.5, Y2, 8.8);
  root.add(teaDesk);
  collision.addBox('col_tea_desk', -13.5, Y2 + 0.4, 8.8, 1.25, 0.8, 0.68, { blocksVision: false });

  registerPickup('a_pk_sedative', 'pickup', 'sedative', '强效安眠滴剂', '拾取（可暗中倒入 3F 豹哥茶杯放倒他！）', 'sedative', -13.6, Y2 + 0.8, 8.75);
  registerPickup('a_pk_alc2', 'pickup', 'alcohol_bottle', '医用酒精小瓶', '拾取', 'alcohol_bottle', -13.1, Y2 + 0.8, 8.75);
  registerPickup('a_pk_doc_sop', 'document', 'document', '《杀猪盘话术 SOP 节选》', '收集核心电诈犯罪物证', 'doc_scam_sop', -3.5, Y2 + 0.78, -5.25);
  registerPickup('a_pk_stun', 'pickup', 'stun_baton', '安保高压电击棍（3次电量）', '拾取（左键瞬间电晕目标，公开手持会破伪装！）', 'stun_baton', 8.2, Y2 + 0.78, -5.25, 0.3);
  registerPickup('a_pk_bottle2', 'pickup', 'glass_bottle', '空玻璃瓶', '拾取声响诱饵', 'glass_bottle', 1.5, Y2 + 0.05, 8.6);
  registerPickup('a_pk_cloth2', 'pickup', 'cloth_scrap', '干净布条', '拾取', 'cloth_scrap', 7.5, Y2 + 0.05, 8.6);

  placeLocker('a_locker_2f_tea', -3.2, Y2, 8.8, Math.PI);
  placeLocker('a_locker_2f_stor', 10.2, Y2, 8.8, Math.PI);

  // 2F Intercom Phone Lure
  const ic2 = propFactory.createIntercomPhone();
  ic2.position.set(10.6, Y2 + 1.4, 4.82);
  ic2.rotation.y = Math.PI;
  root.add(ic2);
  interactables.push({
    id: 'intercom_a_2f',
    kind: 'intercom',
    title: '2F 办公内线电话盒',
    hint: '短接拨响西侧猫池工位分机，引开二楼巡逻保安',
    position: new THREE.Vector3(10.6, Y2 + 1.4, 4.6),
    radius: 2.0,
    enabled: true,
    ringTargetPos: new THREE.Vector3(-11.5, Y2 + 0.8, -3.2),
  });

  // =========================================================================
  // 5. 3F LAYOUT — 苏晴工位 · 豹哥组长室 · B-03 弱电信号井 · 监控室 · 货梯撤离口
  // =========================================================================
  // North side rooms (Z ∈ [-10..-2.2]): Su Qing (-16..-5.5), Bao Ge's Office (-5.5..+8.5), Storage (+8.5..+11.5)
  addWallXWithDoor('a3f_N_suqing', -16.0, -5.5, -2.2, Y3, H, -10.5, 1.4, 2.3, wallInnerMat);
  addWallXWithDoor('a3f_N_bao_W', -5.5, -1.0, -2.2, Y3, H, -3.8, 1.25, 2.25, wallInnerMat);
  addWallXWithDoor('a3f_N_bao_E', -1.0, 11.5, -2.2, Y3, H, 3.2, 1.4, 2.3, wallInnerMat);
  addSolidBox('a3f_div_su_bao', -5.5, Y3 + H / 2, -6.1, 0.22, H, 7.8, wallInnerMat);

  // South side rooms (Z ∈ [+2.2..+10.0]): B-03 Signal Well (-16..-5.5, Yellow Card Locked!) & 3F CCTV/Archive (-5.5..+11.5)
  addWallXWithDoor('a3f_S_b03', -16.0, -5.5, 2.2, Y3, H, -10.5, 1.35, 2.3, wallInnerMat);
  addWallXWithDoor('a3f_S_cctv', -5.5, 11.5, 2.2, Y3, H, 5.5, 1.5, 2.35, wallInnerMat);
  addSolidBox('a3f_div_b03_cctv', -5.5, Y3 + H / 2, 6.1, 0.22, H, 7.8, wallInnerMat);

  // 3F Freight Shaft Exit Chamber (X ∈ [11.5..16.0], Z ∈ [+2.0..+10.0])
  addSolidBox('a3f_freight_west', 11.5, Y3 + H / 2, 6.0, 0.22, H, 8.0, wallInnerMat);

  // --- Doors on 3F ---
  const registerDoor = (opts: Parameters<typeof propFactory.createSecurityDoor>[0], hint: string, kind: InteractableDef['kind'] = 'door') => {
    const cx = opts.axis === 'x' ? opts.hingePos.x + opts.width / 2 : opts.hingePos.x;
    const cz = opts.axis === 'z' ? opts.hingePos.z + opts.width / 2 : opts.hingePos.z;
    const sx = opts.axis === 'x' ? opts.width : 0.2;
    const sz = opts.axis === 'z' ? opts.width : 0.2;
    collision.addBox(opts.colliderId, cx, opts.hingePos.y + opts.height / 2, cz, sx, opts.height, sz, {
      blocksVision: !opts.grille,
      surface: 'metal',
      enabled: true,
    });
    const rig = propFactory.createSecurityDoor(opts);
    root.add(rig.pivot);
    doors.set(opts.id, rig);
    interactables.push({
      id: `interact_${opts.id}`,
      kind,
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
      id: 'door_a_bao_side',
      title: '豹哥组长室侧门',
      colliderId: 'col_door_a_bao_side',
      hingePos: new THREE.Vector3(-4.42, Y3, -2.2),
      width: 1.24,
      height: 2.22,
      axis: 'x',
      openDir: 1,
      locked: true,
      lockMethod: 'lockpick',
    },
    '可从侧门撬锁潜入豹哥办公桌后方',
  );

  registerDoor(
    {
      id: 'door_a_b03',
      title: 'B-03 弱电信号井防盗门',
      colliderId: 'col_door_a_b03',
      hingePos: new THREE.Vector3(-11.18, Y3, 2.2),
      width: 1.35,
      height: 2.28,
      axis: 'x',
      openDir: -1,
      locked: true,
      lockMethod: 'yellow_card',
      hasKeypad: true,
    },
    '需刷【组长黄卡】解锁（在 3F 豹哥办公室获取）',
  );

  registerDoor(
    {
      id: 'door_a_freight_exit',
      title: '3F 后勤货梯撤离门（通往第三幕）',
      colliderId: 'col_door_a_freight_exit',
      hingePos: new THREE.Vector3(12.95, Y3, 2.0),
      width: 1.5,
      height: 2.32,
      axis: 'x',
      openDir: -1,
      locked: true,
      lockMethod: 'yellow_card',
      hasKeypad: true,
    },
    '发出求救坐标后即可撤往地下禁闭区营救陈明',
    'act2_exit',
  );

  // --- NPC Su Qing in 3F NW Translation Alcove ---
  const suDesk = propFactory.createDormDesk();
  suDesk.position.set(-12.8, Y3, -8.5);
  root.add(suDesk);
  collision.addBox('col_su_desk', -12.8, Y3 + 0.4, -8.5, 1.25, 0.8, 0.68, { blocksVision: false });

  const suQingNpc = new NoirNpcRig('suqing');
  suQingNpc.root.position.set(-12.6, Y3, -7.2);
  suQingNpc.root.rotation.y = 0.25;
  root.add(suQingNpc.root);

  interactables.push({
    id: 'npc_suqing',
    kind: 'npc',
    title: '苏晴（被迫女译员）',
    hint: '低声交谈：取回旧手机主板并决定是否约定带她一起逃离',
    position: new THREE.Vector3(-12.6, Y3 + 1.3, -7.2),
    radius: 2.4,
    enabled: true,
    mesh: suQingNpc.root,
    targetId: 'suqing',
  });

  // --- Bao Ge's Executive Desk, Tea Cup & Loot ---
  const baoDesk = propFactory.createDutyDesk();
  baoDesk.position.set(1.2, Y3, -7.2);
  root.add(baoDesk);
  collision.addBox('col_bao_desk', 1.2, Y3 + 0.48, -7.2, 2.6, 0.96, 0.86, { blocksVision: false });

  const teaCup = propFactory.createTeaCupProp();
  teaCup.position.set(0.4, Y3 + 0.92, -7.0);
  root.add(teaCup);
  interactables.push({
    id: 'interact_baoge_tea',
    kind: 'tea_cup',
    title: '豹哥的浓茶杯',
    hint: '倒入 2F 茶水间找到的【安眠滴剂】，无声放倒豹哥',
    position: new THREE.Vector3(0.4, Y3 + 1.0, -7.0),
    radius: 2.1,
    enabled: true,
    mesh: teaCup,
  });

  registerPickup('a_pk_ycard', 'pickup', 'yellow_card', '组长级门禁黄卡', '拾取（解锁 B-03 弱电井与后勤通道）', 'yellow_card', 1.85, Y3 + 0.94, -7.1);
  registerPickup('a_pk_simbat', 'pickup', 'sim_battery', '锂电池与境外漫游 SIM 卡', '拾取（与旧机主板拼装求救手机）', 'sim_battery', 2.2, Y3 + 0.94, -7.3);
  registerPickup('a_doc_transfer', 'document', 'document', '《明晨 05:00 转卖名单》', '查看惊人证据（含林彻、陈明、苏晴）', 'doc_transfer_list', 1.1, Y3 + 0.94, -7.25);

  placeLocker('a_locker_3f_bao', 7.4, Y3, -8.8, 0);
  placeLocker('a_locker_3f_corr', -14.8, Y3, 0.0, Math.PI / 2);

  // 3F Intercom Phone (can lure Bao Ge out of his office!)
  const ic3 = propFactory.createIntercomPhone();
  ic3.position.set(8.8, Y3 + 1.4, -2.02);
  root.add(ic3);
  interactables.push({
    id: 'intercom_a_3f',
    kind: 'intercom',
    title: '3F 走廊内线电话盒',
    hint: '短接拨响走廊东端分机，把豹哥或三楼保安引出岗位',
    position: new THREE.Vector3(8.8, Y3 + 1.4, -1.8),
    radius: 2.0,
    enabled: true,
    ringTargetPos: new THREE.Vector3(9.8, Y3 + 0.8, 0.4),
  });

  // --- 3F B-03 WEAK-CURRENT SIGNAL WELL ---
  for (let i = 0; i < 3; i++) {
    const rack = propFactory.createServerRack();
    rack.position.set(-14.6 + i * 1.4, Y3, 8.8);
    rack.rotation.y = Math.PI;
    root.add(rack);
    collision.addBox(`col_srv_${i}`, -14.6 + i * 1.4, Y3 + 1.08, 8.8, 0.88, 2.15, 0.82, { surface: 'metal' });
  }
  const signalZoneCenter = new THREE.Vector3(-11.8, Y3 + 1.2, 7.6);
  interactables.push({
    id: 'interact_signal_b03',
    kind: 'signal_terminal',
    title: 'B-03 备用光猫信号桥接端口',
    hint: '接入改装求救手机，锁频发射精准定位坐标！',
    position: new THREE.Vector3(-13.2, Y3 + 1.4, 8.1),
    radius: 2.5,
    enabled: true,
  });
  registerPickup('a_doc_b03', 'document', 'document', 'B-03 弱电井外线检修单', '阅读信号溢出说明', 'doc_b03_manual', -7.2, Y3 + 0.05, 4.2);

  // --- 3F CCTV Weak-Current Junction Box & Checkpoint #A2 ---
  const cctvBoxA = propFactory.createBreakerPanel('cctv_junction_a', 'A栋监控弱电总盒', [], new THREE.Vector3(9.2, Y3 + 1.45, 9.75), Math.PI);
  root.add(cctvBoxA.root);
  interactables.push({
    id: 'interact_cctv_a',
    kind: 'cctv_junction',
    title: 'A栋三层监控弱电总盒',
    hint: '弱电短接：冻结 A栋全部摄像头 15 秒并接入手机实时监控',
    position: new THREE.Vector3(9.2, Y3 + 1.45, 9.4),
    radius: 2.2,
    enabled: true,
    targetId: 'cam_a2_hall',
  });

  const cpA2 = propFactory.createCheckpointStation();
  cpA2.position.set(-3.2, Y3, 8.8);
  cpA2.rotation.y = Math.PI;
  root.add(cpA2);
  checkpointMeshes.push(cpA2);
  interactables.push({
    id: 'cp_a_3f',
    kind: 'checkpoint',
    title: '档案柜记事本（存档点）',
    hint: '记录 A栋 3F 行动进度',
    position: new THREE.Vector3(-3.2, Y3 + 0.9, 8.8),
    radius: 2.1,
    enabled: true,
    targetId: 'A栋 3F 弱电档案间',
  });

  // =========================================================================
  // 6. LIGHTING, BREAKERS & 3 LIVE 256×144@6FPS CCTV CAMERAS
  // =========================================================================
  const addLight = (id: string, x: number, y: number, z: number, color = 0xd6eeff, intensity = 2.6, dist = 11, flicker = false) => {
    const fl = propFactory.createFluorescentLight({ lightColor: color, intensity, distance: dist, flicker });
    fl.group.position.set(x, y, z);
    root.add(fl.group);
    lights.set(id, fl);
    collision.addStealthLight({ id, position: new THREE.Vector3(x, y - 0.25, z), range: dist, intensity: intensity / 3, enabled: true });
  };

  // 1F Lights
  addLight('al_1f_W', -10.5, 3.42, 0, 0xd8f1ff, 2.8, 11);
  addLight('al_1f_M', -1.0, 3.42, 0, 0xd8f1ff, 3.0, 12, true);
  addLight('al_1f_E', 8.0, 3.42, 0, 0xd8f1ff, 2.8, 11);
  addLight('al_1f_pantry', -7.0, 3.42, -7.8, 0xffe2b0, 1.9, 9);

  // 2F Cat-Pool Lights (cold eerie blue + overhead white; breaker kills white leaving pure blue phone glow!)
  addLight('al_2f_W', -9.0, Y2 + 3.42, -2.5, 0x9ad8ff, 2.7, 13);
  addLight('al_2f_M', -1.0, Y2 + 3.42, -2.5, 0x9ad8ff, 2.9, 13, true);
  addLight('al_2f_E', 7.0, Y2 + 3.42, -2.5, 0xc8ebff, 2.8, 12);
  addLight('al_2f_tea', -9.0, Y2 + 3.42, 7.5, 0xffe0a8, 1.8, 9);

  // 3F Lights
  addLight('al_3f_corr_W', -9.0, Y3 + 3.42, 0, 0xd8f1ff, 2.6, 11, true);
  addLight('al_3f_corr_E', 4.0, Y3 + 3.42, 0, 0xd8f1ff, 2.8, 11);
  addLight('al_3f_su', -11.0, Y3 + 3.42, -6.2, 0x9ed9ff, 1.9, 9);
  addLight('al_3f_bao', 1.5, Y3 + 3.42, -6.2, 0xffe0aa, 2.4, 10);
  addLight('al_3f_b03', -11.0, Y3 + 3.42, 6.2, 0x6ce0ff, 2.0, 9, true);
  addLight('al_3f_cctv', 5.0, Y3 + 3.42, 6.2, 0xb8f0dc, 1.8, 9);

  // Stairwell mid lights
  addLight('al_stair_1', 13.75, 3.2, -7.8, 0xffe0a8, 2.2, 9);
  addLight('al_stair_2', 13.75, 7.0, -7.8, 0xffe0a8, 2.2, 9);

  // Breakers across all 3 floors
  const addBreaker = (id: string, label: string, zoneIds: string[], pos: THREE.Vector3, rotY: number) => {
    const b = propFactory.createBreakerPanel(id, label, zoneIds, pos, rotY);
    root.add(b.root);
    breakers.set(id, b);
    interactables.push({
      id: `interact_${id}`,
      kind: 'breaker',
      title: label,
      hint: '拉断本层照明空开，制造黑暗并引开保安',
      position: pos.clone(),
      radius: 2.1,
      enabled: true,
      targetId: id,
    });
  };
  addBreaker('brk_a_1f', 'A栋 1F 大厅照明空开', ['al_1f_M', 'al_1f_E'], new THREE.Vector3(3.2, 1.45, -5.82), Math.PI);
  addBreaker('brk_a_2f', 'A栋 2F 猫池大厅照明空开', ['al_2f_M', 'al_2f_E'], new THREE.Vector3(10.5, Y2 + 1.45, -5.2), -Math.PI / 2);
  addBreaker('brk_a_3f', 'A栋 3F 走廊照明空开', ['al_3f_corr_W', 'al_3f_corr_E'], new THREE.Vector3(-4.8, Y3 + 1.45, 2.02), Math.PI);

  // 3 Live CCTV Cameras (1F Lobby, 2F Cat-Pool Hall, 3F Corridor)
  const camA1 = propFactory.createSecurityCamera('cam_a1_lobby', 'CAM-A1 · A栋1F大厅', new THREE.Vector3(10.8, 3.05, -1.8), -Math.PI * 0.55, 0.52, 0.4);
  const camA2 = propFactory.createSecurityCamera('cam_a2_hall', 'CAM-A2 · A栋2F猫池大厅', new THREE.Vector3(10.8, Y2 + 3.05, -4.5), -Math.PI * 0.58, 0.58, 0.38);
  const camA3 = propFactory.createSecurityCamera('cam_a3_exec', 'CAM-A3 · A栋3F管理层', new THREE.Vector3(10.8, Y3 + 3.05, -1.6), -Math.PI * 0.52, 0.48, 0.44);
  root.add(camA1.root, camA2.root, camA3.root);
  cameras.push(camA1, camA2, camA3);

  // Exterior rain & single shadow-casting moonlight (keeps GPU shadow budget identical!)
  const rainCount = 900;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = -28 + Math.random() * 56;
    rainPos[i * 3 + 1] = Math.random() * 18;
    rainPos[i * 3 + 2] = -22 + Math.random() * 44;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainPoints = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: 0xaec8dc, size: 0.12, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  root.add(rainPoints);

  root.add(new THREE.HemisphereLight(0x3a526e, 0x14181e, 0.72));
  const moonLight = new THREE.DirectionalLight(0x6e98c8, 0.85);
  moonLight.position.set(-18, 24, -14);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  root.add(moonLight);

  // =========================================================================
  // 7. ROOM ZONES & 3-FLOOR NAVGRAPH
  // =========================================================================
  collision.addRoom({ id: 'a_lobby1f', name: 'A栋 1F 打卡安检大厅', floor: 1, indoors: true, min: new THREE.Vector3(-16, -0.2, -5.6), max: new THREE.Vector3(11.5, 3.5, 10), surface: 'tile' });
  collision.addRoom({ id: 'a_pantry1f', name: 'A栋 1F 后勤绕行侧廊', floor: 1, indoors: true, min: new THREE.Vector3(-16, -0.2, -10), max: new THREE.Vector3(11.5, 3.5, -5.6), surface: 'concrete' });
  collision.addRoom({ id: 'a_catpool2f', name: 'A栋 2F 猫池群控大厅', floor: 2, indoors: true, min: new THREE.Vector3(-16, 3.6, -10), max: new THREE.Vector3(11.5, 7.3, 5.0), surface: 'tile' });
  collision.addRoom({ id: 'a_tea2f', name: 'A栋 2F 茶水间', floor: 2, indoors: true, min: new THREE.Vector3(-16, 3.6, 5.0), max: new THREE.Vector3(-2.0, 7.3, 10), surface: 'tile' });
  collision.addRoom({ id: 'a_stor2f', name: 'A栋 2F 杂物卫生间', floor: 2, indoors: true, min: new THREE.Vector3(-2.0, 3.6, 5.0), max: new THREE.Vector3(11.5, 7.3, 10), surface: 'concrete' });
  collision.addRoom({ id: 'a_corr3f', name: 'A栋 3F 管理层走廊', floor: 3, indoors: true, min: new THREE.Vector3(-16, 7.4, -2.2), max: new THREE.Vector3(11.5, 11.1, 2.2), surface: 'tile' });
  collision.addRoom({ id: 'a_suqing3f', name: 'A栋 3F 翻译工位（苏晴）', floor: 3, indoors: true, min: new THREE.Vector3(-16, 7.4, -10), max: new THREE.Vector3(-5.5, 11.1, -2.2), surface: 'tile' });
  collision.addRoom({ id: 'a_baoge3f', name: 'A栋 3F 豹哥组长室', floor: 3, indoors: true, min: new THREE.Vector3(-5.5, 7.4, -10), max: new THREE.Vector3(11.5, 11.1, -2.2), surface: 'wood' });
  collision.addRoom({ id: 'a_b03', name: 'A栋 3F B-03 弱电信号井', floor: 3, indoors: true, min: new THREE.Vector3(-16, 7.4, 2.2), max: new THREE.Vector3(-5.5, 11.1, 10), surface: 'metal' });
  collision.addRoom({ id: 'a_cctv3f', name: 'A栋 3F 监控弱电档案间', floor: 3, indoors: true, min: new THREE.Vector3(-5.5, 7.4, 2.2), max: new THREE.Vector3(11.5, 11.1, 10), surface: 'concrete' });
  collision.addRoom({ id: 'a_stair', name: 'A栋 东侧三层楼梯间', floor: 2, indoors: true, min: new THREE.Vector3(11.5, -0.2, -10), max: new THREE.Vector3(16, 11.1, 2.2), surface: 'concrete' });

  // NavGraph across 1F, 2F, 3F + Stairwell
  nav.addNode('1f_l', -3.5, Y1, 0, 1);
  nav.addNode('1f_m', 3.0, Y1, 0, 1);
  nav.addNode('1f_e', 9.5, Y1, 0, 1);
  nav.addNode('1f_desk', 8.2, Y1, 5.2, 1);
  nav.addNode('1f_pantry', 5.5, Y1, -7.5, 1);
  nav.addNode('s_1_bot', 12.6, Y1, 0, 1);
  nav.addNode('s_1_midW', 12.6, 1.9, -7.8, 1);
  nav.addNode('s_1_midE', 14.8, 1.9, -7.8, 2);
  nav.addNode('s_2_land', 13.8, Y2, 0, 2);

  nav.addNode('2f_e', 10.2, Y2, -3.4, 2);
  nav.addNode('2f_m', 2.0, Y2, -3.4, 2);
  nav.addNode('2f_w', -9.5, Y2, -3.4, 2);
  nav.addNode('2f_sw', -9.5, Y2, 0.5, 2);
  nav.addNode('2f_se', 7.5, Y2, 0.5, 2);
  nav.addNode('s_2_midW', 12.6, 5.7, -7.8, 2);
  nav.addNode('s_2_midE', 14.8, 5.7, -7.8, 3);
  nav.addNode('s_3_land', 13.8, Y3, 0, 3);

  nav.addNode('3f_e', 9.2, Y3, 0, 3);
  nav.addNode('3f_m', 3.2, Y3, 0, 3);
  nav.addNode('3f_w', -5.0, Y3, 0, 3);
  nav.addNode('3f_ww', -10.5, Y3, 0, 3);
  nav.addNode('3f_bao_door', 3.2, Y3, -4.5, 3);
  nav.addNode('3f_bao_desk', 1.2, Y3, -5.8, 3);

  nav.connect('1f_l', '1f_m'); nav.connect('1f_m', '1f_e'); nav.connect('1f_e', '1f_desk'); nav.connect('1f_m', '1f_pantry');
  nav.connect('1f_e', 's_1_bot'); nav.connect('s_1_bot', 's_1_midW'); nav.connect('s_1_midW', 's_1_midE'); nav.connect('s_1_midE', 's_2_land');
  nav.connect('s_2_land', '2f_e'); nav.connect('2f_e', '2f_m'); nav.connect('2f_m', '2f_w'); nav.connect('2f_w', '2f_sw'); nav.connect('2f_sw', '2f_se'); nav.connect('2f_se', '2f_e');
  nav.connect('s_2_land', 's_2_midW'); nav.connect('s_2_midW', 's_2_midE'); nav.connect('s_2_midE', 's_3_land');
  nav.connect('s_3_land', '3f_e'); nav.connect('3f_e', '3f_m'); nav.connect('3f_m', '3f_w'); nav.connect('3f_w', '3f_ww');
  nav.connect('3f_m', '3f_bao_door'); nav.connect('3f_bao_door', '3f_bao_desk');

  return {
    act: 2,
    root,
    doors,
    cameras,
    breakers,
    lights,
    interactables,
    waterTrap,
    checkpointMeshes,
    rainPoints,
    palmTrees,
    moonLight,
    suQingNpc,
    baoGeDeskPos: new THREE.Vector3(1.2, Y3, -5.8),
    signalZoneCenter,
    patrolRoutes: {
      guard1F: [
        new THREE.Vector3(-3.2, Y1, 0.2),
        new THREE.Vector3(3.2, Y1, 0.0),
        new THREE.Vector3(7.5, Y1, 0.0), // Walks over 1F AC drain water-shock trap!
        new THREE.Vector3(10.0, Y1, 0.0),
        new THREE.Vector3(3.2, Y1, -0.2),
      ],
      guard2F: [
        new THREE.Vector3(9.8, Y2, -3.4),
        new THREE.Vector3(2.2, Y2, -3.4),
        new THREE.Vector3(-9.5, Y2, -3.4),
        new THREE.Vector3(-9.5, Y2, 0.6),
        new THREE.Vector3(7.5, Y2, 0.6),
        new THREE.Vector3(9.8, Y2, -3.4),
      ],
      guard3F: [
        new THREE.Vector3(9.2, Y3, 0.0),
        new THREE.Vector3(2.5, Y3, 0.0),
        new THREE.Vector3(-4.5, Y3, 0.0),
        new THREE.Vector3(-10.2, Y3, 0.0),
        new THREE.Vector3(-4.5, Y3, 0.2),
        new THREE.Vector3(4.0, Y3, 0.2),
      ],
      baoGe: [
        new THREE.Vector3(1.2, Y3, -5.8), // Beside his tea cup!
        new THREE.Vector3(5.6, Y3, -5.2),
        new THREE.Vector3(3.2, Y3, -4.4),
        new THREE.Vector3(1.2, Y3, -5.8),
      ],
    },
  };
}
