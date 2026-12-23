// Fetches the public-domain (CC0) Poly Haven assets and packs them small into public/art. Run: npm run art
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';

const CACHE = '.cache/ph', OUT = 'public/art';
mkdirSync(OUT, { recursive: true });
const get = async (url) => {
  const r = await fetch(url, { headers: { 'User-Agent': 'generic-asset-client/1.0' } });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return Buffer.from(await r.arrayBuffer());
};
async function save(url, path) {
  if (existsSync(path)) return path;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, await get(url));
  return path;
}
const files = async (id) => JSON.parse(readFileSync(await save(`https://api.polyhaven.com/files/${id}`, `${CACHE}/${id}/files.json`), 'utf8'));

/** Surfaces: colour, normal, and a packed ao/roughness/metal map. */
const TEXTURES = { maple: 'white_maple_veneer', walnut: 'black_walnut_veneer_02', rosewood: 'rosewood_veneer1', table: 'wood_table_001', velvet: 'velour_velvet' };
async function texture(name, id) {
  const f = await files(id);
  await Promise.all([['', f.Diffuse], ['-n', f.nor_gl], ['-r', f.arm ?? f.Rough]].map(async ([s, m]) => {
    const src = await save(m['2k'].jpg.url, `${CACHE}/${id}/2k${s}.jpg`);
    await sharp(src).resize(1024).webp({ quality: s === '-n' ? 88 : 82 }).toFile(`${OUT}/${name}${s}.webp`);
  }));
  console.log('texture', name);
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
/** Props: [triangle share kept, texture size, node name filter]. */
const MODELS = {
  horse_head: [0.5, 1024], brass_candleholders: [0.6, 512], tea_set_01: [0.6, 512], vintage_pocket_watch: [0.6, 1024],
  vintage_binocular: [0.5, 1024], book_encyclopedia_set_01: [0.7, 512], seadogs_compass: [0.5, 512],
};
async function model(id, [ratio, size]) {
  const g = (await files(id)).gltf['1k'].gltf, dir = `${CACHE}/${id}/gltf`;
  const main = await save(g.url, join(dir, 'model.gltf'));
  await Promise.all(Object.entries(g.include).map(([p, v]) => save(v.url, join(dir, p))));
  const doc = await io.read(main);
  await doc.transform(dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.002 }), prune(),
    textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [size, size], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const bytes = await io.writeBinary(doc);
  writeFileSync(`${OUT}/${id}.glb`, bytes);
  console.log('model', id, bytes.length >> 10, 'KB', doc.getRoot().listNodes().map((n) => n.getName()).join(','));
}
async function sky(name, id) {
  const f = await files(id);
  writeFileSync(`${OUT}/${name}.hdr`, readFileSync(await save(f.hdri['1k'].hdr.url, `${CACHE}/${id}/1k.hdr`)));
  console.log('light', name);
}
await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
await Promise.all([
  ...Object.entries(TEXTURES).map((a) => texture(...a)), ...Object.entries(MODELS).map((a) => model(...a)), sky('mess', 'lythwood_lounge'),
]);
