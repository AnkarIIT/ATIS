// One-time setup: download the Kokoro-82M q8 model + the voices this app uses
// into public/models/ so TTS runs fully offline (worker seeds them into the
// Cache API on first use). Run: npm run setup:model
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const REMOTE = `https://huggingface.co/${MODEL_ID}/resolve/main`;
const DEST = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', MODEL_ID);

// Keep in sync with STUDIO_VOICES in src/data/aviationData.ts
const VOICES = [
  'am_michael', 'am_fenrir', 'am_puck',
  'bm_george', 'bm_fable',
  'af_heart', 'af_bella', 'af_nicole', 'af_kore',
  'bf_emma', 'bf_isabella',
];

const FILES = [
  'config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/model_quantized.onnx', // dtype "q8" used by the worker
  ...VOICES.map((v) => `voices/${v}.bin`),
];

for (const file of FILES) {
  const dest = path.join(DEST, file);
  try {
    const existing = await stat(dest);
    if (existing.size > 0) {
      console.log(`skip (exists) ${file}`);
      continue;
    }
  } catch { /* not downloaded yet */ }

  const res = await fetch(`${REMOTE}/${file}`);
  if (!res.ok) throw new Error(`Download failed for ${file}: HTTP ${res.status}`);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
  console.log(`ok ${file}`);
}

// Copy the ONNX WASM runtime locally; the worker points env.wasmPaths there
// instead of the library's CDN default (offline + threaded build).
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const WASM_SRC = path.join(ROOT, 'node_modules', '@huggingface', 'transformers', 'dist');
const WASM_DEST = path.join(ROOT, 'public', 'wasm');
try {
  await mkdir(WASM_DEST, { recursive: true });
  for (const file of ['ort-wasm-simd-threaded.jsep.mjs', 'ort-wasm-simd-threaded.jsep.wasm']) {
    await copyFile(path.join(WASM_SRC, file), path.join(WASM_DEST, file));
    console.log(`ok wasm/${file}`);
  }
} catch {
  console.warn('\nWarning: WASM runtime not copied — run `npm install` first, then re-run this script.');
}

console.log(`\nKokoro model ready in ${DEST} — TTS now works offline.`);
