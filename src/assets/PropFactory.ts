import * as THREE from 'three';
import { materialLibrary } from './MaterialLibrary';

export interface FluorescentHandle {
  group: THREE.Group;
  tubeMat: THREE.MeshStandardMaterial;
  pointLight?: THREE.PointLight;
  baseIntensity: number;
  flickerSeed: number;
  powered: boolean;
  setPowered(on: boolean): void;
  update(time: number): void;
}

export interface DoorRig {
  id: string;
  pivot: THREE.Group;
  colliderId: string;
  open: boolean;
  locked: boolean;
  openAngle: number;
  currentAngle: number;
  ledMat?: THREE.MeshStandardMaterial;
  lockMethod: 'none' | 'lockpick' | 'key_laundry' | 'keypad_or_circuit' | 'yellow_card' | 'blue_card' | 'key_cell' | 'red_card';
  title: string;
  worldCenter: THREE.Vector3;
  setLedColor(hex: number): void;
  update(dt: number): void;
}

export interface CameraRig {
  id: string;
  label: string;
  root: THREE.Group;
  head: THREE.Group;
  lensCam: THREE.PerspectiveCamera;
  ledMat: THREE.MeshStandardMaterial;
  coneMat: THREE.ShaderMaterial;
  baseYaw: number;
  sweepAmp: number;
  sweepSpeed: number;
  pitchDown: number;
  phase: number;
  hijackTimer: number;
  powered: boolean;
  alerting: boolean;
}

export interface BreakerRig {
  id: string;
  label: string;
  root: THREE.Group;
  lever: THREE.Group;
  ledMat: THREE.MeshStandardMaterial;
  powered: boolean;
  zoneLightIds: string[];
  worldPos: THREE.Vector3;
  setPowered(on: boolean): void;
}

