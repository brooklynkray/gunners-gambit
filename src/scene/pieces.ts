// The two batteries. Turned bases with a gunner's helmet, field gun, gun horse, padre's mitre, Master Gunner's grenade and the CO's crown.
// One square is 1 unit. Pieces stand on y = 0 and face -z.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Color, PieceSymbol } from '../chess/match';

type P = [r: number, y: number, fillet?: number];
type Layer = 'body' | 'trim' | 'enamel';
type Parts = Partial<Record<Layer, THREE.BufferGeometry[]>>;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A lathe profile from corners, each rounded by its own radius, as a turner would leave it. */
function profile(pts: P[]): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  pts.forEach(([r, y, f = 0], i) => {
    const c = new THREE.Vector2(r, y);
    if (!f || i === 0 || i === pts.length - 1) { out.push(c); return; }
    const a = new THREE.Vector2(pts[i - 1][0], pts[i - 1][1]).sub(c), b = new THREE.Vector2(pts[i + 1][0], pts[i + 1][1]).sub(c);
    const k = Math.min(f, a.length() * 0.49, b.length() * 0.49), p = a.setLength(k).add(c), q = b.setLength(k).add(c), n = f > 0.03 ? 10 : 5;
    for (let j = 0; j <= n; j++) { const t = j / n, u = 1 - t; out.push(new THREE.Vector2(u * u * p.x + 2 * u * t * c.x + t * t * q.x, u * u * p.y + 2 * u * t * c.y + t * t * q.y)); }
  });
  // Extra rings close to each end of long runs keep their shading flat
  const full: THREE.Vector2[] = [];
  out.forEach((p, i) => { full.push(p); const n = out[i + 1]; if (n && p.distanceTo(n) > 0.05) full.push(p.clone().lerp(n, 0.04), p.clone().lerp(n, 0.96)); });
  return full;
}
const turn = (pts: P[], seg = 56) => new THREE.LatheGeometry(profile(pts), seg);
const place = (g: THREE.BufferGeometry, p = V(0, 0, 0), rx = 0, ry = 0, rz = 0) => g.applyMatrix4(new THREE.Matrix4().compose(p, new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(1, 1, 1)));
const ball = (r: number, p: THREE.Vector3) => place(new THREE.SphereGeometry(r, 24, 16), p);
const hoop = (R: number, r: number, y: number, seg = 56) => place(new THREE.TorusGeometry(R, r, 10, seg), V(0, y, 0), Math.PI / 2);

/** The stepped foot every piece shares, with an enamel band in regimental colours. */
function foot(R: number): { body: P[]; enamel: THREE.BufferGeometry; trim: THREE.BufferGeometry } {
  return {
    body: [[0, 0], [R, 0, 0.012], [R, 0.05, 0.02], [R * 0.95, 0.065, 0.008], [R * 0.95, 0.125, 0.008], [R * 0.985, 0.135, 0.01], [R * 0.985, 0.165, 0.02], [R * 0.86, 0.2, 0.05]],
    enamel: turn([[R * 0.95, 0.069], [R * 0.968, 0.073, 0.004], [R * 0.968, 0.119, 0.004], [R * 0.95, 0.123]]),
    trim: hoop(R * 0.8, 0.016, 0.212),
  };
}

function pawn(): Parts {
  const f = foot(0.31);
  return {
    body: [turn([...f.body, [0.17, 0.27, 0.1], [0.105, 0.5, 0.12], [0.13, 0.565, 0.02], [0.175, 0.585, 0.012], [0.175, 0.615, 0.012], [0.1, 0.635, 0.02], [0.1, 0.66]]), ball(0.158, V(0, 0.765, 0))],
    // A shallow steel helmet: the gunner's hat, and still the shape of a pawn
    trim: [turn([[0.15, 0.818], [0.248, 0.8, 0.006], [0.254, 0.812, 0.006], [0.183, 0.845, 0.03], [0.166, 0.915, 0.06], [0.09, 0.963, 0.06], [0, 0.968]]), f.trim],
    enamel: [f.enamel],
  };
}

