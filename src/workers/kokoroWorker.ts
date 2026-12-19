import { KokoroTTS, TextSplitterStream } from 'kokoro-js';

const MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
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

interface WorkerRequest {
  id: number;
  type: 'synthesize';
  text: string;
  voice: string;
  speed: number;
}

let ttsPromise: Promise<KokoroTTS> | null = null;
let loaded = false;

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

  // RIFF identifier
  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataByteLength, true);
  writeString(8, 'WAVE');
  // fmt chunk
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitsPerSample, true);
  // data chunk
  writeString(36, 'data');
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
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
      cursor += pauseSamples; // already zero-filled for clean radio pause
    }
  });

  return output;
}

async function getOrLoadTts(requestId: number): Promise<KokoroTTS> {
  if (!ttsPromise) {
    const fileTotals = new Map<string, { loaded: number; total: number }>();
    let lastPercent = -1;

    ttsPromise = KokoroTTS.from_pretrained(MODEL_ID, {
      dtype: 'q8',
      device: 'wasm',
      progress_callback: (evt: unknown) => {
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
            self.postMessage({
              id: requestId,
              type: 'progress',
              phase: 'downloading',
              progress: pct,
              message: `DOWNLOADING VOICE MODEL · ${pct}%`,
            });
          }
        } else if (info.status === 'ready') {
          self.postMessage({
            id: requestId,
            type: 'progress',
            phase: 'ready',
            progress: 100,
            message: 'VOICE MODEL READY',
          });
        }
      },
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
  if (!msg || msg.type !== 'synthesize') return;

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

    self.postMessage({
      id: msg.id,
      type: 'progress',
      phase: 'synthesizing',
      progress: null,
      message: 'SYNTHESISING RTF AUDIO...',
    });

    // Split text into clean sentences so long ATIS scripts never exceed 510-phoneme limit
    const splitter = new TextSplitterStream();
    splitter.push(msg.text);
    splitter.close();
    const sentences = splitter.sentences.filter((s) => s.trim().length > 0);
    const segments = sentences.length > 0 ? sentences : [msg.text];

    const audioChunks: Float32Array[] = [];
    for (let i = 0; i < segments.length; i += 1) {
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
      if (raw?.audio?.length) {
        audioChunks.push(
          raw.audio instanceof Float32Array
            ? raw.audio
            : new Float32Array(raw.audio)
        );
      }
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
