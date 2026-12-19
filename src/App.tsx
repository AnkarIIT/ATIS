import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Clock } from 'lucide-react';
import {
  CONTAM_OPTIONS,
  COV_OPTIONS,
  DEFAULT_AIRPORTS,
  DEPTH_CONTAMINANTS,
  NATO_PHONETIC,
  PRESET_VOHS,
  RCR_CODES,
  RCR_SELECT_ORDER,
  STUDIO_VOICES,
  WX_QUICK_TOKENS,
} from './data/aviationData';
import type {
  Airport,
  AppView,
  AtisFormState,
  OpMode,
  RcrThird,
  SpeechStatus,
  StudioLanguage,
  StudioVoice,
  ToastItem,
} from './types/atis';
import {
  digitsToIcao,
  formatDatisText,
  formatSpokenScript,
  getCurrentUtcHHMM,
} from './utils/atisFormatter';
import {
  disposeKokoroWorker,
  synthesizeWithKokoro,
} from './utils/kokoroTts';
import { AddAirportModal } from './components/AddAirportModal';
import { AirportsView } from './components/AirportsView';
import { BroadcastConsole } from './components/BroadcastConsole';
import { FlightTakeoffLoader } from './components/FlightTakeoffLoader';
import { NoInternetPage } from './components/NoInternetPage';
import { PhoneticsView } from './components/PhoneticsView';
import { RunwayConditionStrip } from './components/RunwayConditionStrip';
import { ToastStack } from './components/ToastStack';
import { WindRunwayCompass } from './components/WindRunwayCompass';

const CUSTOM_AIRPORTS_KEY = 'atis_studio_custom_airports_v1';
const VOICE_PREFS_KEY = 'atis_studio_voice_prefs_v2';
const VALID_VOICE_SET = new Set<string>(STUDIO_VOICES.map((v) => v.value));

interface VoicePrefs {
  studioVoice: StudioVoice;
  studioLanguage: StudioLanguage;
  rate: number;
}

const RCR_CODE_MAP = new Map(RCR_CODES.map((c) => [c.val, c]));
const THIRD_LABELS: Array<{ title: string; role: string }> = [
  { title: '1st Third', role: 'TDZ' },
  { title: '2nd Third', role: 'MID' },
  { title: '3rd Third', role: 'STOP END' },
];

