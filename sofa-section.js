/* Maison Studio · dimensions in metres, positive Z faces the sitter. */
(() => {
  'use strict';
  if (window.__sofaBooted) return;
  window.__sofaBooted = true;

  const THREE_URLS = [
    'build/three.min.js',
    'https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.min.js',
    'https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js',
    'https://unpkg.com/three@0.160.0/build/three.min.js'
  ];
  const FABRICS = [
    { id: 'oat', spec: 'Belgian Oat Linen · Slubbed natural weave · Matte architectural finish', name: 'Oat Linen', hex: '#D6C5AC', weave: 'linen', pillowA: ['#817F64', 'boucle'], pillowB: ['#854D3A', 'velvet'], piping: '#B9A48B' },
    { id: 'coral', spec: 'Terracotta Coral Weave · Warm textured linen · Contrasting ivory bouclé', name: 'Coral Weave', hex: '#C96D54', weave: 'linen', pillowA: ['#ECE2D0', 'boucle'], pillowB: ['#503B32', 'velvet'], piping: '#AB5843' },
    { id: 'sage', spec: 'Sage Heavy Bouclé · Looped nubby yarn · Tactile soft sheen', name: 'Sage Bouclé', hex: '#909980', weave: 'boucle', pillowA: ['#AE7052', 'twill'], pillowB: ['#E6DECA', 'linen'], piping: '#75816C' },
    { id: 'terra', spec: 'Sienna Twill · Diagonal tailored weave · Deep satin warmth', name: 'Terracotta Twill', hex: '#AF6248', weave: 'twill', pillowA: ['#D8BE98', 'boucle'], pillowB: ['#606951', 'velvet'], piping: '#945039' },
    { id: 'slate', spec: 'Slate Mohair Velvet · Dense directional pile · Soft grazing luster', name: 'Slate Velvet', hex: '#566271', weave: 'velvet', pillowA: ['#BE946C', 'twill'], pillowB: ['#DBCFB8', 'linen'], piping: '#465363' },
    { id: 'ivory', spec: 'Ivory Brushed Cotton · Crisp gallery weave · Warm tonal piping', name: 'Ivory Cotton', hex: '#E9DFCD', weave: 'cotton', pillowA: ['#9B7858', 'velvet'], pillowB: ['#586155', 'boucle'], piping: '#CBBDA6' }
  ];

  let THREE;
  const TAU = Math.PI * 2;
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const mix = (a, b, t) => a + (b - a) * t;
  function ease(a, b, v) {
    const t = clamp((v - a) / (b - a));
    return t * t * (3 - 2 * t);
  }
  const vec = (x, y, z) => new THREE.Vector3(x, y, z);
  function phaseFor(p) { return p < 0.16 ? 0 : p < 0.42 ? 1 : p < 0.66 ? 2 : 3; }

  async function loadThree(signal) {
    for (const url of THREE_URLS) {
      if (window.THREE?.REVISION === '160') return window.THREE;
      if (signal.aborted) return null;
      await new Promise(resolve => {
        const script = document.createElement('script');
        const finish = () => {
          clearTimeout(timer);
          signal.removeEventListener('abort', finish);
          script.onload = script.onerror = null;
          script.remove();
          resolve();
        };
        const timer = setTimeout(finish, 8000);
        script.onload = script.onerror = finish;
        signal.addEventListener('abort', finish, { once: true });
        script.src = url;
        document.head.append(script);
      });
    }
    return window.THREE?.REVISION === '160' ? window.THREE : null;
  }

  // Split only vertices shared by different projection axes. Smooth normals
  // survive at the chart boundaries, and no triangle interpolates between charts.
  function applyWorldUVs(geo, tilesPerMeter = 3.8, verticalGrain = false) {
    const p = geo.attributes.position, n = geo.attributes.normal;
    const indices = geo.index?.array;
    const count = indices ? indices.length : p.count;
    const positions = [], normals = [], uvs = [], faces = [], charts = new Map();
    const a = vec(), b = vec(), c = vec();
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(p, indices ? indices[i] : i);
      b.fromBufferAttribute(p, indices ? indices[i + 1] : i + 1).sub(a);
      c.fromBufferAttribute(p, indices ? indices[i + 2] : i + 2).sub(a);
      b.cross(c);
      const ax = Math.abs(b.x), ay = Math.abs(b.y), az = Math.abs(b.z);
      const axis = ax > ay && ax > az ? 0 : ay > az ? 1 : 2;
      const sign = (axis === 0 ? b.x : axis === 1 ? b.y : b.z) < 0 ? -1 : 1;
      for (let j = i; j < i + 3; j++) {
        const id = indices ? indices[j] : j;
        const key = id * 6 + axis * 2 + (sign > 0 ? 1 : 0);
        let dst = charts.get(key);
        if (dst === undefined) {
          dst = positions.length / 3;
          charts.set(key, dst);
          const x = p.getX(id), y = p.getY(id), z = p.getZ(id);
          positions.push(x, y, z);
          normals.push(n.getX(id), n.getY(id), n.getZ(id));
          const u = (axis === 0 ? -z : x) * sign;
          const v = axis === 1 ? -z : y;
          if (verticalGrain && axis !== 1) uvs.push(v * tilesPerMeter, -u * tilesPerMeter);
          else uvs.push(u * tilesPerMeter, v * tilesPerMeter);
        }
        faces.push(dst);
      }
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(faces);
    return geo;
  }

  function surface(positions, faces) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(faces);
    geo.computeVertexNormals();
    return geo;
  }

  // A closed horizontal loft, with a single vertex at each pole.
  function loft(rings, slices, point) {
    const positions = [], faces = [];
    rings.forEach(([radius, level], row) => {
      const pole = row === 0 || row === rings.length - 1;
      const start = positions.length / 3;
      for (let i = 0; i < (pole ? 1 : slices); i++) {
        point(radius, level, TAU * i / slices).toArray(positions, positions.length);
      }
      if (!row) return;
      for (let i = 0; i < slices; i++) {
        const j = (i + 1) % slices;
        if (row === 1) faces.push(0, start + i, start + j);
        else if (pole) faces.push(start, start - slices + j, start - slices + i);
        else {
          const prev = start - slices;
          faces.push(prev + i, start + i, start + j, prev + i, start + j, prev + j);
        }
      }
    });
    return surface(positions, faces);
  }

  function cushionPoint(w, h, d, opts) {
    const { crown = 0.025, dip = 0, waterfall = 0, exponent = 5.2, arm = 0 } = opts;
    return (radius, level, angle) => {
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const norm = (Math.abs(cos) ** exponent + Math.abs(sin) ** exponent) ** (-1 / exponent);
      const u = radius * cos * norm, v = radius * sin * norm;
      const face = Math.max(0, (1 - u * u) * (1 - v * v));
      const top = Math.max(0, level);
      const corner = (Math.abs(u * v) ** 4) * Math.exp(-((Math.abs(u) - Math.abs(v)) ** 2) / 0.008);
      let x = w * u * (1 - 0.035 * corner) / 2;
      let y = h * level / 2 + crown * level * face;
      y -= top * (dip * Math.exp(-5 * u * u - 7 * (v + 0.12) ** 2) + waterfall * Math.max(v, 0) ** 3);
      y -= 0.008 * top * corner;
      if (arm) {
        const up = (level + 1) / 2;
        x += arm * (0.044 * up + 0.018 * Math.sin(Math.PI * up) + 0.013 * v);
        y += up * (0.123 * ((1 - v) / 2) ** 1.7 - 0.025 * arm * u);
      }
      return vec(x, y, d * v * (1 - 0.024 * corner) / 2);
    };
  }

  const shoulderRadius = 0.915;
  function sculptedCushion(w, h, d, opts = {}) {
    const point = cushionPoint(w, h, d, opts);
    const rings = [];
    for (let i = 0; i <= 14; i++) rings.push([shoulderRadius * i / 14, -1]);
    for (let i = 1; i <= 24; i++) {
      const a = -Math.PI / 2 + Math.PI * i / 24;
      rings.push([shoulderRadius + (1 - shoulderRadius) * Math.cos(a), Math.sin(a)]);
    }
    for (let i = 13; i >= 0; i--) rings.push([shoulderRadius * i / 14, 1]);
    return applyWorldUVs(loft(rings, 104, point));
  }

  function tube(points, radius) {
    const curve = new THREE.CatmullRomCurve3(points, true);
    return applyWorldUVs(new THREE.TubeGeometry(curve, points.length * 2, radius, 8, true));
  }
  function welt(w, h, d, opts, level) {
    const point = cushionPoint(w, h, d, opts);
    const radius = shoulderRadius + (1 - shoulderRadius) * Math.sqrt(1 - level * level);
    return tube(Array.from({ length: 96 }, (_, i) => point(radius, level, TAU * i / 96)), 0.0105);
  }

  // Two cloth panels share their perimeter stitches. The ears sit proud while
  // the seam pulls inward halfway along each edge.
  function throwPillow(w, h, depth, hand) {
    const positions = [], faces = [], edge = new Map(), steps = 36;
    for (const side of [1, -1]) {
      const grid = [];
      for (let j = 0; j <= steps; j++) {
        for (let i = 0; i <= steps; i++) {
          const key = i + j * (steps + 1);
          if (side === -1 && edge.has(key)) { grid.push(edge.get(key)); continue; }
          const u = 2 * i / steps - 1, v = 2 * j / steps - 1;
          const inside = Math.max(0, (1 - u * u) * (1 - v * v));
          const ear = Math.abs(u * v) ** 3;
          const x = w * u * (0.93 + 0.07 * v * v) / 2;
          const y = h * (v * (0.90 + 0.10 * u * u) - 0.045 * (1 - u * u) + hand * 0.026 * u) / 2;
          const fold = Math.cos(24 * (u + hand * 0.73 * v)) * ear * 0.09;
          const z = side * depth * inside ** 0.54 * (1 + fold - 0.12 * v) / 2 - 0.021 * ear;
          const id = positions.length / 3;
          grid.push(id);
          if (!inside) edge.set(key, id);
          positions.push(x, y, z);
        }
      }
      for (let j = 0; j < steps; j++) {
        for (let i = 0; i < steps; i++) {
          const k = i + j * (steps + 1);
          const a = grid[k], b = grid[k + 1], c = grid[k + steps + 1], d = grid[k + steps + 2];
          if (side > 0) faces.push(a, b, d, a, d, c);
          else faces.push(a, d, b, a, c, d);
        }
      }
    }
    return applyWorldUVs(surface(positions, faces));
  }

  function turned(profile, segments = 80, deform = null, scale = 3.8, verticalGrain = false) {
    const geo = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), segments);
    if (deform) {
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const factor = deform(Math.atan2(x, z), y);
        pos.setXYZ(i, x * factor, y, z * factor);
      }
      geo.computeVertexNormals();
      // The lathe duplicates its meridian for UVs. Average both normals after fluting.
      const normals = geo.attributes.normal, last = segments * profile.length;
      for (let j = 0; j < profile.length; j++) {
        const n = vec().fromBufferAttribute(normals, j).add(vec().fromBufferAttribute(normals, last + j)).normalize();
        normals.setXYZ(j, n.x, n.y, n.z);
        normals.setXYZ(last + j, n.x, n.y, n.z);
      }
    }
    return applyWorldUVs(geo, scale, verticalGrain);
  }

  // The same periodic height field drives all three fabric maps. Sample its
  // neighbours across tile boundaries for the Sobel tangent-space normal.
  function makeMaps(kind, anisotropy) {
    const size = 512, mask = size - 1;
    const height = new Float32Array(size * size);
    const color = new Uint8Array(size * size * 4);
    const relief = new Uint8Array(color.length), rough = new Uint8Array(color.length);
    const wood = kind === 'walnut', stone = kind === 'stone';
    for (let y = 0; y < size; y++) {
      const v = TAU * y / size;
      for (let x = 0; x < size; x++) {
        const u = TAU * x / size, i = y * size + x;
        let hash = Math.imul(i + 1, 0x45d9f3b);
        hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
        const fuzz = ((hash >>> 0) / 4294967296 - 0.5);
        const slub = Math.sin(u * 3 + Math.sin(v * 2)) * Math.cos(v * 7 - u);
        let h, dye;
        if (wood) {
          const band = 22 * v + 2 * Math.sin(u + 1.3 * Math.sin(v)) + 0.6 * Math.sin(3 * u - v);
          h = 0.24 * Math.sin(band) + 0.15 * Math.sin(3 * band) + 0.08 * Math.sin(107 * v + 2 * Math.sin(u));
          dye = 170 + 56 * h + 8 * slub + 6 * fuzz;
        } else if (stone) {
          const vein = 8 * v + 2 * u + 1.5 * Math.sin(2 * u - v) + 0.8 * Math.sin(5 * u + v);
          h = 0.38 * Math.max(0, Math.cos(vein)) ** 7 + 0.12 * slub + 0.22 * fuzz;
          dye = 246 - 40 * h - 7 * Math.cos(vein);
        } else {
          const warp = 96 * u + 0.5 * Math.sin(3 * v + u);
          const weft = 80 * v + 0.6 * Math.sin(2 * u - v);
          const over = 0.5 + 0.48 * Math.cos(0.5 * warp + (kind === 'twill' ? weft * 0.25 : 0.5 * weft));
          const threads = over * Math.cos(warp) + (1 - over) * Math.cos(weft);
          h = 0.59 * threads + 0.22 * slub + 0.13 * fuzz;
          if (kind === 'linen') h += 0.32 * Math.max(0, Math.cos(13 * u + Math.sin(v))) ** 6 * (0.6 + 0.4 * slub);
          if (kind === 'boucle' || kind === 'wool') {
            const loop = Math.hypot(Math.sin(13 * u + Math.sin(5 * v)), Math.sin(16 * v + Math.cos(4 * u)));
            h = 0.64 * h + 0.64 * Math.exp(-19 * (loop - 0.65) ** 2);
          }
          if (kind === 'twill') h += 0.34 * Math.cos(32 * u - 40 * v);
          if (kind === 'velvet') h = 0.12 * threads + 0.30 * fuzz + 0.24 * Math.sin(4 * v + Math.sin(3 * u)) + 0.12 * Math.cos(79 * u + Math.sin(v));
          if (kind === 'cotton') h = 0.38 * threads + 0.09 * slub + 0.14 * fuzz;
          dye = 237 + h * (kind === 'wool' ? 34 : 22) + 6 * fuzz;
        }
        height[i] = h;
        const k = i * 4;
        color[k] = clamp(dye + (wood ? 17 : 0), 0, 255);
        color[k + 1] = clamp(dye, 0, 255);
        color[k + 2] = clamp(dye - (wood ? 24 : stone ? 4 : 0), 0, 255);
        rough[k] = rough[k + 1] = rough[k + 2] = clamp(229 - 25 * h + 10 * fuzz, 0, 255);
        color[k + 3] = rough[k + 3] = 255;
      }
    }
    const at = (x, y) => height[(y & mask) * size + (x & mask)];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const k = (y * size + x) * 4;
        if (wood) {
          relief[k] = relief[k + 1] = relief[k + 2] = clamp(128 + height[k / 4] * 100, 0, 255);
        } else {
          const tl = at(x - 1, y + 1), tr = at(x + 1, y + 1);
          const bl = at(x - 1, y - 1), br = at(x + 1, y - 1);
          const nx = (tl + 2 * at(x - 1, y) + bl - tr - 2 * at(x + 1, y) - br) * 0.31;
          const ny = (bl + 2 * at(x, y - 1) + br - tl - 2 * at(x, y + 1) - tr) * 0.31;
          const length = Math.hypot(nx, ny, 1);
          relief[k] = 127.5 * (1 + nx / length);
          relief[k + 1] = 127.5 * (1 + ny / length);
          relief[k + 2] = 127.5 * (1 + 1 / length);
        }
        relief[k + 3] = 255;
      }
    }
    function texture(bytes, srgb = false) {
      const t = new THREE.DataTexture(bytes, size, size);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = anisotropy;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    }
    return { map: texture(color, true), roughnessMap: texture(rough), [wood ? 'bumpMap' : 'normalMap']: texture(relief) };
  }

  function makeEnvScene() {
    const env = new THREE.Scene();
    env.background = new THREE.Color('#99958D');
    function softbox(color, intensity, w, h, x, y, z) {
      const material = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide });
      material.color.multiplyScalar(intensity);
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
      panel.position.set(x, y, z);
      panel.lookAt(0, 0, 0);
      env.add(panel);
    }
    softbox('#FFF5E7', 4.2, 5, 3, -3.4, 2.8, 2.3);
    softbox('#FFFBF2', 3, 5.4, 3.8, 0, 4, -0.4);
    softbox('#DCE9FF', 1.6, 2.6, 3, 4, 1.4, 0);
    softbox('#DEBB95', 0.7, 5, 4, 0, -2.8, 0.3);
    return env;
  }

  function disposeTree(root) {
    const geometries = new Set(), materials = new Set();
    root.traverse(obj => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) materials.add(obj.material);
      obj.shadow?.dispose();
    });
    geometries.forEach(g => g.dispose());
    materials.forEach(m => m.dispose());
  }

  // A milled or bound edge: horizontal rings with a constant corner radius in metres.
  function slab(w, d, layers, corner, tiles) {
    const positions = [], faces = [], slices = 48;
    for (let row = 0; row < layers.length; row++) {
      const [inset, y] = layers[row];
      const r = Math.max(0.002, corner - inset);
      for (let i = 0; i < slices; i++) {
        const quadrant = Math.floor(i / 12);
        const a = (quadrant + (i % 12) / 11) * Math.PI / 2;
        const x = (quadrant === 0 || quadrant === 3 ? 1 : -1) * (w / 2 - inset - r);
        const z = (quadrant < 2 ? 1 : -1) * (d / 2 - inset - r);
        positions.push(x + r * Math.cos(a), y, z + r * Math.sin(a));
        if (row) {
          const prev = (row - 1) * slices, j = (i + 1) % slices;
          faces.push(prev + i, prev + slices + i, prev + slices + j, prev + i, prev + slices + j, prev + j);
        }
      }
    }
    const end = (layers.length - 1) * slices;
    for (const top of [false, true]) {
      const center = positions.length / 3;
      positions.push(0, layers[top ? layers.length - 1 : 0][1], 0);
      for (let i = 0; i < slices; i++) {
        const j = (i + 1) % slices;
        if (top) faces.push(center, end + j, end + i);
        else faces.push(center, i, j);
      }
    }
    return applyWorldUVs(surface(positions, faces), tiles);
  }

  function radialTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 127);
    for (const [offset, alpha] of [[0, 1], [0.27, 0.92], [0.54, 0.58], [0.78, 0.16], [1, 0]]) {
      gradient.addColorStop(offset, 'rgba(255,255,255,' + alpha + ')');
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
  }

  // Linear masks: the green channel drives the window's alpha, the red channel seat AO.
  function maskTexture(size, sample) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d'), pixels = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = 4 * (x + y * size);
        const value = 255 * clamp(sample((x + 0.5) / size, 1 - (y + 0.5) / size));
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
        pixels.data[i + 3] = 255;
      }
    }
    ctx.putImageData(pixels, 0, 0);
    return new THREE.CanvasTexture(canvas);
  }

  function cyclorama(scene, textures) {
    // Unbroken floor, quarter-round cove and wall. Side returns bend towards the camera.
    const profile = [[6, 0], [4, 0], [2, 0], [0, 0], [-1.75, 0]];
    for (let j = 1; j <= 16; j++) {
      const a = Math.PI * j / 32;
      profile.push([-1.75 - 0.6 * Math.sin(a), 0.6 * (1 - Math.cos(a))]);
    }
    for (let j = 1; j <= 20; j++) profile.push([-2.35, 0.6 + 3.9 * j / 20]);
    const plaster = new THREE.Color('#F4EDE0'), field = new THREE.Color('#FAF4E9'), tint = new THREE.Color();
    const positions = [], faces = [], colors = [], uvs = [], cols = 81;
    profile.forEach(([depth, y], row) => {
      for (let col = 0; col < cols; col++) {
        const x = 12 * (col / (cols - 1) - 0.5);
        const z = depth + 1.45 * ease(2.1, 6, Math.abs(x)) * (1 - ease(-1.75, 1.8, depth));
        const radius = Math.hypot(x / 6, (y - 1.1) / 3.4, Math.max(0, depth) / 6);
        const fade = 1 - ease(0.42, 1, radius);
        tint.copy(field).lerp(plaster, fade);
        // A little reflected warmth pools at the foot of the plaster sweep.
        tint.multiplyScalar(1 - 0.068 * fade * Math.exp(-y * 1.5 - ((depth + 2) / 1.8) ** 2));
        positions.push(x, y - 0.003 * (1 - ease(0, 0.6, y)), z);
        colors.push(tint.r, tint.g, tint.b, fade);
        // Oblique parallel projection keeps the window continuous through the cove.
        uvs.push(0.5 + (x + 1.45 - 0.64 * y + 0.38 * z) / 5.4, (y + 0.68 * (z + 2.35) + 0.7) / 4.8);
        if (row && col) {
          const i = row * cols + col;
          faces.push(i - cols - 1, i - cols, i, i - cols - 1, i, i - 1);
        }
      }
    });
    const geo = surface(positions, faces);
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const gobo = maskTexture(512, (u, v) => {
      const border = ease(0.04, 0.16, u) * (1 - ease(0.83, 0.97, u)) * ease(0.02, 0.17, v) * (1 - ease(0.82, 0.99, v));
      const mullion = 0.38 + 0.62 * ease(0.004, 0.037, Math.abs(u - 0.46));
      const transom = 0.6 + 0.4 * ease(0.006, 0.045, Math.abs(v - 0.69));
      return border * mullion * transom;
    });
    textures.push(gobo);
    const plasterMat = new THREE.MeshBasicMaterial({ transparent: true, vertexColors: true, toneMapped: false, depthWrite: false });
    const washMat = new THREE.MeshBasicMaterial({
      alphaMap: gobo, transparent: true, opacity: 0.78, vertexColors: true,
      depthWrite: false, toneMapped: false
    });
    washMat.color.setRGB(1.24, 1.10, 0.97);
    for (const [material, order] of [[plasterMat, -6], [washMat, -5]]) {
      const sheet = new THREE.Mesh(geo, material);
      sheet.renderOrder = order;
      scene.add(sheet);
    }
  }

  function oliveSprigs(vessel) {
    const bark = new THREE.MeshStandardMaterial({ color: '#62533D', roughness: 0.96 });
    const foliage = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.91 });
    // A lanceolate blade with a folded midrib, bowed tip and a slight twist.
    const vertices = [0, 0, 0], indices = [], uv = [0.5, 0];
    for (let row = 1; row < 10; row++) {
      const t = row / 10, width = 0.19 * Math.sin(Math.PI * t) ** 0.84;
      for (const across of [-1, 0, 1]) {
        vertices.push(across * width + 0.06 * t * t, t,
          0.16 * Math.sin(Math.PI * t) - 0.1 * t * t + width * (0.28 * across * t - 0.33 * Math.abs(across)));
        uv.push((across + 1) / 2, t);
      }
      const a = 1 + 3 * (row - 1);
      for (let k = a; k < a + 2; k++) {
        if (row === 1) indices.push(0, k + 1, k);
        else indices.push(k - 3, k - 2, k + 1, k - 3, k + 1, k);
      }
    }
    vertices.push(0.06, 1, -0.1);
    uv.push(0.5, 1);
    indices.push(25, 26, 28, 26, 27, 28);
    const blade = surface(vertices, indices);
    blade.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const leaves = new THREE.InstancedMesh(blade, foliage, 30);
    const pose = new THREE.Object3D(), up = vec(0, 1, 0);
    const palette = ['#727B5D', '#92977A', '#616B52', '#A4A58A'].map(c => new THREE.Color(c));
    let leaf = 0;
    [[-0.105, 0.51, -0.036], [0.115, 0.43, 0.043], [0.016, 0.55, -0.083]].forEach(([x, y, z], stem) => {
      const curve = new THREE.CatmullRomCurve3([
        vec(0, 0.15, 0), vec(x * 0.09, 0.215, z * 0.1), vec(x * 0.31, y * 0.64, z * 0.48),
        vec(x * 0.68, y * 0.86, z * 0.8 + 0.013), vec(x, y, z)
      ]);
      const twig = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.0018, 6, false), bark);
      twig.castShadow = true;
      vessel.add(twig);
      for (let pair = 0; pair < 5; pair++) {
        for (const side of [-1, 1]) {
          const t = 0.34 + pair * 0.145 + side * 0.014;
          const a = 0.46 + stem * 1.91 + pair * 1.37 + (side < 0 ? Math.PI : 0);
          pose.position.copy(curve.getPointAt(t));
          pose.quaternion.setFromUnitVectors(up, vec(Math.cos(a), 0.30 + 0.65 * t, Math.sin(a)).normalize());
          pose.rotateY(a * 0.8 + side * 0.45);
          pose.scale.setScalar((0.068 - 0.024 * t) * (1 + 0.08 * side));
          pose.updateMatrix();
          leaves.setMatrixAt(leaf, pose.matrix);
          leaves.setColorAt(leaf, palette[(leaf + stem) % palette.length]);
          leaf++;
        }
      }
    });
    leaves.castShadow = true;
    vessel.add(leaves);
  }

  function buildStudio(scene, renderer, maps, textures) {
    const parts = [], contacts = [];
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const mapsFor = kind => {
      if (!maps.has(kind)) maps.set(kind, makeMaps(kind, anisotropy));
      return maps.get(kind);
    };
    const mesh = (parent, geometry, material, x = 0, y = 0, z = 0) => {
      const object = new THREE.Mesh(geometry, material);
      object.position.set(x, y, z);
      object.castShadow = object.receiveShadow = true;
      parent.add(object);
      return object;
    };
    function assemble(object, offset, start, end) {
      parts.push({ object, to: object.position.clone(), offset, start, end });
      return object;
    }
    function fabric(material, color, weave) {
      Object.assign(material, mapsFor(weave));
      material.color.set(color);
      material.roughness = weave === 'velvet' ? 0.75 : 0.96;
      material.sheen = 1;
      material.sheenRoughness = weave === 'velvet' ? 0.45 : weave === 'boucle' ? 0.78 : 0.72;
      const lustre = { linen: 0.54, boucle: 0.58, twill: 0.62, velvet: 0.74, cotton: 0.52 };
      material.sheenColor.set(color).lerp(new THREE.Color('#F4E9D8'), 0.27).multiplyScalar(lustre[weave]);
      material.normalScale.setScalar(weave === 'velvet' ? 0.32 : weave === 'boucle' ? 0.76 : 0.61);
      material.envMapIntensity = 0.52;
      material.needsUpdate = true;
    }
    const upholstery = new THREE.MeshPhysicalMaterial(), piping = upholstery.clone();
    const pillowA = upholstery.clone(), pillowB = upholstery.clone();
    // A second UV set follows the seat footprint independently of the tiled weave.
    const crevices = maskTexture(256, (u, v) => {
      const ends = ease(0.015, 0.13, v) * (1 - ease(0.85, 0.99, v));
      const center = 0.78 * ends * (1 - ease(0, 0.065, u));
      const arm = 0.73 * ends * ease(0.908, 0.99, u);
      const back = 0.78 * (1 - ease(0.15, 0.255, v)) * ease(0, 0.09, u) * (1 - ease(0.89, 1, u));
      return (1 - center) * (1 - arm) * (1 - back);
    });
    crevices.channel = 1;
    textures.push(crevices);
    const seatCloth = new THREE.MeshPhysicalMaterial({ aoMap: crevices });
    function dress(fab) {
      fabric(upholstery, fab.hex, fab.weave);
      fabric(seatCloth, fab.hex, fab.weave);
      fabric(piping, fab.piping, fab.weave);
      fabric(pillowA, ...fab.pillowA);
      fabric(pillowB, ...fab.pillowB);
    }
    dress(FABRICS[0]);
    const walnut = new THREE.MeshStandardMaterial({
      color: '#886447', ...mapsFor('walnut'), bumpScale: 0.0009, roughness: 0.56
    });
    // Closely spaced machining marks run around the turned brass sleeve.
    const brush = new Uint8Array(256 * 4);
    for (let i = 0; i < 256; i++) {
      const a = TAU * i / 256;
      const value = 221 + 19 * Math.sin(61 * a) + 11 * Math.cos(27 * a + Math.sin(7 * a));
      brush.set([value, value, value, 255], i * 4);
    }
    const brushedRoughness = new THREE.DataTexture(brush, 1, 256);
    brushedRoughness.wrapT = THREE.RepeatWrapping;
    brushedRoughness.magFilter = THREE.LinearFilter;
    brushedRoughness.minFilter = THREE.LinearMipmapLinearFilter;
    brushedRoughness.generateMipmaps = brushedRoughness.needsUpdate = true;
    textures.push(brushedRoughness);
    const brass = new THREE.MeshStandardMaterial({ color: 0xCFA45E, metalness: 0.88, roughness: 0.24, roughnessMap: brushedRoughness });
    const stone = new THREE.MeshStandardMaterial({ color: 0xE7DEC9, ...mapsFor('stone'), roughness: 0.8, normalScale: new THREE.Vector2(0.24, 0.24) });
    const ceramic = new THREE.MeshStandardMaterial({ color: 0x3D3A36, roughness: 0.88, ...mapsFor('stone'), normalScale: new THREE.Vector2(0.16, 0.16) });

    const radial = radialTexture();
    textures.push(radial);
    function wash(parent, w, d, x, y, z, color, opacity, order) {
      const mat = new THREE.MeshBasicMaterial({ map: radial, color, opacity, transparent: true, depthWrite: false, toneMapped: false });
      const plane = mesh(parent, new THREE.PlaneGeometry(w, d), mat, x, y, z);
      plane.rotation.x = -Math.PI / 2;
      plane.castShadow = plane.receiveShadow = false;
      plane.renderOrder = order;
      return plane;
    }
    cyclorama(scene, textures);
    wash(scene, 4.85, 3.25, 0.15, 0.001, 0.08, '#74614C', 0.18, -4);
    wash(scene, 3.45, 1.75, 0, 0.002, 0, '#69523D', 0.32, -3);
    const wool = new THREE.MeshStandardMaterial({ color: '#C6B193', ...mapsFor('wool'), roughness: 1, normalScale: new THREE.Vector2(0.75, 0.75) });
    const rug = mesh(scene, slab(3.8, 2.5, [[0.016,-0.009],[0.003,-0.007],[0,0],[0.006,0.007],[0.02,0.009]], 0.072, 1.75), wool, 0.15, 0.009, 0.08);
    // The flattened bound cords sit just proud of the wool pile.
    function binding(inset, radius, color) {
      const pts = [];
      const w = 1.9 - inset, d = 1.25 - inset, r = 0.052;
      for (let q = 0; q < 4; q++) {
        const cx = q === 0 || q === 3 ? w - r : -w + r, cz = q < 2 ? d - r : -d + r;
        for (let k = 0; k < 9; k++) {
          const a = (q + k / 8) * Math.PI / 2;
          pts.push(vec(cx + r * Math.cos(a), 0, cz + r * Math.sin(a)));
        }
      }
      // Linear stretches stay straight beside the long woven selvages.
      const path = new THREE.CurvePath();
      pts.forEach((p, i) => path.add(new THREE.LineCurve3(p, pts[(i + 1) % pts.length])));
      const geo = new THREE.TubeGeometry(path, 700, radius, 6, true);
      geo.scale(1, 0.36, 1);
      mesh(rug, applyWorldUVs(geo, 2), new THREE.MeshStandardMaterial({ ...mapsFor('wool'), color, roughness: 1 }), 0, 0.009, 0);
    }
    binding(0.029, 0.005, '#AF9678');
    binding(0.058, 0.0035, '#D7C3A6');
    // Mirror floor AO on the upper, opaque receiver at its actual elevation.
    const footprint = wash(scene, 3.12, 1.64, 0, 0.0183, 0, '#624933', 0.32, -2);

    const sofa = new THREE.Group();
    scene.add(sofa);
    function pad(w, h, d, opts, x, y, z, offset, start, end, seamed = false) {
      const padMesh = mesh(sofa, sculptedCushion(w, h, d, opts), upholstery, x, y, z);
      if (seamed) {
        for (const level of [-0.71, 0.71]) mesh(padMesh, welt(w, h, d, opts, level), piping);
      }
      return assemble(padMesh, offset, start, end);
    }
    // Continuous walnut reveal runs underneath the tailored floating apron.
    const rail = mesh(sofa, slab(2.30, 0.91, [[0.018,-0.022],[0.004,-0.017],[0,0.008],[0.005,0.019],[0.017,0.022]], 0.11, 1.45), walnut, 0, 0.16, 0);
    assemble(rail, vec(0, 0.01, 0.45), 0.055, 0.235);
    pad(2.46, 0.16, 1.04, { crown: 0.008, exponent: 8 }, 0, 0.251, 0, vec(0, 0.05, 0.67), 0.075, 0.256);
    const panel = pad(2.34, 0.145, 0.53, { crown: 0.012, exponent: 7 }, 0, 0.501, -0.439, vec(0, 0.23, -0.83), 0.099, 0.282);
    panel.rotation.x = Math.PI / 2 - 0.14;
    for (const side of [-1, 1]) {
      pad(0.235, 0.36, 1.015, { arm: side, crown: 0.037, exponent: 4.6 },
        side * 1.095, 0.399, -0.003, vec(side * 0.82, 0.08, 0), 0.113 + side * 0.009, 0.295 + side * 0.009);
      const seat = pad(0.994, 0.159, 0.805, { crown: 0.026, dip: 0.018, waterfall: 0.015 },
        side * 0.5, 0.394, 0.096, vec(side * 0.23, 0.64, 0.26), 0.14 + side * 0.009, 0.321 + side * 0.009, true);
      const pos = seat.geometry.attributes.position, seatUV = [];
      for (let i = 0; i < pos.count; i++) seatUV.push(0.5 + side * pos.getX(i) / 0.994, 0.5 + pos.getZ(i) / 0.805);
      seat.geometry.setAttribute('uv1', new THREE.Float32BufferAttribute(seatUV, 2));
      seat.material = seatCloth;
      const back = pad(1.008, 0.174, 0.458, { crown: 0.049, dip: 0.011, exponent: 4.5 },
        side * 0.509, 0.628, -0.269, vec(side * 0.24, 0.77, -0.23), 0.163 + side * 0.01, 0.348 + side * 0.01, true);
      back.rotation.x = Math.PI / 2 - 0.24;
      back.rotation.z = side * 0.014;
    }

    const legProfile = [[0,0.023],[0.020,0.023],[0.0215,0.03],[0.023,0.055],[0.032,0.111],[0.034,0.133],[0.031,0.145],[0.031,0.158],[0,0.158]];
    const ferruleProfile = [[0,0],[0.0178,0],[0.0202,0.002],[0.0215,0.026],[0.0212,0.031],[0.0202,0.032],[0,0.032]];
    const legGeo = turned(legProfile, 48, null, 2, true);
    const shoeGeo = turned(ferruleProfile, 48);
    for (const [x, z] of [[-1.025,0.374],[1.025,0.374],[-1.025,-0.374],[1.025,-0.374],[0,-0.075]]) {
      const foot = new THREE.Group();
      sofa.add(foot);
      const angle = x ? Math.PI / 30 : 0;
      const inward = vec(-Math.sign(x), 0, -Math.sign(z) * 0.7).normalize();
      const axis = vec(inward.x * Math.sin(angle), Math.cos(angle), inward.z * Math.sin(angle));
      foot.quaternion.setFromUnitVectors(vec(0, 1, 0), axis);
      foot.position.set(x, 0.018, z);
      mesh(foot, legGeo, walnut);
      // Cut the base of the angled brass shoe parallel with the rug.
      const shoe = shoeGeo.clone(), positions = shoe.attributes.position;
      for (let i = 0; i < positions.count; i++) {
        if (positions.getY(i) > 0.003) continue;
        const local = vec().fromBufferAttribute(positions, i);
        const worldY = local.clone().applyQuaternion(foot.quaternion).y;
        positions.setY(i, local.y + (local.y - worldY) / axis.y);
      }
      mesh(foot, shoe, brass);
      assemble(foot, vec(Math.sign(x) * 0.33, 0, Math.sign(z) * 0.23), 0.042, 0.213);
      for (const y of [0.003, 0.0186]) {
        const spot = wash(scene, 0.15, 0.101, x, y, z, '#574332', 0.41, -1);
        contacts.push({ spot, foot });
      }
    }
    shoeGeo.dispose();

    for (const side of [-1, 1]) {
      const size = side < 0 ? 0.398 : 0.35;
      const pillow = mesh(sofa, throwPillow(size, size * 1.03, 0.177, side), side < 0 ? pillowA : pillowB,
        side * 0.797, 0.622, side < 0 ? -0.058 : -0.076);
      pillow.rotation.set(-0.23, -side * 0.27, -side * 0.20);
      assemble(pillow, vec(side * 0.75, 0.61, 0.52), 0.196 + side * 0.008, 0.381 + side * 0.008);
    }
    const bolster = mesh(sofa, turned([[0,-0.158],[0.016,-0.163],[0.048,-0.168],[0.071,-0.165],
      [0.084,-0.152],[0.088,-0.132],[0.09,0],[0.088,0.132],[0.084,0.152],
      [0.071,0.165],[0.048,0.168],[0.016,0.163],[0,0.158]], 96,
      (a, y) => 1 + 0.035 * ease(0.115, 0.165, Math.abs(y)) * Math.cos(a * 14)), pillowA, 0.846, 0.549, 0.192);
    bolster.rotation.set(1.49, 0.08, 0.13);
    for (const y of [-0.148, 0.148]) {
      const loop = Array.from({ length: 64 }, (_, i) => vec(0.085 * Math.cos(TAU * i / 64), y, 0.085 * Math.sin(TAU * i / 64)));
      mesh(bolster, tube(loop, 0.0037), pillowB);
    }
    assemble(bolster, vec(0.48, 0.45, 0.64), 0.217, 0.40);

    const table = new THREE.Group();
    scene.add(table);
    table.position.set(1.62, 0.018, -0.15);
    const tableAO = wash(scene, 0.83, 0.76, 1.62, 0.0185, -0.15, '#715A44', 0.36, -1);
    mesh(table, turned([[0,0],[0.132,0],[0.144,0.012],[0.15,0.032],[0.149,0.087],
      [0.137,0.307],[0.130,0.365],[0.128,0.385],[0,0.385]], 256,
      (a, y) => 1 - 0.057 * (0.5 + 0.5 * Math.cos(32 * a)) * ease(0, 0.028, y), 1.9), stone);
    mesh(table, turned([[0,0.368],[0.229,0.368],[0.253,0.378],[0.265,0.392],[0.265,0.409],[0.258,0.417],[0.243,0.42],[0,0.42]], 112, null, 1.9), stone);
    // The mouth turns back into the vessel, leaving a dark, hollow interior.
    const vessel = mesh(table, turned([[0,0],[0.054,0],[0.059,0.008],[0.064,0.018],[0.080,0.048],
      [0.085,0.080],[0.082,0.108],[0.071,0.134],[0.050,0.154],[0.039,0.17],
      [0.038,0.188],[0.041,0.194],[0.041,0.199],[0.033,0.2],[0.031,0.194],[0.031,0.17],
      [0.038,0.148],[0.06,0.115],[0.06,0.055],[0,0.031]], 96), ceramic, -0.083, 0.42, -0.048);
    oliveSprigs(vessel);

    const book = new THREE.Group();
    table.add(book);
    book.position.set(0.089, 0.42, 0.052);
    book.rotation.y = -0.22;
    const linen = new THREE.MeshStandardMaterial({
      ...mapsFor('linen'), color: '#694438', roughness: 0.93, normalScale: new THREE.Vector2(0.42, 0.42)
    });
    const pages = new THREE.MeshStandardMaterial({ color: '#E9D9B9', roughness: 0.96 });
    const board = slab(0.156, 0.215, [[0,0],[0,0.0032]], 0.003, 5);
    mesh(book, board, linen);
    mesh(book, slab(0.150, 0.208, [[0,0],[0,0.016]], 0.003, 1), pages, 0, 0.0032);
    mesh(book, board, linen, 0, 0.0192);
    mesh(book, new THREE.BoxGeometry(0.004, 0.016, 0.212), linen, -0.076, 0.0112);
    // A small foil-stamped arch printed into the cloth cover.
    const foil = new THREE.MeshStandardMaterial({ color: '#BFA781', metalness: 0.38, roughness: 0.69 });
    const stamp = new THREE.Shape();
    stamp.moveTo(-0.030, -0.031);
    stamp.lineTo(-0.030, 0.01);
    stamp.absarc(0, 0.01, 0.030, Math.PI, 0, true);
    stamp.lineTo(0.030, -0.031);
    stamp.lineTo(0.028, -0.031);
    stamp.lineTo(0.028, 0.01);
    stamp.absarc(0, 0.01, 0.028, 0, Math.PI, false);
    stamp.lineTo(-0.028, -0.031);
    stamp.closePath();
    mesh(book, new THREE.ShapeGeometry(stamp), foil, 0.008, 0.0226, -0.014).rotation.x = -Math.PI / 2;
    assemble(table, vec(0.51, 0, -0.34), 0.16, 0.37);

    return {
      dress,
      arrange(p) {
        for (const part of parts) {
          const t = ease(part.start, part.end, p);
          part.object.position.copy(part.to).addScaledVector(part.offset, 1 - t);
        }
        const room = ease(0.065, 0.24, p);
        seatCloth.aoMapIntensity = 0.90 * ease(0.27, 0.355, p);
        rug.scale.setScalar(0.001 + room * 0.999);
        table.visible = p > 0.16;
        table.scale.setScalar(0.001 + 0.999 * ease(0.16, 0.32, p));
        tableAO.position.x = table.position.x;
        tableAO.position.z = table.position.z;
        tableAO.material.opacity = 0.36 * ease(0.16, 0.34, p);
        footprint.material.opacity = 0.32 * room;
        for (const { spot, foot } of contacts) {
          spot.position.x = foot.position.x;
          spot.position.z = foot.position.z;
          spot.material.opacity = 0.41 * room;
        }
      }
    };
  }

  function lightStudio(scene) {
    scene.add(new THREE.HemisphereLight(0xFFF6E8, 0xBDAB98, 0.68));
    const key = new THREE.DirectionalLight(0xFFF0DA, 2.45);
    key.position.set(-3.8, 5.2, 3.4);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5, near: 0.5, far: 14 });
    key.shadow.camera.updateProjectionMatrix();
    Object.assign(key.shadow, { bias: -0.0003, normalBias: 0.02, radius: 4 });
    const fill = new THREE.DirectionalLight(0xDFEBFF, 0.73);
    fill.position.set(3.8, 2.5, 2.3);
    const rim = new THREE.DirectionalLight(0xFFDFB5, 1.09);
    rim.position.set(1.5, 2.6, -3.8);
    scene.add(key, fill, rim);
  }

  let selected = FABRICS[0];
  function mount(section, canvas) {
    const listeners = new AbortController();
    const { signal } = listeners;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const maps = new Map(), textures = [];
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, 0.035, 48);
    const camWide = vec(), camNear = vec(), look = vec();
    let renderer, envTarget, studio, attempted = false, near = false, frame = 0;
    let width = 1, height = 1, lastTime = 0, lastPose = -1, activePhase = -1;
    let dragRot = 0, dragTilt = 0, curRot = -0.53, curTilt = 0;
    let pointer = null, lastX = 0, lastY = 0, resetting = false;
    let caps = [], dots = [], hint, host, spec, reset;
    const oldHeight = section.style.height;

    function resize() {
      width = Math.max(1, canvas.clientWidth || section.clientWidth);
      height = Math.max(1, canvas.clientHeight || window.innerHeight);
      if (renderer) {
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
      }
      camera.aspect = width / height;
      requestFrame();
    }
    function syncUI() {
      const nextCaps = Array.from(section.querySelectorAll('.scene3d-cap'));
      const nextDots = Array.from(section.querySelectorAll('#scene3d-rail span'));
      const nextHint = section.querySelector('#scene3d-scroll'), nextHost = section.querySelector('#fabric-swatches');
      if (nextHint !== hint || nextDots.length !== dots.length || nextCaps.length !== caps.length ||
          nextDots.some((d, i) => d !== dots[i]) || nextCaps.some((c, i) => c !== caps[i])) activePhase = -1;
      caps = nextCaps;
      dots = nextDots;
      hint = nextHint;
      const nextSpec = section.querySelector('#fabric-spec');
      if (spec !== nextSpec) {
        spec = nextSpec;
        markSelection();
      }
      reset = section.querySelector('#sofa-reset');
      syncReset();
      if (nextHost !== host || (nextHost && studio && !nextHost.querySelector('.fab-sw'))) {
        host = nextHost;
        if (host && studio) buildButtons();
      }
      if (activePhase < 0) requestFrame();
    }
    function buildButtons() {
      const buttons = FABRICS.map(fab => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fab-sw';
        btn.dataset.fab = fab.id;
        btn.title = fab.name;
        btn.setAttribute('aria-label', fab.name);
        const chip = document.createElement('span'), label = document.createElement('span');
        chip.className = 'fab-sw__chip';
        chip.style.setProperty('--c', fab.hex);
        label.className = 'fab-sw__name';
        label.textContent = fab.name;
        btn.append(chip, label);
        return btn;
      });
      host.replaceChildren(...buttons);
      markSelection();
    }
    function markSelection() {
      if (spec && spec.textContent !== selected.spec) spec.textContent = selected.spec;
      host?.querySelectorAll('.fab-sw').forEach(btn => {
        const on = btn.dataset.fab === selected.id;
        btn.classList.toggle('sel', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    }
    function syncReset() {
      if (reset) reset.hidden = Math.abs(dragRot) + Math.abs(dragTilt) < 0.04;
    }
    section.addEventListener('click', e => {
      if (reset && reset.contains(e.target)) {
        e.preventDefault();
        resetting = true;
        requestFrame();
        return;
      }
      const btn = e.target.closest?.('.fab-sw');
      if (!studio || !btn || !host?.contains(btn)) return;
      const fab = FABRICS.find(f => f.id === btn.dataset.fab);
      if (!fab || fab === selected) return;
      selected = fab;
      studio.dress(fab);
      markSelection();
      requestFrame();
    }, { signal });

    function draw(time) {
      frame = 0;
      const p = motion.matches ? 1 : clamp(-section.getBoundingClientRect().top / Math.max(1, section.offsetHeight - window.innerHeight));
      const phase = phaseFor(p);
      if (phase !== activePhase) {
        activePhase = phase;
        caps.forEach(c => c.classList.toggle('is-on', Number(c.dataset.phase) === phase));
        dots.forEach((d, i) => d.classList.toggle('on', i === phase));
        hint?.classList.toggle('is-on', phase === 0);
      }
      if (!studio || !near) return;
      if (lastPose !== p) {
        studio.arrange(p);
        renderer.shadowMap.needsUpdate = true;
        lastPose = p;
        canvas.style.opacity = String(mix(0.13, 1, ease(0.04, 0.17, p)));
      }

      const dt = clamp((time - lastTime) / 1000, 1 / 120, 0.08);
      lastTime = time;
      const damping = motion.matches ? 1 : 1 - Math.exp(-12 * dt);
      if (resetting) {
        dragRot *= 1 - damping;
        dragTilt *= 1 - damping;
        if (Math.abs(dragRot) + Math.abs(dragTilt) < 0.00015) {
          dragRot = dragTilt = 0;
          resetting = false;
        }
        syncReset();
      }
      const yaw = mix(-0.53, 0.37, ease(0.40, 0.77, p)) + dragRot;
      curRot += (yaw - curRot) * damping;
      curTilt += (dragTilt - curTilt) * damping;
      const topCaption = width <= 820 && height > 500;
      const detail = ease(0.66, 1, p);
      const lens = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const wideDistance = Math.max(3.7, (topCaption ? 4.35 : 6.95) / (lens * camera.aspect));
      const nearDistance = Math.max(3.05, (topCaption ? 3.83 : 6.05) / (lens * camera.aspect));
      camWide.set(0, 0.332 * wideDistance, wideDistance);
      camNear.set(0, 0.256 * nearDistance, nearDistance);
      camera.position.lerpVectors(camWide, camNear, detail);
      const radius = camera.position.length();
      const pitch = clamp(Math.atan2(camera.position.y, camera.position.z) + curTilt, 0.115, 0.68);
      look.set(0.17, 0.365, 0.03);
      camera.position.set(radius * Math.sin(curRot) * Math.cos(pitch), radius * Math.sin(pitch),
        radius * Math.cos(curRot) * Math.cos(pitch)).add(look);
      camera.lookAt(look);
      // Shift the optical centre as the HTML copy trades sides; parallel
      // verticals and the relationship between object, table and floor survive.
      const leftCopy = ease(0.06, 0.16, p) - 2 * ease(0.38, 0.46, p) + 2 * ease(0.62, 0.70, p);
      const shiftX = topCaption ? 0 : 0.162 * leftCopy;
      const shiftY = topCaption ? 0.17 : 0.06 + 0.15 * (1 - ease(0.04, 0.17, p));
      camera.setViewOffset(width, height, -width * shiftX, -height * shiftY, width, height);
      renderer.render(scene, camera);
      if (resetting || Math.abs(yaw - curRot) + Math.abs(dragTilt - curTilt) > 0.00015) requestFrame();
    }
    function requestFrame() {
      if (!frame && near && !signal.aborted) frame = requestAnimationFrame(draw);
    }

    function startRenderer() {
      if (attempted) return;
      attempted = true;
      try {
        renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
        renderer.setClearColor(0xFAF4E9, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1;
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.shadowMap.autoUpdate = false;
        const env = makeEnvScene(), generator = new THREE.PMREMGenerator(renderer);
        try {
          envTarget = generator.fromScene(env, 0.025);
          scene.environment = envTarget.texture;
        } finally {
          generator.dispose();
          disposeTree(env);
        }
        lightStudio(scene);
        studio = buildStudio(scene, renderer, maps, textures);
        if (selected !== FABRICS[0]) studio.dress(selected);
        syncUI();
        if (host && !host.querySelector('.fab-sw')) buildButtons();
        markSelection();
        resize();
      } catch (error) {
        console.warn('Sofa studio could not initialise.', error);
        canvas.style.visibility = 'hidden';
      }
    }
    const visibility = new IntersectionObserver(entries => {
      near = entries[entries.length - 1].isIntersecting;
      if (near) { startRenderer(); requestFrame(); }
    }, { rootMargin: '180px 0px' });
    visibility.observe(section);

    canvas.addEventListener('pointerdown', e => {
      if (!studio || motion.matches || pointer !== null || e.button !== 0) return;
      resetting = false;
      pointer = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(pointer);
      canvas.style.cursor = 'grabbing';
    }, { signal });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerId !== pointer) return;
      dragRot -= (e.clientX - lastX) * 0.007;
      dragTilt = clamp(dragTilt + (e.clientY - lastY) * 0.0025, -0.12, 0.34);
      syncReset();
      lastX = e.clientX;
      lastY = e.clientY;
      requestFrame();
    }, { signal });
    function release() {
      if (pointer !== null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
      pointer = null;
      canvas.style.cursor = motion.matches ? 'default' : 'grab';
    }
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(event, release, { signal });
    function preference() {
      release();
      resetting = false;
      dragRot = dragTilt = 0;
      syncReset();
      section.style.height = motion.matches ? '100dvh' : oldHeight;
      requestFrame();
    }
    motion.addEventListener('change', preference, { signal });
    preference();
    window.addEventListener('scroll', requestFrame, { passive: true, signal });
    window.addEventListener('resize', resize, { signal });
    const sizing = new ResizeObserver(resize);
    sizing.observe(canvas);
    canvas.addEventListener('webglcontextrestored', () => { renderer.shadowMap.needsUpdate = true; requestFrame(); }, { signal });
    const uiObserver = new MutationObserver(syncUI);
    uiObserver.observe(section, { childList: true, subtree: true });
    syncUI();

    return () => {
      listeners.abort();
      release();
      visibility.disconnect();
      sizing.disconnect();
      uiObserver.disconnect();
      cancelAnimationFrame(frame);
      disposeTree(scene);
      envTarget?.dispose();
      maps.forEach(set => Object.values(set).forEach(texture => texture.dispose()));
      textures.forEach(texture => texture.dispose());
      renderer?.dispose();
      section.style.height = oldHeight;
      for (const key of ['visibility', 'opacity', 'cursor']) canvas.style.removeProperty(key);
    };
  }

  // Streamed templates may replace either the section or just its canvas.
  // Observe node identity and release the previous instance before remounting.
  let stage, canvas, unmount, loader, lifecycle;
  function reconcile() {
    const next = document.querySelector('#stage3d');
    const nextCanvas = next?.querySelector('#sofa-canvas');
    if (stage === next && canvas === nextCanvas) return;
    unmount?.();
    unmount = null;
    stage = next;
    canvas = nextCanvas;
    if (!canvas) return;
    if (THREE) { unmount = mount(stage, canvas); return; }
    // Keep captions usable while the local build or CDN fallback is loading.
    const controller = new AbortController();
    const sync = () => {
      const p = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 :
        clamp(-stage.getBoundingClientRect().top / Math.max(1, stage.offsetHeight - innerHeight));
      const phase = phaseFor(p);
      stage.querySelectorAll('.scene3d-cap').forEach(c => c.classList.toggle('is-on', +c.dataset.phase === phase));
      stage.querySelectorAll('#scene3d-rail span').forEach((d, i) => d.classList.toggle('on', i === phase));
      stage.querySelector('#scene3d-scroll')?.classList.toggle('is-on', phase === 0);
      const reset = stage.querySelector('#sofa-reset');
      if (reset) reset.hidden = true;
    };
    window.addEventListener('scroll', sync, { signal: controller.signal, passive: true });
    sync();
    unmount = () => controller.abort();
    if (!loader) {
      const { signal } = lifecycle;
      loader = loadThree(signal).then(lib => {
        if (signal.aborted || !lib) return;
        THREE = lib;
        stage = undefined;
        reconcile();
      });
    }
  }
  const observer = new MutationObserver(reconcile);
  function start() {
    lifecycle = new AbortController();
    observer.observe(document.documentElement, { childList: true, subtree: true });
    reconcile();
  }
  window.addEventListener('pagehide', () => {
    lifecycle.abort();
    observer.disconnect();
    unmount?.();
    loader = unmount = stage = canvas = null;
  });
  window.addEventListener('pageshow', e => { if (e.persisted) start(); });
  start();
})();
