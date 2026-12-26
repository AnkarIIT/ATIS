// JSZip is imported lazily inside createAtisBatchZip so the ~100KB zip
// library stays out of the initial bundle (matters on mobile data).
import type { AtisHistoryEntry } from '../types/atis';

interface ParsedWav {
  numChannels: number;
  sampleRate: number;
  bitsPerSample: number;
  pcmData: Uint8Array;
}

function parseWavBuffer(buffer: ArrayBuffer): ParsedWav {
  const view = new DataView(buffer);
  if (buffer.byteLength < 44) {
    throw new Error('Invalid WAV audio buffer.');
  }

  const readFourCC = (offset: number) =>
    String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3)
    );

  if (readFourCC(0) !== 'RIFF' || readFourCC(8) !== 'WAVE') {
    throw new Error('Unsupported WAV header format.');
  }

  let numChannels = 1;
  let sampleRate = 24000;
  let bitsPerSample = 16;
  let pcmData: Uint8Array | null = null;

  let offset = 12;
  while (offset + 8 <= buffer.byteLength) {
    const chunkId = readFourCC(offset);
    const chunkSize = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;

    if (chunkId === 'fmt ' && dataStart + 16 <= buffer.byteLength) {
      numChannels = view.getUint16(dataStart + 2, true);
      sampleRate = view.getUint32(dataStart + 4, true);
      bitsPerSample = view.getUint16(dataStart + 14, true);
    } else if (chunkId === 'data') {
      const end = Math.min(dataStart + chunkSize, buffer.byteLength);
      pcmData = new Uint8Array(buffer.slice(dataStart, end));
      break;
    }

    offset = dataStart + chunkSize + (chunkSize % 2);
  }

  if (!pcmData) {
    throw new Error('WAV data chunk not found.');
  }

  return { numChannels, sampleRate, bitsPerSample, pcmData };
}

function encodeCombinedWav(
  chunks: Uint8Array[],
  sampleRate: number,
  numChannels: number,
  bitsPerSample: number
): Blob {
  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataLength = chunks.reduce((sum, c) => sum + c.byteLength, 0);

  const out = new ArrayBuffer(44 + dataLength);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);

  const writeStr = (pos: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(pos + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataLength, true);

  let writeOffset = 44;
  for (const chunk of chunks) {
    bytes.set(chunk, writeOffset);
    writeOffset += chunk.byteLength;
  }

  return new Blob([out], { type: 'audio/wav' });
}

export async function combineWavBlobs(
  blobs: Blob[],
  gapSeconds = 2.0
): Promise<{ blob: Blob; durationSec: number }> {
  if (blobs.length === 0) {
    throw new Error('No WAV recordings provided.');
  }

  const parsed: ParsedWav[] = [];
  for (const b of blobs) {
    parsed.push(parseWavBuffer(await b.arrayBuffer()));
  }

  const { sampleRate, numChannels, bitsPerSample } = parsed[0];
  const bytesPerSample = Math.max(1, bitsPerSample / 8);
  const blockAlign = numChannels * bytesPerSample;
  const gapFrames = Math.max(0, Math.round(sampleRate * gapSeconds));
  const gapBytes = new Uint8Array(gapFrames * blockAlign);

  const chunks: Uint8Array[] = [];
  parsed.forEach((wav, idx) => {
    if (idx > 0 && gapBytes.byteLength > 0) {
      chunks.push(gapBytes);
    }
    chunks.push(wav.pcmData);
  });

  const combinedBlob = encodeCombinedWav(chunks, sampleRate, numChannels, bitsPerSample);
  const totalBytes = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const durationSec = totalBytes / (sampleRate * blockAlign);

  return { blob: combinedBlob, durationSec };
}

export function measureWavDurationSec(blob: Blob): Promise<number> {
  return blob
    .arrayBuffer()
    .then((buf) => {
      const wav = parseWavBuffer(buf);
      const bytesPerSample = Math.max(1, wav.bitsPerSample / 8);
      const byteRate = wav.sampleRate * wav.numChannels * bytesPerSample;
      return byteRate > 0 ? wav.pcmData.byteLength / byteRate : 0;
    })
    .catch(() => 0);
}

