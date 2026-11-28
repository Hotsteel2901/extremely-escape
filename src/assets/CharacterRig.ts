import * as THREE from 'three';
import { materialLibrary } from './MaterialLibrary';
import { DisguiseType } from '../core/EventBus';

export type CharacterPose = 'idle' | 'walk' | 'run' | 'search' | 'radio' | 'attack' | 'stagger' | 'knocked_out';

/**
 * Abstract Character Rig interface:
 * Defaults to Stylized Noir Silhouette procedural rig with 7.5-head anatomical proportions,
 * while reserving a clean slot to swap in lightweight .glb skeletal models seamlessly later.
 */
export interface ICharacterRig {
  readonly root: THREE.Group;
  readonly headWorldPos: THREE.Vector3;
  readonly flashlightOrigin: THREE.Object3D;
  update(dt: number, pose: CharacterPose, speed: number, lookYawOffset?: number): void;
  setFlashlightIntensity(intensity: number): void;
  setAlertIndicator(color: number | null): void;
}

export class NoirGuardRig implements ICharacterRig {
  readonly root = new THREE.Group();
  readonly headWorldPos = new THREE.Vector3();
  readonly flashlightOrigin = new THREE.Object3D();

  private hips = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private leftArm = new THREE.Group();
  private rightArm = new THREE.Group();
  private leftLeg = new THREE.Group();
  private rightLeg = new THREE.Group();
  private beamMat: THREE.ShaderMaterial;
  private beamMesh: THREE.Mesh;
  private statusBadgeMat: THREE.MeshStandardMaterial;

  private animTime = Math.random() * 10;
  private koBlend = 0;