function loadCustomAirports(): Record<string, Airport> {
  try {
    const raw = window.localStorage.getItem(CUSTOM_AIRPORTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      const cleaned: Record<string, Airport> = {};
      Object.entries(parsed as Record<string, Airport>).forEach(([key, ap]) => {
        if (!ap || typeof ap !== 'object' || !Array.isArray(ap.runways)) return;
        const runways = Array.from(
          new Set(
            ap.runways
              .map((r) => String(r).trim().toUpperCase())
              .filter(Boolean)
          )
        );
        if (runways.length > 0) {
          cleaned[key] = { ...ap, runways, isCustom: true };
        }
      });
      return cleaned;
    }
  } catch {
    // Ignore storage read errors
  }
  return {};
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

function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  try {
    const temp = document.createElement('textarea');
    temp.value = text;
    temp.style.position = 'fixed';
    temp.style.opacity = '0';
    document.body.appendChild(temp);
    temp.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(temp);
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export default function App() {
  const [view, setView] = useState<AppView>('builder');
  const [customAirports, setCustomAirports] = useState<Record<string, Airport>>(() =>
    loadCustomAirports()
  );
  const [form, setForm] = useState<AtisFormState>(() => PRESET_VOHS);
  const [manualDatis, setManualDatis] = useState<string | null>(null);
  const [manualSpoken, setManualSpoken] = useState<string | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [checkingConnection, setCheckingConnection] = useState(false);
  const [stillOfflineHint, setStillOfflineHint] = useState(false);
  const [isBooting, setIsBooting] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setIsBooting(false);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, []);

  // Kokoro-82M Free Unlimited HD Voice state
  const [studioVoice, setStudioVoice] = useState<StudioVoice>(() => {
    const saved = loadVoicePrefs().studioVoice;
    return saved && VALID_VOICE_SET.has(saved) ? saved : 'am_michael';
  });
  const [studioLanguage, setStudioLanguage] = useState<StudioLanguage>(() => {
    const saved = loadVoicePrefs().studioLanguage;
    return saved === 'en-GB' || saved === 'en-US' ? saved : 'en-US';
  });
  const [synthesisLabel, setSynthesisLabel] = useState<string>(
    'SYNTHESISING RTF AUDIO...'
  );
  const [synthesisProgress, setSynthesisProgress] = useState<number | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [lastAudioUrl, setLastAudioUrl] = useState<string | null>(null);

  const [rate, setRate] = useState<number>(() => {
    const saved = loadVoicePrefs().rate;
    return typeof saved === 'number' && saved >= 0.7 && saved <= 1.4 ? saved : 1.0;
  });
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [speechStatus, setSpeechStatus] = useState<SpeechStatus>('IDLE');

  const toastSeq = useRef(0);
  const loopTimerRef = useRef<number | null>(null);
  const loopEnabledRef = useRef(loopEnabled);
  const stopRequestedRef = useRef(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const rateRef = useRef(rate);

  loopEnabledRef.current = loopEnabled;
  rateRef.current = rate;

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'default') => {
      toastSeq.current += 1;
      const id = toastSeq.current;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 2600);
    },
    []
  );

  // Merge built-in and custom airports
  const airportsMap = useMemo<Record<string, Airport>>(() => {
    return { ...DEFAULT_AIRPORTS, ...customAirports };
  }, [customAirports]);

  const airportList = useMemo(() => Object.values(airportsMap), [airportsMap]);
  const activeAirport = airportsMap[form.icao] ?? airportList[0];
  const activeAirportRunways = activeAirport?.runways ?? [];
  const activeRunway = activeAirportRunways.includes(form.runway)
    ? form.runway
    : activeAirportRunways[0] ?? '';

  const effectiveForm = useMemo<AtisFormState>(
    () => (form.runway === activeRunway ? form : { ...form, runway: activeRunway }),
    [form, activeRunway]
  );

  // Auto-generated outputs
  const autoDatisText = useMemo(
    () => formatDatisText(effectiveForm, activeAirport),
    [effectiveForm, activeAirport]
  );
  const autoSpokenText = useMemo(
    () => formatSpokenScript(effectiveForm, activeAirport),
    [effectiveForm, activeAirport]
  );

  const datisText = manualDatis ?? autoDatisText;
  const spokenText = manualSpoken ?? autoSpokenText;

  // Save custom airports to localStorage
  useEffect(() => {
    try {
      window.localStorage.setItem(
        CUSTOM_AIRPORTS_KEY,
        JSON.stringify(customAirports)
      );
    } catch {
      // Ignore storage write errors
    }
  }, [customAirports]);

  // Save voice preferences to localStorage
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

  // Keep studio audio playbackRate in sync live when user drags speed slider
  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = Math.max(0.7, Math.min(1.4, rate));
    }
  }, [rate]);

  // Cleanup audio playback, Kokoro worker, and cached blob URLs on unmount
  useEffect(() => {
    const cache = audioCacheRef.current;
    return () => {
      stopRequestedRef.current = true;
      if (loopTimerRef.current !== null) {
        window.clearTimeout(loopTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      disposeKokoroWorker();
      cache.forEach((url) => URL.revokeObjectURL(url));
      cache.clear();
    };
  }, []);

  // Keep track of whether the current script+voice tuple already has a cached WAV
  const currentAudioCacheKey = useMemo(
    () => `${spokenText.trim()}|${studioVoice}`,
    [spokenText, studioVoice]
  );

  useEffect(() => {
    const cached = audioCacheRef.current.get(currentAudioCacheKey) ?? null;
    setLastAudioUrl(cached);
  }, [currentAudioCacheKey]);

  // Natural Voice (HD) Audio controls
  const stopSpeech = useCallback(() => {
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
    setSpeechStatus('IDLE');
  }, []);

  // Track internet connectivity and show dedicated offline page when disconnected
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setStillOfflineHint(false);
      setCheckingConnection(false);
    };
    const handleOffline = () => {
      stopSpeech();
      setIsOnline(false);
      setStillOfflineHint(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [stopSpeech]);

  const handleRetryConnection = useCallback(async () => {
    setCheckingConnection(true);
    setStillOfflineHint(false);
    const minSpin = new Promise((resolve) => window.setTimeout(resolve, 700));
    try {
      const [res] = await Promise.all([
        fetch('/api/health', {
          method: 'GET',
          cache: 'no-store',
        }),
        minSpin,
      ]);
      if (res.ok && navigator.onLine) {
        setIsOnline(true);
        setAudioError(null);
      } else {
        setStillOfflineHint(true);
      }
    } catch {
      await minSpin;
      setStillOfflineHint(true);
    } finally {
      setCheckingConnection(false);
    }
  }, []);

  const playAudioUrl = useCallback((objectUrl: string, allowLoop = true) => {
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const audio = new Audio(objectUrl);
    audio.playbackRate = Math.max(0.7, Math.min(1.4, rateRef.current));
    audioRef.current = audio;

    audio.onplay = () => setSpeechStatus('SPEAKING');
    audio.onpause = () => {
      if (!audio.ended && !stopRequestedRef.current) {
        setSpeechStatus('PAUSED');
      }
    };
    audio.onended = () => {
      if (allowLoop && !stopRequestedRef.current && loopEnabledRef.current) {
        setSpeechStatus('IDLE');
        loopTimerRef.current = window.setTimeout(() => {
          if (!stopRequestedRef.current && loopEnabledRef.current && audioRef.current === audio) {
            audio.currentTime = 0;
            audio.playbackRate = Math.max(0.7, Math.min(1.4, rateRef.current));
            void audio.play().catch(() => {
              setSpeechStatus('IDLE');
              setAudioError('Audio playback was blocked by the browser. Click Play again.');
            });
          }
        }, 2000);
      } else {
        setSpeechStatus('IDLE');
      }
    };
    audio.onerror = () => {
      setSpeechStatus('IDLE');
      setAudioError('Unable to play generated audio in this browser.');
    };

    void audio.play().catch(() => {
      setSpeechStatus('IDLE');
      setAudioError('Audio playback was blocked by the browser. Click Play again.');
    });
  }, []);

  const synthesizeAndPlay = useCallback(
    (overrideText?: string, isPreview = false) => {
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
      setAudioError(null);

      const cacheKey = `${text}|${studioVoice}`;
      const cachedUrl = audioCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        if (!isPreview) setLastAudioUrl(cachedUrl);
        playAudioUrl(cachedUrl, !isPreview);
        return;
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;
      setSynthesisLabel('SYNTHESISING RTF AUDIO...');
      setSynthesisProgress(null);
      setSpeechStatus('LOADING');

      void synthesizeWithKokoro({
        text,
        voice: studioVoice,
        speed: 1.0, // live speed adjustment handled instantly via playbackRate
        signal: controller.signal,
        onProgress: (update) => {
          if (controller.signal.aborted || stopRequestedRef.current) return;
          setSynthesisLabel(update.message);
          setSynthesisProgress(update.progress);
        },
      })
        .then((blob) => {
          if (controller.signal.aborted || stopRequestedRef.current) return;
          abortControllerRef.current = null;
          setSynthesisProgress(null);
          const url = URL.createObjectURL(blob);
          const cache = audioCacheRef.current;
          if (cache.size >= 12) {
            const oldestKey = cache.keys().next().value;
            if (oldestKey) {
              const oldUrl = cache.get(oldestKey);
              if (oldUrl) URL.revokeObjectURL(oldUrl);
              cache.delete(oldestKey);
            }
          }
          cache.set(cacheKey, url);
          if (!isPreview) setLastAudioUrl(url);
          playAudioUrl(url, !isPreview);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || stopRequestedRef.current) return;
          abortControllerRef.current = null;
          setSynthesisProgress(null);
          if (typeof navigator !== 'undefined' && !navigator.onLine) {
            setIsOnline(false);
            setSpeechStatus('IDLE');
            return;
          }
          const msg =
            err instanceof Error
              ? err.message
              : 'Unable to synthesise Kokoro-82M voice right now.';
          setAudioError(msg);
          setSpeechStatus('IDLE');
          pushToast(msg, 'warning');
        });
    },
    [studioVoice, spokenText, pushToast, playAudioUrl]
  );

  const handlePreviewVoice = useCallback(() => {
    const apName = activeAirport?.spokenName ?? 'Hyderabad';
    const letterWord = NATO_PHONETIC[form.infoLetter] ?? 'Golf';
    const qnhSpoken = digitsToIcao(form.qnhHpa || '1012');
    const sample = `${apName} ${form.opMode === 'DEP' ? 'Departure' : 'Arrival'} Information ${letterWord}. QNH ${qnhSpoken}.`;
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

  const handleDownloadAudio = useCallback(() => {
    if (!lastAudioUrl) return;
    const filename = `${activeAirport?.icao ?? form.icao}_${form.opMode}_INFO_${form.infoLetter}.wav`;
    const link = document.createElement('a');
    link.href = lastAudioUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    pushToast(`Downloaded ${filename}`, 'success');
  }, [lastAudioUrl, activeAirport?.icao, form.icao, form.opMode, form.infoLetter, pushToast]);

  // Form update helpers
  const updateForm = useCallback((patch: Partial<AtisFormState>) => {
    setForm((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectAirport = useCallback(
    (icao: string) => {
      const target = airportsMap[icao];
      if (!target) return;
      const firstRunway = target.runways[0] ?? '';
      setForm((prev) => ({
        ...prev,
        icao,
        runway: firstRunway,
      }));
      pushToast(
        `${target.icao}: ${target.runways.length} ${
          target.runways.length === 1 ? 'runway' : 'runways'
        } loaded (${target.runways.join(', ')})`
      );
    },
    [airportsMap, pushToast]
  );

  const handleSetOpMode = useCallback((opMode: OpMode) => {
    setForm((prev) => ({ ...prev, opMode }));
  }, []);

  const handleUpdateThird = useCallback((index: 0 | 1 | 2, patch: Partial<RcrThird>) => {
    setForm((prev) => {
      const next: [RcrThird, RcrThird, RcrThird] = [
        { ...prev.thirds[0] },
        { ...prev.thirds[1] },
        { ...prev.thirds[2] },
      ];
      const merged = { ...next[index], ...patch };
      if (patch.contam && !DEPTH_CONTAMINANTS.has(patch.contam)) {
        merged.depth = '';
      }
      next[index] = merged;
      return { ...prev, thirds: next };
    });
  }, []);

  const handleApplyFirstThirdToAll = useCallback(() => {
    setForm((prev) => {
      const first = prev.thirds[0];
      return {
        ...prev,
        thirds: [{ ...first }, { ...first }, { ...first }],
      };
    });
    pushToast('Copied 1st third condition to all runway thirds.');
  }, [pushToast]);

  const handleAppendWxToken = useCallback((token: string) => {
    setForm((prev) => {
      const current = prev.wxClouds.trim();
      const tokens = current ? current.toUpperCase().split(/\s+/) : [];
      if (token === 'CAVOK') {
        return { ...prev, wxClouds: 'CAVOK' };
      }
      const filtered = tokens.filter((t) => t !== 'CAVOK');
      if (filtered.includes(token)) {
        return { ...prev, wxClouds: filtered.join(' ') };
      }
      return { ...prev, wxClouds: [...filtered, token].join(' ') };
    });
  }, []);

  const handleUseCurrentUtc = useCallback(() => {
    const utc = getCurrentUtcHHMM();
    updateForm({ obsTime: utc });
    pushToast(`Observation time set to ${utc}Z`);
  }, [updateForm, pushToast]);

  const handleSaveAirport = useCallback(
    (airport: Airport) => {
      setCustomAirports((prev) => ({
        ...prev,
        [airport.icao]: airport,
      }));
      setForm((prev) => ({
        ...prev,
        icao: airport.icao,
        runway: airport.runways[0] ?? prev.runway,
      }));
      pushToast(`Added ${airport.spokenName} (${airport.icao}).`, 'success');
    },
    [pushToast]
  );

  const handleDeleteCustomAirport = useCallback(
    (icao: string) => {
      setCustomAirports((prev) => {
        const next = { ...prev };
        delete next[icao];
        return next;
      });
      setForm((prev) => {
        if (prev.icao !== icao) return prev;
        return {
          ...prev,
          icao: 'VOHS',
          runway: DEFAULT_AIRPORTS.VOHS.runways[0],
        };
      });
      pushToast(`Removed ${icao} from custom airports.`);
    },
    [pushToast]
  );

  const handleCopy = useCallback(
    async (text: string, label: string) => {
      const ok = await copyToClipboard(text);
      if (ok) {
        pushToast(`${label} copied to clipboard.`, 'success');
      } else {
        pushToast('Unable to copy text.', 'warning');
      }
    },
    [pushToast]
  );

  const visMeters = Math.round(Math.max(0, Math.min(25, form.visKm)) * 1000);
  const autoHeader = `${activeAirport?.icao ?? form.icao} ${form.opMode} ATIS INFO ${form.infoLetter}`;

  if (!isOnline) {
    return (
      <NoInternetPage
        checking={checkingConnection}
        stillOfflineHint={stillOfflineHint}
        onRetry={handleRetryConnection}
      />
    );
  }

  if (isBooting) {
    return (
      <FlightTakeoffLoader
        variant="screen"
        label="INITIALISING ATIS TERMINAL..."
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#0b1117] text-slate-100">
      {/* Three-Zone Top Bar */}
      <header className="border-b border-[#1f2a37] bg-[#0b1117]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setView('builder')}
            className="text-base sm:text-lg font-semibold tracking-wider text-white font-mono whitespace-nowrap shrink-0 hover:text-sky-300 transition-colors"
          >
            ATS · ATIS / GRF
          </button>

          {/* Zone 2: Clean text navigation links */}
          <nav className="flex items-center gap-6 text-sm font-medium" aria-label="Primary">
            {(
              [
                { id: 'builder', label: 'Console' },
                { id: 'airports', label: 'Aerodromes' },
                { id: 'phonetics', label: 'RTF Ref' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  view === item.id
                    ? 'border-sky-400 text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        {view === 'airports' && (
          <AirportsView
            airports={airportList}
            activeIcao={form.icao}
            onSelectAirport={(icao) => {
              handleSelectAirport(icao);
              setView('builder');
              pushToast(`Station ${icao} active.`);
            }}
            onDeleteCustomAirport={handleDeleteCustomAirport}
            onOpenAddModal={() => setAddModalOpen(true)}
          />
        )}

        {view === 'phonetics' && <PhoneticsView />}

        {view === 'builder' && (
          <div className="space-y-5">
            {/* Active ATIS summary header */}
            <div className="pb-4 border-b border-[#1f2a37]">
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-white font-mono">
                  {autoHeader}
                </h1>
                <p className="text-xs sm:text-sm text-slate-400 mt-0.5 font-mono tabular-nums">
                  {activeAirport?.spokenName} · {activeAirport?.freq} · RWY {activeRunway} ·{' '}
                  {(form.obsTime || '0000').padStart(4, '0').slice(0, 4)}Z
                </p>
              </div>
            </div>

            {/* 2-Column Studio Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT COLUMN: Structured ATIS & GRF Parameters */}
              <section className="lg:col-span-7 space-y-5">
                {/* 1. Station, Mode, Letter, Time & Runway */}
                <div className="rounded-xl bg-[#111820] border border-[#1f2a37] p-4 sm:p-5 space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
                      01. Aerodrome &amp; RWY in use
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-amber-300">
                      {activeAirport?.freq}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label
                        htmlFor="airportSelect"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Aerodrome (ICAO)
                      </label>
                      <select
                        id="airportSelect"
                        value={form.icao}
                        onChange={(e) => handleSelectAirport(e.target.value)}
                        className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2.5 text-sm font-medium focus:border-sky-400"
                      >
                        {airportList.map((ap) => (
                          <option key={ap.icao} value={ap.icao}>
                            {ap.displayName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <span className="block text-xs font-medium text-slate-300 mb-1.5">
                        ATIS mode
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0b1117] border border-[#253242]">
                        {(['ARR', 'DEP'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => handleSetOpMode(mode)}
                            aria-pressed={form.opMode === mode}
                            className={`py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                              form.opMode === mode
                                ? 'bg-sky-500 text-slate-950'
                                : 'text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            {mode === 'ARR' ? 'Arrival (ARR)' : 'Departure (DEP)'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-[#1f2a37]">
                    <div>
                      <label
                        htmlFor="infoLetter"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Information designator
                      </label>
                      <select
                        id="infoLetter"
                        value={form.infoLetter}
                        onChange={(e) => updateForm({ infoLetter: e.target.value })}
                        className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2.5 text-sm font-mono focus:border-sky-400"
                      >
                        {Object.entries(NATO_PHONETIC).map(([letter, word]) => (
                          <option key={letter} value={letter}>
                            {letter} — {word}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5 gap-2">
                        <label
                          htmlFor="obsTime"
                          className="text-xs font-medium text-slate-300"
                        >
                          Obs time (UTC)
                        </label>
                        <button
                          type="button"
                          onClick={handleUseCurrentUtc}
                          className="text-[11px] font-medium text-sky-400 hover:text-sky-300 inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Clock className="w-3 h-3" />
                          Set UTC
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          id="obsTime"
                          type="text"
                          inputMode="numeric"
                          maxLength={4}
                          value={form.obsTime}
                          onChange={(e) =>
                            updateForm({
                              obsTime: e.target.value.replace(/[^0-9]/g, '').slice(0, 4),
                            })
                          }
                          placeholder="HHMM"
                          className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2.5 pr-8 text-sm font-mono tabular-nums focus:border-sky-400"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                          Z
                        </span>
                      </div>
                    </div>

                  </div>

                  {/* Single airport-specific active runway selector */}
                  <div className="space-y-2.5 pt-4 border-t border-[#1f2a37]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-300">
                        Runway in use
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-400 whitespace-nowrap">
                        {activeAirport?.icao} · {activeAirportRunways.length}{' '}
                        {activeAirportRunways.length === 1 ? 'runway' : 'runways'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeAirportRunways.map((rwy) => {
                        const isSelected = rwy === activeRunway;
                        return (
                          <button
                            key={rwy}
                            type="button"
                            onClick={() => updateForm({ runway: rwy })}
                            aria-pressed={isSelected}
                            className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold border transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-amber-500/15 border-amber-500/60 text-amber-300'
                                : 'bg-[#0b1117] border-[#253242] text-slate-300 hover:text-white hover:border-slate-500'
                            }`}
                          >
                            RWY {rwy}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* 2. Runway Condition Report (RCR / GRF) */}
                <div className="rounded-xl bg-[#111820] border border-[#1f2a37] p-4 sm:p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
                        02. Runway condition report (RCR / GRF)
                      </h2>
                      <p className="text-xs text-slate-400 mt-0.5">
                        RWYCC, coverage, and contaminant per runway third
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={handleApplyFirstThirdToAll}
                        className="text-xs font-medium text-sky-400 hover:text-sky-300 whitespace-nowrap"
                      >
                        Apply 1st third
                      </button>
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor="rcrTime"
                          className="text-xs text-slate-400 whitespace-nowrap"
                        >
                          RCR time
                        </label>
                        <div className="relative w-20">
                          <input
                            id="rcrTime"
                            type="text"
                            inputMode="numeric"
                            maxLength={4}
                            value={form.rcrTime}
                            onChange={(e) =>
                              updateForm({
                                rcrTime: e.target.value.replace(/[^0-9]/g, '').slice(0, 4),
                              })
                            }
                            placeholder="HHMM"
                            className="w-full rounded-md bg-[#0b1117] border border-[#253242] text-slate-100 px-2 py-1 pr-5 text-xs font-mono tabular-nums focus:border-amber-400"
                          />
                          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-500">
                            Z
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Visual 3-zone runway summary strip */}
                  <RunwayConditionStrip runway={activeRunway} thirds={form.thirds} />

                  {/* Per-third dropdown columns separated by hairlines (no nested bordered boxes) */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-0 md:divide-x divide-[#1f2a37] pt-4 border-t border-[#1f2a37]">
                    {form.thirds.map((third, i) => {
                      const idx = i as 0 | 1 | 2;
                      const depthAllowed = DEPTH_CONTAMINANTS.has(third.contam);
                      return (
                        <div
                          key={THIRD_LABELS[idx].title}
                          className={`space-y-3 ${
                            idx === 0
                              ? 'md:pr-4'
                              : idx === 1
                              ? 'md:px-4'
                              : 'md:pl-4'
                          }`}
                        >
                          <div className="flex items-baseline justify-between">
                            <span className="text-xs font-semibold text-amber-300">
                              {THIRD_LABELS[idx].title}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {THIRD_LABELS[idx].role}
                            </span>
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label
                                htmlFor={`t${idx + 1}Code`}
                                className="block text-[11px] text-slate-400"
                              >
                                RWYCC
                              </label>
                              <span
                                className="text-[10px] font-mono text-slate-500"
                                title="Press keys 0–6 when focused to select instantly"
                              >
                                0–6
                              </span>
                            </div>
                            <select
                              id={`t${idx + 1}Code`}
                              value={third.code}
                              onChange={(e) =>
                                handleUpdateThird(idx, { code: e.target.value })
                              }
                              onKeyDown={(e) => {
                                if (
                                  !e.ctrlKey &&
                                  !e.metaKey &&
                                  !e.altKey &&
                                  /^[0-6]$/.test(e.key)
                                ) {
                                  e.preventDefault();
                                  handleUpdateThird(idx, { code: e.key });
                                }
                              }}
                              className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-2.5 py-2 text-xs font-mono focus:border-sky-400"
                            >
                              {RCR_SELECT_ORDER.map((val) => {
                                const info = RCR_CODE_MAP.get(val);
                                return (
                                  <option key={val} value={val}>
                                    {info?.shortLabel ?? val}
                                  </option>
                                );
                              })}
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor={`t${idx + 1}Cov`}
                              className="block text-[11px] text-slate-400 mb-1"
                            >
                              Coverage
                            </label>
                            <select
                              id={`t${idx + 1}Cov`}
                              value={third.cov}
                              onChange={(e) =>
                                handleUpdateThird(idx, { cov: e.target.value })
                              }
                              className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-2.5 py-2 text-xs font-mono focus:border-sky-400"
                            >
                              {COV_OPTIONS.map((cov) => (
                                <option key={cov} value={cov}>
                                  {cov}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor={`t${idx + 1}Contam`}
                              className="block text-[11px] text-slate-400 mb-1"
                            >
                              Contaminant
                            </label>
                            <select
                              id={`t${idx + 1}Contam`}
                              value={third.contam}
                              onChange={(e) =>
                                handleUpdateThird(idx, { contam: e.target.value })
                              }
                              className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-2.5 py-2 text-xs focus:border-sky-400"
                            >
                              {CONTAM_OPTIONS.map((ct) => (
                                <option key={ct} value={ct}>
                                  {ct}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label
                              htmlFor={`t${idx + 1}Depth`}
                              className="block text-[11px] text-slate-400 mb-1"
                            >
                              Depth (mm{depthAllowed ? ', opt.' : ' — NR'})
                            </label>
                            <input
                              id={`t${idx + 1}Depth`}
                              type="number"
                              min={0}
                              max={99}
                              disabled={!depthAllowed}
                              value={third.depth}
                              onChange={(e) =>
                                handleUpdateThird(idx, { depth: e.target.value })
                              }
                              placeholder={depthAllowed ? '04' : '—'}
                              className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-2.5 py-2 text-xs font-mono tabular-nums focus:border-sky-400 disabled:opacity-40 disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Wind & Visibility */}
                <div className="rounded-xl bg-[#111820] border border-[#1f2a37] p-4 sm:p-5 space-y-5">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
                    03. Surface wind &amp; visibility
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    {/* Wind direction */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="windDirNum"
                          className="text-xs font-medium text-slate-300"
                        >
                          Wind direction (MAG)
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            id="windDirNum"
                            type="number"
                            min={0}
                            max={360}
                            step={10}
                            value={form.windDir}
                            onChange={(e) =>
                              updateForm({
                                windDir: Math.max(0, Math.min(360, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-16 rounded-md bg-[#0b1117] border border-[#253242] text-sky-300 text-center px-1.5 py-1 text-xs font-mono tabular-nums font-semibold"
                          />
                          <span className="text-xs font-mono text-slate-400">°</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={360}
                        step={10}
                        aria-label="Wind direction slider"
                        value={form.windDir}
                        onChange={(e) => updateForm({ windDir: Number(e.target.value) })}
                        className="w-full range-sky"
                      />
                      <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                        <span>000°</span>
                        <span>090°</span>
                        <span>180°</span>
                        <span>270°</span>
                        <span>360°</span>
                      </div>
                    </div>

                    {/* Wind speed */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="windSpdNum"
                          className="text-xs font-medium text-slate-300"
                        >
                          Wind speed (KT)
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            id="windSpdNum"
                            type="number"
                            min={0}
                            max={40}
                            step={1}
                            value={form.windSpeed}
                            onChange={(e) =>
                              updateForm({
                                windSpeed: Math.max(0, Math.min(40, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-16 rounded-md bg-[#0b1117] border border-[#253242] text-emerald-300 text-center px-1.5 py-1 text-xs font-mono tabular-nums font-semibold"
                          />
                          <span className="text-xs font-mono text-slate-400">KT</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={40}
                        step={1}
                        aria-label="Wind speed slider"
                        value={form.windSpeed}
                        onChange={(e) => updateForm({ windSpeed: Number(e.target.value) })}
                        className="w-full range-emerald"
                      />
                      <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                        <span>0 KT</span>
                        <span>10</span>
                        <span>20</span>
                        <span>30</span>
                        <span>40 KT</span>
                      </div>
                    </div>
                  </div>

                  {/* Live Wind vs Runway Compass */}
                  <WindRunwayCompass
                    runway={activeRunway}
                    windDir={form.windDir}
                    windSpeed={form.windSpeed}
                  />

                  {/* Visibility */}
                  <div className="space-y-2 pt-4 border-t border-[#1f2a37]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="visKmNum"
                        className="text-xs font-medium text-slate-300"
                      >
                        Prevailing visibility
                      </label>
                      <div className="flex items-center gap-2 font-mono tabular-nums text-xs">
                        <input
                          id="visKmNum"
                          type="number"
                          min={0}
                          max={25}
                          step={0.1}
                          value={form.visKm}
                          onChange={(e) =>
                            updateForm({
                              visKm: Math.max(0, Math.min(25, Number(e.target.value) || 0)),
                            })
                          }
                          className="w-16 rounded-md bg-[#0b1117] border border-[#253242] text-slate-100 text-center px-1.5 py-1 font-semibold"
                        />
                        <span className="text-slate-400">km =</span>
                        <span className="text-amber-300 font-semibold">{visMeters}M</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={25}
                      step={0.1}
                      aria-label="Visibility slider in kilometers"
                      value={form.visKm}
                      onChange={(e) => updateForm({ visKm: Number(e.target.value) })}
                      className="w-full range-amber"
                    />
                    <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
                      <span>0M</span>
                      <span>5000M</span>
                      <span>10000M</span>
                      <span>15000M</span>
                      <span>25000M</span>
                    </div>
                  </div>
                </div>

                {/* 4. Meteorological & Altimeter Parameters */}
                <div className="rounded-xl bg-[#111820] border border-[#1f2a37] p-4 sm:p-5 space-y-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
                    04. MET, cloud &amp; altimeter
                  </h2>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="transLevel"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Transition level (TRL)
                      </label>
                      <input
                        id="transLevel"
                        type="text"
                        value={form.transLevel}
                        onChange={(e) => updateForm({ transLevel: e.target.value })}
                        placeholder="FL80 or 70"
                        className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm font-mono uppercase focus:border-sky-400"
                      />
                    </div>

                    <div className="col-span-2">
                      <label
                        htmlFor="wxClouds"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Present WX / cloud
                      </label>
                      <input
                        id="wxClouds"
                        type="text"
                        value={form.wxClouds}
                        onChange={(e) => updateForm({ wxClouds: e.target.value })}
                        placeholder="e.g. FG VV002 or CAVOK"
                        className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm font-mono uppercase focus:border-sky-400"
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-3 flex flex-wrap items-center gap-1.5 -mt-1">
                      <span className="text-[11px] text-slate-500 mr-1">MET tokens:</span>
                      {WX_QUICK_TOKENS.map((tok) => (
                        <button
                          key={tok}
                          type="button"
                          onClick={() => handleAppendWxToken(tok)}
                          className="px-2 py-0.5 rounded bg-[#0b1117] hover:bg-slate-800 border border-[#253242] text-[11px] font-mono text-slate-300 hover:text-sky-300 transition-colors"
                        >
                          {tok}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label
                        htmlFor="tempC"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Temp (°C)
                      </label>
                      <input
                        id="tempC"
                        type="number"
                        min={-50}
                        max={60}
                        value={form.tempC}
                        onChange={(e) => updateForm({ tempC: e.target.value })}
                        className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm font-mono tabular-nums focus:border-sky-400"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="dewPt"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Dew pt (°C)
                      </label>
                      <input
                        id="dewPt"
                        type="number"
                        min={-50}
                        max={60}
                        value={form.dewPt}
                        onChange={(e) => updateForm({ dewPt: e.target.value })}
                        className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm font-mono tabular-nums focus:border-sky-400"
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <label
                        htmlFor="qnhHpa"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        QNH (hPa)
                      </label>
                      <input
                        id="qnhHpa"
                        type="number"
                        min={900}
                        max={1060}
                        value={form.qnhHpa}
                        onChange={(e) => updateForm({ qnhHpa: e.target.value })}
                        className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm font-mono tabular-nums focus:border-sky-400"
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* RIGHT COLUMN: Live Outputs & Broadcast Console */}
              <section className="lg:col-span-5">
                <BroadcastConsole
                  datisText={datisText}
                  spokenText={spokenText}
                  isDatisEdited={manualDatis !== null}
                  isSpokenEdited={manualSpoken !== null}
                  onChangeDatis={(val) => setManualDatis(val)}
                  onChangeSpoken={(val) => setManualSpoken(val)}
                  onResetDatis={() => setManualDatis(null)}
                  onResetSpoken={() => setManualSpoken(null)}
                  onCopy={handleCopy}
                  studioVoice={studioVoice}
                  onChangeStudioVoice={setStudioVoice}
                  studioLanguage={studioLanguage}
                  onChangeStudioLanguage={setStudioLanguage}
                  synthesisLabel={synthesisLabel}
                  synthesisProgress={synthesisProgress}
                  hasGeneratedAudio={lastAudioUrl !== null}
                  onDownloadAudio={handleDownloadAudio}
                  audioError={audioError}
                  onPreviewVoice={handlePreviewVoice}
                  rate={rate}
                  loopEnabled={loopEnabled}
                  onChangeRate={setRate}
                  onToggleLoop={() => setLoopEnabled((prev) => !prev)}
                  speechStatus={speechStatus}
                  onPlay={() => synthesizeAndPlay()}
                  onPauseResume={handlePauseResume}
                  onStop={stopSpeech}
                />
              </section>
            </div>
          </div>
        )}
      </main>

      <AddAirportModal
        open={addModalOpen}
        onClose={() => setAddModalOpen(false)}
        onSave={handleSaveAirport}
      />

      <ToastStack toasts={toasts} />
    </div>
  );
}
