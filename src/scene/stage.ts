// The mess: renderer, light, table, board and camera.
import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { Color, Square } from '../chess/match';

export type Quality = 'high' | 'low';
export const TABLE_Y = -0.42;
export const squareAt = (s: Square): THREE.Vector3 => new THREE.Vector3(s.charCodeAt(0) - 97 - 3.5, 0, 3.5 - (Number(s[1]) - 1));
export const squareFrom = (x: number, z: number): Square | null => {
  const f = Math.floor(x + 4), r = Math.floor(4 - z);
  return f < 0 || f > 7 || r < 0 || r > 7 ? null : (`${'abcdefgh'[f]}${r + 1}` as Square);
};
const ART = `${import.meta.env.BASE_URL}art/`;

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.5, 120);
  readonly gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private textures = new THREE.TextureLoader();
  private composer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private ao!: GTAOPass;
  private mirror = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private mirrorCam = new THREE.PerspectiveCamera();
  private mirrorUniforms = { tMirror: { value: null as THREE.Texture | null }, mMirror: { value: new THREE.Matrix4() }, kMirror: { value: 1 } };
  private hiddenInMirror: THREE.Object3D[] = [];
  private flames: { light: THREE.PointLight; base: number; seed: number }[] = [];
  /** Where the camera sits: angle round the table, tilt from straight down, and zoom. */
  private view = { a: 0, t: 0.6, z: 1 };
  private aim = { a: 0, t: 0.6, z: 1 };
  pad = { l: 0, r: 0, t: 0, b: 0 };
  /** 0 is playing; 1 is the slow title drift. */
  drift = 0;
  private shake = 0;
  /** True while pieces or smoke move. Shadows and reflections are only redrawn when something has changed. */
  /** Smoke and marks have no real surface, so the contact shade pass must not see them (it would paint them black). */
  readonly airy = new THREE.Group();
  astir = true; private settle = 0; private seen = new THREE.Matrix4();
  private fitDist = 18;
  /** Drops below 1 by itself when a computer cannot keep up. */
  private sharp = 1; private slow = 0; private frames = 0;
  private rest = 0.6;

  constructor(canvas: HTMLCanvasElement, public quality: Quality) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.scene.background = new THREE.Color(0x0b0806);
    this.scene.add(this.airy);
  }

  private tex(name: string, colour: boolean, repeat = 1): THREE.Texture {
    const t = this.textures.load(`${ART}${name}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  private wood(name: string, o: THREE.MeshPhysicalMaterialParameters = {}, repeat = 1): THREE.MeshPhysicalMaterial {
    return new THREE.MeshPhysicalMaterial({ map: this.tex(name, true, repeat), normalMap: this.tex(`${name}-n`, false, repeat), roughnessMap: this.tex(`${name}-r`, false, repeat), roughness: 0.75, clearcoat: 0.6, clearcoatRoughness: 0.16, ...o });
  }

  async build(progress: (done: number) => void): Promise<THREE.Object3D> {
    const names = ['horse_head', 'brass_candleholders', 'tea_set_01', 'vintage_pocket_watch', 'vintage_binocular', 'book_encyclopedia_set_01', 'seadogs_compass'];
    let n = 0; const step = <T>(v: T): T => { progress(++n / (names.length + 1)); return v; };
    const [hdr, ...models] = await Promise.all([new HDRLoader().loadAsync(`${ART}mess.hdr`).then(step), ...names.map((m) => this.gltf.loadAsync(`${ART}${m}.glb`).then((g) => step(g.scene)))]);
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    Object.assign(this.scene, { environment: hdr, background: hdr, environmentIntensity: 0.62, backgroundIntensity: 0.17, backgroundBlurriness: 0.07 });
    this.scene.fog = new THREE.Fog(0x120b07, 20, 46);
    this.scene.environmentRotation.y = this.scene.backgroundRotation.y = 2.2;
    this.lights(); this.board(); this.table(); this.props(new Map(names.map((k, i) => [k, models[i]])));
    this.post(); this.resize();
    return models[0];
  }

  private lights(): void {
    // A shaded lamp hung over the table, off to one side so both players get the same light
    const key = new THREE.SpotLight(0xffdcb0, 760, 60, 0.5, 0.85, 2); key.position.set(-9, 15, 1.5); key.target.position.set(0.5, 0, 0);
    key.castShadow = true; key.shadow.mapSize.setScalar(this.quality === 'high' ? 4096 : 2048); key.shadow.camera.near = 6; key.shadow.camera.far = 32; key.shadow.bias = -0.0002; key.shadow.normalBias = 0.02; key.shadow.radius = 3.5;
    const rim = new THREE.DirectionalLight(0x8fb2e8, 0.55); rim.position.set(12, 7, -3);
    this.scene.add(key, key.target, rim);
  }

  /** Adds the live reflection of the pieces to a polished surface. */
  private polish(m: THREE.MeshPhysicalMaterial): THREE.MeshPhysicalMaterial {
    if (this.quality !== 'high') return m;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.mirrorUniforms);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 mMirror; varying vec4 vMirror;').replace('#include <project_vertex>', '#include <project_vertex>\nvMirror = mMirror * modelMatrix * vec4(transformed, 1.0);');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tMirror; uniform float kMirror; varying vec4 vMirror;')
        .replace('#include <opaque_fragment>', `
          vec2 muv = vMirror.xy / vMirror.w + normal.xy * 0.004;
          vec4 mir = textureLod(tMirror, muv, 1.0) * 0.5 + textureLod(tMirror, muv, 2.6) * 0.5;
          float fres = 0.075 + 0.925 * pow(1.0 - saturate(dot(normalize(vViewPosition), normalize(vNormal))), 4.0);
          outgoingLight = mix(outgoingLight, totalDiffuse, mir.a * 0.8) + mir.rgb * fres * kMirror;
          #include <opaque_fragment>`);
    };
    return m;
  }

  private board(): void {
    const g = new THREE.Group(); let s = 11; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const squares = (dark: number): THREE.BufferGeometry => {
      const pos: number[] = [], uv: number[] = [], nor: number[] = [], h = 0.4965;
      for (let i = 0; i < 64; i++) {
        const f = i % 8, r = i >> 3; if ((f + r) % 2 !== dark) continue; // a1 is dark
        const x = f - 3.5, z = r - 3.5, u0 = R() * 0.7, v0 = R() * 0.7, k = 0.27, turn = dark === 1, flip = R() > 0.5 ? 1 : -1;
        for (const [a, b] of [[-1, 1], [1, 1], [1, -1], [-1, 1], [1, -1], [-1, -1]]) { pos.push(x + a * h, 0, z + b * h); nor.push(0, 1, 0); const p = ((a * flip + 1) / 2) * k, q = ((b + 1) / 2) * k; uv.push(u0 + (turn ? p : q), v0 + (turn ? q : p)); }
      }
      return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    };
    const lay = (geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.receiveShadow = true; g.add(o); return o; };
    lay(squares(0), this.polish(this.wood('maple', { color: 0xe9cfa6, clearcoat: 0.9, clearcoatRoughness: 0.12 })));
    lay(squares(1), this.polish(this.wood('walnut', { color: 0x8a6a50, clearcoat: 0.9, clearcoatRoughness: 0.12 })));
    lay(new THREE.PlaneGeometry(8.1, 8.1).rotateX(-Math.PI / 2).translate(0, -0.004, 0), new THREE.MeshStandardMaterial({ color: 0x1a0d06, roughness: 0.6 }));

    /** A mitred moulding: the profile swept round a square. */
    const moulding = (pts: [number, number][]): THREE.BufferGeometry => {
      const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = []; let len = 0;
      const N = pts.map((_, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]; return new THREE.Vector2(-(b[1] - a[1]), b[0] - a[0]).normalize(); });
      for (let side = 0; side < 4; side++) { const c = Math.cos((side * Math.PI) / 2), sn = Math.sin((side * Math.PI) / 2), o = pos.length / 3; len = side * 0.31;
        pts.forEach(([r, y], i) => { if (i) len += Math.hypot(r - pts[i - 1][0], y - pts[i - 1][1]); for (const e of [-1, 1]) { const x = e * r, z = r; pos.push(x * c + z * sn, y, z * c - x * sn); nor.push(N[i].x * sn, N[i].y, N[i].x * c); uv.push(len * 0.2, x * 0.1); } if (i) { const a = o + i * 2; idx.push(a - 2, a, a - 1, a - 1, a, a + 1); } });
      }
      return new THREE.BufferGeometry().setIndex(idx).setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    };
    const arc = (cx: number, cy: number, r: number, a: number, b: number, n = 8): [number, number][] => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [cx + Math.cos(t) * r, cy + Math.sin(t) * r]; });
    const brass = new THREE.MeshPhysicalMaterial({ color: 0xe0b055, metalness: 1, roughness: 0.28 });
    lay(moulding([[4, 0.001], [4.055, 0.001]]), brass);
    const frame = this.polish(this.wood('rosewood', { color: 0xb9826a, clearcoat: 1, clearcoatRoughness: 0.1 }));
    const rail = lay(moulding([[4.055, 0], [4.3, 0], [4.6, 0], ...arc(4.66, -0.07, 0.07, Math.PI / 2, 0), [4.73, -0.16], ...arc(4.79, -0.16, 0.06, Math.PI, Math.PI * 1.5, 6), ...arc(4.79, -0.27, 0.05, Math.PI / 2, 0, 6), [4.84, TABLE_Y]]), frame); rail.castShadow = true;
    lay(moulding([[4.585, 0.0015], [4.605, 0.0015]]), brass);
    // Letters and numbers, let into the frame in brass
    const c = document.createElement('canvas'); c.width = c.height = 2048; const x = c.getContext('2d')!, K = 2048 / 9.4;
    x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 2048); x.fillStyle = '#fff'; x.font = `600 ${0.25 * K}px Cinzel, serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
    const put = (t: string, px: number, pz: number, r: number) => { x.save(); x.translate((px + 4.7) * K, (pz + 4.7) * K); x.rotate(r); x.fillText(t, 0, 0.012 * K); x.restore(); };
    for (let i = 0; i < 8; i++) { const q = i - 3.5, f = 'ABCDEFGH'[i], r = `${8 - i}`; put(f, q, 4.325, 0); put(f, q, -4.325, Math.PI); put(r, -4.325, q, 0); put(r, 4.325, q, Math.PI); }
    const t = new THREE.CanvasTexture(c); t.anisotropy = 8;
    lay(new THREE.PlaneGeometry(9.4, 9.4).rotateX(-Math.PI / 2).translate(0, 0.002, 0), new THREE.MeshPhysicalMaterial({ color: 0xe8bd66, metalness: 1, roughness: 0.32, alphaMap: t, transparent: true, depthWrite: false }));
    this.scene.add(g); this.hiddenInMirror.push(g);
  }

  private table(): void {
    const g = new THREE.Group();
    const top = new THREE.Mesh(new THREE.PlaneGeometry(64, 44).rotateX(-Math.PI / 2).translate(0, TABLE_Y - 0.03, 0), this.wood('table', { color: 0x7d6252, clearcoat: 0.35, clearcoatRoughness: 0.35, envMap: this.scene.environment, envMapIntensity: 0.16 }, 1));
    (top.material as THREE.MeshPhysicalMaterial).envMapRotation.copy(this.scene.environmentRotation);
    const uv = top.geometry.getAttribute('uv'); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 2.75);
    top.receiveShadow = true; g.add(top);
    // Bottle green baize with gold braid
    const cloth = (w: number, d: number, r: number): THREE.Shape => { const s = new THREE.Shape(), a = w / 2, b = d / 2; s.moveTo(-a + r, -b); s.lineTo(a - r, -b).absarc(a - r, -b + r, r, -Math.PI / 2, 0, false).lineTo(a, b - r).absarc(a - r, b - r, r, 0, Math.PI / 2, false).lineTo(-a + r, b).absarc(-a + r, b - r, r, Math.PI / 2, Math.PI, false).lineTo(-a, -b + r).absarc(-a + r, -b + r, r, Math.PI, Math.PI * 1.5, false); return s; };
    const baize = new THREE.MeshPhysicalMaterial({ color: 0x1d4433, normalMap: this.tex('velvet-n', false, 0.32), roughness: 0.95, sheen: 0.25, sheenColor: 0x3f7a5c, sheenRoughness: 0.6 });
    const mat = new THREE.Mesh(new THREE.ShapeGeometry(cloth(15.4, 11.6, 0.5), 10).rotateX(-Math.PI / 2).translate(0, TABLE_Y, 0), baize); mat.receiveShadow = true; g.add(mat);
    const gold = new THREE.MeshPhysicalMaterial({ color: 0xc79a45, metalness: 0.85, roughness: 0.48 });
    for (const [w, d, r, k] of [[15.0, 11.2, 0.35, 0.028], [14.75, 10.95, 0.28, 0.012]]) { const pts = cloth(w, d, r).getSpacedPoints(400).map((p) => new THREE.Vector3(p.x, TABLE_Y + 0.004, p.y)); const m = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 700, k, 6, true), gold); m.receiveShadow = true; g.add(m); }
    this.scene.add(g); this.hiddenInMirror.push(g);
  }

  private props(models: Map<string, THREE.Object3D>): void {
    const put = (name: string, x: number, z: number, size: number, ry = 0, only?: string[], rx = 0) => {
      const src = models.get(name)!, o = new THREE.Group(), inner = new THREE.Group();
      src.updateWorldMatrix(true, true);
      const roots = only ? only.map((n) => src.getObjectByName(n)!).filter(Boolean) : [src];
      for (const r of roots) { const c = r.clone(true); r.matrixWorld.decompose(c.position, c.quaternion, c.scale); inner.add(c); }
      inner.rotation.x = rx; o.add(inner);
      const b = new THREE.Box3().setFromObject(o, true), d = b.getSize(new THREE.Vector3()), k = size / Math.max(d.x, d.y, d.z), c = b.getCenter(new THREE.Vector3());
      inner.position.set(-c.x, -b.min.y, -c.z).applyEuler(new THREE.Euler()); o.scale.setScalar(k); o.rotation.y = ry; o.position.set(x, TABLE_Y - (Math.abs(x) > 7.7 || Math.abs(z) > 5.8 ? 0.028 : -0.002), z);
      o.traverse((m) => { if ((m as THREE.Mesh).isMesh) { m.castShadow = m.receiveShadow = true; } });
      this.scene.add(o); return { o, height: d.y * k };
    };
    for (const [x, z, ry, name, size] of [[-10.6, -5.4, 0.5, 'brass_candleholder_03', 7.2], [10.4, -7.6, 1.1, 'brass_candleholder_02', 4.4]] as const) {
      const c = put('brass_candleholders', x, z, size, ry, [name]);
      const light = new THREE.PointLight(0xff9a45, 42, 22, 2); light.position.set(x, TABLE_Y + c.height + 0.25, z); this.scene.add(light); this.flames.push({ light, base: 42, seed: x });
      c.o.traverse((m) => { const mat = (m as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (mat && /flame/i.test(mat.name)) { const f = mat.clone(); f.emissive = new THREE.Color(0xffa040); f.emissiveMap = f.map; f.emissiveIntensity = 7; (m as THREE.Mesh).material = f; m.castShadow = false; } });
    }
    put('vintage_binocular', -10.2, 2.6, 3.1, 2.1);
    put('vintage_pocket_watch', 9.3, -1.6, 1.5, 0.4, undefined, -Math.PI / 2);
    put('seadogs_compass', -9.2, -1.1, 1.7, 0.6);
    put('tea_set_01', 10.1, 2.6, 2.5, -0.7, ['tea_set_01_cup_small_01', 'tea_set_01_saucer_circular_03']);
    put('book_encyclopedia_set_01', 14.5, -4, 7, -1.15, Array.from({ length: 7 }, (_, i) => `book_encyclopedia_set_01_book0${i + 1}`));
  }

  private post(): void {
    const size = new THREE.Vector2(4, 4), rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.ao = new GTAOPass(this.scene, this.camera, 4, 4); this.ao.updateGtaoMaterial({ radius: 0.42, distanceExponent: 1.6, thickness: 1.2, scale: 1.25, samples: 12 }); this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, rings: 2, samples: 12 }); const aoSize = this.ao.setSize.bind(this.ao); this.ao.setSize = (w, h) => aoSize(Math.ceil(w / 2), Math.ceil(h / 2)); // soft contact shade needs no more
    const aoRender = this.ao.render.bind(this.ao); this.ao.render = (...a) => { this.airy.visible = false; aoRender(...a); this.airy.visible = true; };
    this.ao.enabled = this.quality === 'high'; this.composer.addPass(this.ao);
    this.bloom = new UnrealBloomPass(size, 0.16, 0.5, 1.6); this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null }, t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D tDiffuse; varying vec2 u; float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){ vec3 c = texture2D(tDiffuse, u).rgb; vec2 q = u - 0.5; float v = smoothstep(0.95, 0.28, length(q * vec2(1.05, 1.0))); c *= mix(0.42, 1.0, v); float l = dot(c, vec3(.3,.59,.11)); c = mix(vec3(l), c, 1.07); c = mix(c, c * c * (3.0 - 2.0 * c), 0.22); c += (h(gl_FragCoord.xy) - 0.5) / 160.0; gl_FragColor = vec4(c, 1.0); }` }));
  }

  resize(): void {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, this.quality === 'high' ? 2 : 1.5) * this.sharp;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr); this.composer.setSize(w, h);
    const k = Math.min(1, 1400 / (w * dpr)); this.mirror.setSize(Math.round(w * dpr * k), Math.round(h * dpr * k));
    this.fit(); this.settle = 3;
  }

  /** Pull back until the whole board fits in the part of the window the panels leave free. */
  fit(): void {
    const w = innerWidth, h = innerHeight, p = this.pad, fw = Math.max(200, w - p.l - p.r), fh = Math.max(200, h - p.t - p.b);
    this.camera.aspect = w / h; this.camera.setViewOffset(w, h, (p.r - p.l) / 2, (p.b - p.t) / 2, w, h);
    const test = new THREE.PerspectiveCamera(this.camera.fov, w / h, 0.5, 120), v = new THREE.Vector3(); let d = 9;
    // Tall screens look more from above, so the board fills the width and pieces do not hide each other
    // Any lower than 0.6 and the king hides the pawn in front of him, so people pick up the wrong one
    const rest = fw / fh < 0.95 ? 0.42 : 0.6; if (rest !== this.rest) { this.aim.t += rest - this.rest; this.rest = rest; }
    for (; d < 60; d += 0.25) { this.pose(test, 0, this.aim.t, d); test.updateMatrixWorld(); test.updateProjectionMatrix(); let ok = true; for (const x of [-4.75, 4.75]) for (const [y, z] of [[0, 4.75], [1.2, -4.5]]) { v.set(x, y, z).project(test); if (Math.abs(v.x) * w > fw * 0.985 || Math.abs(v.y) * h > fh * 0.97) ok = false; } if (ok) break; }
    this.fitDist = d;
  }
  private pose(c: THREE.PerspectiveCamera, a: number, t: number, d: number): void { c.position.set(Math.sin(a) * Math.sin(t) * d, Math.cos(t) * d, Math.cos(a) * Math.sin(t) * d); c.lookAt(0, -0.2, 0); }

  /** Go and sit on this side of the table, by the shorter way round. */
  sit(side: Color, now = false): void {
    const want = side === 'w' ? 0 : Math.PI, turn = Math.PI * 2; this.aim.a = want + Math.round((this.view.a - want) / turn) * turn;
    if (Math.abs(this.aim.a - this.view.a) > Math.PI + 0.01) this.aim.a -= Math.sign(this.aim.a - this.view.a) * turn;
    if (now) this.view.a = this.aim.a;
  }
  orbit(da: number, dt: number): void { this.aim.a += da; this.aim.t = THREE.MathUtils.clamp(this.aim.t + dt, 0.12, 1.25); }
  zoom(k: number): void { this.aim.z = THREE.MathUtils.clamp(this.aim.z * k, 0.45, 1.5); }
  recentre(side: Color): void { this.aim.t = this.rest; this.aim.z = 1; this.sit(side); }
  jolt(k: number): void { this.shake = Math.max(this.shake, k); }

  /** Give up a little sharpness rather than smoothness. `real` is the honest frame time in seconds. */
  pace(real: number): void { // call before render: resizing wipes the picture
    if (real > 0.25 || document.hidden) return; // a tab switch, not a slow frame
    this.frames++; if (real > 1 / 38) this.slow++;
    if (this.frames < 80) return;
    if (this.slow > 48 && this.sharp > 0.5) { this.sharp = Math.max(0.5, this.sharp - 0.15); this.resize(); }
    this.frames = this.slow = 0;
  }

  render(dt: number, time: number): void {
    const D = THREE.MathUtils.damp;
    this.view.a = D(this.view.a, this.aim.a, 3.6, dt); this.view.t = D(this.view.t, this.aim.t, 6, dt); this.view.z = D(this.view.z, this.aim.z, 6, dt);
    const m = this.drift, fog = this.scene.fog as THREE.Fog, away = this.camera.position.length(); fog.near = away + 5; fog.far = away + 30;
    this.pose(this.camera, this.view.a + m * (0.55 + Math.sin(time * 0.07) * 0.35), THREE.MathUtils.lerp(this.view.t, 1.2, m), THREE.MathUtils.lerp(this.fitDist * this.view.z, 13, m));
    this.shake = D(this.shake, 0, 7, dt); if (this.shake > 0.002) { this.camera.position.x += Math.sin(time * 61) * this.shake * 0.12; this.camera.position.y += Math.sin(time * 73) * this.shake * 0.12; }
    for (const f of this.flames) f.light.intensity = f.base * (0.9 + 0.1 * Math.sin(time * 9.1 + f.seed) * Math.sin(time * 5.3 + f.seed * 2) + 0.05 * Math.sin(time * 23 + f.seed));
    this.camera.updateMatrixWorld(); const moved = !this.seen.equals(this.camera.matrixWorld); this.seen.copy(this.camera.matrixWorld);
    if (this.astir) this.settle = 3; if (this.settle > 0) { this.settle--; this.renderer.shadowMap.needsUpdate = true; }
    if (this.quality === 'high' && (moved || this.settle > 0)) this.reflect();
    this.composer.render(dt);
  }

  private reflect(): void {
    const c = this.camera, r = this.renderer, m = this.mirrorCam; c.updateMatrixWorld();
    const pos = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), dir = c.getWorldDirection(new THREE.Vector3());
    m.position.set(pos.x, -pos.y, pos.z); m.up.set(0, -1, 0).applyQuaternion(c.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion); m.up.set(up.x, -up.y, up.z); m.lookAt(pos.x + dir.x, -pos.y - dir.y, pos.z + dir.z); m.updateMatrixWorld(); m.projectionMatrix.copy(c.projectionMatrix); m.projectionMatrixInverse.copy(c.projectionMatrixInverse);
    this.mirrorUniforms.mMirror.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const bg = this.scene.background, shadows = r.shadowMap.needsUpdate; this.scene.background = null; for (const o of this.hiddenInMirror) o.visible = false;
    r.setRenderTarget(this.mirror); r.setClearColor(0x000000, 0); r.clear(); r.shadowMap.needsUpdate = false; r.render(this.scene, m); r.shadowMap.needsUpdate = shadows; r.setRenderTarget(null);
    this.scene.background = bg; for (const o of this.hiddenInMirror) o.visible = true;
    this.mirrorUniforms.tMirror.value = this.mirror.texture;
  }
}