  constructor(variant: 'patrol' | 'officer' | 'baoge' | 'boss_lei' = 'patrol') {
    const uniformMat =
      variant === 'baoge'
        ? materialLibrary.getSolid('baoge_shirt', 0x6b2c2a, 0.78, 0.04)
        : variant === 'boss_lei'
          ? materialLibrary.getSolid('boss_lei_suit', 0x161920, 0.62, 0.25)
          : materialLibrary.getPbr('uniform_guard', {
              tint: variant === 'officer' ? 0x6f7f98 : 0x8ea0b8,
              roughness: 0.78,
            });
    const pantsMat = materialLibrary.getSolid('guard_pants', 0x181d26, 0.85, 0.05);
    const bootMat = materialLibrary.getSolid('guard_boot', 0x101216, 0.55, 0.2);
    const skinMat = materialLibrary.getSolid('noir_skin', 0xb6957c, 0.72, 0.02);
    const vestMat =
      variant === 'baoge'
        ? materialLibrary.getSolid('baoge_jacket', 0x262022, 0.68, 0.14)
        : variant === 'boss_lei'
          ? materialLibrary.getSolid('boss_lei_armor', 0x222730, 0.48, 0.45)
          : materialLibrary.getSolid('guard_vest', 0x1c2430, 0.75, 0.1);
    const stripeMat =
      variant === 'baoge'
        ? materialLibrary.getEmissive('baoge_chain', 0xe2b84a, 0.45)
        : variant === 'boss_lei'
          ? materialLibrary.getEmissive('boss_red_trim', 0xff3b30, 1.45)
          : materialLibrary.getEmissive('reflective_strip', 0xc7e26c, 0.55);
    const capMat = materialLibrary.getSolid('guard_cap', variant === 'baoge' ? 0x201c1a : variant === 'boss_lei' ? 0x111419 : 0x151a22, 0.72, 0.08);
    if (variant === 'boss_lei') {
      this.root.scale.set(1.12, 1.09, 1.12);
    }
    const radioLedMat = materialLibrary.getEmissive('radio_led', 0x2cff7a, 1.8);
    const batonMat = materialLibrary.getSolid('baton', 0x16171a, 0.35, 0.45);
    this.statusBadgeMat = new THREE.MeshStandardMaterial({
      color: 0x22262e,
      emissive: new THREE.Color(0x000000),
      emissiveIntensity: 0,
      roughness: 0.3,
    });

    // Hips anchor at 0.94m (total height ~1.78m, 7.5 head ratio)
    this.hips.position.set(0, 0.94, 0);
    this.root.add(this.hips);

    // Pelvis / Belt
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.22), pantsMat);
    this.hips.add(pelvis);

    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.055, 0.24), bootMat);
    belt.position.y = 0.06;
    this.hips.add(belt);

    // Belt walkie-talkie with glowing green standby LED
    const radio = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.13, 0.04), bootMat);
    radio.position.set(-0.2, 0.06, 0.05);
    this.hips.add(radio);
    const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.14, 6), bootMat);
    antenna.position.set(-0.2, 0.18, 0.05);
    this.hips.add(antenna);
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 6), radioLedMat);
    led.position.set(-0.228, 0.11, 0.06);
    this.hips.add(led);

    // Torso (sculpted chest + vest + reflective strips for strong silhouette in dark corridors)
    this.torso.position.set(0, 0.09, 0);
    this.hips.add(this.torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.48, 0.24), uniformMat);
    chest.position.y = 0.26;
    chest.castShadow = false;
    this.torso.add(chest);

    const vest = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.38, 0.26), vestMat);
    vest.position.y = 0.25;
    this.torso.add(vest);

    // Subtle hi-vis security stripes (readable silhouette in dim corridors!)
    const stripF = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.032, 0.27), stripeMat);
    stripF.position.y = 0.19;
    this.torso.add(stripF);
    const stripF2 = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.025, 0.27), stripeMat);
    stripF2.position.y = 0.33;
    this.torso.add(stripF2);

    // Shoulder radio status indicator (subtle color hint when suspicious/alerted)
    const shoulderBadge = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.03), this.statusBadgeMat);
    shoulderBadge.position.set(-0.18, 0.47, 0.11);
    this.torso.add(shoulderBadge);

    // Neck + Head + Security Cap
    this.head.position.set(0, 0.54, 0);
    this.torso.add(this.head);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.068, 0.09, 8), skinMat);
    neck.position.y = 0.04;
    this.head.add(neck);

    const skull = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.075, 6, 10), skinMat);
    skull.position.y = 0.16;
    this.head.add(skull);

    // Sculpted cap crown & brim (strong noir silhouette)
    const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.102, 0.085, 10), capMat);
    capCrown.position.set(0, 0.235, -0.005);
    this.head.add(capCrown);

    const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.018, 0.11), capMat);
    capBrim.position.set(0, 0.205, 0.085);
    capBrim.rotation.x = 0.12;
    this.head.add(capBrim);

    // Left Arm (holds heavy tactical flashlight with volumetric cone!)
    this.leftArm.position.set(-0.26, 0.46, 0);
    this.torso.add(this.leftArm);

    const lUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.22, 5, 8), uniformMat);
    lUpper.position.y = -0.15;
    this.leftArm.add(lUpper);

    const lFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.22, 5, 8), uniformMat);
    lFore.position.set(0, -0.37, 0.06);
    lFore.rotation.x = -0.45;
    this.leftArm.add(lFore);

    const torchBody = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.02, 0.22, 8), bootMat);
    torchBody.rotation.x = Math.PI / 2;
    torchBody.position.set(0, -0.44, 0.18);
    this.leftArm.add(torchBody);

    const torchLens = new THREE.Mesh(
      new THREE.CircleGeometry(0.023, 10),
      materialLibrary.getEmissive('guard_torch_lens', 0xfff3d4, 3.0),
    );
    torchLens.position.set(0, -0.44, 0.292);
    this.leftArm.add(torchLens);

    this.flashlightOrigin.position.set(0, -0.44, 0.3);
    this.leftArm.add(this.flashlightOrigin);

    // Volumetric beam cone (zero shadow cost, maximum noir tension!)
    this.beamMat = materialLibrary.createVolumetricBeamMaterial(0xfff0cc, 0.2);
    const beamGeo = new THREE.CylinderGeometry(0.04, 1.35, 7.2, 16, 1, true);
    beamGeo.translate(0, -3.6, 0);
    beamGeo.rotateX(-Math.PI / 2);
    this.beamMesh = new THREE.Mesh(beamGeo, this.beamMat);
    this.beamMesh.position.set(0, -0.44, 0.3);
    this.leftArm.add(this.beamMesh);

    // Right Arm (holds rubber security baton)
    this.rightArm.position.set(0.26, 0.46, 0);
    this.torso.add(this.rightArm);

    const rUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.054, 0.22, 5, 8), uniformMat);
    rUpper.position.y = -0.15;
    this.rightArm.add(rUpper);

    const rFore = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.22, 5, 8), uniformMat);
    rFore.position.set(0, -0.39, 0.02);
    this.rightArm.add(rFore);

    const baton = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, 0.56, 8), batonMat);
    baton.position.set(0, -0.56, 0.18);
    baton.rotation.x = 1.05;
    this.rightArm.add(baton);

    // Left & Right Legs
    this.leftLeg.position.set(-0.11, -0.06, 0);
    this.hips.add(this.leftLeg);
    this.buildLeg(this.leftLeg, pantsMat, bootMat);

    this.rightLeg.position.set(0.11, -0.06, 0);
    this.hips.add(this.rightLeg);
    this.buildLeg(this.rightLeg, pantsMat, bootMat);
  }

  private buildLeg(parent: THREE.Group, pantsMat: THREE.Material, bootMat: THREE.Material): void {
    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.32, 5, 8), pantsMat);
    thigh.position.y = -0.22;
    parent.add(thigh);

    const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.32, 5, 8), pantsMat);
    shin.position.y = -0.58;
    parent.add(shin);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.24), bootMat);
    boot.position.set(0, -0.82, 0.045);
    parent.add(boot);
  }

  setFlashlightIntensity(intensity: number): void {
    this.beamMat.uniforms.uOpacity.value = 0.2 * intensity;
    this.beamMesh.visible = intensity > 0.02;
  }

  setAlertIndicator(color: number | null): void {
    if (color === null) {
      this.statusBadgeMat.emissive.setHex(0x000000);
      this.statusBadgeMat.emissiveIntensity = 0;
    } else {
      this.statusBadgeMat.emissive.setHex(color);
      this.statusBadgeMat.emissiveIntensity = 2.4;
    }
  }

  update(dt: number, pose: CharacterPose, speed: number, lookYawOffset = 0): void {
    this.animTime += dt * (pose === 'run' ? 9.5 : pose === 'walk' ? 5.8 : 2.2);
    this.beamMat.uniforms.uTime.value += dt;

    if (pose === 'knocked_out') {
      this.koBlend = Math.min(1, this.koBlend + dt * 4.5);
      this.hips.position.y = THREE.MathUtils.lerp(0.94, 0.18, this.koBlend);
      this.hips.rotation.x = THREE.MathUtils.lerp(0, -Math.PI / 2, this.koBlend);
      this.leftArm.rotation.set(0, 0, -0.6 * this.koBlend);
      this.rightArm.rotation.set(0, 0, 0.55 * this.koBlend);
      this.leftLeg.rotation.x = 0.12 * this.koBlend;
      this.rightLeg.rotation.x = -0.1 * this.koBlend;
      this.setFlashlightIntensity(0.08 * (1 - this.koBlend));
      this.head.getWorldPosition(this.headWorldPos);
      return;
    }

    this.koBlend = Math.max(0, this.koBlend - dt * 4);
    this.hips.rotation.x = 0;

    const strideAmp = pose === 'run' ? 0.72 : pose === 'walk' ? Math.min(0.46, speed * 0.28) : 0;
    const s = Math.sin(this.animTime);
    const c = Math.cos(this.animTime);

    this.hips.position.y = 0.94 + Math.abs(c) * (strideAmp * 0.08);
    this.leftLeg.rotation.x = s * strideAmp;
    this.rightLeg.rotation.x = -s * strideAmp;
    this.torso.rotation.y = -s * strideAmp * 0.14;
    this.torso.rotation.x = pose === 'run' ? 0.14 : pose === 'search' ? 0.07 : 0;

    if (pose === 'search') {
      // Sweeping flashlight side to side carefully
      this.leftArm.rotation.x = -0.78;
      this.leftArm.rotation.y = Math.sin(this.animTime * 0.65) * 0.52;
      this.rightArm.rotation.x = -0.25 + s * 0.1;
    } else if (pose === 'radio') {
      this.leftArm.rotation.x = -0.65;
      this.leftArm.rotation.y = 0;
      this.rightArm.rotation.x = -1.15;
      this.rightArm.rotation.z = -0.45;
    } else if (pose === 'attack') {
      this.leftArm.rotation.x = -0.6;
      this.rightArm.rotation.x = -1.6 + Math.sin(this.animTime * 2.4) * 1.25;
      this.rightArm.rotation.z = 0;
    } else if (pose === 'stagger') {
      this.torso.rotation.x = -0.24;
      this.leftArm.rotation.x = -0.2;
      this.rightArm.rotation.x = -0.4;
      this.rightArm.rotation.z = 0.3;
    } else {
      // Relaxed / patrol walk holding flashlight forward
      this.leftArm.rotation.x = -0.68 + s * strideAmp * 0.18;
      this.leftArm.rotation.y = Math.sin(this.animTime * 0.35) * 0.14;
      this.rightArm.rotation.x = s * strideAmp * 0.45;
      this.rightArm.rotation.z = 0;
    }

    this.head.rotation.y = THREE.MathUtils.clamp(lookYawOffset, -0.75, 0.75);
    this.head.getWorldPosition(this.headWorldPos);
  }
}

