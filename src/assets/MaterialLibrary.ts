import * as THREE from 'three';
import { textureForge } from './TextureForge';
import type { PbrMaterialId } from './textureWorker';

export class MaterialLibrary {
  private cache = new Map<string, THREE.Material>();

  getPbr(
    id: PbrMaterialId,
    opts?: {
      repeatX?: number;
      repeatY?: number;
      metalness?: number;
      roughness?: number;
      tint?: number;
      normalScale?: number;
      doubleSide?: boolean;
    },
  ): THREE.MeshStandardMaterial {
    const rx = opts?.repeatX ?? 1;
    const ry = opts?.repeatY ?? 1;
    const key = `${id}_${rx}_${ry}_${opts?.metalness ?? 'd'}_${opts?.roughness ?? 'd'}_${opts?.tint ?? 'd'}_${opts?.doubleSide ? 1 : 0}`;
    const existing = this.cache.get(key);
    if (existing) return existing as THREE.MeshStandardMaterial;

    const base = textureForge.getPbr(id);
    const cloneTex = (src: THREE.DataTexture): THREE.DataTexture => {
      if (rx === 1 && ry === 1) return src;
      const t = src.clone();
      t.repeat.set(rx, ry);
      t.needsUpdate = true;
      return t;
    };

    const mat = new THREE.MeshStandardMaterial({
      map: cloneTex(base.albedo),
      normalMap: cloneTex(base.normal),
      normalScale: new THREE.Vector2(opts?.normalScale ?? 0.9, opts?.normalScale ?? 0.9),
      roughnessMap: cloneTex(base.roughness),
      roughness: opts?.roughness ?? 1.0,
      metalness:
        opts?.metalness ??
        (id.startsWith('metal_') ? 0.65 : id === 'asphalt_wet' ? 0.15 : 0.04),
      color: opts?.tint !== undefined ? new THREE.Color(opts.tint) : new THREE.Color(0xffffff),
      side: opts?.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    });

    this.cache.set(key, mat);
    return mat;
  }

  getEmissive(key: string, color: number, intensity = 2.2): THREE.MeshStandardMaterial {
    const id = `emissive_${key}_${color}_${intensity}`;
    const existing = this.cache.get(id);
    if (existing) return existing as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(color),
      emissiveIntensity: intensity,
      roughness: 0.25,
      metalness: 0.1,
    });
    this.cache.set(id, mat);
    return mat;
  }

  getSolid(key: string, color: number, roughness = 0.72, metalness = 0.08): THREE.MeshStandardMaterial {
    const id = `solid_${key}_${color}_${roughness}_${metalness}`;
    const existing = this.cache.get(id);
    if (existing) return existing as THREE.MeshStandardMaterial;
    const mat = new THREE.MeshStandardMaterial({ color, roughness, metalness });
    this.cache.set(id, mat);
    return mat;
  }

  createVolumetricBeamMaterial(color: number, opacity = 0.24): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vUv = uv;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float edge = pow(abs(dot(vNormalView, vViewDir)), 1.65);
          float longitudinal = smoothstep(0.0, 0.16, vUv.y) * pow(1.0 - vUv.y, 1.35);
          float dust = 0.86 + 0.14 * sin(vUv.y * 18.0 - uTime * 2.2 + vUv.x * 12.0);
          float alpha = edge * longitudinal * uOpacity * dust;
          gl_FragColor = vec4(uColor, clamp(alpha, 0.0, 0.65));
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
  }

  createSignMaterial(
    key: string,
    opts: Parameters<typeof textureForge.createSignTexture>[1],
  ): THREE.MeshStandardMaterial {
    const id = `sign_${key}`;
    const existing = this.cache.get(id);
    if (existing) return existing as THREE.MeshStandardMaterial;
    const tex = textureForge.createSignTexture(key, opts);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: opts.emissive ? 0.3 : 0.72,
      metalness: 0.06,
      emissive: opts.emissive ? new THREE.Color(0xffffff) : new THREE.Color(0x000000),
      emissiveMap: opts.emissive ? tex : null,
      emissiveIntensity: opts.emissive ? 0.85 : 0,
    });
    this.cache.set(id, mat);
    return mat;
  }
}

export const materialLibrary = new MaterialLibrary();
