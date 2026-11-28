/// <reference lib="webworker" />

export type PbrMaterialId =
  | 'concrete_damp'
  | 'plaster_peeling'
  | 'terrazzo_corridor'
  | 'dorm_floor_tile'
  | 'metal_rusted_door'
  | 'metal_painted_dark'
  | 'metal_vent_grate'
  | 'wood_cheap_desk'
  | 'fabric_mattress'
  | 'fabric_blanket'
  | 'asphalt_wet'
  | 'concrete_ceiling'
  | 'tile_washroom'
  | 'uniform_worker'
  | 'uniform_guard';

export interface WorkerBakeRequest {
  id: PbrMaterialId;
  size: number;
}

export interface WorkerBakeResponse {
  id: PbrMaterialId;
  size: number;
  albedo: ArrayBuffer;
  normal: ArrayBuffer;
  roughness: ArrayBuffer;
}

function hash2(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileableValueNoise(u: number, v: number, freq: number, seed: number): number {
  const x = u * freq;
  const y = v * freq;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % freq) + freq) % freq;
  const iy0 = ((y0 % freq) + freq) % freq;
  const ix1 = (ix0 + 1) % freq;
  const iy1 = (iy0 + 1) % freq;

  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);

  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function fbm(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let val = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * tileableValueNoise(u, v, freq, seed + i * 37);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val / norm;
}

