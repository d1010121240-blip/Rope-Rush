// Ultra-High-Resolution 3D Voxel Monument Engine (WebGL hardware Z-buffer + baked AO)
// Packed Uint32Array 3D grid (76x76x76) for blazing-fast compilation and ~4x-8x denser voxel detail!
// Sculpted from the 3 reference monuments:
//   1. banana — Giant Banana on stepped Mayan temple pyramid, clean moat, 4 bridges, braziers & palm trees
//   2. castle — Island Fortress with cliff/waterfall moat, drawbridge chains, 4 corner towers, red flags, keep & pines
//   3. ship   — Pirate Ship on curling ocean waves, curved planked hull, cannons, anchor, gold rails, 3 masts & billowing sails

(function (global) {
  function hexToInt(hex) {
    return parseInt(hex.slice(1), 16) + 1; // +1 so 0 means empty
  }

  const GRID = 76;
  const HALF = 38;
  const STRIDE_Y = GRID;
  const STRIDE_Z = GRID * GRID;

  class VoxelGrid {
    constructor() {
      this.cells = new Uint32Array(GRID * GRID * GRID);
    }
    inBounds(x, y, z) {
      return x >= -HALF && x < HALF && y >= 0 && y < GRID && z >= -HALF && z < HALF;
    }
    idx(x, y, z) {
      return (x + HALF) + y * STRIDE_Y + (z + HALF) * STRIDE_Z;
    }
    set(x, y, z, color) {
      x = Math.round(x);
      y = Math.round(y);
      z = Math.round(z);
      if (!this.inBounds(x, y, z)) return;
      const c = typeof color === "function" ? color(x, y, z) : color;
      if (!c) return;
      this.cells[this.idx(x, y, z)] = typeof c === "number" ? c : hexToInt(c);
    }
    del(x, y, z) {
      x = Math.round(x);
      y = Math.round(y);
      z = Math.round(z);
      if (!this.inBounds(x, y, z)) return;
      this.cells[this.idx(x, y, z)] = 0;
    }
    has(x, y, z) {
      if (!this.inBounds(x, y, z)) return false;
      return this.cells[this.idx(x, y, z)] !== 0;
    }
    box(x0, y0, z0, x1, y1, z1, color) {
      const ix0 = Math.max(-HALF, Math.round(x0));
      const ix1 = Math.min(HALF - 1, Math.round(x1));
      const iy0 = Math.max(0, Math.round(y0));
      const iy1 = Math.min(GRID - 1, Math.round(y1));
      const iz0 = Math.max(-HALF, Math.round(z0));
      const iz1 = Math.min(HALF - 1, Math.round(z1));
      for (let z = iz0; z <= iz1; z++) {
        for (let y = iy0; y <= iy1; y++) {
          for (let x = ix0; x <= ix1; x++) {
            const c = typeof color === "function" ? color(x, y, z) : color;
            if (c) this.cells[this.idx(x, y, z)] = typeof c === "number" ? c : hexToInt(c);
          }
        }
      }
    }
    clearBox(x0, y0, z0, x1, y1, z1) {
      const ix0 = Math.max(-HALF, Math.round(x0));
      const ix1 = Math.min(HALF - 1, Math.round(x1));
      const iy0 = Math.max(0, Math.round(y0));
      const iy1 = Math.min(GRID - 1, Math.round(y1));
      const iz0 = Math.max(-HALF, Math.round(z0));
      const iz1 = Math.min(HALF - 1, Math.round(z1));
      for (let z = iz0; z <= iz1; z++) {
        for (let y = iy0; y <= iy1; y++) {
          for (let x = ix0; x <= ix1; x++) {
            this.cells[this.idx(x, y, z)] = 0;
          }
        }
      }
    }
    compile() {
      let minX = GRID, maxX = -GRID;
      let minY = GRID, maxY = -1;
      let minZ = GRID, maxZ = -GRID;
      let voxelCount = 0;

      for (let z = -HALF; z < HALF; z++) {
        for (let y = 0; y < GRID; y++) {
          const base = y * STRIDE_Y + (z + HALF) * STRIDE_Z;
          for (let x = -HALF; x < HALF; x++) {
            if (this.cells[base + (x + HALF)] !== 0) {
              voxelCount++;
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
              if (z < minZ) minZ = z;
              if (z > maxZ) maxZ = z;
            }
          }
        }
      }

      const cx = (minX + maxX) * 0.5;
      const cy = (minY + maxY) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const span = Math.max(maxX - minX + 1, maxY - minY + 1, maxZ - minZ + 1);
      const height = maxY - minY + 1;

      const dirs = [
        { dx: 1, dy: 0, dz: 0, verts: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
        { dx: -1, dy: 0, dz: 0, verts: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
        { dx: 0, dy: 1, dz: 0, verts: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
        { dx: 0, dy: -1, dz: 0, verts: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
        { dx: 0, dy: 0, dz: 1, verts: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
        { dx: 0, dy: 0, dz: -1, verts: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] },
      ];

      const aoLUT = [1.0, 0.85, 0.70, 0.54];
      const aoAt = (vx, vy, vz, nx, ny, nz, px, py, pz) => {
        const sx = px > 0 ? 1 : -1;
        const sy = py > 0 ? 1 : -1;
        const sz = pz > 0 ? 1 : -1;
        let b1, b2, c;
        if (nx !== 0) {
          b1 = this.has(vx + nx, vy + sy, vz) ? 1 : 0;
          b2 = this.has(vx + nx, vy, vz + sz) ? 1 : 0;
          c = this.has(vx + nx, vy + sy, vz + sz) ? 1 : 0;
        } else if (ny !== 0) {
          b1 = this.has(vx + sx, vy + ny, vz) ? 1 : 0;
          b2 = this.has(vx, vy + ny, vz + sz) ? 1 : 0;
          c = this.has(vx + sx, vy + ny, vz + sz) ? 1 : 0;
        } else {
          b1 = this.has(vx + sx, vy, vz + nz) ? 1 : 0;
          b2 = this.has(vx, vy + sy, vz + nz) ? 1 : 0;
          c = this.has(vx + sx, vy + sy, vz + nz) ? 1 : 0;
        }
        return aoLUT[(b1 && b2) ? 3 : b1 + b2 + c];
      };

      const data = [];
      let triVerts = 0;

      for (let z = minZ; z <= maxZ; z++) {
        for (let y = minY; y <= maxY; y++) {
          const base = y * STRIDE_Y + (z + HALF) * STRIDE_Z;
          const hNorm = (y - minY) / Math.max(1, height - 1);
          for (let x = minX; x <= maxX; x++) {
            const val = this.cells[base + (x + HALF)];
            if (val === 0) continue;
            const rgbInt = val - 1;
            const r = ((rgbInt >> 16) & 255) / 255;
            const g = ((rgbInt >> 8) & 255) / 255;
            const b = (rgbInt & 255) / 255;
            const bx = x - cx;
            const by = y - cy;
            const bz = z - cz;

            for (let dIdx = 0; dIdx < 6; dIdx++) {
              const d = dirs[dIdx];
              if (this.has(x + d.dx, y + d.dy, z + d.dz)) continue;
              const quad = d.verts;
              const a0 = aoAt(x, y, z, d.dx, d.dy, d.dz, quad[0][0], quad[0][1], quad[0][2]);
              const a1 = aoAt(x, y, z, d.dx, d.dy, d.dz, quad[1][0], quad[1][1], quad[1][2]);
              const a2 = aoAt(x, y, z, d.dx, d.dy, d.dz, quad[2][0], quad[2][1], quad[2][2]);
              const a3 = aoAt(x, y, z, d.dx, d.dy, d.dz, quad[3][0], quad[3][1], quad[3][2]);
              const aos = [a0, a1, a2, a3];
              const flip = a0 + a2 > a1 + a3;
              const idxs = flip ? [0, 1, 2, 0, 2, 3] : [1, 2, 3, 1, 3, 0];
              for (let k = 0; k < 6; k++) {
                const qi = idxs[k];
                const p = quad[qi];
                data.push(bx + p[0], by + p[1], bz + p[2], d.dx, d.dy, d.dz, r, g, b, hNorm, aos[qi]);
                triVerts++;
              }
            }
          }
        }
      }

      return {
        bufferData: new Float32Array(data),
        vertexCount: triVerts,
        span,
        height,
        voxelCount,
        cells: this.cells,
        cx, cy, cz,
        minX, maxX, minY, maxY, minZ, maxZ,
      };
    }
  }

  function addPalmTree(g, tx, ty, tz, leanX, leanZ, h) {
    for (let i = 0; i < h; i++) {
      const t = i / h;
      const fx = Math.round(tx + leanX * t * t);
      const fz = Math.round(tz + leanZ * t * t);
      const col = i % 3 === 0 ? "#7c4e2a" : "#966138";
      g.box(fx, ty + i, fz, fx + 1, ty + i, fz + 1, col);
    }
    const topX = Math.round(tx + leanX);
    const topZ = Math.round(tz + leanZ);
    const topY = ty + h;
    g.box(topX - 1, topY, topZ - 1, topX + 1, topY + 1, topZ + 1, "#629c35");
    // Coconuts!
    g.set(topX + 1, topY - 1, topZ, "#5a381d");
    g.set(topX, topY - 1, topZ + 1, "#5a381d");

    const fronds = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]
    ];
    for (const [fx, fz] of fronds) {
      for (let s = 1; s <= 7; s++) {
        const px = Math.round(topX + fx * s);
        const pz = Math.round(topZ + fz * s);
        const py = topY + 1 + (s <= 2 ? 1 : (s <= 4 ? 0 : (s === 5 ? -1 : (s === 6 ? -2 : -3))));
        const col = s <= 3 ? "#7ec246" : (s <= 5 ? "#69ab38" : "#56912c");
        g.set(px, py, pz, col);
        g.set(px, py, pz + (Math.abs(fx) > Math.abs(fz) ? 1 : 0), col);
        g.set(px + (Math.abs(fz) >= Math.abs(fx) ? 1 : 0), py, pz, col);
      }
    }
  }

  function addPineTree(g, tx, ty, tz, h = 11) {
    g.box(tx, ty, tz, tx + 1, ty + 3, tz + 1, "#6a4528");
    for (let i = 0; i < h; i++) {
      const r = Math.max(0, Math.floor((h - i) * 0.45));
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) + Math.abs(dz) <= r + (i % 2 === 0 ? 1 : 0)) {
            g.set(tx + dx, ty + 3 + i, tz + dz, (dx + dz + i) % 3 === 0 ? "#488532" : ((dx + i) % 2 === 0 ? "#5da340" : "#6db84d"));
          }
        }
      }
    }
  }

  // 1. ULTRA-HIGH-RES GIANT BANANA MONUMENT (~62x64x62)
  function buildBananaModel() {
    const g = new VoxelGrid();
    const stone = (x, y, z) => {
      const n = Math.abs(x * 7 + y * 3 + z * 11) % 6;
      return n === 0 ? "#bfa882" : (n === 1 ? "#d9c59e" : "#cbb690");
    };
    const stoneDark = "#9f8864";
    const terra = (x, y, z) => ((x + y + z) % 3 === 0 ? "#a96441" : "#c27a54");
    const water = (x, y, z) => ((x + z) % 4 === 0 ? "#66cde6" : ((x + z) % 2 === 0 ? "#47b4d4" : "#3a9fbd"));
    const grass = (x, y, z) => ((x + z) % 2 === 0 ? "#85be4d" : "#73ab3f");

    // Clean courtyard slab with surrounding turquoise moat channel
    g.box(-30, 0, -30, 30, 1, 30, stoneDark);
    g.box(-30, 2, -30, 30, 2, 30, (x, y, z) => {
      if (Math.abs(x) >= 24 && Math.abs(z) >= 24) return grass(x, y, z);
      const inMoat = (Math.abs(x) >= 19 && Math.abs(x) <= 23) || (Math.abs(z) >= 19 && Math.abs(z) <= 23);
      if (inMoat && Math.abs(x) > 4 && Math.abs(z) > 4) return water(x, y, z);
      return stone(x, y, z);
    });
    // Raised stone bridge walkways over moat on all 4 sides
    g.box(-30, 3, -4, 30, 3, 4, stone);
    g.box(-4, 3, -30, 4, 3, 30, stone);
    // Corner grass terraces + palm trees + flowers + pebbles
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        g.box(sx * 24, 3, sz * 24, sx * 30, 3, sz * 30, grass);
        g.box(sx * 24, 4, sz * 24, sx * 25, 4, sz * 25, "#9c948b");
        g.set(sx * 26, 4, sz * 29, "#e85d5d");
        g.set(sx * 29, 4, sz * 26, "#ffd93b");
        addPalmTree(g, sx * 26, 4, sz * 26, sx * 1.8, sz * 1.8, 17);
      }
    }

    // Stepped Mayan temple pyramid (cleanly inside moat!)
    const tiers = [
      { r: 17, y0: 3, y1: 6, col: terra },
      { r: 15, y0: 7, y1: 9, col: stone },
      { r: 13, y0: 10, y1: 12, col: terra },
      { r: 11, y0: 13, y1: 15, col: stone },
      { r: 9,  y0: 16, y1: 18, col: terra },
      { r: 7,  y0: 19, y1: 20, col: stone },
    ];
    for (const t of tiers) {
      g.box(-t.r, t.y0, -t.r, t.r, t.y1, t.r, t.col);
      // Carved stepped Mayan relief trim
      for (let i = -t.r + 2; i <= t.r - 2; i += 3) {
        if (Math.abs(i) > 4) {
          g.box(i, t.y0 + 1, t.r, i + 1, t.y0 + 1, t.r, stoneDark);
          g.box(i, t.y0 + 1, -t.r, i + 1, t.y0 + 1, -t.r, stoneDark);
          g.box(t.r, t.y0 + 1, i, t.r, t.y0 + 1, i + 1, stoneDark);
          g.box(-t.r, t.y0 + 1, i, -t.r, t.y0 + 1, i + 1, stoneDark);
        }
      }
    }

    // 4 smooth grand staircases with side stone balustrades
    for (let i = 0; i <= 15; i++) {
      const sy = 3 + i;
      const d = 19 - Math.floor(i * 0.8);
      g.box(-3, sy, d, 3, sy, d + 1, "#e3cda2");
      g.box(-3, sy, -d - 1, 3, sy, -d, "#e3cda2");
      g.box(d, sy, -3, d + 1, sy, 3, "#e3cda2");
      g.box(-d - 1, sy, -3, -d, sy, 3, "#e3cda2");
      // Balustrade curbs
      g.set(-4, sy + 1, d, stoneDark);
      g.set(4, sy + 1, d, stoneDark);
      g.set(-4, sy + 1, -d, stoneDark);
      g.set(4, sy + 1, -d, stoneDark);
      g.set(d, sy + 1, -4, stoneDark);
      g.set(d, sy + 1, 4, stoneDark);
      g.set(-d, sy + 1, -4, stoneDark);
      g.set(-d, sy + 1, 4, stoneDark);
    }

    // Glowing torch braziers flanking stair bases
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        g.box(sx * 7, 4, sz * 18, sx * 8, 6, sz * 19, terra);
        g.box(sx * 7, 7, sz * 18, sx * 8, 7, sz * 19, "#ff9924");
        g.set(sx * 7, 8, sz * 18, "#ffe45e");
        g.set(sx * 8, 9, sz * 19, "#fff099");
      }
    }

    // Ultra-smooth curved giant golden banana!
    const steps = 90;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const bx = -16.5 + t * 26.5 + Math.sin(t * Math.PI) * 2.8;
      const by = 24.0 + Math.pow(t, 1.55) * 35.0 - Math.sin(t * Math.PI) * 3.0;
      const r = t < 0.055
        ? 2.1
        : t > 0.92
          ? 1.9
          : 2.5 + Math.sin(Math.pow(t, 0.80) * Math.PI) * 5.6;
      const ri = Math.ceil(r);
      const isStem = t > 0.92 || t < 0.055;
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dy = -ri; dy <= ri; dy++) {
          for (let dz = -ri; dz <= ri; dz++) {
            const dist = Math.sqrt(dx * dx + dy * dy + dz * dz * 1.12);
            if (dist <= r) {
              const wx = Math.round(bx + dx);
              const wy = Math.round(by + dy);
              const wz = Math.round(dz);
              if (isStem) {
                g.set(wx, wy, wz, t > 0.96 ? "#4f2e15" : "#6f441f");
              } else {
                const bright = wy > 42 || (dx < -1 && dy > 1);
                const col = bright
                  ? ((wx + wz) % 2 === 0 ? "#ffe952" : "#ffdc3b")
                  : ((wx + wy + wz) % 3 === 0 ? "#e8b61e" : "#f7cb28");
                g.set(wx, wy, wz, col);
              }
            }
          }
        }
      }
    }

    return g.compile();
  }

  // 2. ULTRA-HIGH-RES CASTLE MONUMENT (~64x66x64)
  function buildCastleModel() {
    const g = new VoxelGrid();
    const stone = (x, y, z) => {
      const n = Math.abs(x * 7 + y * 13 + z * 5) % 6;
      if (n === 0) return "#bab098";
      if (n === 1) return "#dbd0b8";
      return "#ccc1a7";
    };
    const stoneDark = "#8a7d6d";
    const roof = (x, y, z) => ((x + z) % 2 === 0 ? "#ab5c3a" : "#944c2e");
    const grass = (x, y, z) => ((x + z) % 2 === 0 ? "#8ac24f" : "#78af42");
    const earth = (x, y, z) => ((x + y) % 2 === 0 ? "#916d50" : "#7e5e44");
    const water = (x, y, z) => ((x + z) % 4 === 0 ? "#5cc6e0" : "#3a9eb8");

    // Wide ocean moat & sculpted rocky island
    g.box(-31, 0, -31, 31, 1, 31, water);
    g.box(-26, 2, -26, 26, 5, 26, (x, y, z) => {
      const d = Math.max(Math.abs(x), Math.abs(z));
      if (d === 26 && (Math.abs(x) + Math.abs(z)) % 3 === 0) return "#99938c";
      return earth(x, y, z);
    });
    g.box(-26, 6, -26, 26, 6, 26, grass);

    // Front road & bridge across moat
    g.box(-5, 6, 18, 5, 6, 31, "#e6cea0");
    g.box(-5, 2, 26, 5, 5, 31, earth);

    // Waterfalls cascading off left & right cliffs
    for (const sx of [-1, 1]) {
      g.box(sx * 26, 1, -4, sx * 26, 5, 3, "#8ce6f5");
      g.box(sx * 27, 0, -5, sx * 28, 1, 4, "#ebfcff");
    }

    // Lush pine trees framing all 4 island banks
    addPineTree(g, -22, 7, 20, 11);
    addPineTree(g, 21, 7, 20, 10);
    addPineTree(g, -22, 7, -21, 11);
    addPineTree(g, 21, 7, -21, 12);

    // Wooden drawbridge with side rails & iron chains
    g.box(-4, 7, 17, 4, 7, 27, "#a8703b");
    g.box(-5, 8, 18, -5, 8, 26, "#754923");
    g.box(5, 8, 18, 5, 8, 26, "#754923");
    for (let i = 0; i < 8; i++) {
      g.set(-5, 9 + i, 25 - i, "#484442");
      g.set(5, 9 + i, 25 - i, "#484442");
    }

    // Outer castle curtain walls with crisp battlements
    g.box(-18, 7, -18, 18, 16, -16, stone);
    g.box(-18, 7, 16, 18, 16, 18, stone);
    g.box(-18, 7, -18, -16, 16, 18, stone);
    g.box(16, 7, -18, 18, 16, 18, stone);
    for (let i = -16; i <= 16; i += 3) {
      g.box(i, 17, -18, i + 1, 18, -18, stone);
      g.box(i, 17, 18, i + 1, 18, 18, stone);
      g.box(-18, 17, i, -18, 18, i + 1, stone);
      g.box(18, 17, i, 18, 18, i + 1, stone);
    }

    // Grand gatehouse with open walkable arch leading into the courtyard!
    g.box(-7, 7, 14, 7, 22, 19, stone);
    g.clearBox(-4, 7, 13, 4, 14, 20);
    // Open entrance & hollow hall inside the central keep too!
    g.clearBox(-4, 7, -6, 4, 13, 10);
    g.box(-4, 7, -6, 4, 7, 10, "#b8a88c");
    for (let x = -7; x <= 7; x += 3) {
      g.box(x, 23, 19, x + 1, 24, 19, stone);
      g.box(x, 23, 14, x + 1, 24, 14, stone);
    }

    // 4 Corner stone towers with corbel rims, arrow slits & swallowtail red flags
    const corners = [[-18, -18], [18, -18], [-18, 18], [18, 18]];
    for (const [tx, tz] of corners) {
      g.box(tx - 4, 7, tz - 4, tx + 4, 24, tz + 4, stone);
      g.box(tx - 5, 24, tz - 5, tx + 5, 26, tz + 5, stoneDark);
      g.box(tx - 4, 26, tz - 4, tx + 4, 26, tz + 4, stone);
      for (let ox = -5; ox <= 5; ox += 3) {
        g.box(tx + ox, 27, tz - 5, tx + ox + 1, 28, tz - 5, stone);
        g.box(tx + ox, 27, tz + 5, tx + ox + 1, 28, tz + 5, stone);
        g.box(tx - 5, 27, tz + ox, tx - 5, 28, tz + ox + 1, stone);
        g.box(tx + 5, 27, tz + ox, tx + 5, 28, tz + ox + 1, stone);
      }
      g.box(tx, 16, tz + (tz > 0 ? 4 : -4), tx, 20, tz + (tz > 0 ? 4 : -4), "#382e29");
      // Flagpole + waving red banner
      g.box(tx, 27, tz, tx, 36, tz, "#6b4b32");
      g.box(tx + 1, 32, tz, tx + 7, 36, tz, "#de4a3c");
      g.clearBox(tx + 6, 34, tz, tx + 7, 34, tz);
    }

    // Central grand keep
    g.box(-9, 7, -10, 9, 32, 8, stone);
    // Flanking gable wings with pitched terracotta roofs
    g.box(-15, 7, -7, -9, 22, 4, stone);
    g.box(9, 7, -7, 15, 22, 4, stone);
    for (let s = 0; s < 6; s++) {
      g.box(-15 + s, 23 + s, -8, -15 + s, 23 + s, 5, roof);
      g.box(15 - s, 23 + s, -8, 15 - s, 23 + s, 5, roof);
    }
    // Keep windows
    for (const wx of [-5, 0, 5]) {
      g.box(wx - 1, 24, 8, wx + 1, 28, 8, "#382e29");
    }
    // Keep top battlements
    g.box(-10, 32, -11, 10, 34, 9, stoneDark);
    g.clearBox(-7, 34, -8, 7, 34, 6);
    for (let x = -10; x <= 10; x += 3) {
      g.box(x, 35, 9, x + 1, 36, 9, stone);
      g.box(x, 35, -11, x + 1, 36, -11, stone);
    }

    // Tall royal lookout turret + grand banner
    g.box(2, 34, -10, 9, 48, -3, stone);
    g.box(5, 40, -3, 6, 44, -3, "#382e29");
    g.box(1, 48, -11, 10, 50, -2, stoneDark);
    for (let ox = 1; ox <= 10; ox += 3) {
      g.box(ox, 51, -11, ox + 1, 52, -11, stone);
      g.box(ox, 51, -2, ox + 1, 52, -2, stone);
    }
    g.box(5, 51, -6, 6, 62, -6, "#6b4b32");
    g.box(7, 56, -6, 15, 61, -6, "#e34639");
    g.clearBox(13, 58, -6, 15, 59, -6);

    return g.compile();
  }

  // 3. ULTRA-HIGH-RES PIRATE SHIP MONUMENT (~68x42x64)
  function buildShipModel() {
    const g = new VoxelGrid();
    const wood = (x, y, z) => ((x + y * 2) % 5 === 0 ? "#7a421f" : ((x + z) % 2 === 0 ? "#9e5e31" : "#8c5027"));
    const woodDark = "#522b14";
    const gold = "#f2c84e";
    const sail = (x, y, z) => ((x + y + z) % 6 === 0 ? "#ebe0ca" : "#fcf8ee");

    // Rolling turquoise ocean wave slab with frothy white foam crests
    for (let x = -32; x <= 32; x++) {
      for (let z = -18; z <= 18; z++) {
        const waveH = Math.sin(x * 0.16 + z * 0.08) * 2.4 + Math.cos(z * 0.24) * 1.2 + 2.4;
        const wy = Math.max(0, Math.round(waveH));
        for (let y = 0; y <= wy; y++) {
          const isFoam = y === wy && (wy >= 4 || Math.abs(x) >= 24 || Math.abs(z) >= 13);
          g.set(x, y, z, isFoam ? "#ebfcff" : ((x + z + y) % 2 === 0 ? "#3bb2cf" : "#2b92ae"));
        }
      }
    }

    // Grand curved planked galleon hull (bow at -X, stern at +X)
    for (let x = -22; x <= 22; x++) {
      const t = (x + 22) / 44;
      const halfW = Math.round(
        t < 0.22 ? 2 + t * 32 : (t > 0.85 ? 7 - (t - 0.85) * 18 : 9)
      );
      const yBottom = 4 + (Math.abs(x) > 16 ? 2 : 0);
      const yTop = x > 11 ? 20 : (x > 4 ? 16 : (x < -14 ? 18 : 14));
      for (let z = -halfW; z <= halfW; z++) {
        const dzNorm = Math.abs(z) / Math.max(1, halfW);
        const keelY = yBottom + Math.round(dzNorm * dzNorm * 3.8);
        for (let y = keelY; y <= yTop; y++) {
          const isWall = Math.abs(z) === halfW || x === -22 || x === 22 || y === keelY || y === yTop - 1;
          if (isWall) {
            g.set(x, y, z, y === yTop ? woodDark : wood(x, y, z));
          }
        }
      }
      // Gun deck cannon ports + protruding iron barrels
      if (x >= -12 && x <= 10 && x % 5 === 0) {
        g.box(x, 10, halfW, x + 1, 11, halfW, "#241e1e");
        g.box(x, 10, halfW + 1, x + 1, 10, halfW + 2, "#3a3434");
        g.box(x, 10, -halfW, x + 1, 11, -halfW, "#241e1e");
        g.box(x, 10, -halfW - 2, x + 1, 10, -halfW - 1, "#3a3434");
      }
      // Ornate gold railings
      if (x >= 7 && x <= 22) {
        g.box(x, yTop + 1, halfW, x, yTop + 2, halfW, gold);
        g.box(x, yTop + 1, -halfW, x, yTop + 2, -halfW, gold);
      }
      if (x <= -14 && x >= -22) {
        g.box(x, yTop + 1, halfW, x, yTop + 2, halfW, gold);
        g.box(x, yTop + 1, -halfW, x, yTop + 2, -halfW, gold);
      }
    }

    // Glowing stern cabin windows & ornate ship lanterns
    for (let z = -4; z <= 4; z += 4) {
      g.box(22, 14, z - 1, 22, 17, z + 1, "#ffe169");
    }
    g.box(22, 22, -1, 22, 24, 1, gold);
    g.box(22, 25, -1, 22, 26, 1, "#ffeb82");

    // Heavy iron anchor hanging on bow
    g.box(-14, 9, 9, -14, 13, 9, "#46464f");
    g.box(-16, 9, 9, -12, 9, 9, "#46464f");

    // Angled bowsprit spear pointing forward (-X)
    for (let i = 0; i < 14; i++) {
      g.box(-22 - i, 16 + Math.floor(i * 0.65), -1, -22 - i, 17 + Math.floor(i * 0.65), 0, i % 4 === 0 ? gold : woodDark);
    }

    // 3 towering masts with crow's nests, double billowing curved sails & golden flags
    const masts = [
      { x: -11, top: 47, sails: [{ y0: 20, y1: 32, w: 9 }, { y0: 35, y1: 43, w: 7 }] },
      { x: 2,   top: 57, sails: [{ y0: 20, y1: 34, w: 11 }, { y0: 37, y1: 49, w: 9 }] },
      { x: 14,  top: 44, sails: [{ y0: 25, y1: 38, w: 7 }] },
    ];
    for (const m of masts) {
      g.box(m.x, 13, -1, m.x + 1, m.top, 0, woodDark);
      if (m.x <= 2) {
        const cy = m.top - 7;
        g.box(m.x - 2, cy, -2, m.x + 3, cy + 1, 2, gold);
      }
      for (const s of m.sails) {
        g.box(m.x - 2, s.y1, -s.w, m.x - 1, s.y1, s.w, woodDark);
        g.box(m.x - 2, s.y0, -s.w, m.x - 1, s.y0, s.w, woodDark);
        const sh = s.y1 - s.y0;
        for (let y = s.y0; y <= s.y1; y++) {
          const vy = (y - s.y0) / Math.max(1, sh);
          for (let z = -s.w; z <= s.w; z++) {
            const vz = Math.abs(z) / Math.max(1, s.w);
            const curve = Math.round(Math.sin(vy * Math.PI) * (1 - vz * vz * 0.45) * 4.2);
            g.set(m.x - 2 - curve, y, z, sail(m.x, y, z));
            g.set(m.x - 1 - curve, y, z, sail(m.x, y, z));
          }
        }
      }
      // Golden waving pennant flag
      g.box(m.x + 2, m.top - 1, 0, m.x + 10, m.top, 0, gold);
      g.box(m.x + 2, m.top - 3, 0, m.x + 6, m.top - 2, 0, "#d9a932");
    }

    // Front triangular jib sail stretching from foremast to bowsprit
    for (let i = 0; i < 13; i++) {
      for (let h = 0; h <= i; h++) {
        g.set(-28 + i, 23 + h, 0, sail(i, h, 0));
      }
    }

    return g.compile();
  }

  // 4. ULTRA-HIGH-RES VOLCANO ISLAND MONUMENT (matched to voxel_volcano.jpg!)
  function buildVolcanoModel() {
    const g = new VoxelGrid();
    const rock = (x, y, z) => {
      const n = Math.abs(x * 7 + y * 11 + z * 5) % 5;
      return n === 0 ? "#a45e3c" : (n === 1 ? "#c97d52" : "#b86d46");
    };
    const grass = (x, y, z) => ((x + z) % 2 === 0 ? "#85be4d" : "#71a83c");
    const sand = (x, y, z) => ((x + z) % 3 === 0 ? "#ecd6a2" : "#dfc68e");
    const water = (x, y, z) => ((x + z) % 3 === 0 ? "#57c4de" : "#3a9fbd");
    const lava = (x, y, z) => ((x + y + z) % 3 === 0 ? "#ffe14d" : ((x + z) % 2 === 0 ? "#ff9224" : "#ff631c"));

    // Bright turquoise ocean moat base with sandy island & white surf foam
    g.box(-30, 0, -30, 30, 1, 30, water);
    for (let x = -28; x <= 28; x++) {
      for (let z = -28; z <= 28; z++) {
        const d = Math.hypot(x, z);
        if (d <= 25) {
          g.set(x, 2, z, d >= 21 ? sand(x, 2, z) : rock(x, 2, z));
        } else if (d <= 27.5 && (Math.abs(x) + Math.abs(z)) % 3 === 0) {
          g.set(x, 1, z, "#eafcff");
        }
      }
    }

    // Stepped mossy terracotta volcano cone
    for (let y = 3; y <= 36; y++) {
      const t = (y - 3) / 33;
      const rOuter = 22 * (1 - t * 0.62) + Math.sin(t * Math.PI * 5) * 0.7;
      const rInner = y >= 28 ? 7.5 : 0;
      const ri = Math.ceil(rOuter + 1);
      for (let x = -ri; x <= ri; x++) {
        for (let z = -ri; z <= ri; z++) {
          const ang = Math.atan2(z, x);
          const wobble = Math.sin(ang * 5 + y * 0.14) * 1.1;
          const d = Math.hypot(x, z);
          if (d <= rOuter + wobble && d >= rInner) {
            const onTopRim = y === 36 || (y % 6 === 0 && d > rOuter - 2.6);
            // 3 glowing cascading lava streams down the cone!
            const s1 = Math.abs(ang - 0.6) < 0.16;
            const s2 = Math.abs(ang - 2.6) < 0.16;
            const s3 = Math.abs(ang + 1.55) < 0.16;
            if ((s1 || s2 || s3) && d >= rOuter + wobble - 2.2) {
              g.set(x, y, z, lava(x, y, z));
            } else if (onTopRim && y < 30 && d > rOuter - 2.8) {
              g.set(x, y, z, grass(x, y, z));
            } else {
              g.set(x, y, z, rock(x, y, z));
            }
          }
        }
      }
    }

    // Glowing molten lava lake inside the crater
    for (let x = -8; x <= 8; x++) {
      for (let z = -8; z <= 8; z++) {
        if (Math.hypot(x, z) <= 7.5) {
          g.box(x, 30, z, x, 33, z, lava);
        }
      }
    }

    // Walkable carved stone cave tunnel leading into a glowing inner cavern!
    g.box(-5, 3, 19, 5, 11, 24, "#b5a68c");
    g.clearBox(-3, 3, 6, 3, 9, 25);
    g.clearBox(-7, 3, -4, 7, 10, 8);
    g.box(-7, 2, -4, 7, 2, 24, "#7a4d38");
    g.box(-2, 2, -2, 2, 2, 2, lava); // glowing core hearth inside cave!

    // Tropical palm trees around the sandy beach
    addPalmTree(g, -20, 3, 14, -1.5, 1.0, 12);
    addPalmTree(g, 19, 3, 14, 1.5, 1.0, 11);
    addPalmTree(g, -18, 3, -17, -1.2, -1.2, 13);
    addPalmTree(g, 18, 3, -17, 1.4, -1.0, 12);

    // Billowing voxel smoke puffs floating above the crater
    const puffs = [
      { x: -1, y: 42, z: 0, r: 4.0 },
      { x: 2,  y: 48, z: -1, r: 4.8 },
      { x: -3, y: 55, z: 2, r: 5.2 },
      { x: 4,  y: 61, z: -2, r: 4.0 },
    ];
    for (const p of puffs) {
      const ri = Math.ceil(p.r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dy = -ri; dy <= ri; dy++) {
          for (let dz = -ri; dz <= ri; dz++) {
            if (dx * dx + dy * dy + dz * dz <= p.r * p.r) {
              g.set(p.x + dx, p.y + dy, p.z + dz, dy > 0 ? "#fbfcfd" : "#dde3e8");
            }
          }
        }
      }
    }

    return g.compile();
  }

  // 5. ULTRA-HIGH-RES LIGHTHOUSE ISLAND MONUMENT (matched to voxel_lighthouse_v2.jpg!)
  function buildLighthouseModel() {
    const g = new VoxelGrid();
    const water = (x, y, z) => ((x + z) % 3 === 0 ? "#5cc8e3" : "#35a4c2");
    const cliff = (x, y, z) => {
      const n = Math.abs(x * 7 + y * 5 + z * 11) % 4;
      return n === 0 ? "#9e8e76" : (n === 1 ? "#b5a48a" : "#ab9b82");
    };
    const grass = (x, y, z) => ((x + z) % 2 === 0 ? "#88c44d" : "#74ad3c");
    const sand = (x, y, z) => ((x + z) % 2 === 0 ? "#ebd6a2" : "#dec488");

    // Bright turquoise ocean base with curved white surf foam arcs
    g.box(-30, 0, -30, 30, 1, 30, water);
    for (let x = -29; x <= 29; x++) {
      for (let z = -29; z <= 29; z++) {
        const d = Math.hypot(x * 0.94, z);
        if (d <= 22.5) {
          const ch = d > 17 ? 10 : 14;
          g.box(x, 2, z, x, ch, z, cliff);
          g.set(x, ch + 1, z, grass(x, ch + 1, z));
        } else if (Math.abs(d - 24.5) < 0.85 && ((x + z) & 3) < 2) {
          g.set(x, 1, z, "#f0fdff");
        }
      }
    }
    // Sandy path & winding stone stairs climbing from dock to lighthouse!
    for (let s = 0; s < 10; s++) {
      g.box(-2, 3 + s, 21 - s, 3, 3 + s, 22 - s, s % 2 === 0 ? "#e0cfaa" : "#cfc09c");
    }
    g.box(-10, 15, 6, 6, 15, 9, sand);

    // Upper grassy cliff plateau for the striped lighthouse
    for (let x = -11; x <= 7; x++) {
      for (let z = -10; z <= 6; z++) {
        if (Math.hypot(x + 2, z + 2) <= 9.5) {
          g.box(x, 14, z, x, 17, z, cliff);
          g.set(x, 18, z, grass(x, 18, z));
        }
      }
    }

    // Wooden pier dock extending forward (+Z) + cute little rowboat!
    g.box(-2, 3, 21, 5, 3, 30, "#a8703b");
    for (let z = 22; z <= 29; z += 3) {
      g.box(-2, 1, z, -2, 5, z, "#6b4322");
      g.box(5, 1, z, 5, 5, z, "#6b4322");
    }
    // Tiny floating rowboat moored beside the dock
    g.box(8, 2, 23, 12, 3, 28, "#c78e50");
    g.clearBox(9, 3, 24, 11, 3, 27);
    g.box(9, 3, 24, 11, 4, 25, "#f5f0e6"); // little boat cabin

    // Red-roofed keeper cottage with hollow walkable interior & glowing window
    g.box(6, 15, -4, 17, 22, 6, "#f7f1e3");
    g.clearBox(7, 16, -3, 16, 21, 5);
    g.clearBox(9, 16, 5, 11, 20, 7); // open walkable cottage doorway!
    g.box(13, 17, 6, 15, 19, 6, "#ffe066");
    g.box(14, 24, -2, 15, 29, -1, "#9a958d"); // chimney
    for (let s = 0; s < 5; s++) {
      g.box(5, 23 + s, -5 + s, 18, 23 + s, 7 - s, "#d64538");
    }

    // Lush pine trees framing the island
    addPineTree(g, -16, 15, 9, 11);
    addPineTree(g, -13, 15, 14, 9);
    addPineTree(g, 16, 15, -10, 11);
    addPineTree(g, 4, 15, -14, 10);

    // Tall crisp red-and-white banded lighthouse tower
    for (let y = 18; y <= 50; y++) {
      const t = (y - 18) / 32;
      const r = 6.8 - t * 2.2;
      const ri = Math.ceil(r);
      const band = Math.floor((y - 18) / 8) % 2 === 1;
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dz = -ri; dz <= ri; dz++) {
          if (dx * dx + dz * dz <= r * r) {
            g.set(-3 + dx, y, -2 + dz, band ? "#de4337" : "#fcfaf4");
          }
        }
      }
    }
    // Open walkable tower entry doorway + hollow ground chamber!
    g.clearBox(-6, 19, -5, 0, 24, 1);
    g.clearBox(-4, 19, 1, -2, 23, 6);
    g.box(-3, 29, 4, -3, 32, 4, "#382c26");
    g.box(-3, 40, 3, -3, 43, 3, "#382c26");

    // Dark gallery railing deck & bright golden lantern beacon
    for (let dx = -6; dx <= 6; dx++) {
      for (let dz = -6; dz <= 6; dz++) {
        const d = Math.hypot(dx, dz);
        if (d <= 6.2) g.set(-3 + dx, 51, -2 + dz, "#b8b2a8");
        if (d >= 5.2 && d <= 6.2) g.box(-3 + dx, 52, -2 + dz, -3 + dx, 53, -2 + dz, "#3b3532");
      }
    }
    for (let y = 52; y <= 58; y++) {
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          const d = Math.hypot(dx, dz);
          if (d <= 3.3) g.set(-3 + dx, y, -2 + dz, d < 2.2 ? "#fff499" : "#ffd242");
        }
      }
    }
    // Golden lantern dome roof
    for (let y = 59; y <= 65; y++) {
      const r = 4.6 - (y - 59) * 0.78;
      const ri = Math.ceil(r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dz = -ri; dz <= ri; dz++) {
          if (dx * dx + dz * dz <= r * r) {
            g.set(-3 + dx, y, -2 + dz, "#f5be2c");
          }
        }
      }
    }
    return g.compile();
  }

  // 6. ULTRA-HIGH-RES RETRO ROCKET MONUMENT
  function buildRocketModel() {
    const g = new VoxelGrid();
    const grass = (x, y, z) => ((x + z) % 2 === 0 ? "#85be4d" : "#72aa3e");
    const concrete = (x, y, z) => ((x + z) % 3 === 0 ? "#c8c5bc" : "#dcd9d0");

    // Cheerful green meadow hills around concrete launchpad
    g.box(-28, 0, -28, 28, 2, 28, grass);
    for (let x = -22; x <= 22; x++) {
      for (let z = -22; z <= 22; z++) {
        if (Math.hypot(x, z) <= 20) {
          g.box(x, 2, z, x, 4, z, concrete);
        }
      }
    }
    // Hazard yellow-and-charcoal pad ring
    for (let x = -14; x <= 14; x++) {
      for (let z = -14; z <= 14; z++) {
        const d = Math.hypot(x, z);
        if (d >= 11 && d <= 13.5) {
          g.set(x, 5, z, (x + z) % 4 < 2 ? "#f2c335" : "#444247");
        }
      }
    }

    // Yellow steel gantry launch tower beside the rocket
    g.box(13, 5, -3, 18, 46, 3, (x, y, z) => {
      if ((x === 13 || x === 18) && (z === -3 || z === 3)) return "#e8b92e";
      if (y % 6 === 0 && (x === 13 || x === 18 || z === -3 || z === 3)) return "#d4a41c";
      return null;
    });
    // Boarding bridge arm reaching rocket
    g.box(7, 30, -1, 13, 31, 1, "#d9a926");
    g.box(7, 18, -1, 13, 19, 1, "#d9a926");

    // Puffy white exhaust clouds billowing around the base!
    const clouds = [
      { x: -7, y: 7, z: 4, r: 5.5 },
      { x: 6,  y: 7, z: 5, r: 5.0 },
      { x: -3, y: 6, z: -7, r: 6.0 },
      { x: 5,  y: 6, z: -5, r: 4.5 },
      { x: 0,  y: 8, z: 0, r: 5.5 },
    ];
    for (const c of clouds) {
      const ri = Math.ceil(c.r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dy = -ri; dy <= ri; dy++) {
          for (let dz = -ri; dz <= ri; dz++) {
            if (dx * dx + dy * dy + dz * dz <= c.r * c.r && c.y + dy >= 5) {
              g.set(c.x + dx, c.y + dy, c.z + dz, dy > 0 ? "#fcfdfe" : "#dfe6ec");
            }
          }
        }
      }
    }

    // Engine nozzle flame core
    g.box(-3, 9, -3, 3, 12, 3, "#ff9924");
    g.box(-2, 7, -2, 2, 10, 2, "#ffe359");

    // Sleek red-and-white retro rocket fuselage
    for (let y = 13; y <= 63; y++) {
      let r;
      if (y < 42) {
        const t = (y - 13) / 29;
        r = 6.2 + Math.sin(t * Math.PI) * 1.1;
      } else {
        const t = (y - 42) / 21;
        r = 6.2 * (1 - t * 0.92);
      }
      const ri = Math.ceil(r);
      const isRed = y >= 48 || (y >= 13 && y <= 17);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dz = -ri; dz <= ri; dz++) {
          if (dx * dx + dz * dz <= r * r) {
            g.set(dx, y, dz, isRed ? "#df4236" : "#f7f5ef");
          }
        }
      }
    }
    // Cute circular cyan porthole window on front (+Z)
    for (let dx = -2; dx <= 2; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        const d = Math.hypot(dx, dy);
        if (d <= 2.6) {
          g.set(dx, 35 + dy, 7, d <= 1.7 ? "#5ad4f0" : "#565963");
        }
      }
    }
    // 4 sweeping curved red rocket fins!
    const finDirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [fx, fz] of finDirs) {
      for (let h = 0; h < 18; h++) {
        const reach = Math.round(7 + (1 - h / 18) * 6);
        for (let s = 5; s <= reach; s++) {
          g.set(fx * s, 10 + h, fz * s, "#d63b2f");
          g.set(fx * s + (fz !== 0 ? 1 : 0), 10 + h, fz * s + (fx !== 0 ? 1 : 0), "#c43328");
        }
      }
    }

    return g.compile();
  }

  // 7. ULTRA-HIGH-RES JUNGLE TREEHOUSE MONUMENT
  function buildTreehouseModel() {
    const g = new VoxelGrid();
    const grass = (x, y, z) => ((x + z) % 2 === 0 ? "#85be4d" : "#71a83c");
    const water = (x, y, z) => ((x + z) % 3 === 0 ? "#57c4de" : "#3a9fbd");
    const bark = (x, y, z) => ((x + y) % 3 === 0 ? "#694122" : "#82522d");
    const wood = (x, y, z) => ((x + z) % 2 === 0 ? "#b87a42" : "#a36834");
    const leaf = (x, y, z) => ((x + y + z) % 3 === 0 ? "#5ea334" : ((x + z) % 2 === 0 ? "#7bc447" : "#8fd457"));

    // Island pond base
    g.box(-28, 0, -28, 28, 1, 28, water);
    for (let x = -25; x <= 25; x++) {
      for (let z = -25; z <= 25; z++) {
        if (Math.hypot(x, z) <= 23) g.box(x, 2, z, x, 3, z, grass);
      }
    }
    // Small wooden bridge forward (+Z)
    g.box(-4, 3, 20, 4, 3, 28, wood);
    // Massive gnarled tree trunk rising from center
    for (let y = 4; y <= 36; y++) {
      const r = y < 10 ? 7.5 - (y - 4) * 0.35 : 5.2;
      const ri = Math.ceil(r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dz = -ri; dz <= ri; dz++) {
          if (dx * dx + dz * dz <= r * r) g.set(dx, y, dz, bark(dx, y, dz));
        }
      }
    }
    // Lush multi-dome lime-green canopy
    const domes = [
      { x: 0, y: 40, z: 0, r: 15 },
      { x: -12, y: 36, z: 6, r: 10 },
      { x: 12, y: 37, z: -5, r: 10 },
      { x: -6, y: 48, z: -4, r: 9 },
      { x: 8, y: 47, z: 7, r: 8 },
    ];
    for (const d of domes) {
      const ri = Math.ceil(d.r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dy = -ri; dy <= ri; dy++) {
          for (let dz = -ri; dz <= ri; dz++) {
            if (dx * dx + dy * dy * 1.4 + dz * dz <= d.r * d.r) {
              g.set(d.x + dx, d.y + dy, d.z + dz, leaf(dx, dy, dz));
            }
          }
        }
      }
    }
    // Cozy wooden treehouse cabin nestled in the branches (hollow & walkable!)
    g.box(-10, 22, -9, 10, 23, 12, wood); // deck floor
    g.box(-8, 24, -7, 8, 33, 8, "#d9a266"); // walls
    g.clearBox(-6, 24, -5, 6, 31, 6); // hollow interior cabin!
    g.clearBox(-2, 24, 6, 2, 29, 9); // open walkable doorway!
    g.box(-7, 27, 8, -5, 30, 8, "#ffe26b"); // glowing window
    g.box(4, 27, 8, 6, 30, 8, "#ffe26b");
    g.box(-10, 24, 12, -10, 26, 12, "#ffd84d"); // hanging lantern
    g.box(10, 24, 12, 10, 26, 12, "#ffd84d");
    // Rope ladder hanging down from deck to ground
    for (let y = 4; y <= 23; y++) {
      g.set(-2, y, 13, "#7d522b");
      g.set(2, y, 13, "#7d522b");
      if (y % 3 === 0) g.box(-2, y, 13, 2, y, 13, "#c49456");
    }
    // Golden banana bunches hanging from canopy
    g.box(-14, 27, 6, -13, 29, 7, "#ffe042");
    g.box(13, 28, -5, 14, 30, -4, "#ffe042");
    return g.compile();
  }

  // 8. ULTRA-HIGH-RES COUNTRYSIDE WINDMILL MONUMENT
  function buildWindmillModel() {
    const g = new VoxelGrid();
    const grass = (x, y, z) => ((x + z) % 2 === 0 ? "#8ac24f" : "#77ab41");
    const wheat = (x, y, z) => ((x % 3 === 0) ? "#e8bd41" : "#f5d058");
    const wall = (x, y, z) => ((x + y + z) % 4 === 0 ? "#e6d8be" : "#f7efe0");
    const roof = (x, y, z) => ((x + z) % 2 === 0 ? "#cf4c3c" : "#ba4032");

    // Meadow base + golden wheat field + blue stream
    g.box(-28, 0, -28, 28, 2, 28, grass);
    g.box(-26, 3, -22, -10, 3, 20, wheat);
    g.box(14, 2, -28, 20, 2, 28, "#47b4d4");
    g.box(13, 3, -2, 21, 3, 4, "#a8703b"); // little footbridge
    // White picket fence accents
    for (let z = -22; z <= 22; z += 4) {
      g.box(-27, 3, z, -27, 5, z, "#fcfaf4");
      g.box(-9, 3, z, -9, 5, z, "#fcfaf4");
    }
    // Red & yellow flowers
    g.set(-4, 3, 18, "#e84a43");
    g.set(4, 3, 20, "#ffd93b");
    g.set(8, 3, 14, "#e84a43");

    // Tapered cream stone windmill tower
    for (let y = 3; y <= 38; y++) {
      const t = (y - 3) / 35;
      const r = 9.5 - t * 3.5;
      const ri = Math.ceil(r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dz = -ri; dz <= ri; dz++) {
          if (dx * dx + dz * dz <= r * r) g.set(dx, y, dz, wall(dx, y, dz));
        }
      }
    }
    // Open walkable doorway + hollow ground mill room!
    g.clearBox(-5, 4, -5, 5, 11, 5);
    g.clearBox(-2, 4, 5, 2, 9, 10);
    g.box(-1, 18, 8, 1, 22, 8, "#ffe169");
    // Red tiled conical roof
    for (let y = 39; y <= 49; y++) {
      const r = 7.4 - (y - 39) * 0.72;
      const ri = Math.ceil(r);
      for (let dx = -ri; dx <= ri; dx++) {
        for (let dz = -ri; dz <= ri; dz++) {
          if (dx * dx + dz * dz <= r * r) g.set(dx, y, dz, roof(dx, y, dz));
        }
      }
    }
    // 4 giant wooden & cream-canvas windmill sails on front (+Z)!
    const hubY = 33, hubZ = 8;
    g.box(-2, hubY - 2, hubZ - 2, 2, hubY + 2, hubZ + 2, "#5c361a");
    const angles = [0.25, 0.25 + Math.PI * 0.5, 0.25 + Math.PI, 0.25 + Math.PI * 1.5];
    for (const ang of angles) {
      const ca = Math.cos(ang), sa = Math.sin(ang);
      for (let s = 2; s <= 24; s++) {
        const sx = Math.round(ca * s);
        const sy = Math.round(hubY + sa * s);
        g.box(sx, sy, hubZ + 2, sx, sy, hubZ + 2, "#5c361a");
        if (s >= 6) {
          for (let w = 1; w <= 5; w++) {
            const wx = Math.round(sx - sa * w);
            const wy = Math.round(sy + ca * w);
            g.set(wx, wy, hubZ + 2, w === 5 || s % 4 === 0 ? "#8a5a34" : "#fcf7ea");
          }
        }
      }
    }
    return g.compile();
  }

  // 9. ULTRA-HIGH-RES GOLDEN OASIS PYRAMID MONUMENT
  function buildPyramidModel() {
    const g = new VoxelGrid();
    const sand = (x, y, z) => ((x + z) % 3 === 0 ? "#efd99e" : "#e0c580");
    const sandDark = "#c4a35a";
    const gold = "#ffd43b";
    const oasis = (x, y, z) => ((x + z) % 3 === 0 ? "#5cc8e3" : "#35a4c2");

    // Warm desert sand base + bright turquoise oasis pool
    g.box(-28, 0, -28, 28, 1, 28, sandDark);
    g.box(-28, 2, -28, 28, 2, 28, (x, y, z) => {
      if (x >= 10 && x <= 25 && z >= 8 && z <= 24) {
        if (Math.hypot(x - 18, z - 16) <= 7.2) return oasis(x, y, z);
      }
      return sand(x, y, z);
    });
    // Oasis grassy rim & palm trees
    for (let x = 9; x <= 26; x++) {
      for (let z = 7; z <= 25; z++) {
        const d = Math.hypot(x - 18, z - 16);
        if (d > 7.2 && d <= 9.2) g.set(x, 2, z, "#85be4d");
      }
    }
    addPalmTree(g, 24, 3, 22, 1.2, 1.0, 12);
    addPalmTree(g, 11, 3, 22, -1.0, 1.0, 11);
    addPalmTree(g, 24, 3, 9, 1.0, -1.0, 12);

    // Grand stepped sandstone pyramid with gleaming golden capstone!
    for (let y = 3; y <= 40; y++) {
      const r = Math.max(0, 21 - Math.floor((y - 3) * 0.56));
      const isGold = y >= 33;
      const col = isGold ? gold : (y % 4 === 0 ? sandDark : sand);
      g.box(-r - 2, y, -r - 2, r - 2, y, r - 2, col);
    }
    // Walkable royal entrance tunnel opening into a gleaming golden treasure chamber!
    g.box(-5, 3, 18, 1, 10, 21, sandDark);
    g.clearBox(-3, 3, 4, -1, 8, 22);
    g.clearBox(-8, 3, -7, 4, 10, 5);
    g.box(-8, 2, -7, 4, 2, 21, sandDark);
    g.box(-4, 3, -4, 0, 5, -1, gold); // golden treasure hoard inside!
    // Decorative stone obelisk flanking the entrance
    g.box(-20, 3, 18, -16, 17, 22, "#d8c492");
    g.box(-19, 18, 19, -17, 21, 21, gold);

    return g.compile();
  }

  const RAW_MODELS = {
    banana: buildBananaModel(),
    castle: buildCastleModel(),
    ship: buildShipModel(),
    volcano: buildVolcanoModel(),
    lighthouse: buildLighthouseModel(),
    rocket: buildRocketModel(),
    treehouse: buildTreehouseModel(),
    windmill: buildWindmillModel(),
    pyramid: buildPyramidModel(),
  };

  // Adorable high-detail 3D Voxel Fat Monkey matching our 2D Fat Monkey sprite!
  // 20 internal voxels tall * 0.14 scale = 2.8 world voxels tall!
  function buildVoxelMonkeyModel() {
    const g = new VoxelGrid();
    const fur = "#8a5026";
    const furHi = "#a16132";
    const furDark = "#633616";
    const tan = "#f5cb96";
    const tanDark = "#dfb078";
    const eye = "#1a1310";
    const white = "#ffffff";

    // Cute stubby feet (y = 0..2)
    g.box(-4, 0, -1, -1, 1, 3, tan);
    g.box(1, 0, -1, 4, 1, 3, tan);
    g.box(-4, 2, -1, -1, 3, 1, furDark);
    g.box(1, 2, -1, 4, 3, 1, furDark);

    // Round plump monkey body + cute tan stomach (y = 3..10)
    for (let y = 3; y <= 10; y++) {
      const t = (y - 3) / 7;
      const rx = 5.4 - Math.abs(t - 0.45) * 1.8;
      const rz = 4.6 - Math.abs(t - 0.42) * 1.8;
      for (let x = -6; x <= 6; x++) {
        for (let z = -5; z <= 6; z++) {
          if ((x * x) / (rx * rx) + (z * z) / (rz * rz) <= 1.0) {
            const isBelly = z > 1.8 && Math.abs(x) <= 3 && y >= 4 && y <= 9;
            g.set(x, y, z, isBelly ? (y === 4 ? tanDark : tan) : (y > 8 ? furHi : fur));
          }
        }
      }
    }

    // Cute rounded arms resting by sides with tan little hands (y = 5..9)
    g.box(-7, 6, -1, -5, 9, 1, fur);
    g.box(5, 6, -1, 7, 9, 1, fur);
    g.box(-7, 4, 0, -5, 5, 2, tan);
    g.box(5, 4, 0, 7, 5, 2, tan);

    // Big expressive round monkey head (y = 10..19)
    for (let y = 10; y <= 19; y++) {
      const t = (y - 14.5) / 4.8;
      const r = Math.sqrt(Math.max(0, 1 - t * t)) * 5.6;
      const ri = Math.ceil(r);
      for (let x = -ri; x <= ri; x++) {
        for (let z = -ri; z <= ri; z++) {
          if (x * x + z * z <= r * r) {
            const isFaceMask = z >= 3 && (
              (y >= 11 && y <= 14 && Math.abs(x) <= 4) ||
              (y >= 14 && y <= 16 && Math.abs(x) <= 3 && Math.abs(x) >= 0)
            );
            g.set(x, y, z, isFaceMask ? tan : (y >= 17 ? furHi : fur));
          }
        }
      }
    }
    // Cute rounded muzzle snout protruding slightly (+Z)
    g.box(-3, 11, 4, 3, 13, 6, tan);
    g.box(-1, 12, 6, 1, 12, 6, furDark); // cute little smile/nose accent
    // Bright glossy eyes with tiny white shine!
    g.box(-3, 14, 5, -2, 15, 5, eye);
    g.set(-2, 15, 5, white);
    g.box(2, 14, 5, 3, 15, 5, eye);
    g.set(3, 15, 5, white);
    // Cute side ears (fur rim + tan center)
    g.box(-7, 13, -1, -5, 16, 1, fur);
    g.box(-6, 14, 1, -6, 15, 1, tan);
    g.box(5, 13, -1, 7, 16, 1, fur);
    g.box(6, 14, 1, 6, 15, 1, tan);
    // Cute messy hair tuft on top of head!
    g.box(-1, 19, 0, 1, 20, 1, furHi);
    g.set(0, 21, 0, furHi);
    g.set(-2, 20, 0, fur);

    // Expressive curled S-shaped monkey tail behind (-Z)
    const tailPts = [[0, 4, -5], [0, 4, -6], [0, 5, -7], [0, 6, -8], [0, 8, -8], [0, 10, -8], [0, 11, -7], [0, 10, -6]];
    for (const [tx, ty, tz] of tailPts) {
      g.box(tx, ty, tz, tx + 1, ty + 1, tz, furDark);
    }

    return g.compile();
  }

  // Spinning 3D Voxel Gold Coin (~1.2 world voxels tall)
  function buildVoxelCoinModel() {
    const g = new VoxelGrid();
    const gold = "#ffd236";
    const edge = "#d99b14";
    const hi = "#fff5a8";
    for (let x = -3; x <= 3; x++) {
      for (let y = 0; y <= 6; y++) {
        const d = Math.hypot(x, y - 3);
        if (d <= 3.3) {
          g.set(x, y, 0, d > 2.4 ? edge : (y > 3 && x < 1 ? hi : gold));
          if (d <= 2.4) g.set(x, y, 1, gold);
        }
      }
    }
    return g.compile();
  }

  const MONKEY_MODEL = buildVoxelMonkeyModel();
  const COIN_MODEL = buildVoxelCoinModel();

  let glCanvas = null;
  let gl = null;
  let program = null;
  let uniforms = {};
  let attribs = {};
  let gpuModels = {};
  let gpuMonkey = null;
  let gpuCoin = null;

  const VS_SRC = `
    attribute vec3 aPos;
    attribute vec3 aNorm;
    attribute vec3 aCol;
    attribute vec2 aMeta;

    uniform float uYaw;
    uniform float uPitch;
    uniform float uScale;
    uniform float uCamDist;
    uniform float uAspect;
    uniform vec3 uCamTarget;
    uniform vec3 uObjPos;
    uniform float uObjRotY;
    uniform vec3 uObjScale;

    varying vec3 vNorm;
    varying vec3 vCol;
    varying vec2 vMeta;
    varying vec3 vCamPos;
    varying float vWorldY;

    void main() {
      float coy = cos(uObjRotY), soy = sin(uObjRotY);
      vec3 sp0 = aPos * uObjScale;
      vec3 wp = vec3(sp0.x * coy + sp0.z * soy, sp0.y, -sp0.x * soy + sp0.z * coy) + uObjPos - uCamTarget;
      vec3 wn = vec3(aNorm.x * coy + aNorm.z * soy, aNorm.y, -aNorm.x * soy + aNorm.z * coy);

      float cy = cos(uYaw), sy = sin(uYaw);
      float cp = cos(uPitch), sp = sin(uPitch);

      vec3 p1 = vec3(wp.x * cy + wp.z * sy, wp.y, -wp.x * sy + wp.z * cy);
      vec3 p2 = vec3(p1.x, p1.y * cp - p1.z * sp, p1.y * sp + p1.z * cp);

      vec3 n1 = vec3(wn.x * cy + wn.z * sy, wn.y, -wn.x * sy + wn.z * cy);
      vec3 n2 = vec3(n1.x, n1.y * cp - n1.z * sp, n1.y * sp + n1.z * cp);

      float z = uCamDist - p2.z;
      float proj = (uScale * 2.15) / max(4.0, z);
      gl_Position = vec4(p2.x * proj / uAspect, p2.y * proj, -(p2.z / (uCamDist * 2.4)) * 0.85, 1.0);

      vNorm = normalize(n2);
      vCol = aCol;
      vMeta = aMeta;
      vCamPos = p2;
      vWorldY = aPos.y;
    }
  `;

  const FS_SRC = `
    precision mediump float;
    varying vec3 vNorm;
    varying vec3 vCol;
    varying vec2 vMeta;
    varying vec3 vCamPos;
    varying float vWorldY;

    uniform float uProgress;
    uniform float uFlash;
    uniform float uCutaway;
    uniform vec3 uMonkeyCam;
    uniform float uMonkeyFeetY;

    void main() {
      // 50% opacity cutaway ONLY for walls/roofs ABOVE the monkey's feet that actually cover him!
      if (uCutaway > 0.5 && vWorldY > uMonkeyFeetY && vCamPos.z > uMonkeyCam.z + 0.65) {
        float dXY = length(vCamPos.xy - uMonkeyCam.xy);
        if (dXY < 4.2) {
          if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 0.5) discard;
        }
      }

      vec3 lightDir = normalize(vec3(0.45, 0.80, 0.42));
      float diff = max(0.0, dot(vNorm, lightDir));
      float shade = (0.58 + 0.46 * diff) * vMeta.y;

      vec3 rgb;
      if (uProgress >= 1.0) {
        rgb = vCol * shade + vec3(uFlash * 0.65);
      } else {
        float dLine = abs(vMeta.x - uProgress);
        if (uProgress > 0.01 && dLine < 0.025) {
          rgb = vec3(0.95, 0.74, 0.25) * (0.65 + 0.4 * diff);
        } else if (vMeta.x <= uProgress) {
          rgb = vec3(0.24, 0.24, 0.28) * (0.72 + 0.58 * diff) * vMeta.y;
        } else {
          rgb = vec3(0.09, 0.09, 0.12) * (0.78 + 0.62 * diff) * vMeta.y;
        }
      }
      gl_FragColor = vec4(clamp(rgb, 0.0, 1.0), 1.0);
    }
  `;

  function uploadModel(model) {
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, model.bufferData, gl.STATIC_DRAW);
    return {
      vbo,
      vertexCount: model.vertexCount,
      span: model.span,
      voxelCount: model.voxelCount,
      cx: model.cx,
      cy: model.cy,
      cz: model.cz,
      minY: model.minY,
      maxY: model.maxY,
    };
  }

  function initGL() {
    if (gl) return true;
    glCanvas = document.createElement("canvas");
    glCanvas.width = 768;
    glCanvas.height = 768;
    gl = glCanvas.getContext("webgl", { alpha: true, antialias: true, premultipliedAlpha: false });
    if (!gl) return false;

    const compileShader = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      return sh;
    };
    const vs = compileShader(gl.VERTEX_SHADER, VS_SRC);
    const fs = compileShader(gl.FRAGMENT_SHADER, FS_SRC);
    program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.useProgram(program);

    attribs = {
      aPos: gl.getAttribLocation(program, "aPos"),
      aNorm: gl.getAttribLocation(program, "aNorm"),
      aCol: gl.getAttribLocation(program, "aCol"),
      aMeta: gl.getAttribLocation(program, "aMeta"),
    };
    uniforms = {
      uYaw: gl.getUniformLocation(program, "uYaw"),
      uPitch: gl.getUniformLocation(program, "uPitch"),
      uScale: gl.getUniformLocation(program, "uScale"),
      uCamDist: gl.getUniformLocation(program, "uCamDist"),
      uAspect: gl.getUniformLocation(program, "uAspect"),
      uCamTarget: gl.getUniformLocation(program, "uCamTarget"),
      uObjPos: gl.getUniformLocation(program, "uObjPos"),
      uObjRotY: gl.getUniformLocation(program, "uObjRotY"),
      uObjScale: gl.getUniformLocation(program, "uObjScale"),
      uProgress: gl.getUniformLocation(program, "uProgress"),
      uFlash: gl.getUniformLocation(program, "uFlash"),
      uCutaway: gl.getUniformLocation(program, "uCutaway"),
      uMonkeyCam: gl.getUniformLocation(program, "uMonkeyCam"),
      uMonkeyFeetY: gl.getUniformLocation(program, "uMonkeyFeetY"),
    };

    for (const [id, model] of Object.entries(RAW_MODELS)) {
      gpuModels[id] = uploadModel(model);
    }
    gpuMonkey = uploadModel(MONKEY_MODEL);
    gpuCoin = uploadModel(COIN_MODEL);

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    return true;
  }

  function bindMesh(gm) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gm.vbo);
    const stride = 11 * 4;
    gl.enableVertexAttribArray(attribs.aPos);
    gl.vertexAttribPointer(attribs.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(attribs.aNorm);
    gl.vertexAttribPointer(attribs.aNorm, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(attribs.aCol);
    gl.vertexAttribPointer(attribs.aCol, 3, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(attribs.aMeta);
    gl.vertexAttribPointer(attribs.aMeta, 2, gl.FLOAT, false, stride, 36);
  }

  function drawVoxelMonument(ctx, id, cx, cy, size, yaw, pitch, progress, popScale = 1, flash = 0) {
    if (!initGL()) return;
    const gm = gpuModels[id];
    if (!gm) return;

    const targetPx = Math.max(480, Math.min(1200, Math.round(size * (window.devicePixelRatio || 1))));
    if (glCanvas.width !== targetPx || glCanvas.height !== targetPx) {
      glCanvas.width = targetPx;
      glCanvas.height = targetPx;
    }

    gl.viewport(0, 0, glCanvas.width, glCanvas.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(program);
    bindMesh(gm);
    gl.uniform1f(uniforms.uYaw, yaw);
    gl.uniform1f(uniforms.uPitch, pitch);
    gl.uniform1f(uniforms.uScale, 1.85 * popScale);
    gl.uniform1f(uniforms.uCamDist, gm.span * 2.55);
    gl.uniform1f(uniforms.uAspect, 1.0);
    gl.uniform3f(uniforms.uCamTarget, 0, 0, 0);
    gl.uniform3f(uniforms.uObjPos, 0, 0, 0);
    gl.uniform1f(uniforms.uObjRotY, 0);
    gl.uniform3f(uniforms.uObjScale, 1, 1, 1);
    gl.uniform1f(uniforms.uProgress, progress);
    gl.uniform1f(uniforms.uFlash, flash);
    gl.uniform1f(uniforms.uCutaway, 0.0);
    gl.drawArrays(gl.TRIANGLES, 0, gm.vertexCount);

    ctx.save();
    ctx.fillStyle = "rgba(38, 48, 56, 0.22)";
    ctx.beginPath();
    ctx.ellipse(cx, cy + size * 0.35, size * 0.30 * popScale, size * 0.075 * popScale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(glCanvas, cx - size * 0.5, cy - size * 0.5, size, size);
    ctx.restore();
  }

  // ---- True 3D Voxel Collision Helpers ----
  function isSolid(id, gx, gy, gz) {
    const m = RAW_MODELS[id];
    if (!m) return false;
    const ix = Math.round(gx);
    const iy = Math.round(gy);
    const iz = Math.round(gz);
    if (ix < -HALF || ix >= HALF || iy < 0 || iy >= GRID || iz < -HALF || iz >= HALF) return false;
    return m.cells[(ix + HALF) + iy * STRIDE_Y + (iz + HALF) * STRIDE_Z] !== 0;
  }

  // Footprint solid check so monkey NEVER slips through voxel seams or stair edges!
  function isFootprintSolid(id, gx, gy, gz, rad = 0.32) {
    return isSolid(id, gx, gy, gz)
      || isSolid(id, gx - rad, gy, gz - rad)
      || isSolid(id, gx + rad, gy, gz - rad)
      || isSolid(id, gx - rad, gy, gz + rad)
      || isSolid(id, gx + rad, gy, gz + rad);
  }

  function getSurfaceY(id, gx, gz, maxSearchY = 60) {
    const m = RAW_MODELS[id];
    if (!m) return 2;
    const ix = Math.max(-HALF, Math.min(HALF - 1, Math.round(gx)));
    const iz = Math.max(-HALF, Math.min(HALF - 1, Math.round(gz)));
    const topY = Math.min(GRID - 2, Math.round(maxSearchY));
    for (let y = topY; y >= 0; y--) {
      if (isSolid(id, ix, y, iz) && !isSolid(id, ix, y + 1, iz) && !isSolid(id, ix, y + 2, iz)) {
        return y + 1;
      }
    }
    return 2;
  }

  function getSpawnPoint(id) {
    const m = RAW_MODELS[id];
    if (!m) return { x: 0, y: 5, z: 22 };
    const candidates = [
      [0, 26], [0, 22], [0, 18], [0, 15], [4, 20], [-4, 20], [0, 0],
    ];
    for (const [cx0, cz0] of candidates) {
      for (let y = 30; y >= 1; y--) {
        if (isSolid(id, cx0, y, cz0) && !isSolid(id, cx0, y + 1, cz0) && !isSolid(id, cx0, y + 2, cz0) && !isSolid(id, cx0, y + 3, cz0)) {
          return { x: cx0, y: y + 1, z: cz0 };
        }
      }
    }
    return { x: 0, y: 6, z: 22 };
  }

  function drawExplore(ctx, id, w, h, cam, monkey, coins, time) {
    if (!initGL()) return;
    const m = RAW_MODELS[id];
    const gm = gpuModels[id];
    if (!m || !gm) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rw = Math.max(320, Math.round(w * dpr));
    const rh = Math.max(240, Math.round(h * dpr));
    if (glCanvas.width !== rw || glCanvas.height !== rh) {
      glCanvas.width = rw;
      glCanvas.height = rh;
    }

    gl.viewport(0, 0, rw, rh);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(program);
    const aspect = w / Math.max(1, h);
    const camTx = cam.x - m.cx;
    const camTy = cam.y - m.cy;
    const camTz = cam.z - m.cz;

    gl.uniform1f(uniforms.uYaw, cam.yaw);
    gl.uniform1f(uniforms.uPitch, cam.pitch);
    gl.uniform1f(uniforms.uScale, cam.zoom || 3.1);
    gl.uniform1f(uniforms.uCamDist, cam.dist || 62);
    gl.uniform1f(uniforms.uAspect, aspect);
    gl.uniform3f(uniforms.uCamTarget, camTx, camTy, camTz);
    gl.uniform1f(uniforms.uProgress, 1.0);
    gl.uniform1f(uniforms.uFlash, 0.0);

    // Raycast from monkey torso toward camera: ONLY enable 50% cutaway when a wall/roof actually blocks the monkey!
    if (monkey) {
      const cy = Math.cos(cam.yaw), sy = Math.sin(cam.yaw);
      const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
      const dirX = -cp * sy;
      const dirY = sp;
      const dirZ = cp * cy;
      let occluded = false;
      for (let t = 1.6; t <= 26.0; t += 0.65) {
        const rx = Math.round(monkey.x + dirX * t);
        const ry = Math.round(monkey.y + 1.3 + dirY * t);
        const rz = Math.round(monkey.z + dirZ * t);
        if (ry > monkey.y + 0.4 && isSolid(id, rx, ry, rz)) {
          occluded = true;
          break;
        }
      }
      if (occluded) {
        const mwx = (monkey.x - m.cx) - camTx;
        const mwy = (monkey.y + 1.4 - m.cy) - camTy;
        const mwz = (monkey.z - m.cz) - camTz;
        const mp1x = mwx * cy + mwz * sy;
        const mp1z = -mwx * sy + mwz * cy;
        const mp2y = mwy * cp - mp1z * sp;
        const mp2z = mwy * sp + mp1z * cp;
        gl.uniform3f(uniforms.uMonkeyCam, mp1x, mp2y, mp2z);
        gl.uniform1f(uniforms.uMonkeyFeetY, (monkey.y - 0.5 - m.cy) + 0.6);
        gl.uniform1f(uniforms.uCutaway, 1.0);
      } else {
        gl.uniform1f(uniforms.uCutaway, 0.0);
      }
    } else {
      gl.uniform1f(uniforms.uCutaway, 0.0);
    }

    // 1. Draw the full 3D voxel monument (with 50% cutaway over monkey inside tunnels!)
    bindMesh(gm);
    gl.uniform3f(uniforms.uObjPos, 0, 0, 0);
    gl.uniform1f(uniforms.uObjRotY, 0);
    gl.uniform3f(uniforms.uObjScale, 1, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, gm.vertexCount);

    // 2. Draw the adorable 2.8-voxel-tall 3D Fat Monkey (no cutaway on monkey himself!)
    gl.uniform1f(uniforms.uCutaway, 0.0);
    if (gpuMonkey && monkey) {
      bindMesh(gpuMonkey);
      const s = 0.138; // 21 monkey voxels * 0.138 ≈ 2.9 world voxels tall!
      const bob = monkey.moving && monkey.grounded ? Math.abs(Math.sin(time * 14)) * 0.24 : 0;
      const squashY = monkey.grounded ? 1 : 1.07;
      // Foot bottom in local model space is (minY - 0.5 - cy) * s; top face of ground voxel (y-1) is (y - 0.5)!
      const footOffset = (gpuMonkey.cy - (gpuMonkey.minY - 0.5)) * s * squashY;
      const mx = monkey.x - m.cx;
      const my = (monkey.y - 0.5 - m.cy) + footOffset + bob;
      const mz = monkey.z - m.cz;
      gl.uniform3f(uniforms.uObjPos, mx, my, mz);
      gl.uniform1f(uniforms.uObjRotY, monkey.rotY || 0);
      gl.uniform3f(uniforms.uObjScale, s, s * squashY, s);
      gl.drawArrays(gl.TRIANGLES, 0, gpuMonkey.vertexCount);
    }

    // 3. Draw spinning 3D Gold Coins floating across roofs, bridges, stairs & secret interiors!
    if (gpuCoin && coins && coins.length) {
      bindMesh(gpuCoin);
      const cs = 0.22;
      for (const c of coins) {
        const hover = Math.sin(time * 4.5 + c.phase) * 0.35;
        gl.uniform3f(uniforms.uObjPos, c.x - m.cx, c.y - m.cy + hover, c.z - m.cz);
        gl.uniform1f(uniforms.uObjRotY, time * 2.8 + c.phase);
        gl.uniform3f(uniforms.uObjScale, cs, cs, cs);
        gl.drawArrays(gl.TRIANGLES, 0, gpuCoin.vertexCount);
      }
    }

    ctx.drawImage(glCanvas, 0, 0, w, h);
  }

  global.VoxelMonuments = {
    draw: drawVoxelMonument,
    drawExplore,
    isSolid,
    isFootprintSolid,
    getSurfaceY,
    getSpawnPoint,
    models: RAW_MODELS,
  };
})(window);

