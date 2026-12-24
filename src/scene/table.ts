// Pieces on the board: placing, sliding, capturing, and turning pointer positions into squares.
import * as THREE from 'three';
import { other, type Color, type Match, type Move, type PieceSymbol, type Square } from '../chess/match';
import type { PieceKit } from './pieces';
import { squareAt, squareFrom, TABLE_Y, type Stage } from './stage';
import type { Fx } from './fx';

export interface Marks { selected: Square | null; legal: Move[]; last: Move | undefined; check: Square | null; cursor: Square | null; hover: Square | null; /** squares the coach is pointing at */ hint?: Square[]; /** squares to blame for a move that is not allowed */ blame?: Square[] }
export interface Cues { place(strength: number): void; capture(gun: boolean): void; lift(): void }
interface Tween { t: number; dur: number; delay: number; step(k: number): void; done(): void }
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class Table {
  private on = new Map<Square, THREE.Group>();
  private taken: Record<Color, THREE.Group[]> = { w: [], b: [] };
  private tweens: Tween[] = [];
  private marks: Record<string, THREE.InstancedMesh>;
  private ray = new THREE.Raycaster();
  private held: { g: THREE.Group; from: Square } | null = null;
  private raised: THREE.Group | null = null;

  constructor(private stage: Stage, private kit: PieceKit, private fx: Fx, private cues: Cues) {
    const flat = (geo: THREE.BufferGeometry, color: number, opacity: number, n: number, y: number) => {
      const m = new THREE.InstancedMesh(geo.rotateX(-Math.PI / 2).translate(0, y, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.5), fog: false, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), n);
      m.count = 0; m.frustumCulled = false; m.renderOrder = 2; stage.airy.add(m); return m;
    };
    const frame = () => { const s = new THREE.Shape(), a = 0.49, b = 0.435; s.moveTo(-a, -a); s.lineTo(a, -a); s.lineTo(a, a); s.lineTo(-a, a); const h = new THREE.Path(); h.moveTo(-b, -b); h.lineTo(-b, b); h.lineTo(b, b); h.lineTo(b, -b); s.holes.push(h); return new THREE.ShapeGeometry(s); };
    this.marks = {
      last: flat(new THREE.PlaneGeometry(0.985, 0.985), 0xf0b020, 0.42, 2, 0.003), selected: flat(new THREE.PlaneGeometry(0.985, 0.985), 0xffc21f, 0.72, 1, 0.004),
      check: flat(new THREE.PlaneGeometry(0.985, 0.985), 0xe01818, 0.6, 1, 0.004), edge: flat(new THREE.CircleGeometry(0.17, 36), 0x140a04, 0.75, 64, 0.0055), dot: flat(new THREE.CircleGeometry(0.13, 36), 0xffc23a, 1, 64, 0.006),
      ring: flat(new THREE.RingGeometry(0.4, 0.47, 48), 0xff5a36, 0.9, 32, 0.006), cursor: flat(frame(), 0xfff1c4, 0.95, 1, 0.007), hover: flat(frame(), 0xfff1c4, 0.5, 1, 0.0065), hint: flat(new THREE.PlaneGeometry(0.985, 0.985), 0x0a62ff, 0.72, 2, 0.0045), blame: flat(new THREE.PlaneGeometry(0.985, 0.985), 0xe01818, 0.6, 16, 0.0045),
    };
  }

  /** Put every piece exactly where the match says it is. */
  sync(match: Match): void {
    this.stage.astir = true;
    this.finish(); this.held = this.raised = null;
    for (const g of [...this.on.values(), ...this.taken.w, ...this.taken.b]) this.stage.scene.remove(g);
    this.on.clear(); this.taken = { w: [], b: [] };
    for (const p of match.chess.board().flat()) if (p) { const g = this.kit.make(p.type, p.color); g.position.copy(squareAt(p.square)); this.stage.scene.add(g); this.on.set(p.square, g); }
    for (const side of ['w', 'b'] as const) for (const t of match.moves.filter((m) => m.color === side && m.captured).map((m) => m.captured!)) { const g = this.kit.make(t, other(side)); this.stage.scene.add(g); this.taken[side].push(g); const s = this.slot(side, this.taken[side].length - 1); g.position.copy(s); g.scale.setScalar(0.78); }
  }
  private slot(by: Color, i: number): THREE.Vector3 { const s = by === 'w' ? 1 : -1; return new THREE.Vector3(s * (5.55 + Math.floor(i / 8) * 0.85), TABLE_Y + 0.003, s * (4.4 - (i % 8) * 0.86)); }

  private tween(dur: number, step: (k: number) => void, delay = 0): Promise<void> { return new Promise((done) => this.tweens.push({ t: 0, dur, delay, step, done })); }
  /** Jump to the end of anything still moving. */
  finish(): void { while (this.tweens.length) { const all = this.tweens; this.tweens = []; for (const t of all) { t.step(1); t.done(); } } }

  async move(m: Move, quick = false): Promise<void> {
    this.finish(); this.lower(true);
    const g = this.on.get(m.from)!, a = g.position.clone(), b = squareAt(m.to), knight = m.piece === 'n', far = Math.hypot(b.x - a.x, b.z - a.z);
    const at = m.isEnPassant() ? (`${m.to[0]}${m.from[1]}` as Square) : m.to, victim = m.captured ? this.on.get(at) : undefined;
    this.on.delete(m.from); if (victim) this.on.delete(at); this.on.set(m.to, g);
    const dur = quick ? 0.16 : 0.34 + Math.min(far, 7) * 0.045, high = knight ? 1.25 : victim ? 0.5 : 0.16, shoots = m.piece === 'r' && !!victim && !quick;
    if (shoots) {
      const dir = b.clone().sub(a).setY(0).normalize(), inner = g.userData.inner as THREE.Object3D, r0 = inner.rotation.y, r1 = Math.atan2(-dir.x, -dir.z), diff = Math.atan2(Math.sin(r1 - r0), Math.cos(r1 - r0));
      await this.tween(0.2, (k) => { inner.rotation.y = r0 + diff * ease(k); });
      this.fx.gun(a, dir); this.cues.capture(true); this.stage.jolt(1); if (victim) this.knock(victim, m, true);
      await this.tween(0.32, (k) => { g.position.copy(a).addScaledVector(dir, -0.16 * Math.sin(k * Math.PI)); });
      void this.tween(0.3, (k) => { inner.rotation.y = r1 - diff * ease(k); }, dur);
    }
    const castle = m.isKingsideCastle() || m.isQueensideCastle();
    if (castle) { const r = m.to[1], from = `${m.isKingsideCastle() ? 'h' : 'a'}${r}` as Square, to = `${m.isKingsideCastle() ? 'f' : 'd'}${r}` as Square, rook = this.on.get(from)!, p = squareAt(from), q = squareAt(to); this.on.delete(from); this.on.set(to, rook); void this.tween(0.45, (k) => { rook.position.lerpVectors(p, q, ease(k)).y = Math.sin(k * Math.PI) * 0.75; }, dur * 0.75).then(() => this.cues.place(0.9)); }
    let hit = false;
    await this.tween(dur, (k) => {
      const e = ease(k); g.position.lerpVectors(a, b, e); g.position.y = a.y * (1 - e) + Math.sin(e * Math.PI) * high; g.rotation.x = Math.sin(e * Math.PI) * 0.05 * Math.sign(b.z - a.z);
      if (victim && !shoots && !hit && k > 0.62) { hit = true; this.knock(victim, m, false); this.cues.capture(false); this.stage.jolt(0.45); }
    });
    g.position.copy(b); g.rotation.set(0, 0, 0); this.cues.place(m.piece === 'p' ? 0.7 : 1);
    if (m.promotion) { const n = this.kit.make(m.promotion, m.color); n.position.copy(b); this.stage.scene.remove(g); this.stage.scene.add(n); this.on.set(m.to, n); this.fx.burst(b, 0.7); await this.tween(0.45, (k) => { n.scale.setScalar(0.4 + 0.6 * (1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2)); }); n.scale.setScalar(1); }
    else if (castle) await this.tween(0.12, () => {}, 0.35);
  }

  /** A taken piece is thrown over in smoke, then set down at the side of the board. */
  private knock(v: THREE.Group, m: Move, blasted: boolean): void {
    const at = v.position.clone(), d = squareAt(m.to).sub(squareAt(m.from)).normalize(), axis = new THREE.Vector3(d.z, 0, -d.x), n = this.taken[m.color].push(v) - 1, end = this.slot(m.color, n);
    this.fx.burst(at, blasted ? 1.35 : 1);
    void this.tween(0.34, (k) => { v.quaternion.setFromAxisAngle(axis, k * 1.7); v.position.copy(at).addScaledVector(d, k * (blasted ? 1 : 0.6)).y = Math.sin(k * Math.PI * 0.8) * (blasted ? 0.9 : 0.45); v.scale.setScalar(k > 0.7 ? Math.max(0.001, (1 - k) / 0.3) : 1); })
      .then(() => { v.quaternion.identity(); v.position.copy(end); return this.tween(0.3, (k) => { v.scale.setScalar(Math.max(0.001, 0.78 * ease(k))); v.position.y = end.y + (1 - ease(k)) * 0.7; }, 0.12); }).then(() => { if (v.position.distanceTo(end) < 0.01) this.cues.place(0.35); });
  }

  /** The beaten king goes over. */
  topple(sq: Square): Promise<void> {
    const g = this.on.get(sq); if (!g) return Promise.resolve();
    const p = g.position.clone(), side = p.x > 0 ? -1 : 1;
    return this.tween(1.15, (k) => { const e = k < 0.72 ? (k / 0.72) ** 2.6 : 1 - Math.abs(Math.sin(((k - 0.72) / 0.28) * Math.PI)) * 0.05, a = -side * e * 1.43, R = 0.385; g.rotation.z = a; g.position.set(p.x + side * R * (1 - Math.cos(a)), R * Math.abs(Math.sin(a)) * 1, p.z); }, 0.35).then(() => { this.cues.place(1.3); });
  }

  // ---- picking things up
  raise(sq: Square | null): void { const g = sq ? this.on.get(sq) ?? null : null; if (g === this.raised) return; this.lower(); if (g) { this.raised = g; this.cues.lift(); void this.tween(0.13, (k) => { if (this.raised === g && !this.held) g.position.y = 0.17 * ease(k); }); } }
  private lower(now = false): void { const g = this.raised; this.raised = null; if (!g || now) return; const y = g.position.y; void this.tween(0.12, (k) => { if (this.raised !== g) g.position.y = y * (1 - k); }); }
  drag(sq: Square, x: number, y: number): void {
    const g = this.on.get(sq); if (!g) return; this.held = { g, from: sq }; this.aimRay(x, y); const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.12), new THREE.Vector3());
    if (p) g.position.set(THREE.MathUtils.clamp(p.x, -5.4, 5.4), 0.3, THREE.MathUtils.clamp(p.z, -5.4, 5.4));
  }
  /** Let go. The piece glides home unless a move follows at once. */
  release(home: boolean): void { const h = this.held; this.held = null; if (!h || !home) return; const a = h.g.position.clone(), b = squareAt(h.from); this.raised = null; void this.tween(0.2, (k) => { h.g.position.lerpVectors(a, b, ease(k)); }); }

  private aimRay(x: number, y: number): void { this.ray.setFromCamera(new THREE.Vector2((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2), this.stage.camera); }
  /** The square a pointer means. One of your own pieces (`own`) always wins, unless it is the one in hand (`held`): its head may cover the square behind it. Then the wood, when that is a legal place to go, then whatever piece it touches. */
  pick(x: number, y: number, legal: Square[] = [], own?: Color, held?: Square | null): Square | null {
    this.aimRay(x, y); const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()), floor = p && squareFrom(p.x, p.z);
    const hit = this.ray.intersectObjects([...this.on.values()].filter((g) => g !== this.held?.g), true)[0]; let touched: Square | null = null;
    if (hit) for (const [sq, g] of this.on) { let o: THREE.Object3D | null = hit.object; while (o) { if (o === g) touched = sq; o = o.parent; } }
    if (touched && touched !== held && own && this.on.get(touched)!.userData.color === own) return touched;
    return floor && legal.includes(floor) ? floor : touched ?? floor;
  }
  /** Another of your pieces under the pointer, hidden behind the one in hand. */
  behind(x: number, y: number, own: Color, held: Square): Square | null {
    this.aimRay(x, y); const near = this.on.get(held); if (!near || !this.ray.intersectObject(near, true).length) return null; let best: Square | null = null, far = Infinity;
    for (const [sq, g] of this.on) if (sq !== held && g.userData.color === own) { const h = this.ray.intersectObject(g, true)[0]; if (h && h.distance < far) { far = h.distance; best = sq; } } return best;
  }
  floor(x: number, y: number): Square | null { this.aimRay(x, y); const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.12), new THREE.Vector3()); return p && squareFrom(p.x, p.z); }

  mark(m: Marks): void {
    const set = (k: string, s: (Square | null | undefined)[]) => { const o = this.marks[k], list = s.filter(Boolean) as Square[]; list.forEach((q, i) => o.setMatrixAt(i, new THREE.Matrix4().setPosition(squareAt(q)))); o.count = list.length; o.instanceMatrix.needsUpdate = true; };
    set('last', [m.last?.from, m.last?.to]); set('selected', [m.selected]); set('check', [m.check]); set('cursor', [m.cursor]); set('hover', [m.hover]); set('hint', m.hint ?? []); set('blame', m.blame ?? []);
    set('edge', m.legal.filter((l) => !l.captured).map((l) => l.to)); set('dot', m.legal.filter((l) => !l.captured).map((l) => l.to)); set('ring', [...new Set(m.legal.filter((l) => l.captured).map((l) => l.to))]);
  }
  get moving(): boolean { return this.tweens.length > 0 || !!this.held; }
  update(dt: number): void {
    for (const t of [...this.tweens]) { if (t.delay > 0) { t.delay -= dt; continue; } t.t += dt; const k = Math.min(1, t.t / t.dur); t.step(k); if (k >= 1) { this.tweens = this.tweens.filter((o) => o !== t); t.done(); } }
  }
}