function rook(): Parts {
  const f = foot(0.37), top = 0.47, axle = top + 0.2;
  const body: THREE.BufferGeometry[] = [turn([...f.body, [0.27, 0.25, 0.05], [0.245, 0.36, 0.08], [0.345, 0.425, 0.03], [0.345, top, 0.012], [0, top]])];
  const trim: THREE.BufferGeometry[] = [f.trim];
  const lift = 0.2; // the barrel's elevation
  // Barrel: breech ring, reinforce, taper, muzzle swell and a real bore
  body.push(place(turn([[0, -0.27], [0.05, -0.27, 0.01], [0.076, -0.25, 0.01], [0.076, -0.15, 0.01], [0.064, -0.14, 0.006], [0.058, 0.08, 0.02], [0.044, 0.36, 0.02], [0.056, 0.39, 0.012], [0.056, 0.425, 0.01], [0.032, 0.428, 0.004], [0.03, 0.26], [0, 0.26]], 32), V(0, axle + 0.055, 0), -Math.PI / 2 + lift));
  // Recuperator tube under the barrel and the cradle that carries both
  body.push(place(turn([[0, -0.14], [0.034, -0.14, 0.01], [0.034, 0.2, 0.01], [0, 0.2]], 20), V(0, axle - 0.015, 0), -Math.PI / 2 + lift));
  // Trail down to the spade at the back
  body.push(place(new RoundedBoxGeometry(0.075, 0.055, 0.4, 3, 0.015), V(0, axle - 0.095, 0.17), 0.36), place(new RoundedBoxGeometry(0.15, 0.09, 0.025, 2, 0.008), V(0, top + 0.045, 0.325), -0.25));
  body.push(place(new THREE.CylinderGeometry(0.02, 0.02, 0.52, 14), V(0, axle, 0), 0, 0, Math.PI / 2));
  for (const s of [-1, 1]) {
    // Shield, a plate each side of the barrel
    body.push(place(new RoundedBoxGeometry(0.125, 0.25, 0.018, 2, 0.007), V(s * 0.125, axle + 0.075, -0.075), -0.12, s * -0.16));
    const wheel: THREE.BufferGeometry[] = [new THREE.TorusGeometry(0.17, 0.021, 10, 40), new THREE.CylinderGeometry(0.036, 0.036, 0.07, 18).rotateX(Math.PI / 2)];
    for (let i = 0; i < 10; i++) wheel.push(new THREE.CylinderGeometry(0.0085, 0.012, 0.15, 7).translate(0, 0.088, 0).rotateZ((i / 10) * Math.PI * 2));
    for (const w of wheel) trim.push(place(w, V(s * 0.225, axle - 0.01, 0), 0, Math.PI / 2));
  }
  return { body, trim, enamel: [f.enamel] };
}

function bishop(): Parts {
  const f = foot(0.33);
  const mitre = new THREE.LatheGeometry(profile([[0.1, 0.86], [0.13, 0.875, 0.02], [0.178, 0.98, 0.09], [0.15, 1.13, 0.12], [0.045, 1.275, 0.05], [0, 1.285]]).flatMap((p, i, a) => { const n = a[i + 1]; if (!n) return [p]; const k = Math.max(1, Math.ceil(p.distanceTo(n) / 0.006)); return Array.from({ length: k }, (_, j) => p.clone().lerp(n, j / k)); }), 160);
  // The mitre's cut: a slanted groove pressed into the front
  const pos = mitre.getAttribute('position'), n = V(0, 0.8, 0.62).normalize();
  for (let i = 0; i < pos.count; i++) {
    const p = V(pos.getX(i), pos.getY(i), pos.getZ(i)), d = Math.abs(p.clone().sub(V(0, 1.085, -0.05)).dot(n));
    if (p.z < 0.03 && d < 0.02) { const k = 1 - 0.36 * THREE.MathUtils.smoothstep(0.02 - d, 0, 0.009) * THREE.MathUtils.smoothstep(0.03 - p.z, 0, 0.03); pos.setXYZ(i, p.x * k, p.y, p.z * k); }
  }
  mitre.computeVertexNormals();
  return {
    body: [turn([...f.body, [0.175, 0.29, 0.1], [0.098, 0.7, 0.2], [0.125, 0.755, 0.02], [0.2, 0.775, 0.012], [0.2, 0.805, 0.012], [0.12, 0.825, 0.015], [0.1, 0.87]]), mitre],
    trim: [f.trim, hoop(0.137, 0.017, 0.862), place(new RoundedBoxGeometry(0.026, 0.13, 0.026, 2, 0.008), V(0, 1.345, 0)), place(new RoundedBoxGeometry(0.09, 0.026, 0.026, 2, 0.008), V(0, 1.362, 0))],
    enamel: [f.enamel],
  };
}

