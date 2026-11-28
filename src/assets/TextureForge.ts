import * as THREE from 'three';
import type { PbrMaterialId, WorkerBakeResponse } from './textureWorker';

export interface PbrTextureSet {
  albedo: THREE.DataTexture;
  normal: THREE.DataTexture;
  roughness: THREE.DataTexture;
}

const DB_NAME = 'extremely_escape_pbr_db';
const DB_STORE = 'textures_v2';
const TEXTURE_SIZE = 256;

const MATERIAL_IDS: PbrMaterialId[] = [
  'concrete_damp',
  'plaster_peeling',
  'terrazzo_corridor',
  'dorm_floor_tile',
  'metal_rusted_door',
  'metal_painted_dark',
  'metal_vent_grate',
  'wood_cheap_desk',
  'fabric_mattress',
  'fabric_blanket',
  'asphalt_wet',
  'concrete_ceiling',
  'tile_washroom',
  'uniform_worker',
  'uniform_guard',
];

interface CachedRecord {
  key: string;
  size: number;
  albedo: ArrayBuffer;
  normal: ArrayBuffer;
  roughness: ArrayBuffer;
}

export class TextureForge {
  private pbrSets = new Map<PbrMaterialId, PbrTextureSet>();
  private signCache = new Map<string, THREE.CanvasTexture>();
  private maxAnisotropy = 4;

  setMaxAnisotropy(aniso: number): void {
    this.maxAnisotropy = Math.min(8, Math.max(1, aniso));
  }

  async bakeAll(onProgress?: (done: number, total: number, label: string) => void): Promise<void> {
    const db = await this.openDb();
    const total = MATERIAL_IDS.length;
    let done = 0;

    const toBake: PbrMaterialId[] = [];
    for (const id of MATERIAL_IDS) {
      const cached = db ? await this.readCache(db, `${id}_${TEXTURE_SIZE}`) : null;
      if (cached) {
        this.registerTextureSet(id, cached.size, cached.albedo, cached.normal, cached.roughness);
        done++;
        onProgress?.(done, total, `从本地缓存加载材质：${id}`);
      } else {
        toBake.push(id);
      }
    }

    if (toBake.length === 0) {
      db?.close();
      return;
    }

    // Spawn 2 parallel Web Workers for non-blocking PBR baking
    const workerCount = Math.min(2, toBake.length);
    const workers: Worker[] = [];
    for (let i = 0; i < workerCount; i++) {
      workers.push(new Worker(new URL('./textureWorker.ts', import.meta.url), { type: 'module' }));
    }

    let queueIndex = 0;
    const pendingWrites: Promise<void>[] = [];

    await new Promise<void>((resolve, reject) => {
      let active = 0;

      const dispatchNext = (worker: Worker) => {
        if (queueIndex >= toBake.length) {
          if (active === 0) resolve();
          return;
        }
        const id = toBake[queueIndex++];
        active++;
        worker.postMessage({ id, size: TEXTURE_SIZE });
      };

      for (const worker of workers) {
        worker.onmessage = (e: MessageEvent<WorkerBakeResponse>) => {
          const res = e.data;
          this.registerTextureSet(res.id, res.size, res.albedo, res.normal, res.roughness);
          if (db) {
            pendingWrites.push(
              this.writeCache(db, {
                key: `${res.id}_${res.size}`,
                size: res.size,
                albedo: res.albedo,
                normal: res.normal,
                roughness: res.roughness,
              }),
            );
          }
          done++;
          active--;
          onProgress?.(done, total, `异步烘焙 PBR 法线与粗糙度：${res.id}`);
          dispatchNext(worker);
        };
        worker.onerror = (err) => {
          reject(err);
        };
        dispatchNext(worker);
      }
    });

    await Promise.all(pendingWrites);
    for (const w of workers) w.terminate();
    db?.close();
  }

  getPbr(id: PbrMaterialId): PbrTextureSet {
    const found = this.pbrSets.get(id);
    if (!found) {
      throw new Error(`[TextureForge] PBR set not loaded: ${id}`);
    }
    return found;
  }

  private registerTextureSet(
    id: PbrMaterialId,
    size: number,
    albedoBuf: ArrayBuffer,
    normalBuf: ArrayBuffer,
    roughBuf: ArrayBuffer,
  ): void {
    const mkTex = (buf: ArrayBuffer, isColor: boolean): THREE.DataTexture => {
      const tex = new THREE.DataTexture(new Uint8Array(buf), size, size, THREE.RGBAFormat);
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = this.maxAnisotropy;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.needsUpdate = true;
      return tex;
    };

    this.pbrSets.set(id, {
      albedo: mkTex(albedoBuf, true),
      normal: mkTex(normalBuf, false),
      roughness: mkTex(roughBuf, false),
    });
  }

  createSignTexture(
    key: string,
    opts: {
      width?: number;
      height?: number;
      bg: string;
      border?: string;
      header?: string;
      headerColor?: string;
      lines: string[];
      textColor?: string;
      grime?: boolean;
      emissive?: boolean;
    },
  ): THREE.CanvasTexture {
    const existing = this.signCache.get(key);
    if (existing) return existing;

    const w = opts.width ?? 512;
    const h = opts.height ?? 256;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = opts.bg;
    ctx.fillRect(0, 0, w, h);

    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = Math.max(4, Math.floor(Math.min(w, h) * 0.03));
      ctx.strokeRect(8, 8, w - 16, h - 16);
    }

    let yCursor = h * 0.28;
    if (opts.header) {
      ctx.fillStyle = opts.headerColor ?? '#f0d878';
      ctx.font = `700 ${Math.floor(h * 0.19)}px "Noto Sans SC", "Microsoft YaHei", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(opts.header, w / 2, yCursor);
      yCursor += h * 0.24;
    }

    ctx.fillStyle = opts.textColor ?? '#eceae2';
    const fontSize = Math.floor(h * (opts.lines.length > 2 ? 0.12 : 0.16));
    ctx.font = `600 ${fontSize}px "Noto Sans SC", "Microsoft YaHei", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const spacing = fontSize * 1.4;
    const startY = opts.header ? yCursor : h / 2 - ((opts.lines.length - 1) * spacing) / 2;

    opts.lines.forEach((line, idx) => {
      ctx.fillText(line, w / 2, startY + idx * spacing);
    });

    if (opts.grime !== false) {
      for (let i = 0; i < 65; i++) {
        const rx = Math.random() * w;
        const ry = Math.random() * h;
        const rad = 6 + Math.random() * 26;
        ctx.fillStyle = `rgba(18, 20, 16, ${0.03 + Math.random() * 0.08})`;
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
    tex.needsUpdate = true;
    this.signCache.set(key, tex);
    return tex;
  }

  private openDb(): Promise<IDBDatabase | null> {
    if (typeof indexedDB === 'undefined') return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(DB_STORE)) {
            db.createObjectStore(DB_STORE, { keyPath: 'key' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private readCache(db: IDBDatabase, key: string): Promise<CachedRecord | null> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE, 'readonly');
        const req = tx.objectStore(DB_STORE).get(key);
        req.onsuccess = () => resolve((req.result as CachedRecord | undefined) ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private writeCache(db: IDBDatabase, record: CachedRecord): Promise<void> {
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
}

export const textureForge = new TextureForge();
