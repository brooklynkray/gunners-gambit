// Smoke, sparks and gun flashes.
import * as THREE from 'three';

interface Puff { s: THREE.Sprite; v: THREE.Vector3; life: number; age: number; size: number; grow: number; peak: number; spin: number; spark: boolean }

function cloud(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!;
  let s = 5; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 150; i++) { const a = R() * 6.28, d = R() ** 0.6 * 84, r = 7 + R() * 27, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, q = g.createRadialGradient(x, y, 0, x, y, r), v = 150 + R() * 105; q.addColorStop(0, `rgba(${v},${v},${v},${0.08 + R() * 0.2})`); q.addColorStop(1, `rgba(${v},${v},${v},0)`); g.fillStyle = q; g.fillRect(0, 0, 256, 256); }
  return new THREE.CanvasTexture(c);
}
function glow(): THREE.CanvasTexture { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(0.25, 'rgba(255,220,160,.9)'); q.addColorStop(1, 'rgba(255,140,40,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); }

export class Fx {
  private puffs: Puff[] = [];
  private smoke = cloud(); private spark = glow();
  private flash = new THREE.PointLight(0xffb060, 0, 9, 2);
  constructor(private scene: THREE.Object3D, lights: THREE.Scene) { lights.add(this.flash); }

  private add(at: THREE.Vector3, v: THREE.Vector3, o: { life: number; size: number; grow: number; peak: number; spark?: boolean; tint?: number }): void {
    const m = new THREE.SpriteMaterial({ map: o.spark ? this.spark : this.smoke, color: new THREE.Color(o.tint ?? 0xb8a08a).multiplyScalar(o.spark ? 5 : 0.62), transparent: true, depthWrite: false, opacity: 0, rotation: Math.random() * 6.28, blending: o.spark ? THREE.AdditiveBlending : THREE.NormalBlending });
    const s = new THREE.Sprite(m); s.position.copy(at); s.scale.setScalar(o.size); this.scene.add(s);
    this.puffs.push({ s, v, life: o.life, age: 0, size: o.size, grow: o.grow, peak: o.peak, spin: (Math.random() - 0.5) * 0.7, spark: !!o.spark });
  }
  /** A thump of dust and powder smoke where a piece is taken. */
  burst(at: THREE.Vector3, k = 1): void {
    for (let i = 0; i < 15 * k; i++) { const a = Math.random() * 6.28, r = 0.5 + Math.random() * 1.1; this.add(at.clone().add(new THREE.Vector3(Math.cos(a) * 0.14, 0.1 + Math.random() * 0.4, Math.sin(a) * 0.14)), new THREE.Vector3(Math.cos(a) * r, 0.25 + Math.random() * 0.75, Math.sin(a) * r), { life: 1.1 + Math.random() * 1.2, size: 0.4 * k, grow: 1.5, peak: 0.42 }); }
    for (let i = 0; i < 16 * k; i++) { const a = Math.random() * 6.28, r = 1 + Math.random() * 2.6; this.add(at.clone().setY(0.35), new THREE.Vector3(Math.cos(a) * r, 1.4 + Math.random() * 2.8, Math.sin(a) * r), { life: 0.35 + Math.random() * 0.45, size: 0.05 + Math.random() * 0.045, grow: 0, peak: 1, spark: true, tint: 0xffb050 }); }
    this.light(at, 26 * k);
  }
  /** The field gun fires along a direction. */
  gun(at: THREE.Vector3, dir: THREE.Vector3): void {
    const m = at.clone().addScaledVector(dir, 0.5).setY(0.85);
    // A quick jet down the line of fire, and slower smoke that hangs and curls
    for (let i = 0; i < 34; i++) {
      const jet = i < 16, side = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.3) * 0.7, Math.random() - 0.5), far = Math.random();
      this.add(m.clone().addScaledVector(dir, far * (jet ? 0.9 : 0.25)).addScaledVector(side, 0.12 + far * 0.35), dir.clone().multiplyScalar(jet ? 1.5 + Math.random() * 3.6 : 0.3 + Math.random() * 0.9).addScaledVector(side, jet ? 0.9 : 1.5), { life: 0.9 + Math.random() * 1.9, size: 0.14 + Math.random() * 0.3, grow: 0.7 + Math.random() * 1.5, peak: 0.13 + Math.random() * 0.2, tint: Math.random() > 0.5 ? 0xd9c8b2 : 0xa8998a });
    }
    this.add(m, new THREE.Vector3(), { life: 0.13, size: 1.2, grow: 3, peak: 1, spark: true, tint: 0xffc070 }); this.light(m, 70);
  }
  private light(at: THREE.Vector3, k: number): void { this.flash.position.copy(at).setY(1); this.flash.intensity = k; }

  get moving(): boolean { return this.puffs.length > 0; }
  update(dt: number): void {
    this.flash.intensity = THREE.MathUtils.damp(this.flash.intensity, 0, 11, dt);
    this.puffs = this.puffs.filter((p) => {
      p.age += dt; const t = p.age / p.life, m = p.s.material;
      if (t >= 1) { this.scene.remove(p.s); m.dispose(); return false; }
      if (p.spark) p.v.y -= 7 * dt; else p.v.multiplyScalar(Math.exp(-2.6 * dt)).y += 0.22 * dt;
      p.s.position.addScaledVector(p.v, dt); if (p.s.position.y < 0.02) { p.s.position.y = 0.02; p.v.y *= -0.3; }
      p.s.scale.setScalar(p.size + p.grow * Math.sqrt(t) * (p.spark ? 0.3 : 1)); m.rotation += p.spin * dt;
      m.opacity = p.peak * (p.spark ? 1 - t : Math.min(1, t * 9) * (1 - t) ** 1.6); return true;
    });
  }
}
