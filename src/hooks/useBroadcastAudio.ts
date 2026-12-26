import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NATO_PHONETIC, STUDIO_VOICES } from '../data/aviationData';
import type {
  Airport,
  AtisFormState,
  AtisHistoryEntry,
  OpMode,
  SpeechStatus,
  StudioLanguage,
  StudioVoice,
  ToastItem,
} from '../types/atis';
import { digitsToIcao, formatDatisText, formatSpokenScript } from '../utils/atisFormatter';
import {
  combineWavBlobs,
  createAtisBatchZip,
  measureWavDurationSec,
  triggerBlobDownload,
  wavBlobToMp3Blob,
} from '../utils/audioBatch';
import { disposeKokoroWorker, ensureKokoroModel, synthesizeWithKokoro } from '../utils/kokoroTts';

const VOICE_PREFS_KEY = 'atis_studio_voice_prefs_v3';
const VALID_KOKORO_VOICES = new Set<string>(STUDIO_VOICES.map((v) => v.value));

interface VoicePrefs {
  studioVoice: StudioVoice;
  studioLanguage: StudioLanguage;
  rate: number;
}

function loadVoicePrefs(): Partial<VoicePrefs> {
  try {
    const raw = window.localStorage.getItem(VOICE_PREFS_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<VoicePrefs>;
  } catch {
    return {};
  }
}

function resolveSyncedKokoroVoice(
  savedVoice: StudioVoice | undefined,
  savedLang: StudioLanguage
): StudioVoice {
  if (savedVoice && VALID_KOKORO_VOICES.has(savedVoice)) {
    const found = STUDIO_VOICES.find((v) => v.value === savedVoice);
    if (found && found.language === savedLang) {
      return savedVoice;
    }
  }
  const fallback = STUDIO_VOICES.find((v) => v.language === savedLang);
  return fallback?.value ?? 'am_michael';
}

function makeHistoryId(): string {
  return `h_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function shortVoiceLabel(voice: StudioVoice): string {
  const match = STUDIO_VOICES.find((v) => v.value === voice);
  return match ? match.label.split('—')[0].trim() : voice;
}

interface UseBroadcastAudioOptions {
  datisText: string;
  spokenText: string;
  activeAirport: Airport | undefined;
  form: AtisFormState;
  isSpokenEdited: boolean;
  onRecordHistory?: (entry: AtisHistoryEntry, blob: Blob) => void;
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
}

export type ActiveAudioAction = 'play' | 'preview' | 'generate' | 'batch-zip' | 'batch-wav' | 'model' | null;

const MODEL_CONFIG_CACHE_KEY =
  'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/config.json';

export function useBroadcastAudio({
  datisText,
  spokenText,
  activeAirport,
  form,
  isSpokenEdited,
  onRecordHistory,
  pushToast,
}: UseBroadcastAudioOptions) {
  const initialPrefs = useMemo(() => loadVoicePrefs(), []);

  const [studioLanguage, setStudioLanguage] = useState<StudioLanguage>(() =>
    initialPrefs.studioLanguage === 'en-GB' || initialPrefs.studioLanguage === 'en-US'
      ? initialPrefs.studioLanguage
      : 'en-US'
  );
  const [studioVoice, setStudioVoice] = useState<StudioVoice>(() => {
    const lang: StudioLanguage =
      initialPrefs.studioLanguage === 'en-GB' || initialPrefs.studioLanguage === 'en-US'
        ? initialPrefs.studioLanguage
        : 'en-US';
    return resolveSyncedKokoroVoice(initialPrefs.studioVoice, lang);
  });

  const [rate, setRate] = useState<number>(() =>
    typeof initialPrefs.rate === 'number' && initialPrefs.rate >= 0.7 && initialPrefs.rate <= 1.4
      ? initialPrefs.rate
      : 1.0
  );
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('IDLE');
  const [synthesisLabel, setSynthesisLabel] = useState('SYNTHESISING RTF AUDIO...');
  const [synthesisProgress, setSynthesisProgress] = useState<number | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [lastAudioUrl, setLastAudioUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number>(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState<number>(0);
  const [activeAction, setActiveAction] = useState<ActiveAudioAction>(null);
  const [modelReady, setModelReady] = useState(false);
  const modelBusyRef = useRef(false);
  const [mp3Busy, setMp3Busy] = useState(false);

  const loopTimerRef = useRef<number | null>(null);
  const loopEnabledRef = useRef(loopEnabled);
  const stopRequestedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const blobCacheRef = useRef<Map<string, Blob>>(new Map());
  const previewUrlRef = useRef<string | null>(null);
  const activeUrlRef = useRef<string | null>(null);
  // Streaming playback: worker posts each finished sentence before the full
  // synthesis completes; we play segments in arrival order as they land.
  interface StreamPlayback {
    urls: string[];
    index: number;
    playing: boolean;
    waiting: boolean;
    complete: boolean;
    fullUrl: string | null;
  }
  const streamRef = useRef<StreamPlayback | null>(null);
  const rateRef = useRef(rate);
  const onRecordHistoryRef = useRef(onRecordHistory);

  loopEnabledRef.current = loopEnabled;
  rateRef.current = rate;
  onRecordHistoryRef.current = onRecordHistory;

  // Blobs are synthesized AT the TX speed (baked into the WAV prosody), so
  // live slider changes during playback apply as a ratio vs the baked speed.
  const lastBakedSpeedRef = useRef(1);
  const effectivePlaybackRate = useCallback((bakedSpeed: number) => {
    const baked = bakedSpeed > 0 ? bakedSpeed : 1;
    return Math.max(0.5, Math.min(2, rateRef.current / baked));
  }, []);

  const handleChangeStudioLanguage = useCallback((lang: StudioLanguage) => {
    setStudioLanguage(lang);
    setStudioVoice((prev) => resolveSyncedKokoroVoice(prev, lang));
  }, []);

  useEffect(() => {
    try {
      const prefs: VoicePrefs = {
        studioVoice,
        studioLanguage,
        rate,
      };
      window.localStorage.setItem(VOICE_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage write errors
    }
  }, [studioVoice, studioLanguage, rate]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = effectivePlaybackRate(lastBakedSpeedRef.current);
    }
  }, [rate, effectivePlaybackRate]);

  // Voice model already seeded into the Cache API (offline-ready)?
  useEffect(() => {
    if (typeof caches === 'undefined') return;
    void caches
      .match(MODEL_CONFIG_CACHE_KEY)
      .then((m) => { if (m) setModelReady(true); })
      .catch(() => {});
  }, []);

  const ensureVoiceModel = useCallback(async () => {
    if (modelBusyRef.current || modelReady) return;
    modelBusyRef.current = true;
    setAudioError(null);
    setActiveAction('model');
    setSpeechStatus('LOADING');
    setSynthesisLabel('PREPARING OFFLINE VOICE MODEL...');
    setSynthesisProgress(null);
    try {
      await ensureKokoroModel((update) => {
        setSynthesisLabel(update.message);
        setSynthesisProgress(update.progress);
      });
      setModelReady(true);
      pushToast('Voice model ready — TTS works fully offline.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to prepare the voice model.';
      setAudioError(msg);
      pushToast(msg, 'warning');
    } finally {
      modelBusyRef.current = false;
      setSynthesisProgress(null);
      setActiveAction((prev) => (prev === 'model' ? null : prev));
      setSpeechStatus((prev) => (prev === 'LOADING' ? 'IDLE' : prev));
    }
  }, [modelReady, pushToast]);

  useEffect(() => {
    const cache = audioCacheRef.current;
    const blobCache = blobCacheRef.current;
    return () => {
      stopRequestedRef.current = true;
      if (loopTimerRef.current !== null) window.clearTimeout(loopTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      disposeKokoroWorker();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
      blobCache.clear();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = null;
      }
      const stream = streamRef.current;
      if (stream) {
        stream.urls.forEach((u) => URL.revokeObjectURL(u));
        streamRef.current = null;
      }
    };
  }, []);

  const currentAudioCacheKey = useMemo(
    () => `${spokenText.trim()}|kokoro:${studioVoice}|s${rate.toFixed(2)}`,
    [spokenText, studioVoice, rate]
  );

  useEffect(() => {
    const cached = audioCacheRef.current.get(currentAudioCacheKey) ?? null;
    setLastAudioUrl(cached);
  }, [currentAudioCacheKey]);

  const clearStreamPlayback = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.urls.forEach((u) => URL.revokeObjectURL(u));
      streamRef.current = null;
    }
  }, []);

  const stopSpeech = useCallback(() => {
    clearStreamPlayback();
    stopRequestedRef.current = true;
    if (loopTimerRef.current !== null) {
      window.clearTimeout(loopTimerRef.current);
      loopTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setAudioCurrentTime(0);
    setActiveAction(null);
    setSpeechStatus('IDLE');
  }, [clearStreamPlayback]);

  const cacheAudioBlob = useCallback(
    (cacheKey: string, blob: Blob): string => {
      const cache = audioCacheRef.current;
      const blobCache = blobCacheRef.current;
      if (cache.size >= 14) {
        for (const [k, oldUrl] of cache.entries()) {
          if (oldUrl !== activeUrlRef.current && oldUrl !== lastAudioUrl) {
            URL.revokeObjectURL(oldUrl);
            cache.delete(k);
            blobCache.delete(k);
            break;
          }
        }
      }
      const url = URL.createObjectURL(blob);
      cache.set(cacheKey, url);
      blobCache.set(cacheKey, blob);
      return url;
    },
    [lastAudioUrl]
  );

  const playAudioUrl = useCallback((objectUrl: string, allowLoop = true, bakedSpeed?: number) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const baked = bakedSpeed ?? lastBakedSpeedRef.current;
    if (bakedSpeed !== undefined) lastBakedSpeedRef.current = bakedSpeed;
    activeUrlRef.current = objectUrl;
    const audio = new Audio(objectUrl);
    audio.playbackRate = effectivePlaybackRate(baked);
    audioRef.current = audio;

    audio.onloadedmetadata = () => {
      if (Number.isFinite(audio.duration)) {
        setAudioDuration(audio.duration);
      }
    };
    audio.ontimeupdate = () => {
      if (audioRef.current === audio) {
        setAudioCurrentTime(audio.currentTime);
      }
    };
    audio.onplay = () => setSpeechStatus('SPEAKING');
    audio.onpause = () => {
      if (!audio.ended && !stopRequestedRef.current) {
        setSpeechStatus('PAUSED');
      }
    };
    audio.onended = () => {
      setAudioCurrentTime(0);
      if (allowLoop && !stopRequestedRef.current && loopEnabledRef.current) {
        setSpeechStatus('IDLE');
        loopTimerRef.current = window.setTimeout(() => {
          if (!stopRequestedRef.current && loopEnabledRef.current && audioRef.current === audio) {
            audio.currentTime = 0;
            audio.playbackRate = effectivePlaybackRate(baked);
            void audio.play().catch(() => {
              setSpeechStatus('IDLE');
              setActiveAction(null);
              setAudioError('Audio playback was blocked by the browser. Click Play again.');
            });
          }
        }, 2000);
      } else {
        setActiveAction(null);
        setSpeechStatus('IDLE');
      }
    };
    audio.onerror = () => {
      setActiveAction(null);
      setSpeechStatus('IDLE');
      setAudioError('Unable to play generated audio in this browser.');
    };

    void audio.play().catch(() => {
      setActiveAction(null);
      setSpeechStatus('IDLE');
      setAudioError('Audio playback was blocked by the browser. Click Play again.');
    });
  }, [effectivePlaybackRate]);

  const recordToHistory = useCallback(
    async (opts: {
      opMode: OpMode;
      datis: string;
      spoken: string;
      blob: Blob;
      isEdited: boolean;
    }) => {
      if (!onRecordHistoryRef.current) return;
      const icao = activeAirport?.icao ?? form.icao;
      const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
      const suffix = opts.isEdited ? '_EDITED' : '';
      const wavFilename = `${icao}_${opts.opMode}_INFO_${form.infoLetter}_${obsTime}Z${suffix}.wav`;
      const durationSec = await measureWavDurationSec(opts.blob);
      onRecordHistoryRef.current(
        {
          id: makeHistoryId(),
          createdAt: Date.now(),
          icao,
          airportName: activeAirport?.spokenName ?? icao,
          opMode: opts.opMode,
          infoLetter: form.infoLetter,
          obsTime,
          runway: form.runway,
          datisText: opts.datis,
          spokenText: opts.spoken,
          voice: studioVoice,
          voiceLabel: shortVoiceLabel(studioVoice),
          durationSec,
          hasAudio: true,
          wavFilename,
          isEdited: opts.isEdited,
        },
        opts.blob
      );
    },
    [activeAirport?.icao, activeAirport?.spokenName, form.icao, form.infoLetter, form.obsTime, form.runway, studioVoice]
  );

  const synthesizeAndPlay = useCallback(
    (overrideText?: string, isPreview = false, autoPlay = true) => {
      const text = (overrideText ?? spokenText).trim();
      if (!text) {
        pushToast('Spoken script is empty.', 'warning');
        return;
      }

      if (loopTimerRef.current !== null) {
        window.clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      stopRequestedRef.current = false;
      clearStreamPlayback();
      setAudioError(null);
      setActiveAction(isPreview ? 'preview' : autoPlay ? 'play' : 'generate');

      const bakedSpeed = Math.max(0.7, Math.min(1.4, rateRef.current));
      const cacheKey = `${text}|kokoro:${studioVoice}|s${bakedSpeed.toFixed(2)}`;
      if (!isPreview) {
        const cachedUrl = audioCacheRef.current.get(cacheKey);
        if (cachedUrl) {
          setLastAudioUrl(cachedUrl);
          if (autoPlay) {
            playAudioUrl(cachedUrl, true, bakedSpeed);
          } else {
            setActiveAction(null);
            setSpeechStatus('IDLE');
            pushToast('Audio is ready to download.', 'success');
          }
          return;
        }
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setSynthesisLabel('SYNTHESISING RTF AUDIO...');
      setSynthesisProgress(null);
      setSpeechStatus('LOADING');

      // Streaming playback: start speaking as soon as the first sentence is
      // synthesized instead of waiting for the whole script (~tens of sec).
      const useStreaming = autoPlay && !isPreview;
      const streamState: StreamPlayback = {
        urls: [], index: -1, playing: false, waiting: false, complete: false, fullUrl: null,
      };
      if (useStreaming) streamRef.current = streamState;
      const isCurrentStream = () =>
        useStreaming && streamRef.current === streamState &&
        !controller.signal.aborted && !stopRequestedRef.current;
      const finishStream = () => {
        streamState.urls.forEach((u) => URL.revokeObjectURL(u));
        streamState.urls = [];
        if (streamRef.current === streamState) streamRef.current = null;
        setActiveAction(null);
        if (streamState.fullUrl && loopEnabledRef.current && !controller.signal.aborted && !stopRequestedRef.current) {
          playAudioUrl(streamState.fullUrl, true, bakedSpeed);
        } else {
          setSpeechStatus('IDLE');
        }
      };
      const playSegment = (idx: number) => {
        if (!isCurrentStream()) return;
        const url = streamState.urls[idx];
        if (!url) { streamState.waiting = true; return; }
        streamState.index = idx;
        streamState.playing = true;
        streamState.waiting = false;
        if (audioRef.current) audioRef.current.pause();
        activeUrlRef.current = url;
        const audio = new Audio(url);
        audio.playbackRate = effectivePlaybackRate(bakedSpeed);
        audioRef.current = audio;
        audio.onloadedmetadata = () => {
          if (Number.isFinite(audio.duration)) setAudioDuration(audio.duration);
        };
        audio.ontimeupdate = () => {
          if (audioRef.current === audio) setAudioCurrentTime(audio.currentTime);
        };
        audio.onplay = () => setSpeechStatus('SPEAKING');
        audio.onpause = () => {
          if (!audio.ended && isCurrentStream()) setSpeechStatus('PAUSED');
        };
        audio.onended = () => {
          if (!isCurrentStream()) return;
          setAudioCurrentTime(0);
          if (streamState.index + 1 < streamState.urls.length) {
            playSegment(streamState.index + 1);
          } else if (!streamState.complete) {
            streamState.waiting = true;
          } else {
            finishStream();
          }
        };
        audio.onerror = () => {
          if (!isCurrentStream()) return;
          setAudioError('Unable to play streamed audio.');
          setSpeechStatus('IDLE');
          setActiveAction(null);
        };
        void audio.play().catch(() => {
          if (!isCurrentStream()) return;
          setAudioError('Audio playback was blocked by the browser. Click Play again.');
          setSpeechStatus('IDLE');
          setActiveAction(null);
        });
      };

      void synthesizeWithKokoro({
        text,
        voice: studioVoice,
        speed: bakedSpeed,
        signal: controller.signal,
        onProgress: (update) => {
          if (controller.signal.aborted || stopRequestedRef.current) return;
          setSynthesisLabel(update.message);
          setSynthesisProgress(update.progress);
        },
        onSegment: useStreaming
          ? (seg) => {
              if (controller.signal.aborted || stopRequestedRef.current) return;
              streamState.urls.push(URL.createObjectURL(seg.blob));
              if (!streamState.playing) playSegment(0);
              else if (streamState.waiting) playSegment(streamState.index + 1);
            }
          : undefined,
      })
        .then(async (blob) => {
          if (controller.signal.aborted || stopRequestedRef.current) return;
          abortControllerRef.current = null;
          setSynthesisProgress(null);

          if (isPreview) {
            const url = URL.createObjectURL(blob);
            if (previewUrlRef.current && previewUrlRef.current !== activeUrlRef.current) {
              URL.revokeObjectURL(previewUrlRef.current);
            }
            previewUrlRef.current = url;
            playAudioUrl(url, false, bakedSpeed);
            return;
          }

          const url = cacheAudioBlob(cacheKey, blob);
          setLastAudioUrl(url);
          setModelReady(true);
          if (useStreaming) {
            streamState.fullUrl = url;
            streamState.complete = true;
          }

          void recordToHistory({
            opMode: form.opMode,
            datis: datisText,
            spoken: text,
            blob,
            isEdited: isSpokenEdited,
          });

          if (autoPlay) {
            if (useStreaming && streamState.playing) {
              // Segments are already speaking; finish when the last one ends.
              if (streamState.waiting && streamState.index >= streamState.urls.length - 1) {
                finishStream();
              }
            } else {
              playAudioUrl(url, true, bakedSpeed);
            }
          } else {
            setActiveAction(null);
            setSpeechStatus('IDLE');
            const dur = await measureWavDurationSec(blob);
            if (dur > 0) setAudioDuration(dur);
            pushToast('WAV audio generated and saved to history.', 'success');
          }
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || stopRequestedRef.current) return;
          if (useStreaming && streamRef.current === streamState) {
            streamState.urls.forEach((u) => URL.revokeObjectURL(u));
            streamRef.current = null;
          }
          abortControllerRef.current = null;
          setSynthesisProgress(null);
          setActiveAction(null);
          const msg =
            err instanceof Error
              ? err.message
              : 'Unable to synthesise Kokoro-82M audio right now.';
          setAudioError(msg);
          setSpeechStatus('IDLE');
          pushToast(msg, 'warning');
        });
    },
    [
      spokenText,
      datisText,
      studioVoice,
      form.opMode,
      isSpokenEdited,
      pushToast,
      playAudioUrl,
      cacheAudioBlob,
      recordToHistory,
      clearStreamPlayback,
    ]
  );

  const handleGenerateOnly = useCallback(() => {
    synthesizeAndPlay(undefined, false, false);
  }, [synthesizeAndPlay]);

  const handleBatchExport = useCallback(
    async (format: 'zip' | 'wav') => {
      if (loopTimerRef.current !== null) {
        window.clearTimeout(loopTimerRef.current);
        loopTimerRef.current = null;
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
      }
      stopRequestedRef.current = false;
      setAudioError(null);
      setActiveAction(format === 'zip' ? 'batch-zip' : 'batch-wav');
      setSpeechStatus('LOADING');
      setSynthesisProgress(null);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      const arrForm: AtisFormState = { ...form, opMode: 'ARR' };
      const depForm: AtisFormState = { ...form, opMode: 'DEP' };
      const arrDatis = formatDatisText(arrForm, activeAirport);
      const depDatis = formatDatisText(depForm, activeAirport);
      const arrSpoken = formatSpokenScript(arrForm, activeAirport);
      const depSpoken = formatSpokenScript(depForm, activeAirport);

      const getOrSynthesize = async (labelPrefix: 'ARR' | 'DEP', text: string): Promise<Blob> => {
        const bakedSpeed = Math.max(0.7, Math.min(1.4, rateRef.current));
        const key = `${text.trim()}|kokoro:${studioVoice}|s${bakedSpeed.toFixed(2)}`;
        const existing = blobCacheRef.current.get(key);
        if (existing) {
          setSynthesisLabel(`${labelPrefix} · USING CACHED AUDIO`);
          return existing;
        }
        setSynthesisLabel(`${labelPrefix} · SYNTHESISING RTF AUDIO...`);
        const blob = await synthesizeWithKokoro({
          text: text.trim(),
          voice: studioVoice,
          speed: bakedSpeed,
          signal: controller.signal,
          onProgress: (update) => {
            if (controller.signal.aborted || stopRequestedRef.current) return;
            setSynthesisLabel(`${labelPrefix} · ${update.message}`);
            const base = labelPrefix === 'ARR' ? 0 : 0.5;
            const scaled =
              typeof update.progress === 'number' ? base + update.progress * 0.5 : null;
            setSynthesisProgress(scaled);
          },
        });
        const cachedUrl = cacheAudioBlob(key, blob);
        if (labelPrefix === form.opMode && !isSpokenEdited) {
          lastBakedSpeedRef.current = bakedSpeed;
          setLastAudioUrl(cachedUrl);
        }
        return blob;
      };

      try {
        const arrWav = await getOrSynthesize('ARR', arrSpoken);
        if (controller.signal.aborted || stopRequestedRef.current) return;
        const depWav = await getOrSynthesize('DEP', depSpoken);
        if (controller.signal.aborted || stopRequestedRef.current) return;

        const icao = activeAirport?.icao ?? form.icao;
        const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);

        await recordToHistory({
          opMode: 'ARR',
          datis: arrDatis,
          spoken: arrSpoken,
          blob: arrWav,
          isEdited: false,
        });
        await recordToHistory({
          opMode: 'DEP',
          datis: depDatis,
          spoken: depSpoken,
          blob: depWav,
          isEdited: false,
        });

        if (format === 'zip') {
          setSynthesisLabel('PACKAGING ARR + DEP ZIP...');
          setSynthesisProgress(0.95);
          const zipBlob = await createAtisBatchZip({
            icao,
            infoLetter: form.infoLetter,
            obsTime,
            arrWav,
            depWav,
            arrDatis,
            depDatis,
            arrSpoken,
            depSpoken,
          });
          const filename = `${icao}_ARR_DEP_INFO_${form.infoLetter}_${obsTime}Z.zip`;
          triggerBlobDownload(zipBlob, filename);
          pushToast(`Batch exported ${filename}`, 'success');
        } else {
          setSynthesisLabel('COMBINING ARR + DEP WAV...');
          setSynthesisProgress(0.95);
          const { blob: combined } = await combineWavBlobs([arrWav, depWav], 2.0);
          const filename = `${icao}_ARR_DEP_INFO_${form.infoLetter}_${obsTime}Z_COMBINED.wav`;
          triggerBlobDownload(combined, filename);
          pushToast(`Combined WAV exported: ${filename}`, 'success');
        }

        abortControllerRef.current = null;
        setSynthesisProgress(null);
        setActiveAction(null);
        setSpeechStatus('IDLE');
      } catch (err: unknown) {
        if (controller.signal.aborted || stopRequestedRef.current) return;
        abortControllerRef.current = null;
        setSynthesisProgress(null);
        setActiveAction(null);
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to complete batch ARR/DEP export.';
        setAudioError(msg);
        setSpeechStatus('IDLE');
        pushToast(msg, 'warning');
      }
    },
    [activeAirport, form, isSpokenEdited, studioVoice, cacheAudioBlob, recordToHistory, pushToast]
  );

  const handlePreviewVoice = useCallback(() => {
    const apName = activeAirport?.spokenName ?? 'Hyderabad';
    const letterWord = NATO_PHONETIC[form.infoLetter] ?? 'Golf';
    const qnhSpoken = digitsToIcao((form.qnhHpa || '1012').padStart(4, '0'));
    const sample = `${apName} ${
      form.opMode === 'DEP' ? 'Departure' : 'Arrival'
    } Information ${letterWord}. QNH ${qnhSpoken}.`;
    synthesizeAndPlay(sample, true);
  }, [activeAirport?.spokenName, form.infoLetter, form.opMode, form.qnhHpa, synthesizeAndPlay]);

  const handlePauseResume = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused && !audio.ended) {
      audio.pause();
      setSpeechStatus('PAUSED');
    } else if (audio.paused && audio.src) {
      void audio.play();
      setSpeechStatus('SPEAKING');
    }
  }, []);

  const handleSeekAudio = useCallback((seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    const clamped = Math.max(0, Math.min(audio.duration, seconds));
    audio.currentTime = clamped;
    setAudioCurrentTime(clamped);
  }, []);

  const handleDownloadAudio = useCallback(() => {
    if (!lastAudioUrl) return;
    const suffix = isSpokenEdited ? '_EDITED' : '';
    const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
    const filename = `${activeAirport?.icao ?? form.icao}_${form.opMode}_INFO_${form.infoLetter}_${obsTime}Z${suffix}.wav`;
    const link = document.createElement('a');
    link.href = lastAudioUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    pushToast(`Downloaded ${filename}`, 'success');
  }, [lastAudioUrl, activeAirport?.icao, form.icao, form.opMode, form.infoLetter, form.obsTime, isSpokenEdited, pushToast]);

  const handleDownloadMp3 = useCallback(async () => {
    const blob = blobCacheRef.current.get(currentAudioCacheKey);
    if (!blob || mp3Busy) return;
    setMp3Busy(true);
    try {
      const mp3 = await wavBlobToMp3Blob(blob);
      const suffix = isSpokenEdited ? '_EDITED' : '';
      const obsTime = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
      const filename = `${activeAirport?.icao ?? form.icao}_${form.opMode}_INFO_${form.infoLetter}_${obsTime}Z${suffix}.mp3`;
      triggerBlobDownload(mp3, filename);
      pushToast(`Downloaded ${filename}`, 'success');
    } catch {
      pushToast('Unable to encode MP3.', 'warning');
    } finally {
      setMp3Busy(false);
    }
  }, [currentAudioCacheKey, mp3Busy, activeAirport?.icao, form.icao, form.opMode, form.infoLetter, form.obsTime, isSpokenEdited, pushToast]);

  return {
    studioVoice,
    setStudioVoice,
    studioLanguage,
    setStudioLanguage: handleChangeStudioLanguage,
    rate,
    setRate,
    loopEnabled,
    toggleLoop: () => setLoopEnabled((prev) => !prev),
    speechStatus,
    activeAction,
    synthesisLabel,
    synthesisProgress,
    audioError,
    hasGeneratedAudio: lastAudioUrl !== null,
    modelReady,
    ensureVoiceModel,
    audioDuration,
    audioCurrentTime,
    synthesizeAndPlay,
    handleGenerateOnly,
    handleBatchExport,
    handlePreviewVoice,
    handlePauseResume,
    handleSeekAudio,
    handleDownloadAudio,
    handleDownloadMp3,
    mp3Busy,
    stopSpeech,
  };
}
