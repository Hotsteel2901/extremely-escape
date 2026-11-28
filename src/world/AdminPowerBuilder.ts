import * as THREE from 'three';
import { materialLibrary } from '../assets/MaterialLibrary';
import { BreakerRig, CameraRig, DoorRig, FluorescentHandle, propFactory } from '../assets/PropFactory';
import { CollisionWorld } from './CollisionWorld';
import { NavGraph } from './NavGraph';
import { InteractableDef, SharedBuiltWorld, WaterTrapRig } from './WorldTypes';

export interface BuiltAct4World extends SharedBuiltWorld {
  act: 4;
  emergencyLights: THREE.PointLight[];
  emergencyGlowMats: THREE.MeshStandardMaterial[];
  powerSwitches: BreakerRig[];
  patrolRoutes: {
    guardAdmin2F: THREE.Vector3[];
    guardYard: THREE.Vector3[];
    bossLei: THREE.Vector3[];
  };
}

export function buildAct4World(collision: CollisionWorld, nav: NavGraph): BuiltAct4World {
  collision.clear();
  nav.clear();
  collision.minFloorY = 0;

  const root = new THREE.Group();
  const doors = new Map<string, DoorRig>();
  const cameras: CameraRig[] = [];
  const breakers = new Map<string, BreakerRig>();
  const lights = new Map<string, FluorescentHandle>();
  const interactables: InteractableDef[] = [];
  const checkpointMeshes: THREE.Object3D[] = [];
  const palmTrees: THREE.Group[] = [];
  const emergencyLights: THREE.PointLight[] = [];
  const emergencyGlowMats: THREE.MeshStandardMaterial[] = [];
  const powerSwitches: BreakerRig[] = [];

  const Y1 = 0.0;
  const Y2 = 3.8;
  const H = 3.5;

  const wallOuterMat = materialLibrary.getPbr('concrete_damp', { repeatX: 8, repeatY: 2 });
  const wallAdminMat = materialLibrary.getPbr('wood_cheap_desk', { repeatX: 4, repeatY: 1, tint: 0x6e6054 });
  const wallPowerMat = materialLibrary.getPbr('concrete_damp', { repeatX: 6, repeatY: 2, tint: 0x66707a });
  const floorAdminMat = materialLibrary.getPbr('terrazzo_corridor', { repeatX: 10, repeatY: 6, tint: 0xc2c8cc });
  const floorPowerMat = materialLibrary.getPbr('concrete_damp', { repeatX: 10, repeatY: 6, tint: 0x566068 });
  const asphaltMat = materialLibrary.getPbr('asphalt_wet', { repeatX: 14, repeatY: 6 });
  const ceilingMat = materialLibrary.getPbr('concrete_ceiling', { repeatX: 8, repeatY: 5 });
  const steelMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x45505c, metalness: 0.78 });
  const barMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x262c32, metalness: 0.82 });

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
  ) => {
    const mesh = propFactory.createPickupMesh(visualKind);
    mesh.position.set(x, y, z);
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
      title: '铁皮控制柜',
      hint: '钻入躲避雷队长搜查',
      position: new THREE.Vector3(x + fwd.x * 0.45, y + 1.1, z + fwd.z * 0.45),
      radius: 1.9,
      enabled: true,
      hidePos: new THREE.Vector3(x + fwd.x * 0.12, y, z + fwd.z * 0.12),
      exitPos: new THREE.Vector3(x + fwd.x * 0.95, y, z + fwd.z * 0.95),
      hideYaw: rotY,
    });
  };

  // =========================================================================
  // 1. COMPOUND ATRIUM, NORTH ADMIN BUILDING (1F-2F) & SOUTH MAIN POWER HALL (1F)
  // Footprint: X ∈ [-18, +18], Z ∈ [-12, +12]
  // Central Storm Courtyard: Z ∈ [-2.5, +2.5] (Open sky -> pouring rain & lightning!)
  // =========================================================================
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(110, 90), asphaltMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.05, 0);
  root.add(ground);

  // 1F Floors
  addSolidBox('d_floor_yard', 0, -0.1, 0, 36.4, 0.2, 5.2, asphaltMat, { surface: 'water' });
  addSolidBox('d_floor_admin1', 0, -0.1, -7.25, 36.4, 0.2, 9.6, floorAdminMat, { surface: 'tile' });
  addSolidBox('d_floor_power1', 0, -0.1, 7.25, 36.4, 0.2, 9.6, floorPowerMat, { surface: 'concrete' });

  // 2F Admin Floor Slab (North building ONLY: Z ∈ [-12..-2.5], leaves East stairwell opening X=[13.5..18], Z=[-12..-5.0])
  addSolidBox('d_slab_admin2_main', -2.25, Y2 - 0.15, -7.25, 31.5, 0.3, 9.6, floorAdminMat, { surface: 'wood' });
  addSolidBox('d_slab_admin2_land', 15.75, Y2 - 0.15, -3.75, 4.5, 0.3, 2.5, floorAdminMat, { surface: 'concrete' });

  // Roofs (North Admin at Y=7.45, South Power Hall at Y=4.8 tall industrial bay!)
  addSolidBox('d_roof_admin', 0, 7.45, -7.25, 36.4, 0.3, 9.8, ceilingMat);
  addSolidBox('d_roof_power', 0, 4.85, 7.25, 36.4, 0.3, 9.8, ceilingMat);

  // Perimeter Compound Walls around Zone 4
  addSolidBox('d_ext_N', 0, 3.65, -12.0, 36.4, 7.3, 0.28, wallOuterMat);
  addSolidBox('d_ext_S', 0, 2.4, 12.0, 36.4, 4.8, 0.28, wallOuterMat);
  addSolidBox('d_ext_E', 18.0, 3.65, 0, 0.28, 7.3, 24.2, wallOuterMat);
  // West Wall with heavy Red-Card Perimeter Riot Gate at Z = 0!
  addSolidBox('d_ext_W_N', -18.0, 3.65, -6.5, 0.28, 7.3, 11.2, wallOuterMat);
  addSolidBox('d_ext_W_S', -18.0, 2.4, 6.5, 0.28, 4.8, 11.2, wallOuterMat);
  addSolidBox('d_ext_W_T', -18.0, 3.6, 0, 0.28, 2.2, 1.85, wallOuterMat);

  // Admin Building South Facade (Z = -2.5) with wide entrance at X=-1.0 & East stairwell entry at X=+14.8
  addWallXWithDoor('d_adm1_S_W', -18.0, 8.0, -2.5, Y1, H, -1.0, 1.8, 2.4, wallOuterMat);
  addWallXWithDoor('d_adm1_S_E', 8.0, 18.0, -2.5, Y1, H, 14.8, 1.6, 2.4, wallOuterMat);
  addSolidBox('d_adm2_S', 0, Y2 + H / 2, -2.5, 36.0, H, 0.26, wallOuterMat);

  // Main Power Hall North Facade (Z = +2.5) with TWO entries (West X=-9.5 & East X=+9.5) for tactical flanking around Boss Lei!
  addWallXWithDoor('d_pwr_N_W', -18.0, 0.0, 2.5, Y1, 4.7, -9.5, 1.8, 2.5, wallPowerMat);
  addWallXWithDoor('d_pwr_N_E', 0.0, 18.0, 2.5, Y1, 4.7, 9.5, 1.8, 2.5, wallPowerMat);

  // =========================================================================
  // 2. ADMIN EAST STAIRWELL (1F Y=0.0 <-> 2F Y=3.8, X ∈ [13.5..18.0], Z ∈ [-12..-2.5])
  // =========================================================================
  addSolidBox('d_stair_mid', 15.75, 1.78, -10.8, 4.25, 0.24, 2.3, floorAdminMat);
  addSolidBox('d_stair_core', 15.75, 2.5, -7.2, 0.16, 4.2, 4.6, wallOuterMat);

  const steps = 11;
  const fLen = 4.6;
  // Flight 1 (West lane X ∈ [13.6..15.68]): climbs North Z = -5.0 -> -9.6 (0.0 -> 1.9)
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const z = -5.0 - t * fLen;
    const yTop = ((i + 1) / steps) * 1.9;
    const s = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, fLen / steps + 0.05), floorAdminMat);
    s.position.set(14.64, yTop - 0.11, z);
    root.add(s);
  }
  collision.addRamp({
    id: 'd_ramp_1',
    minX: 13.6,
    maxX: 15.68,
    minZ: -9.65,
    maxZ: -4.95,
    startZ: -5.0,
    endZ: -9.6,
    startY: 0.0,
    endY: 1.9,
    surface: 'concrete',
  });

  // Flight 2 (East lane X ∈ [15.82..17.85]): climbs South Z = -9.6 -> -5.0 (1.9 -> 3.8)
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const z = -9.6 + t * fLen;
    const yTop = 1.9 + ((i + 1) / steps) * 1.9;
    const s = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.22, fLen / steps + 0.05), floorAdminMat);
    s.position.set(16.84, yTop - 0.11, z);
    root.add(s);
  }
  collision.addRamp({
    id: 'd_ramp_2',
    minX: 15.82,
    maxX: 17.85,
    minZ: -9.65,
    maxZ: -4.95,
    startZ: -9.6,
    endZ: -5.0,
    startY: 1.9,
    endY: 3.8,
    surface: 'concrete',
  });

  // =========================================================================
  // 3. ADMIN BUILDING 1F (监控中心) & 2F (总监室与保险柜 `3806`)
  // =========================================================================
  // 1F Monitoring Center (West half X ∈ [-18..-4], Z ∈ [-12..-2.5])
  addSolidBox('d_mon_div', -4.0, H / 2, -7.25, 0.22, H, 9.4, wallOuterMat);
  // Open doorway into Monitoring Center at X = -4.0? Let's make an archway on the North/South side instead:
  // Actually remove center block of d_mon_div and replace with doorway!
  collision.setColliderEnabled('d_mon_div', false);
  const lastMesh = root.children[root.children.length - 1];
  root.remove(lastMesh);
  addSolidBox('d_mon_div_N', -4.0, H / 2, -9.8, 0.22, H, 4.4, wallOuterMat);
  addSolidBox('d_mon_div_S', -4.0, H / 2, -4.1, 0.22, H, 3.2, wallOuterMat);

  const monDesk = propFactory.createDutyDesk();
  monDesk.position.set(-11.5, 0, -9.5);
  root.add(monDesk);
  collision.addBox('col_d_mondesk', -11.5, 0.48, -9.5, 2.6, 0.96, 0.86, { blocksVision: false });

  interactables.push({
    id: 'interact_alarm_delay',
    kind: 'alarm_delay',
    title: '园区物业总监控台（报警延迟 & 三路监控）',
    hint: '弱电短接：冻结全部摄像头 15 秒并接入手机监控，推迟断电全园封锁警报！',
    position: new THREE.Vector3(-11.5, 1.15, -9.0),
    radius: 2.4,
    enabled: true,
  });

  // 2F Director's Executive Suite (X ∈ [-18..-2], Z ∈ [-12..-2.5]) & Archive Hall (X ∈ [-2..+13.5])
  addSolidBox('d_adm2_div_N', -2.0, Y2 + H / 2, -9.8, 0.22, H, 4.4, wallAdminMat);
  addSolidBox('d_adm2_div_S', -2.0, Y2 + H / 2, -4.1, 0.22, H, 3.2, wallAdminMat);

  const dirDesk = propFactory.createDutyDesk();
  dirDesk.position.set(-9.5, Y2, -6.5);
  root.add(dirDesk);
  collision.addBox('col_d_dirdesk', -9.5, Y2 + 0.48, -6.5, 2.6, 0.96, 0.86, { blocksVision: false });

  // Heavy Steel Director's Safe (`3806`)!
  const safeMesh = addSolidBox('d_director_safe', -14.2, Y2 + 0.72, -10.8, 1.1, 1.44, 0.9, steelMat, { surface: 'metal' });
  const safeDial = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.14, 0.08, 14),
    materialLibrary.getEmissive('safe_dial', 0xf0b443, 0.85),
  );
  safeDial.rotation.x = Math.PI / 2;
  safeDial.position.set(-14.2, Y2 + 0.85, -10.32);
  root.add(safeDial);
  void safeMesh;

  interactables.push({
    id: 'interact_director_safe',
    kind: 'director_safe',
    title: '坤爷总监保险柜（护照原件与总账本）',
    hint: '输入陈明密码【3806】或弱电强行破锁（真结局核心条件！）',
    position: new THREE.Vector3(-14.2, Y2 + 0.9, -10.2),
    radius: 2.3,
    enabled: true,
  });

  // Checkpoint #4A in 2F Executive Archive Alcove
  const cp4A = propFactory.createCheckpointStation();
  cp4A.position.set(11.5, Y2, -10.6);
  root.add(cp4A);
  checkpointMeshes.push(cp4A);
  interactables.push({
    id: 'cp_d_2f',
    kind: 'checkpoint',
    title: '行政档案暗格记事本（存档点）',
    hint: '记录行政楼 2F 进展',
    position: new THREE.Vector3(11.5, Y2 + 0.9, -10.6),
    radius: 2.1,
    enabled: true,
    targetId: '行政楼 2F 财务档案暗格',
  });
  placeLocker('d_locker_2f', 6.0, Y2, -11.1, 0);
  registerPickup('d_pk_band2f', 'pickup', 'bandage', '行政楼急救绷带', '拾取', 'bandage', 3.5, Y2 + 0.06, -10.6);

  // =========================================================================
  // 4. SOUTH MAIN POWER & TRANSFORMER HALL (主配电房 + 3组级联过载闸刀 + 雷队长 Boss!)
  // =========================================================================
  // 4 Towering High-Voltage Transformer Banks (creates rich tactical cover loops vs Captain Lei!)
  const xfCoords = [
    [-10.0, 7.2],
    [-3.0, 7.2],
    [4.0, 7.2],
    [11.0, 7.2],
  ];
  xfCoords.forEach(([tx, tz], idx) => {
    addSolidBox(`d_xf_${idx}`, tx, 1.45, tz, 2.2, 2.9, 3.2, steelMat, { surface: 'metal' });
    // Glowing voltage indicator bars on each transformer
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 0.1, 0.06),
      materialLibrary.getEmissive(`xf_bar_${idx}`, 0x4cd4e8, 1.8),
    );
    bar.position.set(tx, 2.4, tz - 1.63);
    root.add(bar);
  });

  // 3 Cascading Overload Switches along the South Power Wall (Z = 11.7)
  const swDefs = [
    { id: 'pwr_sw_1', label: '#1 高压母线隔离开关', x: -10.0 },
    { id: 'pwr_sw_2', label: '#2 备用柴油机锁止阀', x: 0.5 },
    { id: 'pwr_sw_3', label: '#3 主变压器级联过载总闸', x: 11.0 },
  ];
  for (const sw of swDefs) {
    const rig = propFactory.createBreakerPanel(sw.id, sw.label, [], new THREE.Vector3(sw.x, 1.45, 11.72), Math.PI);
    root.add(rig.root);
    powerSwitches.push(rig);
    interactables.push({
      id: `interact_${sw.id}`,
      kind: 'power_switch',
      title: sw.label,
      hint: '拉断全部 3 组高压总闸触发全园级联大停电！',
      position: new THREE.Vector3(sw.x, 1.45, 11.4),
      radius: 2.3,
      enabled: true,
      targetId: sw.id,
    });
  }

  // Storm-Water Conductive Trap in Center of Power Hall (Lethal Tactical Weapon against Boss Lei!)
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x1d3b4d,
    roughness: 0.06,
    metalness: 0.5,
    transparent: true,
    opacity: 0.82,
  });
  const puddleMesh = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), puddleMat);
  puddleMesh.rotation.x = -Math.PI / 2;
  puddleMesh.position.set(0.5, 0.025, 4.6);
  root.add(puddleMesh);

  const sparkLight = new THREE.PointLight(0x55d8ff, 0, 7.0, 2);
  sparkLight.position.set(0.5, 0.45, 4.6);
  root.add(sparkLight);

  const waterTrap: WaterTrapRig = {
    id: 'trap_d_power_puddle',
    puddleCenter: new THREE.Vector3(0.5, 0, 4.6),
    puddleRadius: 2.45,
    switchPos: new THREE.Vector3(-1.8, 1.4, 5.6),
    armed: true,
    activeTimer: 0,
    sparkLight,
    puddleMat,
  };
  interactables.push({
    id: 'interact_d_water_trap',
    kind: 'water_trap',
    title: '配电房高压漏电水洼开关（对雷队长特效！）',
    hint: '趁雷队长踏入积水瞬间合闸放电，造成巨额伤害与长硬直！',
    position: new THREE.Vector3(-1.8, 1.4, 5.5),
    radius: 2.4,
    enabled: true,
    targetId: waterTrap.id,
  });

  // Tactical Gear & Spare Bolt Cutter / Red Card Cage inside Power Hall
  registerPickup('d_pk_ext', 'pickup', 'fire_extinguisher', '配电房干粉灭火器', '拾取（喷射烟幕致盲雷队长！）', 'fire_extinguisher', -14.8, 0.02, 4.5);
  registerPickup('d_pk_stun', 'pickup', 'stun_baton', '高压电击棍（3次电量）', '拾取', 'stun_baton', -14.8, 0.05, 10.6);
  registerPickup('d_pk_cutter', 'pickup', 'wrench', '重型绝缘断线钳', '拾取（第五幕剪开外围失压电子围栏必备！）', 'bolt_cutter', 15.2, 0.06, 10.6);
  registerPickup('d_pk_redcard_spare', 'pickup', 'yellow_card', '备用高管红卡（配电控制柜）', '拾取（或击败雷队长直接获取，解锁外围防暴门！）', 'red_card', 15.6, 0.06, 8.8);
  registerPickup('d_doc_blueprint', 'document', 'document', '《主配电室级联跳闸操作规范》', '查看三组闸刀说明', 'doc_power_blueprint', -6.2, 0.06, 10.8);

  placeLocker('d_locker_pwr1', -16.8, 0, 7.2, Math.PI / 2);
  placeLocker('d_locker_pwr2', 16.8, 0, 5.2, -Math.PI / 2);

  // Checkpoint #4B in Power Hall West Alcove
  const cp4B = propFactory.createCheckpointStation();
  cp4B.position.set(-16.2, 0, 10.6);
  cp4B.rotation.y = Math.PI;
  root.add(cp4B);
  checkpointMeshes.push(cp4B);
  interactables.push({
    id: 'cp_d_pwr',
    kind: 'checkpoint',
    title: '配电房工作台记事本（存档点）',
    hint: '在大战雷队长与断电前记录进度',
    position: new THREE.Vector3(-16.2, 0.9, 10.6),
    radius: 2.1,
    enabled: true,
    targetId: '1F 主配电房西角',
  });

  // West Heavy Riot Exit Gate to Act 5 (Requires Red Card + Blackout!)
  const exitColId = 'col_door_d_perimeter';
  collision.addBox(exitColId, -18.0, 1.25, 0, 0.24, 2.5, 1.85, { blocksVision: false, surface: 'metal' });
  const exitDoor = propFactory.createSecurityDoor({
    id: 'door_d_perimeter',
    title: '外围高墙防暴重门（通往第五幕界河突围）',
    colliderId: exitColId,
    hingePos: new THREE.Vector3(-18.0, 0, -0.92),
    width: 1.84,
    height: 2.48,
    axis: 'z',
    openDir: -1,
    locked: true,
    lockMethod: 'red_card',
    grille: true,
    hasKeypad: true,
  });
  root.add(exitDoor.pivot);
  doors.set(exitDoor.id, exitDoor);
  interactables.push({
    id: 'interact_door_d_perimeter',
    kind: 'act4_exit',
    title: exitDoor.title,
    hint: '完成全园停电并持【高管红卡】，冲入第五幕实时逃生倒计时！',
    position: exitDoor.worldCenter.clone(),
    radius: 2.4,
    enabled: true,
    targetId: exitDoor.id,
  });

  // =========================================================================
  // 5. LIGHTING, EMERGENCY RED BLACKOUT LIGHTS, CAMERAS & HEAVY RAINSTORM
  // =========================================================================
  const addLight = (id: string, x: number, y: number, z: number, color = 0xd8f1ff, intensity = 2.8, dist = 12, flicker = false) => {
    const fl = propFactory.createFluorescentLight({ lightColor: color, intensity, distance: dist, flicker });
    fl.group.position.set(x, y, z);
    root.add(fl.group);
    lights.set(id, fl);
    collision.addStealthLight({ id, position: new THREE.Vector3(x, y - 0.25, z), range: dist, intensity: intensity / 3, enabled: true });
  };

  addLight('dl_mon', -11.0, 3.42, -7.2, 0x9ce2d8, 2.5, 11);
  addLight('dl_adm1', 4.5, 3.42, -7.2, 0xd8eeff, 2.7, 12, true);
  addLight('dl_adm2W', -9.5, Y2 + 3.42, -7.2, 0xffdca6, 2.6, 11);
  addLight('dl_adm2E', 5.0, Y2 + 3.42, -7.2, 0xd8eeff, 2.6, 12);
  addLight('dl_pwrW', -8.0, 4.65, 7.2, 0xcce8ff, 3.0, 14, true);
  addLight('dl_pwrE', 8.0, 4.65, 7.2, 0xcce8ff, 3.0, 14, true);

  // Red Emergency Lights (off initially -> ignite crimson when 3 switches trigger FULL BLACKOUT!)
  for (const [ex, ey, ez] of [
    [-8.0, 4.4, 4.5],
    [8.0, 4.4, 4.5],
    [0.0, 3.2, 0.0],
    [-9.0, Y2 + 3.2, -5.0],
  ]) {
    const emMat = new THREE.MeshStandardMaterial({ color: 0x330808, emissive: new THREE.Color(0xff1e1e), emissiveIntensity: 0 });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.14), emMat);
    bulb.position.set(ex, ey, ez);
    root.add(bulb);
    emergencyGlowMats.push(emMat);

    const pt = new THREE.PointLight(0xff2420, 0, 16, 1.5);
    pt.position.set(ex, ey - 0.2, ez);
    root.add(pt);
    emergencyLights.push(pt);
  }

  // 3 Live CCTV Cameras
  const camD1 = propFactory.createSecurityCamera('cam_d1_yard', 'CAM-D1 · 暴雨中庭通道', new THREE.Vector3(12.5, 3.1, -2.1), -Math.PI * 0.55, 0.55, 0.42);
  const camD2 = propFactory.createSecurityCamera('cam_d2_exec', 'CAM-D2 · 行政2F走廊', new THREE.Vector3(12.5, Y2 + 3.1, -3.2), -Math.PI * 0.52, 0.5, 0.4);
  const camD3 = propFactory.createSecurityCamera('cam_d3_pwr', 'CAM-D3 · 主配电大厅', new THREE.Vector3(16.5, 4.1, 3.2), -Math.PI * 0.62, 0.55, 0.44);
  root.add(camD1.root, camD2.root, camD3.root);
  cameras.push(camD1, camD2, camD3);

  // Heavy Tropical Thunderstorm Rain Particles
  const rainCount = 1800;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = -24 + Math.random() * 48;
    rainPos[i * 3 + 1] = Math.random() * 18;
    rainPos[i * 3 + 2] = -18 + Math.random() * 36;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainPoints = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: 0xb6d2e8, size: 0.14, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  root.add(rainPoints);

  root.add(new THREE.HemisphereLight(0x304864, 0x101418, 0.65));
  const moonLight = new THREE.DirectionalLight(0x74a0d4, 0.9);
  moonLight.position.set(-20, 26, -14);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  root.add(moonLight);

  // Room Zones & NavGraph
  collision.addRoom({ id: 'd_yard', name: '行政区暴雨中庭', floor: 1, indoors: false, min: new THREE.Vector3(-18, -0.2, -2.5), max: new THREE.Vector3(18, 8, 2.5), surface: 'water' });
  collision.addRoom({ id: 'd_mon1f', name: '1F 物业总监控中心', floor: 1, indoors: true, min: new THREE.Vector3(-18, -0.2, -12), max: new THREE.Vector3(-4, 3.5, -2.5), surface: 'tile' });
  collision.addRoom({ id: 'd_adm1f', name: '1F 行政楼大厅', floor: 1, indoors: true, min: new THREE.Vector3(-4, -0.2, -12), max: new THREE.Vector3(18, 3.5, -2.5), surface: 'tile' });
  collision.addRoom({ id: 'd_adm2f', name: '2F 总监室与财务档案层', floor: 2, indoors: true, min: new THREE.Vector3(-18, 3.6, -12), max: new THREE.Vector3(18, 7.3, -2.5), surface: 'wood' });
  collision.addRoom({ id: 'd_power', name: '1F 中心主配电房', floor: 1, indoors: true, min: new THREE.Vector3(-18, -0.2, 2.5), max: new THREE.Vector3(18, 4.8, 12), surface: 'concrete' });

  nav.addNode('y_w', -11.0, Y1, 0, 1); nav.addNode('y_m', -1.0, Y1, 0, 1); nav.addNode('y_e', 9.5, Y1, 0, 1);
  nav.addNode('p_nw', -9.5, Y1, 4.6, 1); nav.addNode('p_nm', 0.5, Y1, 4.6, 1); nav.addNode('p_ne', 9.5, Y1, 4.6, 1);
  nav.addNode('p_sw', -9.5, Y1, 10.2, 1); nav.addNode('p_sm', 0.5, Y1, 10.2, 1); nav.addNode('p_se', 9.5, Y1, 10.2, 1);
  nav.addNode('a2_e', 11.5, Y2, -6.5, 2); nav.addNode('a2_m', 2.0, Y2, -6.5, 2); nav.addNode('a2_w', -6.5, Y2, -6.5, 2);

  nav.connect('y_w', 'y_m'); nav.connect('y_m', 'y_e');
  nav.connect('y_w', 'p_nw'); nav.connect('y_e', 'p_ne');
  nav.connect('p_nw', 'p_nm'); nav.connect('p_nm', 'p_ne');
  nav.connect('p_nw', 'p_sw'); nav.connect('p_nm', 'p_sm'); nav.connect('p_ne', 'p_se');
  nav.connect('p_sw', 'p_sm'); nav.connect('p_sm', 'p_se');
  nav.connect('a2_e', 'a2_m'); nav.connect('a2_m', 'a2_w');

  return {
    act: 4,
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
    emergencyLights,
    emergencyGlowMats,
    powerSwitches,
    patrolRoutes: {
      guardAdmin2F: [
        new THREE.Vector3(11.0, Y2, -6.5),
        new THREE.Vector3(2.0, Y2, -6.5),
        new THREE.Vector3(-6.2, Y2, -6.5),
        new THREE.Vector3(2.0, Y2, -6.5),
      ],
      guardYard: [
        new THREE.Vector3(-12.0, Y1, 0.0),
        new THREE.Vector3(10.0, Y1, 0.0),
      ],
      bossLei: [
        new THREE.Vector3(9.5, Y1, 4.6),
        new THREE.Vector3(0.5, Y1, 4.6), // Passes right over Power Hall storm-water conductive trap!
        new THREE.Vector3(-9.5, Y1, 4.6),
        new THREE.Vector3(-9.5, Y1, 10.0),
        new THREE.Vector3(0.5, Y1, 10.0),
        new THREE.Vector3(9.5, Y1, 10.0),
      ],
    },
  };
}
