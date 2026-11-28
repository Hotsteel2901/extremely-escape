import * as THREE from 'three';
import { BreakerRig, CameraRig, DoorRig, FluorescentHandle } from '../assets/PropFactory';
import { NoirNpcRig } from '../assets/CharacterRig';

export interface InteractableDef {
  id: string;
  kind:
    | 'door'
    | 'vent'
    | 'pickup'
    | 'document'
    | 'uniform'
    | 'breaker'
    | 'cctv_junction'
    | 'locker'
    | 'checkpoint'
    | 'water_trap'
    | 'exit_gate'
    | 'intercom'
    | 'npc'
    | 'tea_cup'
    | 'signal_terminal'
    | 'act2_exit'
    | 'act3_exit'
    | 'director_safe'
    | 'power_switch'
    | 'alarm_delay'
    | 'act4_exit'
    | 'route_culvert'
    | 'route_truck'
    | 'route_fire'
    | 'pier_beacon';
  title: string;
  hint: string;
  position: THREE.Vector3;
  radius: number;
  enabled: boolean;
  mesh?: THREE.Object3D;
  targetId?: string;
  hidePos?: THREE.Vector3;
  exitPos?: THREE.Vector3;
  hideYaw?: number;
  ringTargetPos?: THREE.Vector3;
}

export interface WaterTrapRig {
  id: string;
  puddleCenter: THREE.Vector3;
  puddleRadius: number;
  switchPos: THREE.Vector3;
  armed: boolean;
  activeTimer: number;
  sparkLight: THREE.PointLight;
  puddleMat: THREE.MeshStandardMaterial;
}

export interface SharedBuiltWorld {
  act: 1 | 2 | 3 | 4 | 5;
  root: THREE.Group;
  doors: Map<string, DoorRig>;
  cameras: CameraRig[];
  breakers: Map<string, BreakerRig>;
  lights: Map<string, FluorescentHandle>;
  interactables: InteractableDef[];
  waterTrap: WaterTrapRig;
  checkpointMeshes: THREE.Object3D[];
  rainPoints: THREE.Points;
  palmTrees: THREE.Group[];
  moonLight: THREE.DirectionalLight;
  watchtower?: { group: THREE.Group; searchlightHead: THREE.Group; beamMat: THREE.ShaderMaterial };
  suQingNpc?: NoirNpcRig;
  ahKunNpc?: NoirNpcRig;
  chenMingNpc?: NoirNpcRig;
  baoGeDeskPos?: THREE.Vector3;
  signalZoneCenter?: THREE.Vector3;
}
