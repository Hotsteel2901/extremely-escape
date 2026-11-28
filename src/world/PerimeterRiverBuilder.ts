import * as THREE from 'three';
import { materialLibrary } from '../assets/MaterialLibrary';
import { BreakerRig, CameraRig, DoorRig, FluorescentHandle, propFactory } from '../assets/PropFactory';
import { NoirNpcRig } from '../assets/CharacterRig';
import { CollisionWorld } from './CollisionWorld';
import { NavGraph } from './NavGraph';
import { InteractableDef, SharedBuiltWorld, WaterTrapRig } from './WorldTypes';

export interface ArmedPickupRig {
  group: THREE.Group;
  x: number;
  dir: 1 | -1;
  z: number;
  strobeMat: THREE.MeshStandardMaterial;
  beamMat: THREE.ShaderMaterial;
}

export interface BuiltAct5World extends SharedBuiltWorld {
  act: 5;
  watchtowerRight: { group: THREE.Group; searchlightHead: THREE.Group; beamMat: THREE.ShaderMaterial };
  armedPickup: ArmedPickupRig;
  fireLight: THREE.PointLight;
  fireGroup: THREE.Group;
  rescueBoat: THREE.Group;
  culvertGateMesh: THREE.Mesh;
  sideGateMesh: THREE.Mesh;
  patrolRoutes: {
    guardWest: THREE.Vector3[];
    guardEast: THREE.Vector3[];
    guardJungle: THREE.Vector3[];
  };
}