/** A flaming grenade, the old ordnance mark: ball and a twist of fire. */
function grenade(y: number, r: number): THREE.BufferGeometry[] {
  const fire = new THREE.LatheGeometry(profile([[0.012, 0], [r * 0.62, r * 0.7, r * 0.6], [r * 0.5, r * 1.6, r], [0, r * 2.9]]).flatMap((p, i, a) => { const n = a[i + 1]; return n ? Array.from({ length: 5 }, (_, j) => p.clone().lerp(n, j / 5)) : [p]; }), 60);
  const pos = fire.getAttribute('position');
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), h = pos.getY(i), z = pos.getZ(i), a = Math.atan2(z, x) + h * 9, k = 1 + 0.28 * Math.cos(a * 5) * Math.min(1, h / r); pos.setXYZ(i, x * k, h, z * k); }
  fire.computeVertexNormals();
  return [ball(r, V(0, y, 0)), hoop(r * 0.42, r * 0.17, y + r * 0.92, 24), fire.translate(0, y + r * 0.9, 0)];
}

function queen(): Parts {
  const f = foot(0.36), rim = 1.33;
  const cup = new THREE.LatheGeometry(profile([[0.1, 1.05], [0.12, 1.07, 0.02], [0.155, 1.17, 0.08], [0.232, rim, 0.01], [0.216, rim + 0.004, 0.004], [0.14, 1.2, 0.05], [0, 1.18]]), 128);
  const pos = cup.getAttribute('position');
  for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); if (y > 1.2) pos.setY(i, y - ((y - 1.2) / (rim - 1.2)) * 0.052 * (0.5 - 0.5 * Math.cos(Math.atan2(z, x) * 9))); }
  cup.computeVertexNormals();
  const pearls = Array.from({ length: 9 }, (_, i) => { const a = (i / 9) * Math.PI * 2; return ball(0.024, V(Math.cos(a) * 0.226, rim + 0.014, Math.sin(a) * 0.226)); });
  return {
    body: [turn([...f.body, [0.195, 0.3, 0.11], [0.105, 0.82, 0.26], [0.135, 0.915, 0.02], [0.215, 0.935, 0.012], [0.215, 0.968, 0.012], [0.13, 0.99, 0.02], [0.13, 1.03, 0.01], [0.1, 1.06]]), cup],
    trim: [f.trim, hoop(0.143, 0.018, 1.05), ...pearls, ...grenade(1.335, 0.082)],
    enamel: [f.enamel, turn([[0.1375, 1.115], [0.152, 1.118, 0.004], [0.174, 1.176, 0.004], [0.158, 1.18]])],
  };
}

function king(): Parts {
  const f = foot(0.385);
  const trim: THREE.BufferGeometry[] = [f.trim, hoop(0.146, 0.019, 1.165), hoop(0.206, 0.017, 1.4)];
  // Crown: jewelled band, four arches, orb and a flared cross
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4, at = (r: number, y: number) => V(Math.cos(a) * r, y, Math.sin(a) * r);
    trim.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0.205, 1.4), at(0.232, 1.49), at(0.19, 1.58), at(0.09, 1.6), at(0, 1.575)]), 28, 0.0165, 10));
    for (const r of [[0.236, 1.475], [0.226, 1.525], [0.196, 1.572], [0.145, 1.6]]) trim.push(ball(0.0175, at(r[0] + 0.012, r[1] + 0.008)));
  }
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; trim.push(ball(i % 2 ? 0.017 : 0.028, V(Math.cos(a) * 0.212, 1.425, Math.sin(a) * 0.212))); }
  trim.push(ball(0.044, V(0, 1.61, 0)));
  const s = new THREE.Shape(), w = 0.016, W = 0.05, L = 0.078;
  s.moveTo(-W, -L); for (const [x, y] of [[W, -L], [w, -w], [L, -W], [L, W], [w, w], [W, L], [-W, L], [-w, w], [-L, W], [-L, -W], [-w, -w]]) s.lineTo(x, y);
  trim.push(new THREE.ExtrudeGeometry(s, { depth: 0.02, bevelSize: 0.006, bevelThickness: 0.008, bevelSegments: 3 }).translate(0, 1.72, -0.01));
  return {
    body: [turn([...f.body, [0.21, 0.31, 0.12], [0.115, 0.9, 0.28], [0.145, 1.02, 0.02], [0.232, 1.04, 0.012], [0.232, 1.078, 0.012], [0.14, 1.1, 0.02], [0.14, 1.14, 0.01], [0.128, 1.18, 0.02], [0.19, 1.385, 0.02], [0.205, 1.4, 0.006], [0, 1.4]])],
    trim,
    // Enamel cap of maintenance inside the arches
    enamel: [f.enamel, turn([[0.186, 1.405], [0.196, 1.47, 0.05], [0.13, 1.55, 0.06], [0, 1.562]])],
  };
}

/** The gun team's horse: a scanned bronze (CC0, Poly Haven) lifted off its plinth and set on our base. */
function knight(horse: THREE.BufferGeometry): Parts {
  const f = foot(0.35);
  return { body: [turn([...f.body, [0.25, 0.245, 0.05], [0.225, 0.3, 0.06], [0.275, 0.335, 0.02], [0.275, 0.375, 0.012], [0, 0.378]]), horse], trim: [f.trim, hoop(0.255, 0.014, 0.385)], enamel: [f.enamel] };
}

