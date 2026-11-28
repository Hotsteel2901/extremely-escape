import * as THREE from 'three';
import { materialLibrary } from '../assets/MaterialLibrary';
import { BreakerRig, CameraRig, DoorRig, FluorescentHandle, propFactory } from '../assets/PropFactory';
import { NoirNpcRig } from '../assets/CharacterRig';
import { CollisionWorld } from './CollisionWorld';
import { NavGraph } from './NavGraph';
import { InteractableDef, SharedBuiltWorld, WaterTrapRig } from './WorldTypes';

export interface BuiltAct3World extends SharedBuiltWorld {
  act: 3;
  ahKunNpc: NoirNpcRig;
  chenMingNpc: NoirNpcRig;
  patrolRoutes: {
    guardCanteen: THREE.Vector3[];
    guardLoading: THREE.Vector3[];
    guardB1: THREE.Vector3[];
  };
}

export function buildAct3World(collision: CollisionWorld, nav: NavGraph): BuiltAct3World {
  collision.clear();
  nav.clear();
  // Enable B1 underground floor height (-3.8m) cleanly!
  collision.minFloorY = -3.8;

  const root = new THREE.Group();
  const doors = new Map<string, DoorRig>();
  const cameras: CameraRig[] = [];
  const breakers = new Map<string, BreakerRig>();
  const lights = new Map<string, FluorescentHandle>();
  const interactables: InteractableDef[] = [];
  const checkpointMeshes: THREE.Object3D[] = [];
  const palmTrees: THREE.Group[] = [];

  const Y1 = 0.0;
  const YB1 = -3.8;
  const H = 3.5;

  const wallOuterMat = materialLibrary.getPbr('concrete_damp', { repeatX: 7, repeatY: 2 });
  const wallInnerMat = materialLibrary.getPbr('plaster_peeling', { repeatX: 3, repeatY: 1, tint: 0xd0d4ce });
  const wallB1Mat = materialLibrary.getPbr('concrete_damp', { repeatX: 4, repeatY: 1, tint: 0x6e7678 });
  const floor1Mat = materialLibrary.getPbr('terrazzo_corridor', { repeatX: 10, repeatY: 6 });
  const floorKitchenMat = materialLibrary.getPbr('tile_washroom', { repeatX: 6, repeatY: 4, tint: 0xc2d0cc });
  const floorB1Mat = materialLibrary.getPbr('concrete_damp', { repeatX: 10, repeatY: 6, tint: 0x5c6466 });
  const ceilingMat = materialLibrary.getPbr('concrete_ceiling', { repeatX: 8, repeatY: 6 });
  const steelMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x7c8790, metalness: 0.78 });
  const barMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x262c32, metalness: 0.85 });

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

  const registerDoor = (
    opts: Parameters<typeof propFactory.createSecurityDoor>[0],
    hint: string,
    kind: InteractableDef['kind'] = 'door',
  ) => {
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

  // =========================================================================
  // 1. SLABS & EXTERIOR SHELL (B1 Y=-3.8, 1F Y=0.0, Roof Y=3.65)
  // Footprint: X ∈ [-16, +16], Z ∈ [-10, +10]
  // East Basement Stairwell Shaft: X ∈ [11.5, 16.0], Z ∈ [-10.0, +2.0]
  // =========================================================================
  // B1 Full Solid Floor (top = -3.8)
  addSolidBox('c_floor_b1', 0, YB1 - 0.15, 0, 32.4, 0.3, 20.4, floorB1Mat, { surface: 'water' });

  // 1F Floor Slab (top = 0.0, bottom = -0.3) — leaves stairwell void at X=[11.5..16], Z=[-10..-1.8]
  addSolidBox('c_slab_1f_west', -9.0, -0.15, 0, 14.0, 0.3, 20.2, floor1Mat, { surface: 'tile' });
  addSolidBox('c_slab_1f_kitchen', 4.75, -0.15, -4.0, 13.5, 0.3, 12.2, floorKitchenMat, { surface: 'tile' });
  addSolidBox('c_slab_1f_south', 4.75, -0.15, 6.0, 13.5, 0.3, 8.2, floor1Mat, { surface: 'concrete' });
  addSolidBox('c_slab_1f_stair_land', 13.75, -0.15, 4.1, 4.5, 0.3, 11.8, floor1Mat, { surface: 'concrete' });

  // 1F Roof Slab (bottom = 3.5)
  addSolidBox('c_roof', 0, 3.65, 0, 32.4, 0.3, 20.4, ceilingMat);

  // Full-height Perimeter Walls (Y = -3.8 to +3.5 => height 7.3, cy = -0.15)
  addSolidBox('c_ext_N', 0, -0.15, -10.0, 32.2, 7.3, 0.26, wallOuterMat);
  addSolidBox('c_ext_S', 0, -0.15, 10.0, 32.2, 7.3, 0.26, wallOuterMat);
  addSolidBox('c_ext_E', 16.0, -0.15, 0, 0.26, 7.3, 20.2, wallOuterMat);
  addSolidBox('c_ext_W', -16.0, -0.15, 0, 0.26, 7.3, 20.2, wallOuterMat);

  // =========================================================================
  // 2. EAST CONCRETE BASEMENT STAIRWELL (1F Y=0.0 <-> Mid Y=-1.9 <-> B1 Y=-3.8)
  // =========================================================================
  addSolidBox('c_stair_west_wall', 11.5, -0.15, -5.9, 0.22, 7.3, 8.2, wallInnerMat);
  addSolidBox('c_stair_core', 13.75, -0.15, -4.0, 0.16, 7.1, 4.4, wallB1Mat);
  // B1 south wall closing stairwell shaft at Z = +2.0; on 1F doorway leads to Act 4 Exit Chamber!
  addSolidBox('c_stair_south_b1', 13.75, YB1 + H / 2, 2.0, 4.4, H, 0.22, wallB1Mat);
  addWallXWithDoor('c_stair_south_1f', 11.5, 16.0, 2.0, Y1, H, 13.7, 1.5, 2.35, wallInnerMat);
  addSolidBox('c_exit_west_1f', 11.5, Y1 + H / 2, 6.0, 0.22, H, 8.0, wallInnerMat);

  // Mid-Landing at Y = -1.9
  addSolidBox('c_stair_mid', 13.75, -2.02, -8.0, 4.25, 0.24, 3.65, floorB1Mat, { surface: 'concrete' });

  const steps = 11;
  const fLen = 4.4;
  // Flight 1 (West lane X ∈ [11.6..13.68]): descends North Z = -1.8 -> -6.2 (Y = 0.0 -> -1.9)
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const z = -1.8 - t * fLen;
    const yTop = 0.0 - ((i + 1) / steps) * 1.9;
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.22, fLen / steps + 0.05), floorB1Mat);
    step.position.set(12.64, yTop - 0.11, z);
    root.add(step);
  }
  collision.addRamp({
    id: 'c_ramp_down1',
    minX: 11.6,
    maxX: 13.68,
    minZ: -6.25,
    maxZ: -1.75,
    startZ: -1.8,
    endZ: -6.2,
    startY: 0.0,
    endY: -1.9,
    surface: 'concrete',
  });

  // Flight 2 (East lane X ∈ [13.82..15.86]): descends South Z = -6.2 -> -1.8 (Y = -1.9 -> -3.8)
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const z = -6.2 + t * fLen;
    const yTop = -1.9 - ((i + 1) / steps) * 1.9;
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.02, 0.22, fLen / steps + 0.05), floorB1Mat);
    step.position.set(14.84, yTop - 0.11, z);
    root.add(step);
  }
  collision.addRamp({
    id: 'c_ramp_down2',
    minX: 13.82,
    maxX: 15.86,
    minZ: -6.25,
    maxZ: -1.75,
    startZ: -6.2,
    endZ: -1.8,
    startY: -1.9,
    endY: -3.8,
    surface: 'concrete',
  });

  // 1F guardrail blocking East half of stairwell void (X ∈ [13.8..15.9], Z = -1.8)
  addSolidBox('c_stair_1f_rail', 14.85, Y1 + 0.55, -1.82, 2.05, 1.1, 0.12, barMat, { blocksVision: false });

  // =========================================================================
  // 3. 1F LAYOUT — 大食堂 · 不锈钢后厨 · 步入式冷库 · 垃圾装卸值班室
  // =========================================================================
  // Partition between Canteen Hall (West) and Kitchen (East) at X = -2.0 (Z ∈ [-10..+3.5]) with wide pass-through!
  addSolidBox('c1f_div_ck_N', -2.0, H / 2, -6.8, 0.22, H, 6.4, wallInnerMat);
  addSolidBox('c1f_div_ck_S', -2.0, H / 2, 1.8, 0.22, H, 3.4, wallInnerMat);
  // Open archway Z ∈ [-3.6..-0.0] into Kitchen!

  // Walk-In Cold Storage Room inside Kitchen NE corner (X ∈ [+6.2..+11.5], Z ∈ [-10..-5.0])
  addWallXWithDoor('c1f_freezer_S', 6.2, 11.5, -5.0, Y1, H, 8.6, 1.35, 2.3, steelMat);
  addSolidBox('c1f_freezer_W', 6.2, H / 2, -7.5, 0.22, H, 5.0, steelMat);

  // South 1F Wall at Z = +3.5 separating Dining/Kitchen from Loading Bay & Guard Office (Z ∈ [+3.5..+10])
  addWallXWithDoor('c1f_south_office', -16.0, -3.5, 3.5, Y1, H, -9.8, 1.4, 2.3, wallInnerMat);
  addWallXWithDoor('c1f_south_bay', -3.5, 11.5, 3.5, Y1, H, 4.2, 1.6, 2.35, wallInnerMat);
  addSolidBox('c1f_south_div', -3.5, H / 2, 6.75, 0.22, H, 6.5, wallInnerMat);

  // InstancedMesh Canteen Stainless Dining Tables & Benches (8 tables — crisp crouch cover!)
  const tableCoords = [
    [-12.6, -7.2],
    [-7.8, -7.2],
    [-12.6, -3.6],
    [-7.8, -3.6],
    [-12.6, 0.2],
    [-7.8, 0.2],
  ];
  const tblInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.76, 0.92), steelMat, tableCoords.length);
  const bncInst = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.44, 0.34), materialLibrary.getSolid('bench_blue', 0x2f5370, 0.65), tableCoords.length * 2);
  const dummy = new THREE.Object3D();
  tableCoords.forEach(([tx, tz], idx) => {
    dummy.position.set(tx, 0.38, tz);
    dummy.updateMatrix();
    tblInst.setMatrixAt(idx, dummy.matrix);
    dummy.position.set(tx, 0.22, tz - 0.72);
    dummy.updateMatrix();
    bncInst.setMatrixAt(idx * 2, dummy.matrix);
    dummy.position.set(tx, 0.22, tz + 0.72);
    dummy.updateMatrix();
    bncInst.setMatrixAt(idx * 2 + 1, dummy.matrix);
    collision.addBox(`col_canteen_tbl_${idx}`, tx, 0.42, tz, 2.45, 0.84, 1.5, { blocksVision: true, surface: 'metal' });
  });
  tblInst.instanceMatrix.needsUpdate = true;
  bncInst.instanceMatrix.needsUpdate = true;
  root.add(tblInst, bncInst);

  // Kitchen Stainless Prep Counters & Stockpots
  addSolidBox('c_kitchen_counter_N', 2.0, 0.46, -9.2, 7.6, 0.92, 1.1, steelMat, { blocksVision: false, surface: 'metal' });
  addSolidBox('c_kitchen_island', 3.0, 0.46, -4.6, 4.4, 0.92, 1.1, steelMat, { blocksVision: true, surface: 'metal' });

  // Canteen Propaganda Poster
  const canteenBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 1.15),
    materialLibrary.createSignMaterial('c_banner_canteen', {
      width: 512,
      height: 128,
      bg: '#8a1e1a',
      border: '#f0cf65',
      header: '金隅后勤食堂 · 奖勤罚懒',
      headerColor: '#ffe074',
      lines: ['业绩垫底取消荤菜 · 严禁私带餐刀与调料离场'],
      textColor: '#ffffff',
    }),
  );
  canteenBanner.position.set(-9.5, 2.45, -9.82);
  root.add(canteenBanner);

  // NPC Ah Kun (Kitchen Helper) in 1F Kitchen
  const ahKunNpc = new NoirNpcRig('ahkun');
  ahKunNpc.root.position.set(3.2, 0, -7.8);
  ahKunNpc.root.rotation.y = 0.2;
  root.add(ahKunNpc.root);
  interactables.push({
    id: 'npc_ahkun',
    kind: 'npc',
    title: '阿坤（食堂华裔帮工）',
    hint: '低声交易：帮他取回被扣药盒，换取保安制服/地牢钥匙/货车路线',
    position: new THREE.Vector3(3.2, 1.3, -7.8),
    radius: 2.5,
    enabled: true,
    mesh: ahKunNpc.root,
    targetId: 'ahkun',
  });

  // 1F Loading Guard Office (SW) Desk & Ah Kun's Confiscated Meds!
  const loadDesk = propFactory.createDutyDesk();
  loadDesk.position.set(-12.2, 0, 7.8);
  loadDesk.rotation.y = Math.PI;
  root.add(loadDesk);
  collision.addBox('col_load_desk', -12.2, 0.48, 7.8, 2.6, 0.96, 0.86, { blocksVision: false });

  registerPickup('c_pk_ahkun_meds', 'pickup', 'alcohol_bottle', '阿坤被扣押的降压药与债条', '取回交还后厨阿坤，换取高级安保蓝制服与黑屋钥匙！', 'ahkun_meds', -12.8, 0.95, 7.65);
  registerPickup('c_doc_conf_log', 'document', 'document', '《负一楼禁闭水房关押台账》', '查看陈明关押房间与蓝卡信息', 'doc_confinement_log', -11.5, 0.95, 7.65);
  registerPickup('c_pk_ext', 'pickup', 'fire_extinguisher', '后厨干粉灭火器', '拾取（喷射烟幕致盲追兵）', 'fire_extinguisher', -0.8, 0.02, -8.8);
  registerPickup('c_pk_chili', 'pickup', 'chili_powder', '厨房魔鬼椒粉', '拾取（合成辣椒水喷雾）', 'chili_powder', 1.2, 0.95, -9.1);
  registerPickup('c_pk_spray', 'pickup', 'spray_bottle', '油污清洁喷瓶', '拾取（合成辣椒水喷雾）', 'spray_bottle', 1.8, 0.95, -9.1);
  registerPickup('c_pk_bandage1', 'pickup', 'bandage', '冷库急救绷带', '拾取急救包扎用品', 'bandage', 9.2, 0.06, -8.2);
  registerPickup('c_pk_bottle1', 'pickup', 'glass_bottle', '空啤酒瓶', '拾取声响诱饵', 'glass_bottle', -14.4, 0.05, -1.5);

  placeLocker('c_locker_1f_kitchen', -1.2, 0, -4.8, Math.PI / 2);
  placeLocker('c_locker_1f_bay', 10.4, 0, 8.8, Math.PI);

  // Checkpoint #3A inside Walk-in Cold Storage Alcove
  const cp3A = propFactory.createCheckpointStation();
  cp3A.position.set(10.2, 0, -8.8);
  cp3A.rotation.y = -Math.PI / 2;
  root.add(cp3A);
  checkpointMeshes.push(cp3A);
  interactables.push({
    id: 'cp_c_1f',
    kind: 'checkpoint',
    title: '冷库暗格记事本（存档点）',
    hint: '记录后勤食堂行动进展',
    position: new THREE.Vector3(10.2, 0.9, -8.8),
    radius: 2.1,
    enabled: true,
    targetId: '1F 食堂冷库暗格',
  });

  // 1F Intercom Lure
  const ic1 = propFactory.createIntercomPhone();
  ic1.position.set(-14.2, 1.4, 3.32);
  ic1.rotation.y = Math.PI;
  root.add(ic1);
  interactables.push({
    id: 'intercom_c_1f',
    kind: 'intercom',
    title: '1F 食堂广播/内线分机',
    hint: '短接拨响装卸台远端分机，引开 1F 安保',
    position: new THREE.Vector3(-14.2, 1.4, 3.1),
    radius: 2.0,
    enabled: true,
    ringTargetPos: new THREE.Vector3(8.5, 0.6, 6.8),
  });

  // 1F SE Blue-Card Exit Gate to Act 4 (Administrative Building & Main Power Room!)
  registerDoor(
    {
      id: 'door_c_exit',
      title: '1F 装卸区蓝卡重门（通往第四幕配电房）',
      colliderId: 'col_door_c_exit',
      hingePos: new THREE.Vector3(12.95, Y1, 2.0),
      width: 1.5,
      height: 2.32,
      axis: 'x',
      openDir: -1,
      locked: true,
      lockMethod: 'blue_card',
      hasKeypad: true,
    },
    '需刷【物业安保门禁蓝卡】（在 B1 审讯值班室获取）',
    'act3_exit',
  );

  // =========================================================================
  // 4. B1 UNDERGROUND CONFINEMENT WING (Y = -3.8) — 黑屋铁牢 & 审讯值班室
  // =========================================================================
  // North Confinement Cell Row (Z ∈ [-10..-2.2]): Cell 03 (Chen Ming, -16..-9.5), Cell 02 (-9.5..-3.0), Pump Room (-3.0..+11.5)
  addWallXWithDoor('cb1_N_cell3', -16.0, -9.5, -2.2, YB1, H, -12.6, 1.35, 2.3, wallB1Mat);
  addWallXWithDoor('cb1_N_cell2', -9.5, -3.0, -2.2, YB1, H, -6.2, 1.35, 2.3, wallB1Mat);
  addWallXWithDoor('cb1_N_pump', -3.0, 11.5, -2.2, YB1, H, 4.2, 1.5, 2.3, wallB1Mat);
  addSolidBox('cb1_div_c32', -9.5, YB1 + H / 2, -6.1, 0.22, H, 7.8, wallB1Mat);
  addSolidBox('cb1_div_c2p', -3.0, YB1 + H / 2, -6.1, 0.22, H, 7.8, wallB1Mat);

  // South B1 Interrogation & Security Room (Z ∈ [+2.2..+10.0])
  addWallXWithDoor('cb1_S_store', -16.0, -2.0, 2.2, YB1, H, -8.5, 1.4, 2.3, wallB1Mat);
  addWallXWithDoor('cb1_S_interrog', -2.0, 11.5, 2.2, YB1, H, 4.5, 1.45, 2.3, wallB1Mat);
  addSolidBox('cb1_S_div', -2.0, YB1 + H / 2, 6.1, 0.22, H, 7.8, wallB1Mat);

  // Cell 03 Iron Grille Door (Chen Ming's cell!)
  registerDoor(
    {
      id: 'door_c_chen_cell',
      title: '03 号地下禁闭铁牢门（关押陈明）',
      colliderId: 'col_door_c_chen_cell',
      hingePos: new THREE.Vector3(-13.28, YB1, -2.2),
      width: 1.35,
      height: 2.28,
      axis: 'x',
      openDir: 1,
      locked: true,
      lockMethod: 'key_cell',
      grille: true,
    },
    '用阿坤给的【黑屋钥匙】无声开启，或用铁丝撬锁',
  );

  // Cell 02 empty barred grille
  registerDoor(
    {
      id: 'door_c_cell2',
      title: '02 号禁闭空牢',
      colliderId: 'col_door_c_cell2',
      hingePos: new THREE.Vector3(-6.88, YB1, -2.2),
      width: 1.35,
      height: 2.28,
      axis: 'x',
      openDir: 1,
      locked: false,
      lockMethod: 'none',
      grille: true,
    },
    '打开 / 关闭',
  );

  // NPC Chen Ming inside Cell 03!
  const chenMingNpc = new NoirNpcRig('chenming');
  chenMingNpc.root.position.set(-12.8, YB1, -7.2);
  chenMingNpc.root.rotation.y = 0.1;
  root.add(chenMingNpc.root);
  interactables.push({
    id: 'npc_chenming',
    kind: 'npc',
    title: '陈明（同屋会计难友）',
    hint: '低声交谈：决定营救他（安全屋分段汇合）并拿回洗钱账本 U 盘',
    position: new THREE.Vector3(-12.8, YB1 + 1.25, -7.2),
    radius: 2.5,
    enabled: true,
    mesh: chenMingNpc.root,
    targetId: 'chenming',
  });

  // B1 Interrogation & Duty Desk (Blue Card + Stun Baton + Safe Code Clue `3806`!)
  const b1Desk = propFactory.createDutyDesk();
  b1Desk.position.set(5.2, YB1, 6.8);
  b1Desk.rotation.y = Math.PI;
  root.add(b1Desk);
  collision.addBox('col_b1_desk', 5.2, YB1 + 0.48, 6.8, 2.6, 0.96, 0.86, { blocksVision: false });

  registerPickup('c_pk_bluecard', 'pickup', 'yellow_card', '物业安保门禁蓝卡', '拾取（解锁 1F 通往第四幕行政楼与配电房的重门！）', 'blue_card', 4.6, YB1 + 0.94, 6.7);
  registerPickup('c_pk_b1_stun', 'pickup', 'stun_baton', '黑屋看守高压电击棍（3次电量）', '拾取（公开手持会破伪装！）', 'stun_baton', 5.8, YB1 + 0.94, 6.7);
  registerPickup('c_doc_safe_clue', 'document', 'document', '陈明藏匿的保险柜密码条', '翻阅获取行政楼总监保险柜密码线索【3806】', 'doc_launder_ledger_clue', 5.2, YB1 + 0.94, 6.85);
  registerPickup('c_pk_b1_band', 'pickup', 'bandage', 'B1 急救纱布绷带', '拾取', 'bandage', -10.5, YB1 + 0.06, 6.8);

  placeLocker('c_locker_b1_pump', 9.2, YB1, -8.6, 0);
  placeLocker('c_locker_b1_south', -14.2, YB1, 8.2, Math.PI);

  // Checkpoint #3B in B1 Pump Alcove
  const cp3B = propFactory.createCheckpointStation();
  cp3B.position.set(0.2, YB1, -8.6);
  root.add(cp3B);
  checkpointMeshes.push(cp3B);
  interactables.push({
    id: 'cp_c_b1',
    kind: 'checkpoint',
    title: '水泵暗格记事本（存档点）',
    hint: '记录 B1 地下禁闭区潜入进展',
    position: new THREE.Vector3(0.2, YB1 + 0.9, -8.6),
    radius: 2.1,
    enabled: true,
    targetId: 'B1 地下禁闭水泵暗格',
  });

  // B1 Standing Water Puddle + High-Voltage Drain Trap (Right on Jailer's patrol path!)
  const puddleMat = new THREE.MeshStandardMaterial({
    color: 0x1d343e,
    roughness: 0.07,
    metalness: 0.48,
    transparent: true,
    opacity: 0.82,
  });
  const puddleMesh = new THREE.Mesh(new THREE.CircleGeometry(1.9, 24), puddleMat);
  puddleMesh.rotation.x = -Math.PI / 2;
  puddleMesh.position.set(-2.5, YB1 + 0.025, 0.0);
  root.add(puddleMesh);

  const sparkLight = new THREE.PointLight(0x55d8ff, 0, 6.0, 2);
  sparkLight.position.set(-2.5, YB1 + 0.45, 0.0);
  root.add(sparkLight);

  const waterTrap: WaterTrapRig = {
    id: 'trap_c_b1_puddle',
    puddleCenter: new THREE.Vector3(-2.5, YB1, 0.0),
    puddleRadius: 2.05,
    switchPos: new THREE.Vector3(-2.5, YB1 + 1.35, -2.02),
    armed: true,
    activeTimer: 0,
    sparkLight,
    puddleMat,
  };
  interactables.push({
    id: 'interact_c_water_trap',
    kind: 'water_trap',
    title: '地下排水漏电箱（水牢高压陷阱）',
    hint: '向 B1 积水通道瞬间通电，强效麻痹黑屋看守！',
    position: new THREE.Vector3(-2.5, YB1 + 1.35, -2.02),
    radius: 2.2,
    enabled: true,
    targetId: waterTrap.id,
  });

  // B1 CCTV Weak-Current Junction Box
  const cctvBoxC = propFactory.createBreakerPanel('cctv_junction_c', '后勤与B1监控接线盒', [], new THREE.Vector3(10.2, YB1 + 1.45, 9.75), Math.PI);
  root.add(cctvBoxC.root);
  interactables.push({
    id: 'interact_cctv_c',
    kind: 'cctv_junction',
    title: '食堂与B1地下监控弱电盒',
    hint: '弱电短接：冻结监控 15 秒并在旧手机查看 B1/1F 实时分屏',
    position: new THREE.Vector3(10.2, YB1 + 1.45, 9.35),
    radius: 2.2,
    enabled: true,
    targetId: 'cam_c2_b1',
  });

  // =========================================================================
  // 5. LIGHTING, BREAKERS & 2 LIVE 256×144@6FPS CAMERAS
  // =========================================================================
  const addLight = (id: string, x: number, y: number, z: number, color = 0xd8f1ff, intensity = 2.6, dist = 11, flicker = false) => {
    const fl = propFactory.createFluorescentLight({ lightColor: color, intensity, distance: dist, flicker });
    fl.group.position.set(x, y, z);
    root.add(fl.group);
    lights.set(id, fl);
    collision.addStealthLight({ id, position: new THREE.Vector3(x, y - 0.25, z), range: dist, intensity: intensity / 3, enabled: true });
  };

  // 1F Lights
  addLight('cl_1f_cant1', -10.5, 3.42, -3.5, 0xd4ece8, 2.5, 11, true);
  addLight('cl_1f_cant2', -10.5, 3.42, 1.2, 0xd4ece8, 2.4, 11);
  addLight('cl_1f_kit', 3.0, 3.42, -5.5, 0xffe4b2, 2.7, 11);
  addLight('cl_1f_freeze', 8.8, 3.42, -7.5, 0x8ce8ff, 2.2, 8);
  addLight('cl_1f_load', -10.0, 3.42, 6.8, 0xffe0a6, 2.3, 10);
  addLight('cl_1f_bay', 4.5, 3.42, 6.8, 0xd8eef8, 2.5, 11, true);

  // B1 Damp Underground Lights (cold sickly green & harsh flickering amber!)
  addLight('cl_b1_corrW', -9.5, YB1 + 3.42, 0, 0x9ec8b2, 2.1, 10, true);
  addLight('cl_b1_corrE', 4.5, YB1 + 3.42, 0, 0xffd088, 2.2, 10, true);
  addLight('cl_b1_cell3', -12.6, YB1 + 3.42, -6.2, 0x88b8a8, 1.5, 8, true);
  addLight('cl_b1_interrog', 5.2, YB1 + 3.42, 6.2, 0xffd494, 2.4, 10);
  addLight('cl_stair_b1', 13.75, -0.5, -7.8, 0xffcf88, 2.0, 9, true);

  // Breakers
  const addBreaker = (id: string, label: string, zoneIds: string[], pos: THREE.Vector3, rotY: number) => {
    const b = propFactory.createBreakerPanel(id, label, zoneIds, pos, rotY);
    root.add(b.root);
    breakers.set(id, b);
    interactables.push({
      id: `interact_${id}`,
      kind: 'breaker',
      title: label,
      hint: '拉断照明空开制造黑暗掩护并引开保安',
      position: pos.clone(),
      radius: 2.1,
      enabled: true,
      targetId: id,
    });
  };
  addBreaker('brk_c_1f', '1F 食堂与装卸区照明空开', ['cl_1f_cant2', 'cl_1f_bay'], new THREE.Vector3(-3.2, 1.45, 3.3), Math.PI);
  addBreaker('brk_c_b1', 'B1 地下禁闭走廊照明空开', ['cl_b1_corrW', 'cl_b1_corrE'], new THREE.Vector3(8.5, YB1 + 1.45, -2.02), 0);

  // 2 Live CCTV Cameras (1F Loading Bay & B1 Confinement Corridor)
  const camC1 = propFactory.createSecurityCamera('cam_c1_bay', 'CAM-C1 · 1F装卸中转站', new THREE.Vector3(10.6, 3.05, 4.2), -Math.PI * 0.65, 0.52, 0.4);
  const camC2 = propFactory.createSecurityCamera('cam_c2_b1', 'CAM-C2 · B1地下禁闭通道', new THREE.Vector3(10.6, YB1 + 3.05, -1.6), -Math.PI * 0.52, 0.52, 0.38);
  root.add(camC1.root, camC2.root);
  cameras.push(camC1, camC2);

  // Ambient + single directional light
  const rainCount = 600;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = -24 + Math.random() * 48;
    rainPos[i * 3 + 1] = Math.random() * 14;
    rainPos[i * 3 + 2] = -18 + Math.random() * 36;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainPoints = new THREE.Points(rainGeo, new THREE.PointsMaterial({ color: 0xaec8dc, size: 0.11, transparent: true, opacity: 0.32, depthWrite: false }));
  root.add(rainPoints);

  root.add(new THREE.HemisphereLight(0x324656, 0x101417, 0.68));
  const moonLight = new THREE.DirectionalLight(0x6488b0, 0.65);
  moonLight.position.set(-14, 20, -12);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  root.add(moonLight);

  // =========================================================================
  // 6. ROOM ZONES & MULTI-FLOOR NAVGRAPH (1F + B1)
  // =========================================================================
  collision.addRoom({ id: 'c_canteen1f', name: '1F 午夜后勤大食堂', floor: 1, indoors: true, min: new THREE.Vector3(-16, -0.2, -10), max: new THREE.Vector3(-2, 3.5, 3.5), surface: 'tile' });
  collision.addRoom({ id: 'c_kitchen1f', name: '1F 不锈钢后厨与冷库', floor: 1, indoors: true, min: new THREE.Vector3(-2, -0.2, -10), max: new THREE.Vector3(11.5, 3.5, 3.5), surface: 'tile' });
  collision.addRoom({ id: 'c_office1f', name: '1F 装卸值班室', floor: 1, indoors: true, min: new THREE.Vector3(-16, -0.2, 3.5), max: new THREE.Vector3(-3.5, 3.5, 10), surface: 'concrete' });
  collision.addRoom({ id: 'c_bay1f', name: '1F 垃圾转运装卸区', floor: 1, indoors: true, min: new THREE.Vector3(-3.5, -0.2, 3.5), max: new THREE.Vector3(11.5, 3.5, 10), surface: 'concrete' });
  collision.addRoom({ id: 'c_stair', name: '东侧地下通道楼梯', floor: 1, indoors: true, min: new THREE.Vector3(11.5, -3.9, -10), max: new THREE.Vector3(16, 3.5, 2.2), surface: 'concrete' });
  collision.addRoom({ id: 'c_b1_corr', name: 'B1 潮湿禁闭走廊', floor: -1, indoors: true, min: new THREE.Vector3(-16, -3.9, -2.2), max: new THREE.Vector3(11.5, -0.3, 2.2), surface: 'water' });
  collision.addRoom({ id: 'c_b1_cell3', name: 'B1 03号黑屋（陈明）', floor: -1, indoors: true, min: new THREE.Vector3(-16, -3.9, -10), max: new THREE.Vector3(-9.5, -0.3, -2.2), surface: 'water' });
  collision.addRoom({ id: 'c_b1_interrog', name: 'B1 审讯值班室', floor: -1, indoors: true, min: new THREE.Vector3(-2, -3.9, 2.2), max: new THREE.Vector3(11.5, -0.3, 10), surface: 'concrete' });
  collision.addRoom({ id: 'c_b1_pump', name: 'B1 地下排水泵房', floor: -1, indoors: true, min: new THREE.Vector3(-3, -3.9, -10), max: new THREE.Vector3(11.5, -0.3, -2.2), surface: 'water' });

  nav.addNode('1f_cW', -10.2, Y1, 2.2, 1);
  nav.addNode('1f_cE', -3.6, Y1, 2.2, 1);
  nav.addNode('1f_kM', 4.2, Y1, 1.0, 1);
  nav.addNode('1f_e', 10.2, Y1, 0.0, 1);
  nav.addNode('1f_bay', 4.2, Y1, 6.2, 1);
  nav.addNode('1f_bayE', 8.5, Y1, 6.5, 1);
  nav.addNode('1f_off', -9.8, Y1, 6.2, 1);

  nav.addNode('s_top', 12.6, Y1, 0.0, 1);
  nav.addNode('s_midW', 12.6, -1.9, -7.8, 1);
  nav.addNode('s_midE', 14.8, -1.9, -7.8, -1);
  nav.addNode('s_bot', 13.8, YB1, 0.0, -1);

  nav.addNode('b1_e', 9.5, YB1, 0.0, -1);
  nav.addNode('b1_m', 3.5, YB1, 0.0, -1);
  nav.addNode('b1_mw', -2.5, YB1, 0.0, -1);
  nav.addNode('b1_w', -11.5, YB1, 0.0, -1);
  nav.addNode('b1_int', 4.5, YB1, 4.5, -1);

  nav.connect('1f_cW', '1f_cE'); nav.connect('1f_cE', '1f_kM'); nav.connect('1f_kM', '1f_e');
  nav.connect('1f_kM', '1f_bay'); nav.connect('1f_bay', '1f_bayE'); nav.connect('1f_cW', '1f_off');
  nav.connect('1f_e', 's_top'); nav.connect('s_top', 's_midW'); nav.connect('s_midW', 's_midE'); nav.connect('s_midE', 's_bot');
  nav.connect('s_bot', 'b1_e'); nav.connect('b1_e', 'b1_m'); nav.connect('b1_m', 'b1_mw'); nav.connect('b1_mw', 'b1_w');
  nav.connect('b1_m', 'b1_int');

  return {
    act: 3,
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
    ahKunNpc,
    chenMingNpc,
    patrolRoutes: {
      guardCanteen: [
        new THREE.Vector3(-10.2, Y1, 2.2),
        new THREE.Vector3(-4.2, Y1, 2.2),
        new THREE.Vector3(-4.2, Y1, -5.2),
        new THREE.Vector3(-10.2, Y1, -5.2),
      ],
      guardLoading: [
        new THREE.Vector3(8.5, Y1, 6.2),
        new THREE.Vector3(4.2, Y1, 6.2),
        new THREE.Vector3(4.2, Y1, 1.2),
        new THREE.Vector3(9.8, Y1, 0.4),
        new THREE.Vector3(4.2, Y1, 1.2),
      ],
      guardB1: [
        new THREE.Vector3(8.8, YB1, 0.0),
        new THREE.Vector3(4.5, YB1, 0.0),
        new THREE.Vector3(4.5, YB1, 4.4),
        new THREE.Vector3(4.5, YB1, 0.0),
        new THREE.Vector3(-2.5, YB1, 0.0), // Steps directly over B1 water-shock trap!
        new THREE.Vector3(-11.8, YB1, 0.0),
      ],
    },
  };
}