export function buildAct5World(collision: CollisionWorld, nav: NavGraph): BuiltAct5World {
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

  const asphaltMat = materialLibrary.getPbr('asphalt_wet', { repeatX: 16, repeatY: 10 });
  const mudMat = materialLibrary.getPbr('concrete_damp', { repeatX: 16, repeatY: 16, tint: 0x3b362b });
  const wallMat = materialLibrary.getPbr('concrete_damp', { repeatX: 10, repeatY: 1 });
  const steelMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x3e4750, metalness: 0.78 });
  const woodMat = materialLibrary.getPbr('wood_cheap_desk', { tint: 0x5c4a38 });
  const wireMat = materialLibrary.getSolid('razor_wire_5', 0x626b73, 0.4, 0.85);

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

  // =========================================================================
  // 1. GROUND TERRAIN: PERIMETER YARD (Z +15..-4) -> BANANA PLANTATION (-4..-46) -> BORDER RIVER (-46..-64)
  // =========================================================================
  const yardGround = new THREE.Mesh(new THREE.PlaneGeometry(54, 22), asphaltMat);
  yardGround.rotation.x = -Math.PI / 2;
  yardGround.position.set(0, -0.02, 6);
  yardGround.receiveShadow = true;
  root.add(yardGround);

  const jungleGround = new THREE.Mesh(new THREE.PlaneGeometry(56, 44), mudMat);
  jungleGround.rotation.x = -Math.PI / 2;
  jungleGround.position.set(0, -0.02, -26);
  jungleGround.receiveShadow = true;
  root.add(jungleGround);

  // Dark flowing Border River surface
  const riverMat = new THREE.MeshStandardMaterial({
    color: 0x0b1f2a,
    roughness: 0.12,
    metalness: 0.55,
  });
  const river = new THREE.Mesh(new THREE.PlaneGeometry(90, 26), riverMat);
  river.rotation.x = -Math.PI / 2;
  river.position.set(0, -0.18, -58);
  root.add(river);

  // Outer invisible boundary walls keeping player inside [-23..+23], [Z -54..+14]
  collision.addBox('bound_W', -23.5, 4, -20, 1, 8, 76, { blocksVision: false });
  collision.addBox('bound_E', 23.5, 4, -20, 1, 8, 76, { blocksVision: false });
  collision.addBox('bound_S', 0, 4, 15.0, 50, 8, 1, { blocksVision: false });
  // Riverbank safety edge (except wooden pier lane X ∈ [-2.0..+2.0] extending to Z = -53.5!)
  collision.addBox('bound_river_W', -13.0, 2, -48.5, 22, 4, 1, { blocksVision: false });
  collision.addBox('bound_river_E', 13.0, 2, -48.5, 22, 4, 1, { blocksVision: false });
  collision.addBox('bound_river_end', 0, 2, -53.8, 5, 4, 0.8, { blocksVision: false });

  // =========================================================================
  // 2. 3.5m HIGH PERIMETER CONCRETE WALL + RAZOR WIRE AT Z = -4.0 (With 2 Breachable Openings!)
  // West Culvert Opening at X = -13.5 (width 2.4m); Center Side Gate at X = 0.0 (width 2.4m)
  // =========================================================================
  const addWallSeg = (id: string, x1: number, x2: number) => {
    const w = x2 - x1;
    const cx = (x1 + x2) / 2;
    addSolidBox(id, cx, 1.8, -4.0, w, 3.6, 0.45, wallMat);
    const coil = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, w, 8, 1, true), wireMat);
    coil.rotation.z = Math.PI / 2;
    coil.position.set(cx, 3.92, -4.0);
    root.add(coil);
  };
  addWallSeg('pwall_1', -23.0, -14.7);
  addWallSeg('pwall_2', -12.3, -1.2);
  addWallSeg('pwall_3', 1.2, 23.0);

  // --- ROUTE A: West Weakened Electric Fence & Drainage Culvert (X = -13.5, Z = -4.0) ---
  const culvertGateMesh = addSolidBox('col_route_culvert', -13.5, 1.5, -4.0, 2.35, 3.0, 0.25, steelMat, { blocksVision: false, surface: 'metal' });
  const redSparkA = new THREE.Mesh(
    new THREE.BoxGeometry(2.1, 0.08, 0.3),
    materialLibrary.getEmissive('fence_unpowered', 0xf0b443, 1.6),
  );
  redSparkA.position.set(-13.5, 1.8, -3.85);
  root.add(redSparkA);
  interactables.push({
    id: 'route_a_culvert',
    kind: 'route_culvert',
    title: '【路线A】失压电子围栏与排污暗渠栅栏',
    hint: '使用【重型绝缘断线钳】剪开铁丝网，钻入排污暗渠潜入香蕉林！',
    position: new THREE.Vector3(-13.5, 1.35, -3.4),
    radius: 2.8,
    enabled: true,
    mesh: culvertGateMesh,
  });

  // --- ROUTE C Gate: Center Maintenance Side Gate (opens cleanly when Warehouse Fire pulls guards away!) ---
  const sideGateMesh = addSolidBox('col_route_sidegate', 0.0, 1.5, -4.0, 2.35, 3.0, 0.25, steelMat, { blocksVision: false, surface: 'metal' });

  // --- ROUTE B: East Loading Dock Cold-Chain Garbage Truck (X = +12.5, Z = +3.5) ---
  const truckGroup = new THREE.Group();
  truckGroup.position.set(12.5, 0, 3.5);
  const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.1, 2.0), materialLibrary.getSolid('truck_cab', 0xd6dce0, 0.45, 0.2));
  cab.position.set(0, 1.35, -2.5);
  const cargo = new THREE.Mesh(new THREE.BoxGeometry(2.5, 2.4, 4.6), materialLibrary.getSolid('truck_box', 0xbfc8cc, 0.55, 0.15));
  cargo.position.set(0, 1.6, 0.9);
  const rearLed = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 0.08), materialLibrary.getEmissive('truck_tail', 0xff3b30, 1.8));
  rearLed.position.set(0, 0.8, 3.24);
  truckGroup.add(cab, cargo, rearLed);
  root.add(truckGroup);
  collision.addBox('col_cold_truck', 12.5, 1.4, 3.5, 2.6, 2.8, 6.8, { surface: 'metal' });

  interactables.push({
    id: 'route_b_truck',
    kind: 'route_truck',
    title: '【路线B】阿坤联系的凌晨冷链垃圾转运车',
    hint: '需完成第三幕阿坤交易并保持空手[H]，钻入后车厢直接混过高墙哨卡！',
    position: new THREE.Vector3(12.5, 1.25, 7.2),
    radius: 2.8,
    enabled: true,
  });

  // --- ROUTE C: East Warehouse Flammable Waste Pile (X = +6.5, Z = +1.5) ---
  addSolidBox('waste_crates', 6.5, 0.65, 1.5, 2.2, 1.3, 1.8, woodMat, { surface: 'wood' });
  const fireGroup = new THREE.Group();
  fireGroup.position.set(6.5, 1.4, 1.5);
  fireGroup.visible = false;
  for (let i = 0; i < 6; i++) {
    const flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.45 + Math.random() * 0.35, 1.8 + Math.random() * 1.2, 7),
      materialLibrary.getEmissive(`flame_${i}`, i % 2 === 0 ? 0xff6b1a : 0xffc83d, 3.2),
    );
    flame.position.set((Math.random() - 0.5) * 1.4, 0.6, (Math.random() - 0.5) * 1.1);
    fireGroup.add(flame);
  }
  root.add(fireGroup);
  const fireLight = new THREE.PointLight(0xff6b1a, 0, 24, 1.3);
  fireLight.position.set(6.5, 2.6, 1.5);
  root.add(fireLight);

  interactables.push({
    id: 'route_c_fire',
    kind: 'route_fire',
    title: '【路线C】仓库易燃油桶与废纸堆',
    hint: '点燃触发全园火警混乱，引走全部高墙巡逻保安并解锁中门直冲香蕉林！',
    position: new THREE.Vector3(6.5, 1.1, 2.8),
    radius: 2.6,
    enabled: true,
  });

  // Two Corner Watchtowers with Sweeping Volumetric Searchlights
  const watchtower = propFactory.createWatchtower();
  watchtower.group.position.set(-18.5, 0, -4.0);
  root.add(watchtower.group);

  const watchtowerRight = propFactory.createWatchtower();
  watchtowerRight.group.position.set(18.5, 0, -4.0);
  root.add(watchtowerRight.group);

  // Yard crates for cover from searchlights
  addSolidBox('yard_cov1', -6.5, 0.65, 4.5, 2.4, 1.3, 1.4, woodMat);
  addSolidBox('yard_cov2', 1.2, 0.65, 5.2, 2.4, 1.3, 1.4, woodMat);
  addSolidBox('yard_cov3', -12.5, 0.65, 3.2, 2.0, 1.3, 1.4, woodMat);

  // =========================================================================
  // 3. STORMY BANANA/PALM PLANTATION + MUD COVER + MOVING ARMED PICKUP TRUCK!
  // =========================================================================
  // Mud embankments for ducking under the armed pickup's headlights!
  const berms = [
    [-11.0, -15.5, 5.5, 1.3, 1.8],
    [0.0, -16.5, 6.2, 1.35, 1.8],
    [11.5, -15.5, 5.5, 1.3, 1.8],
    [-10.5, -33.5, 5.5, 1.35, 1.8],
    [1.5, -34.5, 6.4, 1.35, 1.8],
    [12.0, -33.0, 5.5, 1.3, 1.8],
  ];
  berms.forEach(([bx, bz, sx, sy, sz], i) => {
    addSolidBox(`mud_berm_${i}`, bx, sy / 2, bz, sx, sy, sz, mudMat, { blocksVision: true, surface: 'gravel' });
  });

  // 22 Tropical Palm/Banana Trees swaying in the storm!
  const palmSpots: [number, number, number][] = [
    [-18, -10, 1.1], [-8, -10, 0.95], [7, -11, 1.15], [17, -10, 1.0],
    [-19, -19, 1.05], [-5, -19, 0.9], [6, -19, 1.05], [18, -19, 1.1],
    [-16, -29, 1.1], [-6, -30, 1.0], [8, -29, 1.15], [17, -30, 0.95],
    [-19, -39, 1.05], [-9, -40, 0.95], [5, -40, 1.05], [16, -39, 1.1],
    [-14, -44, 0.9], [12, -44, 1.0],
  ];
  for (const [px, pz, sc] of palmSpots) {
    const p = propFactory.createPalmTree(sc);
    p.position.set(px, 0, pz);
    root.add(p);
    palmTrees.push(p);
  }

  // Moving Armed Patrol Pickup Truck patrolling dirt road Z = -24.5!
  const pickupGroup = new THREE.Group();
  pickupGroup.position.set(-16, 0, -24.5);
  const pBody = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.15, 2.0), materialLibrary.getSolid('pickup_body', 0x262d26, 0.55, 0.35));
  pBody.position.y = 0.85;
  const pCab = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.95, 1.85), materialLibrary.getSolid('pickup_cab', 0x1d231e, 0.45, 0.4));
  pCab.position.set(0.4, 1.75, 0);
  const strobeMat = new THREE.MeshStandardMaterial({ color: 0xff2b2b, emissive: new THREE.Color(0xff2b2b), emissiveIntensity: 3.5 });
  const strobe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.55), strobeMat);
  strobe.position.set(0.4, 2.3, 0);
  const beamMat = materialLibrary.createVolumetricBeamMaterial(0xfff1cc, 0.32);
  const hlGeo = new THREE.CylinderGeometry(0.18, 3.6, 18.0, 14, 1, true);
  hlGeo.translate(0, -9.0, 0);
  hlGeo.rotateZ(Math.PI / 2); // Points along +X forward of truck
  const hlBeam = new THREE.Mesh(hlGeo, beamMat);
  hlBeam.position.set(2.2, 0.95, 0);
  pickupGroup.add(pBody, pCab, strobe, hlBeam);
  root.add(pickupGroup);

  const armedPickup: ArmedPickupRig = {
    group: pickupGroup,
    x: -16,
    dir: 1,
    z: -24.5,
    strobeMat,
    beamMat,
  };

  // =========================================================================
  // 4. BORDER RIVER WOODEN PIER, STAGED RENDEZVOUS ALLIES & RESCUE ASSAULT BOAT!
  // =========================================================================
  addSolidBox('river_pier', 0, 0.08, -50.2, 3.6, 0.24, 6.8, woodMat, { blocksVision: false, surface: 'wood' });

  // Waiting Rescue Boat in the river mist at (0, -0.05, -56.5)
  const rescueBoat = new THREE.Group();
  rescueBoat.position.set(0, -0.05, -56.5);
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.72, 6.2), materialLibrary.getSolid('boat_hull', 0x22303c, 0.5, 0.35));
  hull.position.y = 0.35;
  const bowLight = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), materialLibrary.getEmissive('boat_nav', 0x42d97c, 3.5));
  bowLight.position.set(0, 1.05, 2.8);
  const boatGlow = new THREE.PointLight(0x42d97c, 3.5, 16, 1.5);
  boatGlow.position.set(0, 1.4, 2.5);
  rescueBoat.add(hull, bowLight, boatGlow);
  root.add(rescueBoat);

  // Pier Beacon / Final Signal Interaction Point
  const beaconPost = new THREE.Mesh(
    new THREE.CylinderGeometry(0.08, 0.08, 1.35, 8),
    materialLibrary.getEmissive('pier_beacon_post', 0x42d97c, 1.2),
  );
  beaconPost.position.set(1.3, 0.8, -52.6);
  root.add(beaconPost);

  interactables.push({
    id: 'pier_sos_beacon',
    kind: 'pier_beacon',
    title: '界河老渡口 · 接应冲锋舟信号点',
    hint: '打出手电【三短三长】求救信号，呼唤边境冲锋舟靠岸撤离！',
    position: new THREE.Vector3(0, 1.1, -52.5),
    radius: 3.4,
    enabled: true,
  });

  // Allied NPC silhouettes waiting safely in the pier reeds (visibility set by Act5Controller based on causal flags!)
  const chenMingNpc = new NoirNpcRig('chenming');
  chenMingNpc.root.position.set(-2.4, 0, -46.8);
  chenMingNpc.root.rotation.y = 0.4;
  root.add(chenMingNpc.root);

  const suQingNpc = new NoirNpcRig('suqing');
  suQingNpc.root.position.set(2.4, 0, -46.8);
  suQingNpc.root.rotation.y = -0.4;
  root.add(suQingNpc.root);

  // Emergency red wall lights & checkpoint in Perimeter Staging
  const cp5 = propFactory.createCheckpointStation();
  cp5.position.set(-4.0, 0, 11.8);
  root.add(cp5);
  checkpointMeshes.push(cp5);
  interactables.push({
    id: 'cp_e_start',
    kind: 'checkpoint',
    title: '突围前最后记事本（存档点）',
    hint: '记录终章高墙起跑前状态',
    position: new THREE.Vector3(-4.0, 0.9, 11.8),
    radius: 2.2,
    enabled: true,
    targetId: '外围高墙起跑点',
  });

  // Heavy Storm Rain
  const rainCount = 2200;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = -26 + Math.random() * 52;
    rainPos[i * 3 + 1] = Math.random() * 20;
    rainPos[i * 3 + 2] = -58 + Math.random() * 74;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainPoints = new THREE.Points(
    rainGeo,
    new THREE.PointsMaterial({ color: 0xbcd8ee, size: 0.15, transparent: true, opacity: 0.58, depthWrite: false }),
  );
  root.add(rainPoints);

  root.add(new THREE.HemisphereLight(0x3a5678, 0x101518, 0.68));
  const moonLight = new THREE.DirectionalLight(0x88b4e6, 0.95);
  moonLight.position.set(-22, 30, -25);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1024, 1024);
  root.add(moonLight);

  // Dummy inactive water trap satisfying SharedBuiltWorld
  const dummySpark = new THREE.PointLight(0x40c8ff, 0, 1);
  const dummyPuddleMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
  const waterTrap: WaterTrapRig = {
    id: 'trap_none',
    puddleCenter: new THREE.Vector3(0, -100, 0),
    puddleRadius: 0.1,
    switchPos: new THREE.Vector3(0, -100, 0),
    armed: false,
    activeTimer: 0,
    sparkLight: dummySpark,
    puddleMat: dummyPuddleMat,
  };

  // Room Zones & NavGraph
  collision.addRoom({ id: 'e_perimeter', name: '外围高墙隔离带', floor: 1, indoors: false, min: new THREE.Vector3(-24, -1, -4), max: new THREE.Vector3(24, 15, 16), surface: 'water' });
  collision.addRoom({ id: 'e_jungle', name: '暴雨香蕉林泥路', floor: 1, indoors: false, min: new THREE.Vector3(-24, -1, -46), max: new THREE.Vector3(24, 15, -4), surface: 'gravel' });
  collision.addRoom({ id: 'e_pier', name: '界河废弃木栈渡口', floor: 1, indoors: false, min: new THREE.Vector3(-24, -1, -60), max: new THREE.Vector3(24, 15, -46), surface: 'wood' });

  nav.addNode('y_w', -12, 0, 1.5, 1); nav.addNode('y_c', 0, 0, 1.5, 1); nav.addNode('y_e', 10, 0, 1.5, 1);
  nav.addNode('j_w', -10, 0, -14, 1); nav.addNode('j_e', 10, 0, -14, 1); nav.addNode('j_n', 0, 0, -38, 1);
  nav.connect('y_w', 'y_c'); nav.connect('y_c', 'y_e');
  nav.connect('j_w', 'j_e'); nav.connect('j_w', 'j_n'); nav.connect('j_e', 'j_n');

  return {
    act: 5,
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
    watchtower,
    watchtowerRight,
    armedPickup,
    fireLight,
    fireGroup,
    rescueBoat,
    culvertGateMesh,
    sideGateMesh,
    chenMingNpc,
    suQingNpc,
    patrolRoutes: {
      guardWest: [new THREE.Vector3(-12.5, 0, 0.2), new THREE.Vector3(-3.5, 0, 0.2)],
      guardEast: [new THREE.Vector3(9.5, 0, 0.2), new THREE.Vector3(2.5, 0, 0.2)],
      guardJungle: [new THREE.Vector3(-8.0, 0, -38.5), new THREE.Vector3(8.0, 0, -38.5)],
    },
  };
}
