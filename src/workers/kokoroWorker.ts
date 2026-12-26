import { KokoroTTS, TextSplitterStream, env } from 'kokoro-js';

// Serve the ONNX WASM runtime locally instead of the library's CDN default
// (keeps synthesis offline, and lets the threaded build run multithreaded).
env.wasmPaths = '/wasm/';
import { STUDIO_VOICES } from '../data/aviationData';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
const REMOTE_BASE = `https://huggingface.co/${MODEL_ID}/resolve/main`;
const LOCAL_BASE = `/models/${MODEL_ID}`;
const SAMPLE_RATE = 24000;
const SENTENCE_PAUSE_SAMPLES = Math.round(SAMPLE_RATE * 0.22);

type KokoroVoiceId = NonNullable<
  NonNullable<Parameters<KokoroTTS['generate']>[1]>['voice']
>;

interface LoadProgressEvent {
  status?: string;
  progress?: number;
  loaded?: number;
  total?: number;
  file?: string;
}

type WorkerRequest =
  | {
      id: number;
      type: 'synthesize';
      text: string;
      voice: string;
      speed: number;
      // When true, each finished sentence is also posted back immediately
      // (type 'segment') so the caller can start playback before the full
      // synthesis completes. The final 'result' is still posted as before.
      streamSegments?: boolean;
    }
  | {
      id: number;
      type: 'cancel';
    }
  | {
      id: number;
      // Seed caches + load the model without synthesizing (offline prep).
      type: 'ensureModel';
    };

let ttsPromise: Promise<KokoroTTS> | null = null;
let loaded = false;
const cancelledIds = new Set<number>();

function encodeWavBuffer(samples: Float32Array, sampleRate: number): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const dataByteLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  // Peak-normalize instead of hard-clipping loud passages.
  let peak = 0;
  for (let i = 0; i < samples.length; i += 1) peak = Math.max(peak, Math.abs(samples[i]));
  const scale = peak > 0.99 ? 0.99 / peak : 1;

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i] * scale));
    const int16 = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    view.setInt16(offset, int16, true);
    offset += 2;
  }

  return buffer;
}

function concatWaveformsWithPause(chunks: Float32Array[], pauseSamples: number): Float32Array {
  if (chunks.length === 0) return new Float32Array(0);
  if (chunks.length === 1) return chunks[0];

  const totalLength =
    chunks.reduce((sum, arr) => sum + arr.length, 0) +
    pauseSamples * (chunks.length - 1);
  const output = new Float32Array(totalLength);

  let cursor = 0;
  chunks.forEach((chunk, index) => {
    output.set(chunk, cursor);
    cursor += chunk.length;
    if (index < chunks.length - 1) {
      cursor += pauseSamples;
    }
  });

  return output;
}

// Offline support: kokoro-js loads the model + voices from huggingface.co
// URLs, but checks the Cache API first (caches "transformers-cache" /
// "kokoro-voices"). Seed those caches from the locally bundled model files
// (scripts/download-kokoro.mjs) so no network is needed after first run.
// shortcut: if the browser evicts the cache, seeding re-runs from the local
// files; if those are missing (script not run), falls back to remote download.
// Bump when the seeded file set changes. A missing/stale marker wipes the
// kokoro caches and reseeds from local files — this self-heals profiles where
// an interrupted first download left a truncated voice/model file in cache
// (library treats cache presence as valid, producing garbled audio forever).
const SEED_VERSION = '2';
const SEED_MARKER_URL = '/atis-seed-version';