export async function createAtisBatchZip(options: {
  icao: string;
  infoLetter: string;
  obsTime: string;
  arrWav: Blob;
  depWav: Blob;
  arrDatis: string;
  depDatis: string;
  arrSpoken: string;
  depSpoken: string;
}): Promise<Blob> {
  const {
    icao,
    infoLetter,
    obsTime,
    arrWav,
    depWav,
    arrDatis,
    depDatis,
    arrSpoken,
    depSpoken,
  } = options;

  const base = `${icao}_INFO_${infoLetter}_${obsTime}Z`;
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();

  zip.file(`${icao}_ARR_INFO_${infoLetter}_${obsTime}Z.wav`, arrWav);
  zip.file(`${icao}_DEP_INFO_${infoLetter}_${obsTime}Z.wav`, depWav);
  zip.file(`${icao}_ARR_INFO_${infoLetter}_${obsTime}Z_DATIS.txt`, arrDatis);
  zip.file(`${icao}_DEP_INFO_${infoLetter}_${obsTime}Z_DATIS.txt`, depDatis);
  zip.file(`${icao}_ARR_INFO_${infoLetter}_${obsTime}Z_SCRIPT.txt`, arrSpoken);
  zip.file(`${icao}_DEP_INFO_${infoLetter}_${obsTime}Z_SCRIPT.txt`, depSpoken);
  zip.file(
    `${base}_README.txt`,
    [
      `ATIS Batch Export — ${icao} INFO ${infoLetter} (${obsTime}Z)`,
      '',
      'Included files:',
      `- ${icao}_ARR_INFO_${infoLetter}_${obsTime}Z.wav`,
      `- ${icao}_DEP_INFO_${infoLetter}_${obsTime}Z.wav`,
      `- ${icao}_ARR_INFO_${infoLetter}_${obsTime}Z_DATIS.txt`,
      `- ${icao}_DEP_INFO_${infoLetter}_${obsTime}Z_DATIS.txt`,
      `- ${icao}_ARR_INFO_${infoLetter}_${obsTime}Z_SCRIPT.txt`,
      `- ${icao}_DEP_INFO_${infoLetter}_${obsTime}Z_SCRIPT.txt`,
    ].join('\n')
  );

  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } });
}

const HISTORY_BACKUP_APP = 'atis-history-backup';

export async function createHistoryBackupZip(
  entries: AtisHistoryEntry[],
  getBlob: (id: string, kind: 'wav' | 'pdf') => Promise<Blob | null>
): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  for (const entry of entries) {
    if (entry.hasAudio) {
      const blob = await getBlob(entry.id, 'wav');
      if (blob) zip.file(`files/${entry.id}.wav`, blob);
    }
    if (entry.hasPdf) {
      const blob = await getBlob(entry.id, 'pdf');
      if (blob) zip.file(`files/${entry.id}.pdf`, blob);
    }
  }
  zip.file(
    'metadata.json',
    JSON.stringify(
      { app: HISTORY_BACKUP_APP, version: 1, exportedAt: new Date().toISOString(), entries },
      null,
      2
    )
  );
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 3 } });
}

export async function parseHistoryBackupZip(
  file: Blob
): Promise<{ entries: AtisHistoryEntry[]; files: Map<string, Blob> }> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(file);
  const metaFile = zip.file('metadata.json');
  if (!metaFile) throw new Error('Not an ATIS history backup (metadata.json missing).');
  const meta = JSON.parse(await metaFile.async('string')) as { app?: string; entries?: unknown };
  if (meta.app !== HISTORY_BACKUP_APP) {
    throw new Error('Not an ATIS history backup (unrecognized metadata).');
  }
  const rawEntries = Array.isArray(meta.entries) ? meta.entries : [];
  const entries = rawEntries.filter(
    (item): item is AtisHistoryEntry =>
      Boolean(item) &&
      typeof item === 'object' &&
      typeof (item as AtisHistoryEntry).id === 'string' &&
      typeof (item as AtisHistoryEntry).datisText === 'string' &&
      typeof (item as AtisHistoryEntry).spokenText === 'string'
  );
  const files = new Map<string, Blob>();
  for (const [path, entry] of Object.entries(zip.files)) {
    if (entry.dir || !path.startsWith('files/')) continue;
    files.set(path.slice('files/'.length), await entry.async('blob'));
  }
  return { entries, files };
}

// lamejs (MIT) is vendored as /lame.min.js and loaded as a classic script on
// first MP3 export — its npm ESM entry relies on globals and fails bundled.
let lameLoadPromise: Promise<void> | null = null;
function loadLame(): Promise<void> {
  const w = window as unknown as { lamejs?: { Mp3Encoder: unknown } };
  if (w.lamejs?.Mp3Encoder) return Promise.resolve();
  lameLoadPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = '/lame.min.js';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load MP3 encoder.'));
    document.head.appendChild(script);
  });
  return lameLoadPromise;
}

export async function wavBlobToMp3Blob(wavBlob: Blob): Promise<Blob> {
  const wav = parseWavBuffer(await wavBlob.arrayBuffer());
  if (wav.numChannels !== 1) throw new Error('MP3 export expects mono audio.');
  await loadLame();
  const lamejs = (window as unknown as {
    lamejs: {
      Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => {
        encodeBuffer(left: Int16Array): Int8Array | null;
        flush(): Int8Array | null;
      };
    };
  }).lamejs;
  const pcm = wav.pcmData;
  const samples = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.byteLength / 2));
  const encoder = new lamejs.Mp3Encoder(1, wav.sampleRate, 128);
  const parts: BlobPart[] = [];
  for (let offset = 0; offset < samples.length; offset += 1152) {
    const chunk = encoder.encodeBuffer(samples.subarray(offset, offset + 1152));
    if (chunk && chunk.length) parts.push(chunk.buffer as ArrayBuffer);
  }
  const flushed = encoder.flush();
  if (flushed && flushed.length) parts.push(flushed.buffer as ArrayBuffer);
  return new Blob(parts, { type: 'audio/mpeg' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