export function liftHorse(model: THREE.Object3D): { geometry: THREE.BufferGeometry; normalMap: THREE.Texture | null } {
  let mesh!: THREE.Mesh; model.updateWorldMatrix(true, true); model.traverse((o) => { if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh; });
  const src = mesh.geometry, idx = src.index!, flat = (name: string, n: number) => { const a = src.getAttribute(name), o = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) o[i * n + k] = a.getComponent(i, k); return new THREE.BufferAttribute(o, n); };
  const g = new THREE.BufferGeometry(); g.setAttribute('position', flat('position', 3)); g.setAttribute('normal', flat('normal', 3)); g.setAttribute('uv', flat('uv', 2)); g.applyMatrix4(mesh.matrixWorld);
  const p = g.getAttribute('position'), keep: number[] = [], PLINTH = 0.0655;
  for (let i = 0; i < idx.count; i += 3) { const t = [idx.getX(i), idx.getX(i + 1), idx.getX(i + 2)]; if (t.some((v) => p.getY(v) > PLINTH)) keep.push(...t); }
  g.setIndex(keep);
  for (let i = 0; i < p.count; i++) if (p.getY(i) < PLINTH) p.setY(i, PLINTH);
  const S = 2.85; g.translate(0, -PLINTH, -0.035).scale(S, S, S).rotateY(Math.PI).translate(0, 0.37, 0);
  return { geometry: g, normalMap: (mesh.material as THREE.MeshStandardMaterial).normalMap };
}

const tidy = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => { for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n); g.clearGroups(); return g.index ? g : mergeVertices(g); }));

export interface PieceKit { make(type: PieceSymbol, color: Color): THREE.Group; materials: Record<Color, Record<Layer, THREE.MeshPhysicalMaterial>>; height: Record<PieceSymbol, number> }

/** Faint polishing marks, so metal catches the light like something handled. */
function wear(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d')!; g.fillStyle = 'rgb(255,150,255)'; g.fillRect(0, 0, 512, 512);
  let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 90; i++) { const x = R() * 512, y = R() * 512, r = 20 + R() * 90, d = g.createRadialGradient(x, y, 0, x, y, r), v = R() > 0.5 ? 200 : 105; d.addColorStop(0, `rgba(255,${v},255,.28)`); d.addColorStop(1, `rgba(255,${v},255,0)`); g.fillStyle = d; g.fillRect(0, 0, 512, 512); }
  g.lineWidth = 0.6; for (let i = 0; i < 1100; i++) { const x = R() * 512, y = R() * 512; g.strokeStyle = `rgba(255,${R() > 0.5 ? 225 : 90},255,.16)`; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 20 + R() * 70, y + (R() - 0.5) * 5); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

export function makePieces(horse: ReturnType<typeof liftHorse>): PieceKit {
  const rough = wear();
  const metal = (color: number, roughness: number) => new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness, roughnessMap: rough });
  const enamel = (color: number) => new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
  const materials = {
    w: { body: metal(0xcf9a45, 0.44), trim: metal(0xe6bd74, 0.47), enamel: enamel(0x9b0f1c) },
    b: { body: metal(0x5d6a7b, 0.5), trim: metal(0xaeb8c3, 0.42), enamel: enamel(0x0d2f66) },
  };
  const shapes: Record<PieceSymbol, Parts> = { p: pawn(), r: rook(), n: knight(horse.geometry), b: bishop(), q: queen(), k: king() };
  const height = {} as Record<PieceSymbol, number>, merged = {} as Record<PieceSymbol, [Layer, THREE.BufferGeometry][]>;
  for (const [t, parts] of Object.entries(shapes) as [PieceSymbol, Parts][]) {
    const all = Object.entries(parts) as [Layer, THREE.BufferGeometry[]][];
    merged[t] = all.map(([l, gs]) => [l, tidy(gs)]);
    height[t] = Math.max(...merged[t].map(([, g]) => { g.computeBoundingBox(); return g.boundingBox!.max.y; }));
  }
  return {
    materials, height,
    make(type, color) {
      const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
      for (const [l, geo] of merged[type]) { const m = new THREE.Mesh(geo, materials[color][l]); m.castShadow = m.receiveShadow = true; inner.add(m); }
      inner.rotation.y = (color === 'b' ? Math.PI : 0) + (type === 'n' ? 0.55 : 0);
      g.userData = { type, color, inner };
      return g;
    },
  };
}