function clampByte(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function bakePbr(id: PbrMaterialId, size: number): WorkerBakeResponse {
  const count = size * size;
  const albedo = new Uint8ClampedArray(count * 4);
  const height = new Float32Array(count);
  const roughness = new Uint8ClampedArray(count * 4);
  const normal = new Uint8ClampedArray(count * 4);

  let normalStrength = 2.6;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;
      const p4 = idx * 4;

      let r = 128;
      let g = 128;
      let b = 128;
      let h = 0.5;
      let rough = 0.78;

      if (id === 'concrete_damp') {
        const n1 = fbm(u, v, 4, 4, 11);
        const n2 = fbm(u, v, 16, 3, 29);
        const damp = Math.max(0, 1 - v * 1.45) * 0.55 + fbm(u, v, 3, 3, 73) * 0.45;
        const seamY = Math.abs(((v * 2) % 1) - 0.5) > 0.488 ? 0.25 : 0;
        const stain = damp > 0.62 ? (damp - 0.62) * 1.3 : 0;
        const base = 104 + n1 * 38 + n2 * 14 - stain * 48 - seamY * 38;
        r = base * 0.96;
        g = base * 0.98;
        b = base * 0.94;
        h = n1 * 0.55 + n2 * 0.35 - seamY;
        rough = 0.88 - stain * 0.38;
        normalStrength = 3.2;
      } else if (id === 'plaster_peeling') {
        const macro = fbm(u, v, 4, 4, 101);
        const fine = fbm(u, v, 20, 3, 137);
        const waterStreak = fbm(u * 2.5, v * 0.5, 4, 3, 191);
        const bottomMold = Math.max(0, (v - 0.68) / 0.32) * (0.45 + waterStreak * 0.55);
        const peel = macro < 0.36 ? 1 : 0;
        if (peel) {
          const base = 102 + fine * 28;
          r = base * 0.92;
          g = base * 0.91;
          b = base * 0.86;
          h = 0.22 + fine * 0.25;
          rough = 0.92;
        } else {
          const base = 166 + macro * 20 + fine * 10 - bottomMold * 62;
          r = base * 0.95;
          g = base * 0.96;
          b = base * 0.89;
          h = 0.68 + fine * 0.12 - bottomMold * 0.1;
          rough = 0.82 - bottomMold * 0.18;
        }
        normalStrength = 3.6;
      } else if (id === 'terrazzo_corridor') {
        const tiles = 4;
        const tu = (u * tiles) % 1;
        const tv = (v * tiles) % 1;
        const grout = tu < 0.025 || tv < 0.025 ? 1 : 0;
        const speck = hash2((u * 96) | 0, (v * 96) | 0, 211);
        const grime = fbm(u, v, 4, 4, 233);
        let base = 118 + grime * 26;
        if (speck > 0.84) base += 34;
        else if (speck < 0.12) base -= 32;
        if (grout) {
          r = 54;
          g = 56;
          b = 53;
          h = 0.15;
          rough = 0.94;
        } else {
          r = base * 0.92;
          g = base * 0.96;
          b = base * 0.95;
          h = 0.68 + (speck - 0.5) * 0.08;
          rough = 0.42 + grime * 0.25;
        }
        normalStrength = 2.4;
      } else if (id === 'dorm_floor_tile') {
        const tiles = 6;
        const tu = (u * tiles) % 1;
        const tv = (v * tiles) % 1;
        const grout = tu < 0.03 || tv < 0.03 ? 1 : 0;
        const n = fbm(u, v, 6, 3, 277);
        const scuff = fbm(u, v, 14, 3, 307);
        if (grout) {
          r = 48;
          g = 50;
          b = 49;
          h = 0.12;
          rough = 0.95;
        } else {
          const base = 104 + n * 24 - scuff * 18;
          r = base * 0.93;
          g = base * 0.95;
          b = base * 0.90;
          h = 0.65 + scuff * 0.08;
          rough = 0.52 + scuff * 0.26;
        }
        normalStrength = 2.2;
      } else if (id === 'metal_rusted_door') {
        const brush = fbm(u * 0.5, v * 4, 8, 3, 331);
        const rustMap = fbm(u, v, 6, 4, 353);
        const panelBorder =
          u < 0.06 || u > 0.94 || v < 0.05 || v > 0.95 || Math.abs(v - 0.5) < 0.02 ? 1 : 0;
        const isRust = rustMap > 0.58;
        if (isRust) {
          const k = (rustMap - 0.58) / 0.42;
          r = 78 + k * 54;
          g = 46 + k * 24;
          b = 32 + k * 14;
          h = 0.35 + brush * 0.25;
          rough = 0.86;
        } else {
          const base = 66 + brush * 22 - panelBorder * 12;
          r = base * 0.86;
          g = base * 0.94;
          b = base * 0.98;
          h = panelBorder ? 0.82 : 0.58 + brush * 0.08;
          rough = 0.48 + brush * 0.22;
        }
        normalStrength = 3.4;
      } else if (id === 'metal_painted_dark') {
        const n = fbm(u, v, 8, 3, 401);
        const scratch = fbm(u * 3, v * 0.6, 12, 2, 419);
        const base = 54 + n * 18 + (scratch > 0.78 ? 28 : 0);
        r = base * 0.88;
        g = base * 0.94;
        b = base * 1.02;
        h = 0.55 + n * 0.14 - (scratch > 0.78 ? 0.15 : 0);
        rough = 0.44 + n * 0.24;
        normalStrength = 1.8;
      } else if (id === 'metal_vent_grate') {
        const slat = (v * 14) % 1;
        const border = u < 0.07 || u > 0.93 || v < 0.07 || v > 0.93;
        const gap = !border && slat < 0.38;
        const grime = fbm(u, v, 8, 3, 449);
        if (gap) {
          r = 16;
          g = 19;
          b = 22;
          h = 0.05;
          rough = 0.95;
        } else {
          const base = 86 + grime * 24 + (border ? 12 : 0);
          r = base * 0.92;
          g = base * 0.95;
          b = base * 0.98;
          h = border ? 0.85 : 0.45 + slat * 0.4;
          rough = 0.46 + grime * 0.2;
        }
        normalStrength = 4.2;
      } else if (id === 'wood_cheap_desk') {
        const grain = Math.sin((v * 24 + fbm(u, v, 4, 3, 503) * 4.5) * Math.PI);
        const fine = fbm(u, v, 16, 2, 521);
        const k = grain * 0.5 + 0.5;
        r = 108 + k * 34 + fine * 12;
        g = 76 + k * 24 + fine * 8;
        b = 48 + k * 15 + fine * 6;
        h = 0.45 + k * 0.2 + fine * 0.1;
        rough = 0.62 + (1 - k) * 0.18;
        normalStrength = 2.0;
      } else if (id === 'fabric_mattress') {
        const stripe = Math.sin(u * Math.PI * 16) > 0 ? 1 : 0;
        const weave = ((x + y) % 2) * 0.06;
        const stain = fbm(u, v, 4, 3, 563);
        const base = (stripe ? 148 : 124) - (stain > 0.62 ? (stain - 0.62) * 65 : 0);
        r = base * 0.94;
        g = base * 0.95;
        b = base * (stripe ? 0.98 : 1.04);
        h = 0.5 + weave + stain * 0.15;
        rough = 0.92;
        normalStrength = 1.6;
      } else if (id === 'fabric_blanket') {
        const weave = fbm(u, v, 24, 3, 601);
        const fold = fbm(u, v, 4, 3, 617);
        r = 62 + fold * 28 + weave * 10;
        g = 78 + fold * 32 + weave * 12;
        b = 88 + fold * 36 + weave * 12;
        h = 0.4 + fold * 0.4 + weave * 0.1;
        rough = 0.94;
        normalStrength = 2.5;
      } else if (id === 'asphalt_wet') {
        const grain = fbm(u, v, 24, 3, 653);
        const puddle = fbm(u, v, 3, 4, 677);
        const isPuddle = puddle > 0.56;
        const base = 34 + grain * 26 - (isPuddle ? 12 : 0);
        r = base * 0.95;
        g = base * 0.98;
        b = base * 1.05;
        h = isPuddle ? 0.25 : 0.45 + grain * 0.35;
        rough = isPuddle ? 0.14 : 0.72 - puddle * 0.22;
        normalStrength = 3.0;
      } else if (id === 'concrete_ceiling') {
        const n = fbm(u, v, 5, 4, 709);
        const leak = fbm(u, v, 3, 3, 733);
        const base = 114 + n * 24 - (leak > 0.62 ? (leak - 0.62) * 58 : 0);
        r = base * 0.94;
        g = base * 0.95;
        b = base * 0.90;
        h = 0.5 + n * 0.3;
        rough = 0.9;
        normalStrength = 2.0;
      } else if (id === 'tile_washroom') {
        const tiles = 8;
        const tu = (u * tiles) % 1;
        const tv = (v * tiles) % 1;
        const grout = tu < 0.05 || tv < 0.05;
        const grime = fbm(u, v, 5, 3, 769);
        if (grout) {
          r = 56;
          g = 62;
          b = 58;
          h = 0.15;
          rough = 0.95;
        } else {
          const base = 136 + grime * 22 - (v > 0.65 ? (v - 0.65) * 48 : 0);
          r = base * 0.86;
          g = base * 0.98;
          b = base * 0.96;
          h = 0.72 + grime * 0.05;
          rough = 0.28 + grime * 0.22;
        }
        normalStrength = 2.6;
      } else if (id === 'uniform_worker') {
        const weave = fbm(u, v, 24, 2, 811);
        const crease = fbm(u, v, 5, 3, 829);
        r = 56 + crease * 20 + weave * 8;
        g = 86 + crease * 24 + weave * 10;
        b = 118 + crease * 26 + weave * 12;
        h = 0.5 + crease * 0.25;
        rough = 0.84;
        normalStrength = 1.6;
      } else if (id === 'uniform_guard') {
        const weave = fbm(u, v, 24, 2, 863);
        const crease = fbm(u, v, 5, 3, 881);
        r = 32 + crease * 14 + weave * 6;
        g = 40 + crease * 16 + weave * 8;
        b = 56 + crease * 20 + weave * 8;
        h = 0.5 + crease * 0.25;
        rough = 0.78;
        normalStrength = 1.6;
      }

      height[idx] = h;
      albedo[p4] = clampByte(r);
      albedo[p4 + 1] = clampByte(g);
      albedo[p4 + 2] = clampByte(b);
      albedo[p4 + 3] = 255;

      const rb = clampByte(rough * 255);
      roughness[p4] = rb;
      roughness[p4 + 1] = rb;
      roughness[p4 + 2] = rb;
      roughness[p4 + 3] = 255;
    }
  }

  // Sobel normal map synthesis from tileable heightmap
  for (let y = 0; y < size; y++) {
    const ym1 = (y - 1 + size) % size;
    const yp1 = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm1 = (x - 1 + size) % size;
      const xp1 = (x + 1) % size;

      const tl = height[ym1 * size + xm1];
      const t = height[ym1 * size + x];
      const tr = height[ym1 * size + xp1];
      const l = height[y * size + xm1];
      const r = height[y * size + xp1];
      const bl = height[yp1 * size + xm1];
      const b = height[yp1 * size + x];
      const br = height[yp1 * size + xp1];

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * normalStrength;
      let ny = -dy * normalStrength;
      let nz = 1.0;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const p4 = (y * size + x) * 4;
      normal[p4] = clampByte((nx * 0.5 + 0.5) * 255);
      normal[p4 + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      normal[p4 + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      normal[p4 + 3] = 255;
    }
  }

  return {
    id,
    size,
    albedo: albedo.buffer,
    normal: normal.buffer,
    roughness: roughness.buffer,
  };
}

self.onmessage = (e: MessageEvent<WorkerBakeRequest>) => {
  const result = bakePbr(e.data.id, e.data.size);
  self.postMessage(result, [result.albedo, result.normal, result.roughness]);
};