/**
 * Stylized Noir Silhouette NPC Rig (Su Qing, Chen Ming, Ah Kun):
 * Sculpted anatomical silhouette with subtle breathing & gaze tracking toward player.
 */
export class NoirNpcRig {
  readonly root = new THREE.Group();
  private head = new THREE.Group();
  private torso = new THREE.Group();
  private animTime = Math.random() * 10;

  constructor(variant: 'suqing' | 'chenming' | 'ahkun' = 'suqing') {
    const skinMat = materialLibrary.getSolid('npc_skin', 0xc4a48b, 0.72, 0.02);
    const topColor = variant === 'suqing' ? 0x5c6f7e : variant === 'chenming' ? 0x7c868e : 0x8a7d6c;
    const topMat = materialLibrary.getSolid(`npc_top_${variant}`, topColor, 0.85, 0.02);
    const pantsMat = materialLibrary.getSolid('npc_pants', 0x1e242b, 0.88, 0.02);
    const hairMat = materialLibrary.getSolid('npc_hair', 0x151619, 0.65, 0.06);

    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.84, 0.2), pantsMat);
    legs.position.y = 0.42;
    this.root.add(legs);

    this.torso.position.set(0, 0.86, 0);
    this.root.add(this.torso);

    const chest = new THREE.Mesh(new THREE.BoxGeometry(variant === 'suqing' ? 0.34 : 0.39, 0.5, 0.21), topMat);
    chest.position.y = 0.26;
    this.torso.add(chest);

    // Subtle collar/arm silhouettes
    for (const sx of [-0.21, 0.21]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.044, 0.36, 5, 8), topMat);
      arm.position.set(sx, 0.22, 0.03);
      arm.rotation.x = -0.25;
      this.torso.add(arm);
    }

    this.head.position.set(0, 0.55, 0);
    this.torso.add(this.head);

    const skull = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.068, 6, 10), skinMat);
    skull.position.y = 0.14;
    this.head.add(skull);

    if (variant === 'suqing') {
      // Sculpted shoulder-length dark hair silhouette
      const hairTop = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), hairMat);
      hairTop.position.set(0, 0.19, -0.015);
      const hairBack = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.09), hairMat);
      hairBack.position.set(0, 0.08, -0.065);
      this.head.add(hairTop, hairBack);
    } else {
      const hair = new THREE.Mesh(new THREE.SphereGeometry(0.096, 8, 6), hairMat);
      hair.position.set(0, 0.2, -0.01);
      this.head.add(hair);
    }

    // Subtle cyan ally indicator badge on desk/collar level so player spots Su Qing cleanly
    const badge = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 8, 8),
      materialLibrary.getEmissive('ally_dot', 0x4cd4e8, 1.8),
    );
    badge.position.set(0, 0.42, 0.12);
    this.torso.add(badge);
  }

  update(dt: number, playerPos?: THREE.Vector3): void {
    this.animTime += dt * 2.1;
    this.torso.position.y = 0.86 + Math.sin(this.animTime) * 0.012;
    if (playerPos) {
      const worldPos = new THREE.Vector3();
      this.root.getWorldPosition(worldPos);
      const to = new THREE.Vector3().subVectors(playerPos, worldPos);
      if (to.length() < 6.5) {
        const desired = Math.atan2(to.x, to.z) - this.root.rotation.y;
        let diff = desired;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        this.head.rotation.y = THREE.MathUtils.clamp(diff, -0.85, 0.85);
      }
    }
  }
}