async function seedLocalModelCaches(requestId: number): Promise<void> {
  if (typeof caches === 'undefined') return;

  try {
    const markerCache = await caches.open('kokoro-voices');
    const marker = await markerCache.match(SEED_MARKER_URL);
    if (!marker || (await marker.text()) !== SEED_VERSION) {
      await caches.delete('transformers-cache');
      await caches.delete('kokoro-voices');
    }
  } catch {
    // Cache API unavailable/broken — fall through to best-effort seeding.
  }

  const modelFiles = [
    'config.json',
    'tokenizer.json',
    'tokenizer_config.json',
    'onnx/model_quantized.onnx', // dtype "q8" below
  ];
  const jobs: Array<{ cache: string; file: string; fallbackBody?: string }> = [
    ...modelFiles.map((file) => ({ cache: 'transformers-cache', file })),
    // Optional files the library probes for; an empty JSON avoids a network
    // request (which would throw instead of 404 when offline).
    { cache: 'transformers-cache', file: 'generation_config.json', fallbackBody: '{}' },
    { cache: 'transformers-cache', file: 'special_tokens_map.json', fallbackBody: '{}' },
    ...STUDIO_VOICES.map((v) => ({ cache: 'kokoro-voices', file: `voices/${v.value}.bin` })),
  ];

  const opened = new Map<string, Cache>();
  for (let i = 0; i < jobs.length; i += 1) {
    if (cancelledIds.has(requestId)) return;
    const job = jobs[i];
    try {
      let cache = opened.get(job.cache);
      if (!cache) {
        cache = await caches.open(job.cache);
        opened.set(job.cache, cache);
      }
      const remoteUrl = `${REMOTE_BASE}/${job.file}`;
      if (await cache.match(remoteUrl)) continue;

      const localRes = await fetch(`${LOCAL_BASE}/${job.file}`);
      const body: string | Blob | null = localRes.ok
        ? await localRes.blob()
        : job.fallbackBody ?? null;
      if (!body) continue; // local file missing — library will fetch remote
      await cache.put(
        remoteUrl,
        new Response(body, { headers: { 'Content-Type': 'application/octet-stream' } })
      );
      if (!cancelledIds.has(requestId)) {
        self.postMessage({
          id: requestId,
          type: 'progress',
          phase: 'downloading',
          progress: Math.round(((i + 1) / jobs.length) * 100),
          message: `LOADING LOCAL VOICE MODEL · ${job.file}`,
        });
      }
    } catch {
      // Seeding is best-effort; the library's own remote fetch remains as fallback.
    }
  }

  // Mark this cache generation as fully seeded (only reached when not cancelled).
  if (!cancelledIds.has(requestId)) {
    try {
      const markerCache = await caches.open('kokoro-voices');
      await markerCache.put(SEED_MARKER_URL, new Response(SEED_VERSION));
    } catch {
      // Marker is an optimization for self-healing; ignore failures.
    }
  }
}

async function getOrLoadTts(requestId: number): Promise<KokoroTTS> {
  if (!ttsPromise) {
    await seedLocalModelCaches(requestId);
    const fileTotals = new Map<string, { loaded: number; total: number }>();
    let lastPercent = -1;

    const onLoadProgress = (evt: unknown) => {
      const info = evt as LoadProgressEvent;
      if (!info || loaded) return;

      if (info.status === 'progress' && info.file) {
        const total = typeof info.total === 'number' && info.total > 0 ? info.total : 0;
        const loadedBytes = typeof info.loaded === 'number' ? info.loaded : 0;
        if (total > 0) {
          fileTotals.set(info.file, { loaded: loadedBytes, total });
        }

        let sumLoaded = 0;
        let sumTotal = 0;
        fileTotals.forEach((entry) => {
          sumLoaded += entry.loaded;
          sumTotal += entry.total;
        });

        const pct =
          sumTotal > 0
            ? Math.min(99, Math.round((sumLoaded / sumTotal) * 100))
            : typeof info.progress === 'number'
            ? Math.min(99, Math.round(info.progress))
            : 0;

        if (pct !== lastPercent) {
          lastPercent = pct;
          if (!cancelledIds.has(requestId)) {
            self.postMessage({
              id: requestId,
              type: 'progress',
              phase: 'downloading',
              progress: pct,
              message: `DOWNLOADING VOICE MODEL · ${pct}%`,
            });
          }
        }
      } else if (info.status === 'ready') {
        if (!cancelledIds.has(requestId)) {
          self.postMessage({
            id: requestId,
            type: 'progress',
            phase: 'ready',
            progress: 100,
            message: 'VOICE MODEL READY',
          });
        }
      }
    };

    // Always WASM (threaded; COOP/COEP headers enable SharedArrayBuffer).
    // WebGPU was faster, but on some real-GPU setups it silently produced
    // garbled, unintelligible audio with no load error to fall back on —
    // correctness matters more than speed for RTF broadcast audio.
    ttsPromise = KokoroTTS.from_pretrained(MODEL_ID, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: onLoadProgress,
    })
      .then((instance) => {
        loaded = true;
        return instance;
      })
      .catch((err) => {
        ttsPromise = null;
        throw err;
      });
  }

  return ttsPromise;
}

