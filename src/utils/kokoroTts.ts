export interface KokoroProgressUpdate {
  phase: 'downloading' | 'ready' | 'synthesizing';
  progress: number | null;
  message: string;
}

interface WorkerResponse {
  id: number;
  type: 'progress' | 'result' | 'error' | 'segment' | 'ready';
  phase?: KokoroProgressUpdate['phase'];
  progress?: number | null;
  message?: string;
  wavBuffer?: ArrayBuffer;
  error?: string;
  index?: number;
  total?: number;
}

export interface KokoroSegment {
  index: number;
  total: number;
  blob: Blob;
}

interface PendingJob {
  resolve: (blob: Blob) => void;
  reject: (err: Error) => void;
  onProgress?: (update: KokoroProgressUpdate) => void;
  onSegment?: (segment: KokoroSegment) => void;
}

let workerInstance: Worker | null = null;
let requestCounter = 0;
const pendingJobs = new Map<number, PendingJob>();

function getWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(
      new URL('../workers/kokoroWorker.ts', import.meta.url),
      { type: 'module' }
    );

    workerInstance.addEventListener('message', (event: MessageEvent<WorkerResponse>) => {
      const msg = event.data;
      if (!msg || typeof msg.id !== 'number') return;
      const job = pendingJobs.get(msg.id);
      if (!job) return;

      if (msg.type === 'progress') {
        job.onProgress?.({
          phase: msg.phase ?? 'synthesizing',
          progress: typeof msg.progress === 'number' ? msg.progress : null,
          message: msg.message ?? 'SYNTHESISING RTF AUDIO...',
        });
        return;
      }

      if (msg.type === 'segment' && msg.wavBuffer) {
        job.onSegment?.({
          index: typeof msg.index === 'number' ? msg.index : 0,
          total: typeof msg.total === 'number' ? msg.total : 0,
          blob: new Blob([msg.wavBuffer], { type: 'audio/wav' }),
        });
        return;
      }

      pendingJobs.delete(msg.id);

      if (msg.type === 'ready') {
        job.resolve(new Blob([], { type: 'audio/wav' })); // payload ignored by ensureKokoroModel
      } else if (msg.type === 'result' && msg.wavBuffer) {
        job.resolve(new Blob([msg.wavBuffer], { type: 'audio/wav' }));
      } else {
        job.reject(new Error(msg.error || 'Kokoro voice synthesis failed.'));
      }
    });

    workerInstance.addEventListener('error', (event) => {
      const errMsg = event.message || 'Voice synthesis worker encountered an error.';
      pendingJobs.forEach((job) => job.reject(new Error(errMsg)));
      pendingJobs.clear();
      workerInstance?.terminate();
      workerInstance = null;
    });
  }

  return workerInstance;
}

export function synthesizeWithKokoro(options: {
  text: string;
  voice: string;
  speed: number;
  signal?: AbortSignal;
  onProgress?: (update: KokoroProgressUpdate) => void;
  onSegment?: (segment: KokoroSegment) => void;
}): Promise<Blob> {
  const { text, voice, speed, signal, onProgress, onSegment } = options;

  return new Promise<Blob>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Synthesis aborted', 'AbortError'));
      return;
    }

    const id = ++requestCounter;
    const worker = getWorker();

    const handleAbort = () => {
      pendingJobs.delete(id);
      worker.postMessage({ id, type: 'cancel' });
      reject(new DOMException('Synthesis aborted', 'AbortError'));
    };

    if (signal) {
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    pendingJobs.set(id, {
      resolve: (blob) => {
        signal?.removeEventListener('abort', handleAbort);
        resolve(blob);
      },
      reject: (err) => {
        signal?.removeEventListener('abort', handleAbort);
        reject(err);
      },
      onProgress,
      onSegment,
    });

    worker.postMessage({
      id,
      type: 'synthesize',
      text,
      voice,
      speed: Math.max(0.7, Math.min(1.4, speed)),
      streamSegments: Boolean(onSegment),
    });
  });
}

/** Seed + load the model without synthesizing (offline prep button). */
export function ensureKokoroModel(
  onProgress?: (update: KokoroProgressUpdate) => void
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const id = ++requestCounter;
    const worker = getWorker();
    pendingJobs.set(id, {
      resolve: () => resolve(),
      reject,
      onProgress,
    });
    worker.postMessage({ id, type: 'ensureModel' });
  });
}

export function disposeKokoroWorker(): void {
  pendingJobs.forEach((job) =>
    job.reject(new DOMException('Worker disposed', 'AbortError'))
  );
  pendingJobs.clear();
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
}