/**
 * First-person viewmodel: renders Lin Che's hands/sleeves (dynamically swaps sleeve texture
 * when disguised in worker uniform!) and currently equipped item (or empty holstered state).
 */
export class FirstPersonViewmodel {
  readonly root = new THREE.Group();

  private leftHandGroup = new THREE.Group();
  private rightHandGroup = new THREE.Group();
  private sleeveMat: THREE.MeshStandardMaterial;
  private leftSleeve: THREE.Mesh;
  private rightSleeve: THREE.Mesh;

  private flashlightProp: THREE.Group;
  private wrenchProp: THREE.Group;
  private wirePickProp: THREE.Group;
  private bottleProp: THREE.Group;
  private bandageProp: THREE.Group;
  private pepperProp: THREE.Group;
  private extinguisherProp: THREE.Group;
  private stunBatonProp: THREE.Group;

  private bobPhase = 0;
  private swingProgress = 0;
  private blockBlend = 0;
  private holsterBlend = 1;

  constructor() {
    this.sleeveMat = materialLibrary.getSolid('player_sleeve_civilian', 0x3b4248, 0.85, 0.02);
    const skinMat = materialLibrary.getSolid('player_skin', 0xc29e83, 0.72, 0.02);
    const darkMetal = materialLibrary.getPbr('metal_painted_dark', { metalness: 0.78, roughness: 0.38 });
    const steelMat = materialLibrary.getSolid('wrench_steel', 0x8e9aa6, 0.32, 0.85);
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x6ea87e,
      roughness: 0.15,
      metalness: 0.1,
      transparent: true,
      opacity: 0.72,
    });
    const clothMat = materialLibrary.getSolid('bandage_cloth', 0xdcd7c9, 0.92, 0.0);

    // Left forearm + hand (holds flashlight when toggled on)
    this.leftHandGroup.position.set(-0.26, -0.25, -0.44);
    this.root.add(this.leftHandGroup);

    this.leftSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.32, 8), this.sleeveMat);
    this.leftSleeve.rotation.x = Math.PI / 2 - 0.18;
    this.leftSleeve.position.set(0, -0.05, 0.14);
    this.leftHandGroup.add(this.leftSleeve);

    const lHand = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.055, 0.095), skinMat);
    this.leftHandGroup.add(lHand);

    this.flashlightProp = new THREE.Group();
    const flBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.019, 0.21, 10), darkMetal);
    flBody.rotation.x = Math.PI / 2;
    flBody.position.set(0, 0.018, -0.06);
    this.flashlightProp.add(flBody);
    const flHead = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.022, 0.045, 10), darkMetal);
    flHead.rotation.x = Math.PI / 2;
    flHead.position.set(0, 0.018, -0.17);
    this.flashlightProp.add(flHead);
    this.leftHandGroup.add(this.flashlightProp);

    // Right forearm + hand (holds equipped item: wrench, wire_pick, bottle, bandage)
    this.rightHandGroup.position.set(0.28, -0.26, -0.46);
    this.root.add(this.rightHandGroup);

    this.rightSleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.052, 0.32, 8), this.sleeveMat);
    this.rightSleeve.rotation.x = Math.PI / 2 - 0.18;
    this.rightSleeve.position.set(0, -0.05, 0.14);
    this.rightHandGroup.add(this.rightSleeve);

    const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.055, 0.095), skinMat);
    this.rightHandGroup.add(rHand);

    // Wrench prop
    this.wrenchProp = new THREE.Group();
    const wHandle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.014, 0.34), steelMat);
    wHandle.position.set(0, 0.04, -0.1);
    wHandle.rotation.x = 0.72;
    this.wrenchProp.add(wHandle);
    const wHead = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.022, 0.078), steelMat);
    wHead.position.set(0, 0.17, -0.22);
    wHead.rotation.x = 0.72;
    this.wrenchProp.add(wHead);
    this.rightHandGroup.add(this.wrenchProp);

    // Wire-pick prop
    this.wirePickProp = new THREE.Group();
    const wireShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.18, 6), steelMat);
    wireShaft.rotation.x = Math.PI / 2 - 0.3;
    wireShaft.position.set(0, 0.02, -0.09);
    this.wirePickProp.add(wireShaft);
    const wireTip = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.032, 6), steelMat);
    wireTip.position.set(0, 0.055, -0.175);
    this.wirePickProp.add(wireTip);
    this.rightHandGroup.add(this.wirePickProp);

    // Glass bottle prop
    this.bottleProp = new THREE.Group();
    const bBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.038, 0.15, 10), glassMat);
    bBody.position.set(0, 0.04, -0.04);
    this.bottleProp.add(bBody);
    const bNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.022, 0.08, 8), glassMat);
    bNeck.position.set(0, 0.15, -0.04);
    this.bottleProp.add(bNeck);
    this.rightHandGroup.add(this.bottleProp);

    // Bandage roll prop
    this.bandageProp = new THREE.Group();
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.085, 10), clothMat);
    band.rotation.z = Math.PI / 2;
    band.position.set(0, 0.03, -0.05);
    this.bandageProp.add(band);
    this.rightHandGroup.add(this.bandageProp);

    // Homemade Pepper Spray Bottle
    this.pepperProp = new THREE.Group();
    const pepBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.036, 0.14, 10),
      new THREE.MeshStandardMaterial({ color: 0xd96b27, roughness: 0.25, transparent: true, opacity: 0.85 }),
    );
    pepBody.position.set(0, 0.04, -0.05);
    const pepHead = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.045, 0.075), darkMetal);
    pepHead.position.set(0, 0.13, -0.065);
    this.pepperProp.add(pepBody, pepHead);
    this.rightHandGroup.add(this.pepperProp);

    // Dry-Powder Fire Extinguisher (Contraband!)
    this.extinguisherProp = new THREE.Group();
    const extMat = materialLibrary.getSolid('ext_red', 0xb82424, 0.36, 0.45);
    const extTank = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.34, 12), extMat);
    extTank.position.set(-0.02, -0.04, -0.1);
    const extValve = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.08), darkMetal);
    extValve.position.set(-0.02, 0.15, -0.1);
    const extHorn = new THREE.Mesh(new THREE.ConeGeometry(0.032, 0.14, 10), darkMetal);
    extHorn.rotation.x = -Math.PI / 2;
    extHorn.position.set(-0.02, 0.13, -0.2);
    this.extinguisherProp.add(extTank, extValve, extHorn);
    this.rightHandGroup.add(this.extinguisherProp);

    // High-Voltage Stun Baton (Contraband!)
    this.stunBatonProp = new THREE.Group();
    const stunShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.024, 0.36, 10), darkMetal);
    stunShaft.rotation.x = 0.82;
    stunShaft.position.set(0, 0.06, -0.11);
    const arcGlow = new THREE.Mesh(
      new THREE.BoxGeometry(0.052, 0.018, 0.032),
      materialLibrary.getEmissive('stun_arc', 0x45e8ff, 3.2),
    );
    arcGlow.position.set(0, 0.19, -0.24);
    this.stunBatonProp.add(stunShaft, arcGlow);
    this.rightHandGroup.add(this.stunBatonProp);

    // Prevent viewmodel clipping into world walls
    this.root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        obj.renderOrder = 10;
      }
    });
  }

  setDisguise(disguise: DisguiseType): void {
    if (disguise === 'worker') {
      this.sleeveMat.color.setHex(0x3a6490);
    } else if (disguise === 'guard') {
      this.sleeveMat.color.setHex(0x1f2b3d);
    } else {
      this.sleeveMat.color.setHex(0x3b4248);
    }
  }

  triggerSwing(): void {
    this.swingProgress = 1.0;
  }

  update(
    dt: number,
    opts: {
      equippedId: string | null;
      holstered: boolean;
      flashlightOn: boolean;
      hasFlashlight: boolean;
      moveSpeed: number;
      blocking: boolean;
      headbobScale: number;
    },
  ): void {
    const showRight = !opts.holstered && opts.equippedId !== null;
    this.holsterBlend = THREE.MathUtils.lerp(this.holsterBlend, showRight ? 0 : 1, Math.min(1, dt * 11));
    this.blockBlend = THREE.MathUtils.lerp(this.blockBlend, opts.blocking && showRight ? 1 : 0, Math.min(1, dt * 14));
    this.swingProgress = Math.max(0, this.swingProgress - dt * 4.2);

    this.wrenchProp.visible = opts.equippedId === 'wrench';
    this.wirePickProp.visible = opts.equippedId === 'wire_pick';
    this.bottleProp.visible = opts.equippedId === 'glass_bottle';
    this.bandageProp.visible = opts.equippedId === 'bandage';
    this.pepperProp.visible = opts.equippedId === 'pepper_spray';
    this.extinguisherProp.visible = opts.equippedId === 'fire_extinguisher';
    this.stunBatonProp.visible = opts.equippedId === 'stun_baton';

    const showFlashlightHand = opts.hasFlashlight && opts.flashlightOn;
    this.flashlightProp.visible = showFlashlightHand;

    if (opts.moveSpeed > 0.15) {
      this.bobPhase += dt * (4.8 + opts.moveSpeed * 1.45);
    }
    const bobAmp = opts.headbobScale * (opts.moveSpeed > 0.15 ? 0.014 : 0.0025);
    const bobX = Math.cos(this.bobPhase * 0.5) * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * bobAmp;

    // Left hand (rises when flashlight is active, lowers smoothly when off)
    const leftTargetY = showFlashlightHand ? -0.23 : -0.44;
    this.leftHandGroup.position.set(
      -0.25 + bobX,
      THREE.MathUtils.lerp(this.leftHandGroup.position.y, leftTargetY, Math.min(1, dt * 10)) - bobY,
      -0.44,
    );

    // Right hand (holstered drops completely out of sight for true empty-hands disguise feel)
    const swingArc = Math.sin(this.swingProgress * Math.PI);
    const rx = 0.27 - this.blockBlend * 0.16 - swingArc * 0.18 + bobX;
    const ry = -0.24 - this.holsterBlend * 0.34 + this.blockBlend * 0.08 + swingArc * 0.07 - bobY;
    const rz = -0.45 + this.blockBlend * 0.06 - swingArc * 0.16;

    this.rightHandGroup.position.set(rx, ry, rz);
    this.rightHandGroup.rotation.set(
      -swingArc * 0.95 + this.blockBlend * 0.25,
      swingArc * 0.65 + this.blockBlend * 0.55,
      this.blockBlend * 0.85,
    );
  }
}