export class PropFactory {
  createBunkBed(opts?: { ransacked?: boolean; hasMosquitoFrame?: boolean }): THREE.Group {
    const g = new THREE.Group();
    const frameMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x5c6975, roughness: 0.52, metalness: 0.72 });
    const mattressMat = materialLibrary.getPbr('fabric_mattress', { repeatX: 2, repeatY: 1 });
    const blanketMat = materialLibrary.getPbr('fabric_blanket', { tint: opts?.ransacked ? 0x9c8b7e : 0x7b92a6 });
    const pillowMat = materialLibrary.getSolid('pillow', 0xc7c3b7, 0.9, 0.0);

    const w = 0.96;
    const l = 2.02;
    const h = 1.95;

    // 4 corner angle posts
    const postGeo = new THREE.BoxGeometry(0.045, h, 0.045);
    const corners = [
      [-w / 2, h / 2, -l / 2],
      [w / 2, h / 2, -l / 2],
      [-w / 2, h / 2, l / 2],
      [w / 2, h / 2, l / 2],
    ];
    for (const [x, y, z] of corners) {
      const p = new THREE.Mesh(postGeo, frameMat);
      p.position.set(x, y, z);
      g.add(p);
    }

    // Two bunk decks (lower y=0.45, upper y=1.42)
    for (const y of [0.45, 1.42]) {
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, l), frameMat);
      frame.position.y = y;
      g.add(frame);

      const mattress = new THREE.Mesh(new THREE.BoxGeometry(w - 0.07, 0.12, l - 0.08), mattressMat);
      mattress.position.y = y + 0.09;
      g.add(mattress);

      const pillow = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.09, 0.28), pillowMat);
      pillow.position.set(0, y + 0.18, -l / 2 + 0.25);
      pillow.rotation.y = opts?.ransacked && y < 1 ? 0.38 : 0.05;
      g.add(pillow);

      const blanket = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.12, 0.07, opts?.ransacked && y < 1 ? 0.72 : 1.05),
        blanketMat,
      );
      blanket.position.set(opts?.ransacked && y < 1 ? 0.14 : 0, y + 0.17, 0.28);
      blanket.rotation.y = opts?.ransacked && y < 1 ? -0.28 : 0.02;
      g.add(blanket);
    }

    // Safety rail on upper bunk
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.03, 1.1), frameMat);
    rail.position.set(w / 2, 1.72, -0.15);
    g.add(rail);

    // Side ladder
    for (const lz of [0.42, 0.78]) {
      const side = new THREE.Mesh(new THREE.BoxGeometry(0.025, 1.65, 0.025), frameMat);
      side.position.set(w / 2 + 0.03, 0.85, lz);
      g.add(side);
    }
    for (let i = 0; i < 5; i++) {
      const rung = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.36, 6), frameMat);
      rung.rotation.x = Math.PI / 2;
      rung.position.set(w / 2 + 0.03, 0.28 + i * 0.3, 0.6);
      g.add(rung);
    }

    if (opts?.hasMosquitoFrame) {
      const topRailX = new THREE.BoxGeometry(w, 0.016, 0.016);
      const topRailZ = new THREE.BoxGeometry(0.016, 0.016, l);
      const r1 = new THREE.Mesh(topRailX, frameMat);
      r1.position.set(0, h, -l / 2);
      const r2 = new THREE.Mesh(topRailX, frameMat);
      r2.position.set(0, h, l / 2);
      const r3 = new THREE.Mesh(topRailZ, frameMat);
      r3.position.set(-w / 2, h, 0);
      const r4 = new THREE.Mesh(topRailZ, frameMat);
      r4.position.set(w / 2, h, 0);
      g.add(r1, r2, r3, r4);
    }

    return g;
  }

  createDormDesk(): THREE.Group {
    const g = new THREE.Group();
    const woodMat = materialLibrary.getPbr('wood_cheap_desk', { repeatX: 1, repeatY: 1 });
    const metalMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x454e56 });

    const top = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.05, 0.65), woodMat);
    top.position.y = 0.75;
    g.add(top);

    // Side legs & drawer cabinet
    const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.74, 0.6), metalMat);
    leftLeg.position.set(-0.58, 0.37, 0);
    g.add(leftLeg);

    const drawerBox = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.56), woodMat);
    drawerBox.position.set(0.38, 0.44, 0);
    g.add(drawerBox);

    for (const dy of [0.3, 0.55]) {
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.025), metalMat);
      handle.position.set(0.38, dy, 0.29);
      g.add(handle);
    }

    // Simple metal stool tucked under desk
    const stoolTop = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 12), woodMat);
    stoolTop.position.set(-0.18, 0.46, 0.22);
    g.add(stoolTop);
    for (const [lx, lz] of [
      [-0.1, -0.1],
      [0.1, -0.1],
      [-0.1, 0.1],
      [0.1, 0.1],
    ]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.45, 6), metalMat);
      leg.position.set(-0.18 + lx, 0.225, 0.22 + lz);
      g.add(leg);
    }

    return g;
  }

  createMetalLocker(hideable = true): THREE.Group {
    const g = new THREE.Group();
    const mat = materialLibrary.getPbr('metal_painted_dark', { tint: hideable ? 0x627380 : 0x525d66 });
    const ventMat = materialLibrary.getPbr('metal_vent_grate');

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.98, 0.62), mat);
    body.position.y = 0.99;
    g.add(body);

    // Door seam + vent louvers + handle
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.015, 1.88, 0.02), materialLibrary.getSolid('seam', 0x101318));
    seam.position.set(0, 0.99, 0.312);
    g.add(seam);

    for (const sx of [-0.22, 0.22]) {
      const louver = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.2), ventMat);
      louver.position.set(sx, 1.66, 0.314);
      g.add(louver);

      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.12, 0.03), materialLibrary.getSolid('chrome', 0x9aa4ad, 0.3, 0.8));
      handle.position.set(sx > 0 ? 0.06 : -0.06, 1.05, 0.325);
      g.add(handle);
    }

    if (hideable) {
      // Subtle yellow reflective sticker indicating an unlocked maintenance locker
      const tag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.14, 0.05),
        materialLibrary.getEmissive('locker_tag', 0xd8b454, 0.35),
      );
      tag.position.set(-0.22, 1.38, 0.315);
      g.add(tag);
    }

    return g;
  }

  createFluorescentLight(opts?: {
    withPointLight?: boolean;
    lightColor?: number;
    intensity?: number;
    distance?: number;
    flicker?: boolean;
  }): FluorescentHandle {
    const group = new THREE.Group();
    const housingMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x7b838a });
    const baseColor = opts?.lightColor ?? 0xd8f1ff;
    const tubeMat = new THREE.MeshStandardMaterial({
      color: baseColor,
      emissive: new THREE.Color(baseColor),
      emissiveIntensity: 2.6,
      roughness: 0.2,
    });

    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.07, 0.22), housingMat);
    group.add(housing);

    for (const tz of [-0.045, 0.045]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 1.24, 8), tubeMat);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(0, -0.045, tz);
      group.add(tube);
    }

    let pointLight: THREE.PointLight | undefined;
    const baseIntensity = opts?.intensity ?? 2.8;
    if (opts?.withPointLight !== false) {
      // Strictly shadowless point light to respect 1-2 dynamic shadow-caster GPU budget
      pointLight = new THREE.PointLight(baseColor, baseIntensity, opts?.distance ?? 9.5, 1.75);
      pointLight.castShadow = false;
      pointLight.position.set(0, -0.22, 0);
      group.add(pointLight);
    }

    const flickerSeed = opts?.flicker ? Math.random() * 100 + 1 : 0;

    const handle: FluorescentHandle = {
      group,
      tubeMat,
      pointLight,
      baseIntensity,
      flickerSeed,
      powered: true,
      setPowered(on: boolean) {
        this.powered = on;
        tubeMat.emissiveIntensity = on ? 2.6 : 0.04;
        if (pointLight) pointLight.intensity = on ? baseIntensity : 0;
      },
      update(time: number) {
        if (!this.powered || flickerSeed === 0) return;
        const w =
          Math.sin(time * 23 + flickerSeed) *
          Math.sin(time * 7.3 + flickerSeed * 0.7) *
          Math.sin(time * 41 + flickerSeed * 1.9);
        const dip = w > 0.62 ? 0.18 : 1.0;
        tubeMat.emissiveIntensity = 2.6 * dip;
        if (pointLight) pointLight.intensity = baseIntensity * dip;
      },
    };
    return handle;
  }

  createBreakerPanel(id: string, label: string, zoneLightIds: string[], pos: THREE.Vector3, rotY = 0): BreakerRig {
    const root = new THREE.Group();
    root.position.copy(pos);
    root.rotation.y = rotY;

    const boxMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x6c757e });
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.62, 0.16), boxMat);
    root.add(cabinet);

    // Warning decal
    const warnMat = materialLibrary.createSignMaterial('breaker_warn', {
      width: 256,
      height: 128,
      bg: '#c79e22',
      border: '#191919',
      header: '⚡ 强电危险',
      headerColor: '#121212',
      lines: ['走廊照明空开'],
      textColor: '#121212',
    });
    const decal = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.15), warnMat);
    decal.position.set(0, 0.14, 0.083);
    root.add(decal);

    // Conduit pipes up to ceiling
    for (const cx of [-0.12, 0.12]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.5, 8), boxMat);
      pipe.position.set(cx, 1.02, -0.02);
      root.add(pipe);
    }

    // Movable breaker lever
    const lever = new THREE.Group();
    lever.position.set(0.11, -0.1, 0.08);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.14, 0.032), materialLibrary.getSolid('lever', 0xa82e2e, 0.4, 0.3));
    arm.position.set(0, 0.05, 0.04);
    lever.add(arm);
    root.add(lever);

    // Power status LED
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0x35ff7a,
      emissive: new THREE.Color(0x35ff7a),
      emissiveIntensity: 2.6,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), ledMat);
    led.position.set(-0.12, -0.1, 0.086);
    root.add(led);

    const rig: BreakerRig = {
      id,
      label,
      root,
      lever,
      ledMat,
      powered: true,
      zoneLightIds,
      worldPos: pos.clone(),
      setPowered(on: boolean) {
        this.powered = on;
        lever.rotation.x = on ? -0.35 : 0.72;
        const hex = on ? 0x35ff7a : 0xff3b30;
        ledMat.color.setHex(hex);
        ledMat.emissive.setHex(hex);
      },
    };
    rig.setPowered(true);
    return rig;
  }

  createSecurityCamera(
    id: string,
    label: string,
    pos: THREE.Vector3,
    baseYaw: number,
    sweepAmp = 0.65,
    sweepSpeed = 0.45,
    pitchDown = -0.36,
  ): CameraRig {
    const root = new THREE.Group();
    root.position.copy(pos);

    const darkMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x3f464e });
    const mount = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.24), darkMat);
    mount.position.set(0, 0.06, -0.06);
    root.add(mount);

    const head = new THREE.Group();
    head.rotation.order = 'YXZ';
    head.rotation.y = baseYaw;
    head.rotation.x = pitchDown;
    root.add(head);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.28), materialLibrary.getSolid('cam_white', 0xb6bec4, 0.55, 0.2));
    body.position.set(0, 0, 0.08);
    head.add(body);

    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.32), darkMat);
    hood.position.set(0, 0.06, 0.1);
    head.add(hood);

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.05, 12), materialLibrary.getSolid('lens', 0x0b0e12, 0.12, 0.8));
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, -0.005, 0.23);
    head.add(lens);

    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xff2b2b,
      emissive: new THREE.Color(0xff2b2b),
      emissiveIntensity: 3.0,
    });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.015, 8, 8), ledMat);
    led.position.set(0.048, 0.032, 0.235);
    head.add(led);

    // Subtle vision indicator cone
    const coneMat = materialLibrary.createVolumetricBeamMaterial(0xff3838, 0.14);
    const coneGeo = new THREE.CylinderGeometry(0.05, 2.2, 8.0, 14, 1, true);
    coneGeo.translate(0, -4.0, 0);
    coneGeo.rotateX(-Math.PI / 2);
    const cone = new THREE.Mesh(coneGeo, coneMat);
    cone.position.set(0, 0, 0.25);
    head.add(cone);

    // Real perspective camera mounted in the CCTV head for 256x144 @ 6FPS Phone monitor!
    const lensCam = new THREE.PerspectiveCamera(68, 256 / 144, 0.2, 26);
    lensCam.position.set(0, 0, 0.28);
    lensCam.rotation.y = Math.PI; // Three.js cameras look down -Z
    head.add(lensCam);

    return {
      id,
      label,
      root,
      head,
      lensCam,
      ledMat,
      coneMat,
      baseYaw,
      sweepAmp,
      sweepSpeed,
      pitchDown,
      phase: 0,
      hijackTimer: 0,
      powered: true,
      alerting: false,
    };
  }

  createSecurityDoor(opts: {
    id: string;
    title: string;
    colliderId: string;
    hingePos: THREE.Vector3;
    width: number;
    height: number;
    axis: 'x' | 'z';
    openDir?: 1 | -1;
    locked: boolean;
    lockMethod: DoorRig['lockMethod'];
    grille?: boolean;
    hasKeypad?: boolean;
  }): DoorRig {
    const pivot = new THREE.Group();
    pivot.position.copy(opts.hingePos);

    const doorMat = materialLibrary.getPbr('metal_rusted_door', { repeatX: 1, repeatY: 1 });
    const barMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x384148, metalness: 0.78 });
    const handleMat = materialLibrary.getSolid('handle', 0xa6afb5, 0.35, 0.85);

    const leaf = new THREE.Group();
    if (opts.grille) {
      // Heavy iron security grille gate
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(opts.width, 0.08, 0.07), barMat);
      topBar.position.set(opts.width / 2, opts.height - 0.04, 0);
      const midBar = new THREE.Mesh(new THREE.BoxGeometry(opts.width, 0.08, 0.07), barMat);
      midBar.position.set(opts.width / 2, opts.height * 0.48, 0);
      const botBar = new THREE.Mesh(new THREE.BoxGeometry(opts.width, 0.08, 0.07), barMat);
      botBar.position.set(opts.width / 2, 0.04, 0);
      leaf.add(topBar, midBar, botBar);

      const bars = Math.max(5, Math.floor(opts.width / 0.16));
      for (let i = 0; i <= bars; i++) {
        const bx = (i / bars) * opts.width;
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, opts.height, 6), barMat);
        bar.position.set(bx, opts.height / 2, 0);
        leaf.add(bar);
      }
    } else {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(opts.width, opts.height, 0.08), doorMat);
      panel.position.set(opts.width / 2, opts.height / 2, 0);
      leaf.add(panel);

      // Small barred peep window
      const frame = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.095), barMat);
      frame.position.set(opts.width * 0.5, opts.height * 0.72, 0);
      leaf.add(frame);
    }

    // Handle on both sides
    const h1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.025, 0.15), handleMat);
    h1.position.set(opts.width - 0.14, 1.02, 0);
    leaf.add(h1);

    let ledMat: THREE.MeshStandardMaterial | undefined;
    if (opts.hasKeypad) {
      ledMat = new THREE.MeshStandardMaterial({
        color: opts.locked ? 0xff3b30 : 0x35ff7a,
        emissive: new THREE.Color(opts.locked ? 0xff3b30 : 0x35ff7a),
        emissiveIntensity: 2.5,
      });
      const pad = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.18, 0.04), barMat);
      pad.position.set(opts.width - 0.15, 1.32, 0.055);
      leaf.add(pad);
      const led = new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 8), ledMat);
      led.position.set(opts.width - 0.15, 1.38, 0.08);
      leaf.add(led);
    }

    if (opts.axis === 'z') {
      leaf.rotation.y = -Math.PI / 2;
    }
    pivot.add(leaf);

    const worldCenter = opts.hingePos.clone();
    if (opts.axis === 'x') worldCenter.x += opts.width / 2;
    else worldCenter.z += opts.width / 2;
    worldCenter.y += opts.height / 2;

    const rig: DoorRig = {
      id: opts.id,
      pivot,
      colliderId: opts.colliderId,
      open: false,
      locked: opts.locked,
      openAngle: (opts.openDir ?? 1) * (Math.PI * 0.48),
      currentAngle: 0,
      ledMat,
      lockMethod: opts.lockMethod,
      title: opts.title,
      worldCenter,
      setLedColor(hex: number) {
        if (!ledMat) return;
        ledMat.color.setHex(hex);
        ledMat.emissive.setHex(hex);
      },
      update(dt: number) {
        const target = this.open ? this.openAngle : 0;
        this.currentAngle = THREE.MathUtils.lerp(this.currentAngle, target, Math.min(1, dt * 7.5));
        pivot.rotation.y = this.currentAngle;
      },
    };
    return rig;
  }

  createWashingMachine(): THREE.Group {
    const g = new THREE.Group();
    const bodyMat = materialLibrary.getSolid('washer_body', 0xa8b0b5, 0.45, 0.35);
    const darkMat = materialLibrary.getPbr('metal_painted_dark');
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x1a262e, roughness: 0.12, metalness: 0.55 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.94, 0.72), bodyMat);
    body.position.y = 0.47;
    g.add(body);

    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.032, 8, 18), darkMat);
    ring.position.set(0, 0.48, 0.365);
    g.add(ring);

    const drum = new THREE.Mesh(new THREE.CircleGeometry(0.2, 16), glassMat);
    drum.position.set(0, 0.48, 0.363);
    g.add(drum);

    const panel = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.14, 0.03), darkMat);
    panel.position.set(0, 0.85, 0.355);
    g.add(panel);

    const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, 0.02), materialLibrary.getEmissive('washer_led', 0x45e8ff, 1.4));
    led.position.set(0.22, 0.85, 0.37);
    g.add(led);

    return g;
  }

  createUniformRack(): THREE.Group {
    const g = new THREE.Group();
    const pipeMat = materialLibrary.getSolid('rack_chrome', 0x9aa3ab, 0.3, 0.8);
    const uniformMat = materialLibrary.getPbr('uniform_worker');
    const stripeMat = materialLibrary.getEmissive('worker_strip', 0xdfd87e, 0.35);

    const baseL = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.65, 8), pipeMat);
    baseL.position.set(-0.65, 0.82, 0);
    const baseR = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.65, 8), pipeMat);
    baseR.position.set(0.65, 0.82, 0);
    const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.36, 8), pipeMat);
    topBar.rotation.z = Math.PI / 2;
    topBar.position.set(0, 1.62, 0);
    g.add(baseL, baseR, topBar);

    for (const ux of [-0.36, 0.0, 0.36]) {
      const jacket = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.72, 0.12), uniformMat);
      jacket.position.set(ux, 1.2, 0);
      g.add(jacket);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.035, 0.13), stripeMat);
      strip.position.set(ux, 1.12, 0);
      g.add(strip);
    }

    return g;
  }

  createDutyDesk(): THREE.Group {
    const g = new THREE.Group();
    const woodMat = materialLibrary.getPbr('wood_cheap_desk', { tint: 0x867a6d });
    const darkMat = materialLibrary.getPbr('metal_painted_dark');
    const screenMat = materialLibrary.getEmissive('crt_screen', 0x4ca696, 1.1);

    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.92, 0.82), woodMat);
    counter.position.y = 0.46;
    g.add(counter);

    // 3 security CCTV desk monitors
    for (const [mx, ry] of [
      [-0.75, 0.16],
      [-0.22, 0],
      [0.31, -0.14],
    ]) {
      const mon = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.32, 0.18), darkMat);
      mon.position.set(mx, 1.1, -0.15);
      mon.rotation.y = ry;
      g.add(mon);

      const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.24), screenMat);
      scr.position.set(mx, 1.1, -0.055);
      scr.rotation.y = ry;
      g.add(scr);
    }

    // Open logbook on right side
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.03, 0.24), materialLibrary.getSolid('logbook', 0xd6cfb9, 0.85, 0));
    book.position.set(0.86, 0.94, 0.14);
    book.rotation.y = -0.22;
    g.add(book);

    return g;
  }

  createCheckpointStation(): THREE.Group {
    const g = new THREE.Group();
    const woodMat = materialLibrary.getPbr('wood_cheap_desk');
    const lampMat = materialLibrary.getSolid('lamp_metal', 0x3b444c, 0.45, 0.7);
    const bulbMat = materialLibrary.getEmissive('cp_bulb', 0xffc470, 2.8);
    const bookMat = materialLibrary.getSolid('cp_notebook', 0xc7a35e, 0.82, 0.02);

    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.78, 0.52), woodMat);
    crate.position.y = 0.39;
    g.add(crate);

    const notebook = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.028, 0.3), bookMat);
    notebook.position.set(-0.08, 0.8, 0.04);
    notebook.rotation.y = 0.18;
    g.add(notebook);

    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.36, 6), lampMat);
    stand.position.set(0.2, 0.96, -0.1);
    g.add(stand);

    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.12, 10, 1, true), lampMat);
    shade.position.set(0.14, 1.12, -0.06);
    shade.rotation.z = 0.42;
    g.add(shade);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), bulbMat);
    bulb.position.set(0.13, 1.07, -0.06);
    g.add(bulb);

    // Warm intimate shadowless pool light signaling Checkpoint Station
    const light = new THREE.PointLight(0xffb85c, 1.7, 3.8, 2);
    light.position.set(0.1, 1.04, 0);
    g.add(light);

    return g;
  }

  createWatchtower(): { group: THREE.Group; searchlightHead: THREE.Group; beamMat: THREE.ShaderMaterial } {
    const group = new THREE.Group();
    const steelMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x3a434c, metalness: 0.75 });
    const concreteMat = materialLibrary.getPbr('concrete_damp', { repeatX: 2, repeatY: 2 });

    // 4 steel lattice legs (height 10.5m)
    const legGeo = new THREE.BoxGeometry(0.22, 10.5, 0.22);
    for (const [x, z] of [
      [-1.3, -1.3],
      [1.3, -1.3],
      [-1.3, 1.3],
      [1.3, 1.3],
    ]) {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(x, 5.25, z);
      group.add(leg);
    }

    // Horizontal braces
    for (const y of [2.5, 5.0, 7.5]) {
      const bx1 = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.14, 0.14), steelMat);
      bx1.position.set(0, y, -1.3);
      const bx2 = bx1.clone();
      bx2.position.z = 1.3;
      const bz1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 2.8), steelMat);
      bz1.position.set(-1.3, y, 0);
      const bz2 = bz1.clone();
      bz2.position.x = 1.3;
      group.add(bx1, bx2, bz1, bz2);
    }

    // Guard cabin at top
    const floor = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.25, 3.4), concreteMat);
    floor.position.y = 10.5;
    group.add(floor);

    const wallH = 1.2;
    const cabinLow = new THREE.Mesh(new THREE.BoxGeometry(3.0, wallH, 3.0), concreteMat);
    cabinLow.position.y = 11.15;
    group.add(cabinLow);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.22, 3.8), steelMat);
    roof.position.y = 13.1;
    group.add(roof);

    // Warm cabin interior glow
    const cabinGlow = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.1, 2.6),
      materialLibrary.getEmissive('tower_glow', 0xffc670, 0.65),
    );
    cabinGlow.position.y = 12.25;
    group.add(cabinGlow);

    // Rotating Volumetric Searchlight
    const searchlightHead = new THREE.Group();
    searchlightHead.position.set(0, 12.2, 1.6);
    group.add(searchlightHead);

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.42, 12), steelMat);
    housing.rotation.x = Math.PI / 2;
    searchlightHead.add(housing);

    const lampLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.26, 12),
      materialLibrary.getEmissive('searchlight_lens', 0xfff4d6, 4.5),
    );
    lampLens.position.z = 0.22;
    searchlightHead.add(lampLens);

    const beamMat = materialLibrary.createVolumetricBeamMaterial(0xddeeff, 0.28);
    const beamGeo = new THREE.CylinderGeometry(0.26, 5.2, 42, 20, 1, true);
    beamGeo.translate(0, -21, 0);
    beamGeo.rotateX(-Math.PI / 2);
    const beamMesh = new THREE.Mesh(beamGeo, beamMat);
    beamMesh.position.z = 0.24;
    searchlightHead.add(beamMesh);

    return { group, searchlightHead, beamMat };
  }

  createPalmTree(scale = 1): THREE.Group {
    const g = new THREE.Group();
    const trunkMat = materialLibrary.getSolid('palm_trunk', 0x26211c, 0.92, 0);
    const leafMat = materialLibrary.getSolid('palm_leaf', 0x16271b, 0.78, 0.02);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * scale, 0.26 * scale, 7.2 * scale, 7), trunkMat);
    trunk.position.y = 3.6 * scale;
    trunk.rotation.z = 0.07;
    g.add(trunk);

    const crown = new THREE.Group();
    crown.position.set(-0.24 * scale, 7.1 * scale, 0);
    g.add(crown);

    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2;
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.45 * scale, 0.06 * scale, 3.2 * scale), leafMat);
      frond.position.set(Math.sin(ang) * 1.45 * scale, -0.35 * scale, Math.cos(ang) * 1.45 * scale);
      frond.rotation.y = ang;
      frond.rotation.x = 0.42;
      crown.add(frond);
    }

    return g;
  }

  createPickupMesh(kind: string): THREE.Group {
    const g = new THREE.Group();
    const steel = materialLibrary.getSolid('pk_steel', 0x9fa9b3, 0.3, 0.85);
    const paper = materialLibrary.getSolid('pk_paper', 0xdcd3be, 0.85, 0);
    const glow = materialLibrary.getEmissive('pk_hint', 0xffd166, 0.9);

    if (kind === 'document') {
      const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.015, 0.32), paper);
      g.add(sheet);
      const tape = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.04), glow);
      tape.position.set(0, 0.004, -0.08);
      g.add(tape);
    } else if (kind === 'wrench') {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.022, 0.36), steel);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.028, 0.09), steel);
      head.position.z = -0.17;
      g.add(bar, head);
    } else if (kind === 'flashlight') {
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.025, 0.24, 10), materialLibrary.getSolid('fl', 0x222830, 0.4, 0.7));
      cyl.rotation.z = Math.PI / 2;
      g.add(cyl);
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 10), glow);
      lens.rotation.z = Math.PI / 2;
      lens.position.x = 0.12;
      g.add(lens);
    } else if (kind === 'glass_bottle') {
      const mat = new THREE.MeshStandardMaterial({ color: 0x5ea873, roughness: 0.15, transparent: true, opacity: 0.78 });
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.042, 0.18, 10), mat);
      b.position.y = 0.09;
      const n = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.024, 0.08, 8), mat);
      n.position.y = 0.21;
      g.add(b, n);
    } else if (kind === 'bandage' || kind === 'cloth_scrap') {
      const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.1, 10), paper);
      roll.rotation.z = Math.PI / 2;
      roll.position.y = 0.045;
      g.add(roll);
    } else if (kind === 'alcohol_bottle') {
      const mat = new THREE.MeshStandardMaterial({ color: 0x86c8e8, roughness: 0.2, transparent: true, opacity: 0.82 });
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 0.06), mat);
      b.position.y = 0.08;
      g.add(b);
    } else if (kind === 'key') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 6, 12), materialLibrary.getEmissive('brass', 0xdca84a, 0.45));
      ring.rotation.x = Math.PI / 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.012, 0.022), materialLibrary.getEmissive('brass', 0xdca84a, 0.45));
      blade.position.x = 0.065;
      g.add(ring, blade);
    } else if (kind === 'fire_extinguisher') {
      const tank = new THREE.Mesh(
        new THREE.CylinderGeometry(0.075, 0.075, 0.42, 10),
        materialLibrary.getSolid('pk_ext', 0xc22727, 0.35, 0.45),
      );
      tank.position.y = 0.21;
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.1), materialLibrary.getSolid('pk_dark', 0x1c2026));
      top.position.y = 0.45;
      g.add(tank, top);
    } else if (kind === 'stun_baton') {
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.42, 8), materialLibrary.getSolid('pk_stun', 0x1a1e24, 0.35, 0.65));
      shaft.rotation.z = Math.PI / 2;
      const tip = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.04), materialLibrary.getEmissive('pk_arc', 0x45e8ff, 2.5));
      tip.position.x = 0.21;
      g.add(shaft, tip);
    } else if (kind === 'yellow_card') {
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.008, 0.07), materialLibrary.getEmissive('pk_ycard', 0xf2c138, 0.75));
      g.add(card);
    } else if (kind === 'chili_powder') {
      const pack = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.045, 0.17), materialLibrary.getSolid('pk_chili', 0xb8351c, 0.75, 0.05));
      pack.position.y = 0.025;
      g.add(pack);
    } else if (kind === 'spray_bottle') {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.048, 0.18, 10), materialLibrary.getSolid('pk_spray', 0xdce8f0, 0.25, 0.05));
      b.position.y = 0.09;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.09), materialLibrary.getSolid('pk_spray_h', 0x2f88c2));
      head.position.set(0, 0.21, 0.02);
      g.add(b, head);
    } else if (kind === 'sedative') {
      const vial = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.1, 8), materialLibrary.getEmissive('pk_sed', 0x9b6cff, 0.6));
      vial.position.y = 0.05;
      g.add(vial);
    } else if (kind === 'sim_battery') {
      const bat = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.015, 0.14), materialLibrary.getSolid('pk_bat', 0x2b333d, 0.4, 0.6));
      const sim = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.008, 0.05), glow);
      sim.position.set(0.07, 0.01, 0);
      g.add(bat, sim);
    } else {
      // wire_pick / tool pouch
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.15), materialLibrary.getSolid('pouch', 0x454e54, 0.85, 0.1));
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.24, 6), steel);
      wire.rotation.z = Math.PI / 2;
      wire.position.set(0.03, 0.03, 0);
      g.add(pouch, wire);
    }

    return g;
  }

  /**
   * High-performance InstancedMesh Cat-Pool ("猫池") Phone Wall Batcher:
   * Renders 8 towering steel racks holding 256 glowing blue scam phones in just 3 draw calls!
   */
  createCatPoolBatch(rackPlacements: { x: number; y: number; z: number; rotY: number }[]): THREE.Group {
    const group = new THREE.Group();
    const rackMat = materialLibrary.getPbr('metal_painted_dark', { tint: 0x3b444e, metalness: 0.78 });
    const phoneBodyMat = materialLibrary.getSolid('catpool_phone_body', 0x11151b, 0.4, 0.6);
    const screenMat = materialLibrary.getEmissive('catpool_phone_screen', 0x4fc3ff, 2.0);

    const rackGeo = new THREE.BoxGeometry(1.5, 2.05, 0.36);
    const rackInst = new THREE.InstancedMesh(rackGeo, rackMat, rackPlacements.length);

    const phonesPerRack = 32; // 8 columns × 4 rows of glowing smartphones per rack!
    const totalPhones = rackPlacements.length * phonesPerRack;
    const bodyInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.11, 0.2, 0.025), phoneBodyMat, totalPhones);
    const scrInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.095, 0.165), screenMat, totalPhones);

    const dummy = new THREE.Object3D();
    const baseMat4 = new THREE.Matrix4();
    const localMat4 = new THREE.Matrix4();
    let pIdx = 0;

    rackPlacements.forEach((rp, rIdx) => {
      dummy.position.set(rp.x, rp.y + 1.025, rp.z);
      dummy.rotation.set(0, rp.rotY, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rackInst.setMatrixAt(rIdx, dummy.matrix);

      baseMat4.copy(dummy.matrix);

      for (let row = 0; row < 4; row++) {
        for (let col = 0; col < 8; col++) {
          const lx = -0.58 + col * 0.166;
          const ly = -0.62 + row * 0.42;
          const lz = 0.195;

          localMat4.makeTranslation(lx, ly, lz);
          localMat4.premultiply(baseMat4);
          bodyInst.setMatrixAt(pIdx, localMat4);

          localMat4.makeTranslation(lx, ly, lz + 0.016);
          localMat4.premultiply(baseMat4);
          scrInst.setMatrixAt(pIdx, localMat4);
          pIdx++;
        }
      }
    });

    rackInst.instanceMatrix.needsUpdate = true;
    bodyInst.instanceMatrix.needsUpdate = true;
    scrInst.instanceMatrix.needsUpdate = true;
    group.add(rackInst, bodyInst, scrInst);
    return group;
  }

  /**
   * High-performance InstancedMesh Scam Cubicle Batcher for 2F Operations Hall:
   * Builds rows of desks, modesty partitions, dual glowing blue monitors & chairs in minimal draw calls!
   */
  createCubicleBatch(placements: { x: number; y: number; z: number; rotY: number }[]): THREE.Group {
    const group = new THREE.Group();
    const woodMat = materialLibrary.getPbr('wood_cheap_desk', { tint: 0x7c848c });
    const partMat = materialLibrary.getSolid('cubicle_part', 0x26313c, 0.85, 0.05);
    const monMat = materialLibrary.getSolid('mon_frame', 0x14181e, 0.45, 0.5);
    const scrMat = materialLibrary.getEmissive('mon_scr_blue', 0x5ad0ff, 1.35);

    const n = placements.length;
    const deskInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.74, 0.72), woodMat, n);
    const partInst = new THREE.InstancedMesh(new THREE.BoxGeometry(1.52, 1.18, 0.07), partMat, n);
    const monInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.28, 0.04), monMat, n * 2);
    const scrInst = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.24), scrMat, n * 2);

    const base = new THREE.Object3D();
    const tmp = new THREE.Matrix4();
    let mIdx = 0;

    placements.forEach((p, idx) => {
      base.position.set(p.x, p.y, p.z);
      base.rotation.set(0, p.rotY, 0);
      base.updateMatrix();

      tmp.makeTranslation(0, 0.37, 0).premultiply(base.matrix);
      deskInst.setMatrixAt(idx, tmp);

      tmp.makeTranslation(0, 0.59, -0.34).premultiply(base.matrix);
      partInst.setMatrixAt(idx, tmp);

      for (const mx of [-0.32, 0.28]) {
        tmp.makeTranslation(mx, 0.94, -0.18).premultiply(base.matrix);
        monInst.setMatrixAt(mIdx, tmp);
        tmp.makeTranslation(mx, 0.94, -0.156).premultiply(base.matrix);
        scrInst.setMatrixAt(mIdx, tmp);
        mIdx++;
      }
    });

    deskInst.instanceMatrix.needsUpdate = true;
    partInst.instanceMatrix.needsUpdate = true;
    monInst.instanceMatrix.needsUpdate = true;
    scrInst.instanceMatrix.needsUpdate = true;
    group.add(deskInst, partInst, monInst, scrInst);
    return group;
  }

  createTurnstileGate(): THREE.Group {
    const g = new THREE.Group();
    const steel = materialLibrary.getPbr('metal_painted_dark', { tint: 0x7a8590, metalness: 0.8 });
    const led = materialLibrary.getEmissive('turnstile_led', 0xff4238, 2.0);
    for (const sx of [-0.62, 0.62]) {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.02, 1.15), steel);
      body.position.set(sx, 0.51, 0);
      g.add(body);
      const topLed = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.03, 0.2), led);
      topLed.position.set(sx, 1.03, 0.38);
      g.add(topLed);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.1, 8), steel);
    bar.rotation.z = Math.PI / 2;
    bar.position.set(0, 0.86, 0);
    g.add(bar);
    return g;
  }

  createServerRack(): THREE.Group {
    const g = new THREE.Group();
    const cab = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 2.15, 0.78),
      materialLibrary.getPbr('metal_painted_dark', { tint: 0x252c34, metalness: 0.75 }),
    );
    cab.position.y = 1.075;
    g.add(cab);

    const colors = [0x35ff7a, 0x4cd4e8, 0xf0b443, 0x35ff7a, 0x4cd4e8];
    for (let i = 0; i < 5; i++) {
      const slot = new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.14, 0.04),
        materialLibrary.getSolid('srv_unit', 0x14181e, 0.4, 0.6),
      );
      slot.position.set(0, 0.48 + i * 0.34, 0.39);
      g.add(slot);

      const led = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.024, 0.02),
        materialLibrary.getEmissive(`srv_led_${i}`, colors[i], 2.4),
      );
      led.position.set(0.2, 0.48 + i * 0.34, 0.415);
      g.add(led);
    }
    return g;
  }

  createIntercomPhone(): THREE.Group {
    const g = new THREE.Group();
    const dark = materialLibrary.getSolid('intercom_body', 0x222930, 0.45, 0.4);
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.08), dark);
    const handset = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.22, 0.05), dark);
    handset.position.set(-0.075, 0, 0.055);
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.015, 8, 8),
      materialLibrary.getEmissive('intercom_led', 0x4cd4e8, 2.4),
    );
    led.position.set(0.045, 0.07, 0.045);
    g.add(base, handset, led);
    return g;
  }

  createTeaCupProp(): THREE.Group {
    const g = new THREE.Group();
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.048, 0.04, 0.11, 10),
      materialLibrary.getSolid('tea_cup', 0xd8cfc0, 0.3, 0.05),
    );
    cup.position.y = 0.055;
    const tea = new THREE.Mesh(
      new THREE.CircleGeometry(0.042, 10),
      materialLibrary.getSolid('tea_liq', 0x4a2c14, 0.15, 0.1),
    );
    tea.rotation.x = -Math.PI / 2;
    tea.position.y = 0.098;
    g.add(cup, tea);
    return g;
  }
}

export const propFactory = new PropFactory();
