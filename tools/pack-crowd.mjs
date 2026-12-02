// Packs one crowd enemy for the web: geometry + the run/walk VAT rows, quantized (positions to the model's bounds as
// uint16, normals as int8), into one .bin with a JSON header. Source: the game's baked VAT (row = frame, column = vertex).
import fs from 'node:fs';
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js';
import { FloatType } from 'three';
import { NodeIO } from '@gltf-transform/core';

const [dir, out] = process.argv.slice(2);
const ROWS = 72;                                    // run: rows 0-24, walk: rows 25-71 (each loop repeats its first row)
const lo = [-1.0266, -0.2867, -2.1075], hi = [1.2381, 2.0462, 1.3561];   // bounds_low/high from the .tres

const L = new EXRLoader(); L.setDataType(FloatType);
const readVat = f => L.parse(fs.readFileSync(`${dir}/${f}`).buffer);
const pos = readVat('vat_pos.exr'), nrm = readVat('vat_nrm.exr');
const W = pos.width, H = pos.height;
const at = (img, row, col, k) => img.data[((H - 1 - row) * W + col) * 4 + k];   // loader is bottom-up; game rows top-down

const posQ = new Uint16Array(ROWS * W * 3), nrmQ = new Int8Array(ROWS * W * 3);
let maxErr = 0;
for (let r = 0; r < ROWS; r++) for (let c = 0; c < W; c++) for (let k = 0; k < 3; k++) {
  const i = (r * W + c) * 3, v = at(pos, r, c, k);
  const q = Math.round(((v - lo[k]) / (hi[k] - lo[k])) * 65535);
  if (q < 0 || q > 65535) throw new Error(`position outside bounds at row ${r} col ${c}`);
  posQ[i + k] = q;
  maxErr = Math.max(maxErr, Math.abs(lo[k] + (q / 65535) * (hi[k] - lo[k]) - v));
  nrmQ[i + k] = Math.max(-127, Math.min(127, Math.round(at(nrm, r, c, k) * 127)));
}

const doc = await new NodeIO().read(`${dir}/crowd_mesh.glb`);
const prims = doc.getRoot().listMeshes().flatMap(m => m.listPrimitives());
if (prims.length !== 1) throw new Error(`expected 1 primitive, got ${prims.length}`);
const p = prims[0];
const uv = p.getAttribute('TEXCOORD_0').getArray(), uv2 = p.getAttribute('TEXCOORD_1').getArray();
const idx = p.getIndices().getArray();
const n = uv.length / 2;
const column = new Uint16Array(n);
for (let v = 0; v < n; v++) column[v] = Math.min(W - 1, Math.floor(uv2[v * 2] * W));
const uvF = new Float32Array(uv);
const index = n < 65536 ? new Uint16Array(idx) : new Uint32Array(idx);

const parts = [index, uvF, column, posQ, nrmQ];
let offset = 0; const layout = parts.map(a => { const o = offset; offset += a.byteLength; offset = (offset + 3) & ~3; return o; });
const buf = new Uint8Array(offset);
parts.forEach((a, i) => buf.set(new Uint8Array(a.buffer, a.byteOffset, a.byteLength), layout[i]));
fs.writeFileSync(`${out}.bin`, buf);
fs.writeFileSync(`${out}.json`, JSON.stringify({
  vertices: n, indices: index.length, index32: index instanceof Uint32Array, vatWidth: W, rows: ROWS,
  offsets: { index: layout[0], uv: layout[1], column: layout[2], pos: layout[3], nrm: layout[4] },
  boundsLow: lo, boundsHigh: hi, height: 1.7207,
  clips: { run: { start: 0, frames: 24, fps: 30, travel: 1.9422 }, walk: { start: 25, frames: 46, fps: 30, travel: 0.6763 } },
}, null, 1));
console.log({ vertices: n, tris: index.length / 3, vatW: W, bytes: buf.length, maxPosErr_m: +maxErr.toFixed(6), maxColumn: Math.max(...column) });
// self-check: decode a few texels back and compare with the source
for (const [r, c] of [[0, 0], [30, 600], [71, 1229]]) for (let k = 0; k < 3; k++) {
  const v = lo[k] + (posQ[(r * W + c) * 3 + k] / 65535) * (hi[k] - lo[k]);
  if (Math.abs(v - at(pos, r, c, k)) > 1e-4) throw new Error(`decode mismatch at row ${r} col ${c} ch ${k}`);
}
const cols = new Set(column); console.log('distinct columns', cols.size, 'of', W);