self.addEventListener('message', async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'cancel') {
    cancelledIds.add(msg.id);
    if (cancelledIds.size > 128) {
      const oldest = cancelledIds.values().next().value;
      if (typeof oldest === 'number') cancelledIds.delete(oldest);
    }
    return;
  }

  if (msg.type === 'ensureModel') {
    try {
      await getOrLoadTts(msg.id);
      if (cancelledIds.has(msg.id)) return;
      self.postMessage({ id: msg.id, type: 'ready' });
    } catch (err) {
      if (cancelledIds.has(msg.id)) return;
      self.postMessage({
        id: msg.id,
        type: 'error',
        error: err instanceof Error ? err.message : 'Failed to load voice model.',
      });
    }
    return;
  }

  if (msg.type !== 'synthesize') return;
  if (cancelledIds.has(msg.id)) {
    cancelledIds.delete(msg.id);
    return;
  }

  try {
    if (!loaded) {
      self.postMessage({
        id: msg.id,
        type: 'progress',
        phase: 'downloading',
        progress: 0,
        message: 'LOADING KOKORO-82M MODEL (ONE-TIME)...',
      });
    }

    const tts = await getOrLoadTts(msg.id);
    if (cancelledIds.has(msg.id)) {
      cancelledIds.delete(msg.id);
      return;
    }

    self.postMessage({
      id: msg.id,
      type: 'progress',
      phase: 'synthesizing',
      progress: null,
      message: 'SYNTHESISING RTF AUDIO...',
    });

    const splitter = new TextSplitterStream();
    splitter.push(msg.text);
    splitter.close();
    const sentences = splitter.sentences.filter((s) => s.trim().length > 0);
    const segments = sentences.length > 0 ? sentences : [msg.text];

    const audioChunks: Float32Array[] = [];
    for (let i = 0; i < segments.length; i += 1) {
      if (cancelledIds.has(msg.id)) {
        cancelledIds.delete(msg.id);
        return;
      }

      const segment = segments[i];
      if (segments.length > 1) {
        self.postMessage({
          id: msg.id,
          type: 'progress',
          phase: 'synthesizing',
          progress: Math.round((i / segments.length) * 100),
          message: `SYNTHESISING RTF AUDIO · ${i + 1}/${segments.length}`,
        });
      }
      const raw = await tts.generate(segment, {
        voice: msg.voice as KokoroVoiceId,
        speed: msg.speed,
      });
      if (cancelledIds.has(msg.id)) {
        cancelledIds.delete(msg.id);
        return;
      }
      if (raw?.audio?.length) {
        const samples =
          raw.audio instanceof Float32Array
            ? raw.audio
            : new Float32Array(raw.audio);
        audioChunks.push(samples);
        if (msg.streamSegments) {
          const segmentBuffer = encodeWavBuffer(samples, SAMPLE_RATE);
          self.postMessage(
            {
              id: msg.id,
              type: 'segment',
              index: i,
              total: segments.length,
              wavBuffer: segmentBuffer,
            },
            { transfer: [segmentBuffer] }
          );
        }
      }
    }

    if (cancelledIds.has(msg.id)) {
      cancelledIds.delete(msg.id);
      return;
    }

    if (audioChunks.length === 0) {
      throw new Error('No audio waveform generated.');
    }

    const merged = concatWaveformsWithPause(audioChunks, SENTENCE_PAUSE_SAMPLES);
    const wavBuffer = encodeWavBuffer(merged, SAMPLE_RATE);

    self.postMessage(
      {
        id: msg.id,
        type: 'result',
        wavBuffer,
      },
      { transfer: [wavBuffer] }
    );
  } catch (err: unknown) {
    if (cancelledIds.has(msg.id)) {
      cancelledIds.delete(msg.id);
      return;
    }
    const message =
      err instanceof Error
        ? err.message
        : 'Failed to synthesise Kokoro-82M audio.';
    self.postMessage({
      id: msg.id,
      type: 'error',
      error: message,
    });
  }
});