/** Small portraits of every piece, used by the flat board, the score plates and the promotion choice. */
export function portraits(kit: PieceKit, env: THREE.Texture): Record<Color, Record<PieceSymbol, string>> {
  const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }), S = 224; r.setSize(S, S, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16, 1, 0.1, 30), out = { w: {}, b: {} } as Record<Color, Record<PieceSymbol, string>>; scene.environment = env; scene.environmentIntensity = 0.75;
  const a = new THREE.DirectionalLight(0xfff0d8, 3.2), b = new THREE.DirectionalLight(0xcfe0ff, 1.6); a.position.set(-3, 5, 4); b.position.set(4, 2, -2); scene.add(a, b);
  for (const c of ['w', 'b'] as const) for (const t of ['p', 'n', 'b', 'r', 'q', 'k'] as const) {
    const g = kit.make(t, c), h = kit.height[t]; g.userData.inner.rotation.y = t === 'n' ? 1.95 : t === 'r' ? 2.15 : 0.35; scene.add(g); const size = Math.max(h, 0.95), d = (0.55 + size * 0.78) / 2 / Math.tan(THREE.MathUtils.degToRad(8));
    cam.position.set(0, h * 0.5 + d * 0.2, d); cam.lookAt(0, h * 0.5, 0); r.render(scene, cam); out[c][t] = r.domElement.toDataURL('image/png'); scene.remove(g);
  }
  r.dispose(); r.forceContextLoss(); return out;
}
