import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  CloudDownload,
  Loader2,
  RefreshCw,
  SkipForward,
  WifiOff,
  X,
} from 'lucide-react';
import {
  APPROACH_OPTIONS,
  CONTAM_OPTIONS,
  COV_OPTIONS,
  DEFAULT_AIRPORTS,
  DEPTH_CONTAMINANTS,
  NATO_PHONETIC,
  PRESET_VOHS,
  RCR_CODES,
  RCR_SELECT_ORDER,
  SCENARIO_PRESETS,
  TREND_OPTIONS,
  WX_QUICK_TOKENS,
} from './data/aviationData';
import type {
  Airport,
  AppView,
  ApproachType,
  AtisFormState,
  AtisHistoryEntry,
  AtisTrend,
  OpMode,
  RcrThird,
  ToastItem,
} from './types/atis';
import {
  cycleNextLetter,
  formatDatisText,
  formatSpokenScript,
  getCurrentUtcHHMM,
  suggestRwycc,
  validateAtisForm,
} from './utils/atisFormatter';
import {
  formatObsAge,
  parseLiveMetar,
  parseRawMetarText,
  type LiveMetarApiResponse,
} from './utils/metarParser';
import {
  createHistoryBackupZip,
  parseHistoryBackupZip,
  triggerBlobDownload,
} from './utils/audioBatch';
import {
  HISTORY_MAX_ITEMS,
  clearHistoryBlobs,
  deleteHistoryEntryBlobs,
  getHistoryFileBlob,
  loadHistoryMetadata,
  putHistoryFileBlob,
  saveHistoryMetadata,
} from './utils/historyStore';
import { useBroadcastAudio } from './hooks/useBroadcastAudio';
import { AddAirportModal } from './components/AddAirportModal';
import { AirportsView } from './components/AirportsView';
import { BroadcastConsole } from './components/BroadcastConsole';
import { HistoryLogPanel } from './components/HistoryLogPanel';
import { PhoneticsView } from './components/PhoneticsView';
import { RunwayConditionStrip } from './components/RunwayConditionStrip';
import { ToastStack } from './components/ToastStack';
import { WindRunwayCompass } from './components/WindRunwayCompass';

const CUSTOM_AIRPORTS_KEY = 'atis_studio_custom_airports_v1';
const DRAFT_FORM_KEY = 'atis_studio_draft_form_v1';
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
          new Set(ap.runways.map((r) => String(r).trim().toUpperCase()).filter(Boolean))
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

function loadDraftForm(): AtisFormState {
  try {
    const raw = window.localStorage.getItem(DRAFT_FORM_KEY);
    if (!raw) return PRESET_VOHS;
    const parsed = JSON.parse(raw) as Partial<AtisFormState>;
    if (parsed && typeof parsed === 'object' && Array.isArray(parsed.thirds) && parsed.thirds.length === 3) {
      return {
        ...PRESET_VOHS,
        ...parsed,
        thirds: [
          { ...PRESET_VOHS.thirds[0], ...parsed.thirds[0] },
          { ...PRESET_VOHS.thirds[1], ...parsed.thirds[1] },
          { ...PRESET_VOHS.thirds[2], ...parsed.thirds[2] },
        ],
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return PRESET_VOHS;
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
  const [form, setForm] = useState<AtisFormState>(() => loadDraftForm());
  const [manualDatis, setManualDatis] = useState<string | null>(null);
  const [manualSpoken, setManualSpoken] = useState<string | null>(null);
  const [staleOverrideWarning, setStaleOverrideWarning] = useState(false);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [editingAirport, setEditingAirport] = useState<Airport | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [checkingConnection, setCheckingConnection] = useState(false);

  const [metarIcaoInput, setMetarIcaoInput] = useState<string>(() => loadDraftForm().icao);
  const [rawMetarPaste, setRawMetarPaste] = useState('');
  const [showRawPaste, setShowRawPaste] = useState(false);
  const [metarLoading, setMetarLoading] = useState(false);
  const [metarError, setMetarError] = useState<string | null>(null);
  const [vatsimLoading, setVatsimLoading] = useState(false);
  const [vatsimAtis, setVatsimAtis] = useState<{ callsign: string; lines: string[] } | null>(null);
  const [lastLiveMetar, setLastLiveMetar] = useState<{
    icao: string;
    rawOb: string;
    obsTimeHHMM: string | null;
    obsDate: Date | null;
    isVariableWind: boolean;
    gustKt: number | null;
    cached?: boolean;
  } | null>(null);
  const [nowTick, setNowTick] = useState<number>(() => Date.now());
  const lastLiveMetarRef = useRef(lastLiveMetar);
  lastLiveMetarRef.current = lastLiveMetar;
  const manualEditedRef = useRef(false);
  manualEditedRef.current = manualDatis !== null || manualSpoken !== null;
  const metarLoadingRef = useRef(false);
  metarLoadingRef.current = metarLoading;

  const [historyEntries, setHistoryEntries] = useState<AtisHistoryEntry[]>(() =>
    loadHistoryMetadata()
  );
  const [playingHistoryId, setPlayingHistoryId] = useState<string | null>(null);
  const historyAudioRef = useRef<HTMLAudioElement | null>(null);
  const historyObjectUrlRef = useRef<string | null>(null);

  const toastSeq = useRef(0);

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'default') => {
      toastSeq.current += 1;
      const id = toastSeq.current;
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== id));
      }, 2800);
    },
    []
  );

  // Merge built-in Indian airports + custom airports, strictly sorted A–Z by city/spoken name
  const airportsMap = useMemo<Record<string, Airport>>(() => {
    return { ...DEFAULT_AIRPORTS, ...customAirports };
  }, [customAirports]);

  const airportList = useMemo(
    () =>
      Object.values(airportsMap).sort((a, b) =>
        a.spokenName.localeCompare(b.spokenName, 'en', { sensitivity: 'base' })
      ),
    [airportsMap]
  );

  const activeAirport = airportsMap[form.icao] ?? airportList[0];
  const activeAirportRunways = activeAirport?.runways ?? [];
  const activeRunway = activeAirportRunways.includes(form.runway)
    ? form.runway
    : activeAirportRunways[0] ?? '';

  const effectiveForm = useMemo<AtisFormState>(
    () => (form.runway === activeRunway ? form : { ...form, runway: activeRunway }),
    [form, activeRunway]
  );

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

  const validationIssues = useMemo(() => validateAtisForm(effectiveForm), [effectiveForm]);

  const handleRecordHistory = useCallback(
    (entry: AtisHistoryEntry, blob: Blob, fileKind: 'wav' | 'pdf' = 'wav') => {
      setHistoryEntries((prev) => {
        const existingIdx = prev.findIndex(
          (item) =>
            item.icao === entry.icao &&
            item.opMode === entry.opMode &&
            item.infoLetter === entry.infoLetter &&
            item.datisText === entry.datisText &&
            item.spokenText === entry.spokenText &&
            (fileKind === 'pdf' || !item.hasAudio || item.voice === entry.voice)
        );
        let next: AtisHistoryEntry[];
        if (existingIdx !== -1) {
          const existing = prev[existingIdx];
          const merged: AtisHistoryEntry = {
            ...existing,
            createdAt: entry.createdAt,
            hasAudio: existing.hasAudio || entry.hasAudio,
            wavFilename: entry.hasAudio ? entry.wavFilename : existing.wavFilename,
            durationSec: entry.hasAudio ? entry.durationSec : existing.durationSec,
            voice: entry.hasAudio ? entry.voice : existing.voice,
            voiceLabel: entry.hasAudio ? entry.voiceLabel : existing.voiceLabel,
            hasPdf: existing.hasPdf || entry.hasPdf,
            pdfFilename: entry.hasPdf ? entry.pdfFilename : existing.pdfFilename,
          };
          void putHistoryFileBlob(existing.id, fileKind, blob);
          next = [merged, ...prev.filter((_, i) => i !== existingIdx)];
        } else {
          void putHistoryFileBlob(entry.id, fileKind, blob);
          const removed = prev.slice(HISTORY_MAX_ITEMS - 1);
          removed.forEach((r) => void deleteHistoryEntryBlobs(r.id));
          next = [entry, ...prev.slice(0, HISTORY_MAX_ITEMS - 1)];
        }
        saveHistoryMetadata(next);
        return next;
      });
    },
    []
  );

  const stopHistoryReplay = useCallback(() => {
    if (historyAudioRef.current) {
      historyAudioRef.current.pause();
      historyAudioRef.current = null;
    }
    if (historyObjectUrlRef.current) {
      URL.revokeObjectURL(historyObjectUrlRef.current);
      historyObjectUrlRef.current = null;
    }
    setPlayingHistoryId(null);
  }, []);

  const audio = useBroadcastAudio({
    datisText,
    spokenText,
    activeAirport,
    form: effectiveForm,
    isSpokenEdited: manualSpoken !== null,
    onRecordHistory: handleRecordHistory,
    pushToast,
  });

  const handleReplayHistory = useCallback(
    async (entry: AtisHistoryEntry) => {
      audio.stopSpeech();
      stopHistoryReplay();
      const blob = await getHistoryFileBlob(entry.id, 'wav');
      if (!blob) {
        pushToast('Audio recording is no longer cached for this entry.', 'warning');
        return;
      }
      const url = URL.createObjectURL(blob);
      historyObjectUrlRef.current = url;
      const el = new Audio(url);
      historyAudioRef.current = el;
      el.onplay = () => setPlayingHistoryId(entry.id);
      el.onended = () => stopHistoryReplay();
      el.onerror = () => {
        stopHistoryReplay();
        pushToast('Unable to replay saved audio recording.', 'warning');
      };
      void el.play().catch(() => {
        stopHistoryReplay();
        pushToast('Audio playback was blocked by the browser.', 'warning');
      });
    },
    [audio, stopHistoryReplay, pushToast]
  );

  const handleDownloadHistoryAudio = useCallback(
    async (entry: AtisHistoryEntry) => {
      const blob = await getHistoryFileBlob(entry.id, 'wav');
      if (!blob) {
        pushToast('Audio recording is no longer cached for this entry.', 'warning');
        return;
      }
      triggerBlobDownload(blob, entry.wavFilename);
      pushToast(`Downloaded ${entry.wavFilename}`, 'success');
    },
    [pushToast]
  );

  const handleDownloadHistoryPdf = useCallback(
    async (entry: AtisHistoryEntry) => {
      const blob = await getHistoryFileBlob(entry.id, 'pdf');
      if (!blob) {
        pushToast('PDF report is no longer cached for this entry.', 'warning');
        return;
      }
      const name = entry.pdfFilename ?? `${entry.icao}_${entry.opMode}_INFO_${entry.infoLetter}_${entry.obsTime}Z.pdf`;
      triggerBlobDownload(blob, name);
      pushToast(`Downloaded ${name}`, 'success');
    },
    [pushToast]
  );

  const handleLoadHistoryEntry = useCallback(
    (entry: AtisHistoryEntry) => {
      setManualDatis(entry.datisText);
      setManualSpoken(entry.spokenText);
      setStaleOverrideWarning(false);
      setView('output');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      pushToast(
        `Loaded ${entry.icao} ${entry.opMode} INFO ${entry.infoLetter} into Output.`,
        'success'
      );
    },
    [pushToast]
  );

  const handleDeleteHistoryEntry = useCallback(
    (id: string) => {
      if (playingHistoryId === id) {
        stopHistoryReplay();
      }
      void deleteHistoryEntryBlobs(id);
      setHistoryEntries((prev) => {
        const next = prev.filter((item) => item.id !== id);
        saveHistoryMetadata(next);
        return next;
      });
      pushToast('Removed entry from history log.');
    },
    [playingHistoryId, stopHistoryReplay, pushToast]
  );

  const handleClearHistory = useCallback(() => {
    stopHistoryReplay();
    void clearHistoryBlobs();
    setHistoryEntries([]);
    saveHistoryMetadata([]);
    pushToast('Cleared history log.');
  }, [stopHistoryReplay, pushToast]);

  const handleExportHistoryBackup = useCallback(async () => {
    if (historyEntries.length === 0) {
      pushToast('History is empty — nothing to back up.', 'warning');
      return;
    }
    try {
      const blob = await createHistoryBackupZip(historyEntries, (id, kind) =>
        getHistoryFileBlob(id, kind)
      );
      const stamp = new Date().toISOString().slice(0, 10);
      const filename = `atis_history_backup_${stamp}.zip`;
      triggerBlobDownload(blob, filename);
      pushToast(`Exported history backup ${filename} (${historyEntries.length} entries).`, 'success');
    } catch {
      pushToast('Unable to create history backup.', 'warning');
    }
  }, [historyEntries, pushToast]);

  const handleImportHistoryBackup = useCallback(
    async (file: File) => {
      let parsed: Awaited<ReturnType<typeof parseHistoryBackupZip>>;
      try {
        parsed = await parseHistoryBackupZip(file);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to read backup file.', 'warning');
        return;
      }
      if (parsed.entries.length === 0) {
        pushToast('No valid history entries found in that backup file.', 'warning');
        return;
      }
      const existingIds = new Set(historyEntries.map((e) => e.id));
      const fresh = parsed.entries.filter((e) => !existingIds.has(e.id));
      const merged = [...historyEntries, ...fresh]
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, HISTORY_MAX_ITEMS);
      const keptIds = new Set(merged.map((e) => e.id));
      // Persist blobs for imported entries that survived the cap, then drop
      // blobs of anything pushed out.
      for (const entry of fresh) {
        if (!keptIds.has(entry.id)) continue;
        const wav = parsed.files.get(`${entry.id}.wav`);
        if (wav) await putHistoryFileBlob(entry.id, 'wav', wav);
        const pdf = parsed.files.get(`${entry.id}.pdf`);
        if (pdf) await putHistoryFileBlob(entry.id, 'pdf', pdf);
      }
      for (const entry of [...historyEntries, ...fresh]) {
        if (!keptIds.has(entry.id)) void deleteHistoryEntryBlobs(entry.id);
      }
      setHistoryEntries(merged);
      saveHistoryMetadata(merged);
      const keptFresh = fresh.filter((e) => keptIds.has(e.id)).length;
      pushToast(
        keptFresh > 0
          ? `Imported ${keptFresh} history ${keptFresh === 1 ? 'entry' : 'entries'}.`
          : 'Backup contained only duplicates or entries beyond the 30-entry cap.',
        keptFresh > 0 ? 'success' : 'warning'
      );
    },
    [historyEntries, pushToast]
  );

  useEffect(() => {
    return () => {
      if (historyAudioRef.current) {
        historyAudioRef.current.pause();
        historyAudioRef.current = null;
      }
      if (historyObjectUrlRef.current) {
        URL.revokeObjectURL(historyObjectUrlRef.current);
        historyObjectUrlRef.current = null;
      }
    };
  }, []);

  // Persist custom airports and draft form
  useEffect(() => {
    try {
      window.localStorage.setItem(CUSTOM_AIRPORTS_KEY, JSON.stringify(customAirports));
    } catch {
      // Ignore storage write errors
    }
  }, [customAirports]);

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_FORM_KEY, JSON.stringify(form));
    } catch {
      // Ignore storage write errors
    }
  }, [form]);

  // Keep persisted form.runway strictly locked to the selected airport's runways
  useEffect(() => {
    if (activeAirportRunways.length > 0 && !activeAirportRunways.includes(form.runway)) {
      setForm((prev) => ({ ...prev, runway: activeAirportRunways[0] }));
    }
  }, [activeAirportRunways, form.runway]);

  // Non-blocking connectivity tracking (app stays fully usable offline)
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      setCheckingConnection(false);
    };
    const handleOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleRetryConnection = useCallback(async () => {
    setCheckingConnection(true);
    try {
      const res = await fetch('/api/health', { method: 'GET', cache: 'no-store' });
      if (res.ok && navigator.onLine) {
        setIsOnline(true);
        pushToast('Connection restored.', 'success');
      } else {
        pushToast('Still offline — local console features remain active.', 'warning');
      }
    } catch {
      pushToast('Still offline — local console features remain active.', 'warning');
    } finally {
      setCheckingConnection(false);
    }
  }, [pushToast]);

  // Mark manual overrides as potentially stale when key inputs change
  const markOverrideStaleIfEdited = useCallback(() => {
    if (manualDatis !== null || manualSpoken !== null) {
      setStaleOverrideWarning(true);
    }
  }, [manualDatis, manualSpoken]);

  const updateForm = useCallback(
    (patch: Partial<AtisFormState>) => {
      markOverrideStaleIfEdited();
      setForm((prev) => ({ ...prev, ...patch }));
    },
    [markOverrideStaleIfEdited]
  );

  const handleSelectAirport = useCallback(
    (icao: string) => {
      const target = airportsMap[icao];
      if (!target) return;
      const firstRunway = target.runways[0] ?? '';
      markOverrideStaleIfEdited();
      setForm((prev) => ({
        ...prev,
        icao,
        runway: firstRunway,
      }));
      setMetarIcaoInput(icao);
      setMetarError(null);
      pushToast(
        `${target.icao}: ${target.runways.length} ${
          target.runways.length === 1 ? 'runway' : 'runways'
        } loaded (${target.runways.join(', ')})`
      );
    },
    [airportsMap, markOverrideStaleIfEdited, pushToast]
  );

  const handleLoadPreset = useCallback(
    (preset: AtisFormState, label: string) => {
      setForm({
        ...preset,
        thirds: [
          { ...preset.thirds[0] },
          { ...preset.thirds[1] },
          { ...preset.thirds[2] },
        ],
      });
      setMetarIcaoInput(preset.icao);
      setManualDatis(null);
      setManualSpoken(null);
      setStaleOverrideWarning(false);
      setMetarError(null);
      pushToast(`Loaded scenario preset: ${label}`, 'success');
    },
    [pushToast]
  );

  const handleSetOpMode = useCallback(
    (opMode: OpMode) => {
      markOverrideStaleIfEdited();
      setForm((prev) => ({ ...prev, opMode }));
    },
    [markOverrideStaleIfEdited]
  );

  const handleUpdateThird = useCallback(
    (index: 0 | 1 | 2, patch: Partial<RcrThird>) => {
      markOverrideStaleIfEdited();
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
        if (patch.contam === 'DRY' && !patch.cov) {
          merged.cov = 'NR';
        }
        // Auto-suggest RWYCC when contaminant (or its depth) changes; an
        // explicit code in the same patch still wins (user override).
        if ((patch.contam || patch.depth !== undefined) && patch.code === undefined) {
          merged.code = suggestRwycc(merged.contam, merged.depth);
        }
        next[index] = merged;
        return { ...prev, thirds: next };
      });
    },
    [markOverrideStaleIfEdited]
  );

  const handleApplyFirstThirdToAll = useCallback(() => {
    markOverrideStaleIfEdited();
    setForm((prev) => {
      const first = prev.thirds[0];
      return {
        ...prev,
        thirds: [{ ...first }, { ...first }, { ...first }],
      };
    });
    pushToast('Copied 1st third condition to all runway thirds.');
  }, [markOverrideStaleIfEdited, pushToast]);

  const handleAppendWxToken = useCallback(
    (token: string) => {
      markOverrideStaleIfEdited();
      setForm((prev) => {
        const current = prev.wxClouds.trim();
        const tokens = current ? current.toUpperCase().split(/\s+/) : [];
        if (token === 'CAVOK') {
          return { ...prev, wxClouds: 'CAVOK', visKm: Math.max(prev.visKm, 10) };
        }
        const filtered = tokens.filter((t) => t !== 'CAVOK');
        if (filtered.includes(token)) {
          return { ...prev, wxClouds: filtered.filter((t) => t !== token).join(' ') };
        }
        return { ...prev, wxClouds: [...filtered, token].join(' ') };
      });
    },
    [markOverrideStaleIfEdited]
  );

  const handleUseCurrentUtc = useCallback(() => {
    const utc = getCurrentUtcHHMM();
    updateForm({ obsTime: utc });
    pushToast(`Observation time set to ${utc}Z`);
  }, [updateForm, pushToast]);

  const handleCycleInfoLetter = useCallback(() => {
    const nextLetter = cycleNextLetter(form.infoLetter);
    const utc = getCurrentUtcHHMM();
    updateForm({ infoLetter: nextLetter, obsTime: utc });
    pushToast(`Advanced to INFO ${nextLetter} (${NATO_PHONETIC[nextLetter]}) · ${utc}Z`, 'success');
  }, [form.infoLetter, updateForm, pushToast]);

  const handleSaveAirport = useCallback(
    (airport: Airport, originalIcao?: string) => {
      setCustomAirports((prev) => {
        const next = { ...prev };
        if (originalIcao && originalIcao !== airport.icao) {
          delete next[originalIcao];
        }
        next[airport.icao] = airport;
        return next;
      });
      setForm((prev) => ({
        ...prev,
        icao: airport.icao,
        runway: airport.runways.includes(prev.runway)
          ? prev.runway
          : airport.runways[0] ?? prev.runway,
      }));
      setMetarIcaoInput(airport.icao);
      setMetarError(null);
      setEditingAirport(null);
      pushToast(
        `${originalIcao ? 'Updated' : 'Added'} ${airport.spokenName} (${airport.icao}).`,
        'success'
      );
    },
    [pushToast]
  );

  const handleImportCustomAirports = useCallback(
    (imported: Airport[]) => {
      setCustomAirports((prev) => {
        const next = { ...prev };
        imported.forEach((ap) => {
          next[ap.icao] = { ...ap, isCustom: true };
        });
        return next;
      });
      pushToast(`Imported ${imported.length} local station(s).`, 'success');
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
        const fallback = airportList.find((a) => a.icao !== icao) ?? DEFAULT_AIRPORTS.VIDP;
        setMetarIcaoInput(fallback.icao);
        return {
          ...prev,
          icao: fallback.icao,
          runway: fallback.runways[0],
        };
      });
      pushToast(`Removed ${icao} from local stations.`);
    },
    [airportList, pushToast]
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

  const applyParsedMetar = useCallback(
    (parsed: NonNullable<ReturnType<typeof parseRawMetarText>>, cached = false) => {
      const hadManualOverrides = manualDatis !== null || manualSpoken !== null;
      setForm((prev) => ({
        ...prev,
        ...parsed.patch,
      }));
      if (hadManualOverrides) {
        setManualDatis(null);
        setManualSpoken(null);
      }
      setStaleOverrideWarning(false);
      setLastLiveMetar({
        icao: parsed.icao,
        rawOb: parsed.rawOb,
        obsTimeHHMM: parsed.obsTimeHHMM,
        obsDate: parsed.obsDate,
        isVariableWind: parsed.isVariableWind,
        gustKt: parsed.gustKt,
        cached,
      });
      const details = parsed.summaryFields.length
        ? parsed.summaryFields.join(', ')
        : 'fields';
      pushToast(
        `METAR ${parsed.icao} applied (${details})${
          hadManualOverrides ? ' · outputs synced' : ''
        }`,
        'success'
      );
    },
    [manualDatis, manualSpoken, pushToast]
  );

  // Keep the METAR age badge ticking, and silently poll for a newer report
  // every 5 min. Auto-apply is skipped while the user has manual text edits.
  useEffect(() => {
    const tick = window.setInterval(() => setNowTick(Date.now()), 60000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    const interval = window.setInterval(() => {
      void (async () => {
        const last = lastLiveMetarRef.current;
        if (!last || metarLoadingRef.current || document.hidden || !navigator.onLine) return;
        try {
          const res = await fetch(`/api/metar?icao=${encodeURIComponent(last.icao)}`, {
            method: 'GET',
            cache: 'no-store',
          });
          const data = (await res.json().catch(() => null)) as
            | (LiveMetarApiResponse & { error?: string })
            | null;
          if (!res.ok || !data || typeof data.rawOb !== 'string') return;
          const parsed = parseLiveMetar(data);
          const prevObs = lastLiveMetarRef.current;
          if (!prevObs) return;
          const isNewer =
            parsed.obsDate !== null &&
            (prevObs.obsDate === null || parsed.obsDate.getTime() > prevObs.obsDate.getTime());
          if (!isNewer) return;
          if (manualEditedRef.current) {
            pushToast(`New METAR available for ${parsed.icao} — tap Fetch METAR to update.`, 'warning');
          } else {
            applyParsedMetar(parsed, Boolean(data.cached));
          }
        } catch {
          // Silent: auto-refresh must never surface errors.
        }
      })();
    }, 5 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [applyParsedMetar, pushToast]);

  const handleImportVatsimAtis = useCallback(async () => {
    const cleanIcao = metarIcaoInput.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{3}$/.test(cleanIcao)) {
      setMetarError('Enter a valid 4-character ICAO code first (e.g. LEIB, VIDP).');
      return;
    }
    setVatsimLoading(true);
    setMetarError(null);
    try {
      const res = await fetch(`/api/vatsim-atis?icao=${encodeURIComponent(cleanIcao)}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as {
        callsign?: string;
        atisCode?: string | null;
        text?: string[];
        error?: string;
      } | null;
      if (!res.ok || !data || !Array.isArray(data.text) || data.text.length === 0) {
        const msg = data?.error || `No VATSIM ATIS found for ${cleanIcao}.`;
        setMetarError(msg);
        pushToast(msg, 'warning');
        return;
      }
      const lines = data.text;
      const joined = lines.join(' ').replace(/\s+/g, ' ').trim();
      setManualDatis(joined);
      setManualSpoken(joined);
      setStaleOverrideWarning(false);
      setVatsimAtis({ callsign: data.callsign ?? `${cleanIcao}_ATIS`, lines });
      const letter =
        typeof data.atisCode === 'string' && /^[A-Z]$/.test(data.atisCode) ? data.atisCode : null;
      const obsMatch = joined.match(/\b(\d{4})Z\b/);
      setForm((prev) => ({
        ...prev,
        ...(letter ? { infoLetter: letter } : {}),
        ...(obsMatch ? { obsTime: obsMatch[1] } : {}),
      }));
      pushToast(`Imported VATSIM ATIS ${data.callsign ?? cleanIcao} into Output. Edit text there if needed.`, 'success');
    } catch {
      setMetarError('Network error while reaching the VATSIM ATIS service.');
    } finally {
      setVatsimLoading(false);
    }
  }, [metarIcaoInput, pushToast]);

  const handleFetchSimWeather = useCallback(async () => {
    const cleanIcao = metarIcaoInput.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{3}$/.test(cleanIcao)) {
      setMetarError('Enter a valid 4-character ICAO code first.');
      return;
    }
    setMetarError(null);
    try {
      const res = await fetch(`/api/sim/weather?icao=${encodeURIComponent(cleanIcao)}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const data = (await res.json().catch(() => null)) as { rawOb?: string; error?: string } | null;
      if (!res.ok || !data || typeof data.rawOb !== 'string') {
        const msg =
          data?.error ||
          `No simulator weather received for ${cleanIcao}. Start the sim bridge sender first.`;
        setMetarError(msg);
        pushToast(msg, 'warning');
        return;
      }
      const parsed = parseRawMetarText(data.rawOb, cleanIcao);
      if (!parsed) {
        setMetarError('Simulator weather payload could not be parsed.');
        return;
      }
      applyParsedMetar(parsed, false);
    } catch {
      setMetarError('Network error while reading simulator weather.');
    }
  }, [metarIcaoInput, applyParsedMetar, pushToast]);

  const handleFetchMetar = useCallback(async () => {
    const cleanIcao = metarIcaoInput.trim().toUpperCase();
    if (!/^[A-Z][A-Z0-9]{3}$/.test(cleanIcao)) {
      setMetarError('Enter a valid 4-character ICAO code (e.g. VOHS, VIDP, VABB).');
      return;
    }

    setMetarLoading(true);
    setMetarError(null);
    try {
      const response = await fetch(`/api/metar?icao=${encodeURIComponent(cleanIcao)}`, {
        method: 'GET',
        cache: 'no-store',
      });
      const data = (await response.json().catch(() => null)) as
        | (LiveMetarApiResponse & { error?: string })
        | null;

      if (!response.ok || !data || typeof data.rawOb !== 'string') {
        const msg = data?.error || `Could not fetch live METAR for ${cleanIcao}.`;
        setMetarError(msg);
        pushToast(msg, 'warning');
        return;
      }

      const parsed = parseLiveMetar(data);
      applyParsedMetar(parsed, Boolean(data.cached));
    } catch {
      const msg = 'Network error while reaching the live METAR service.';
      setMetarError(msg);
      pushToast(msg, 'warning');
    } finally {
      setMetarLoading(false);
    }
  }, [metarIcaoInput, applyParsedMetar, pushToast]);

  const handleParseRawMetar = useCallback(() => {
    const parsed = parseRawMetarText(rawMetarPaste, activeAirport?.icao ?? form.icao);
    if (!parsed) {
      setMetarError('Paste a valid METAR/SPECI line (e.g. VIDP 0340Z 27007KT 0800 FG VV002 10/09 Q1017).');
      return;
    }
    setMetarError(null);
    applyParsedMetar(parsed, false);
    setRawMetarPaste('');
    setShowRawPaste(false);
  }, [rawMetarPaste, activeAirport?.icao, form.icao, applyParsedMetar]);

  const handleExportPdf = useCallback(async () => {
    try {
      // Lazy: keeps jsPDF (~350KB) out of the initial bundle / mobile first load.
      const { exportAtisSummaryPdf } = await import('./utils/pdfExport');
      const { filename, blob } = exportAtisSummaryPdf({
        form: effectiveForm,
        airport: activeAirport,
        activeRunway,
        datisText,
        spokenText,
        isDatisEdited: manualDatis !== null,
        isSpokenEdited: manualSpoken !== null,
        rate: audio.rate,
        liveMetarRaw: lastLiveMetar?.rawOb ?? null,
        liveMetarIcao: lastLiveMetar?.icao ?? null,
      });
      const icao = activeAirport?.icao ?? effectiveForm.icao;
      const obsTime = (effectiveForm.obsTime || '0000').padStart(4, '0').slice(0, 4);
      handleRecordHistory(
        {
          id: `pdf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          createdAt: Date.now(),
          icao,
          airportName: activeAirport?.spokenName ?? icao,
          opMode: effectiveForm.opMode,
          infoLetter: effectiveForm.infoLetter,
          obsTime,
          runway: activeRunway,
          datisText,
          spokenText,
          voice: audio.studioVoice,
          voiceLabel: '',
          durationSec: 0,
          hasAudio: false,
          wavFilename: '',
          hasPdf: true,
          pdfFilename: filename,
          isEdited: manualDatis !== null || manualSpoken !== null,
        },
        blob,
        'pdf'
      );
      pushToast(`Exported ${filename} · saved to History`, 'success');
    } catch {
      pushToast('Unable to generate PDF summary.', 'warning');
    }
  }, [
    effectiveForm,
    activeAirport,
    activeRunway,
    datisText,
    spokenText,
    manualDatis,
    manualSpoken,
    audio.rate,
    audio.studioVoice,
    lastLiveMetar,
    handleRecordHistory,
    pushToast,
  ]);

  // Keyboard shortcuts (ignored while typing in form fields):
  // Space = play/pause (output), M = fetch METAR (builder), G = generate WAV (output)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === ' ') {
        if (view !== 'output') return;
        e.preventDefault();
        if (audio.speechStatus === 'SPEAKING' || audio.speechStatus === 'PAUSED') {
          audio.handlePauseResume();
        } else {
          audio.synthesizeAndPlay();
        }
      } else if (e.key === 'm' || e.key === 'M') {
        if (view === 'builder') void handleFetchMetar();
      } else if (e.key === 'g' || e.key === 'G') {
        if (view === 'output') audio.handleGenerateOnly();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, audio, handleFetchMetar]);

  const handleResetAllOverrides = useCallback(() => {
    setManualDatis(null);
    setManualSpoken(null);
    setStaleOverrideWarning(false);
    pushToast('Outputs re-synced to live parameters.', 'success');
  }, [pushToast]);

  const activeWxTokens = useMemo(
    () =>
      new Set(
        form.wxClouds
          .trim()
          .toUpperCase()
          .split(/\s+/)
          .filter(Boolean)
      ),
    [form.wxClouds]
  );

  const visMeters = Math.round(Math.max(0, Math.min(25, form.visKm)) * 1000);
  const autoHeader = `${activeAirport?.icao ?? form.icao} ${form.opMode} ATIS INFO ${form.infoLetter}`;
  const obsTimePadded = (form.obsTime || '0000').padStart(4, '0').slice(0, 4);
  const metaSummary = `${activeAirport?.spokenName ?? ''} · ${activeAirport?.freq ?? ''} · RWY ${activeRunway} · ${obsTimePadded}Z`;
  const pdfFilename = `${activeAirport?.icao ?? form.icao}_${form.opMode}_INFO_${form.infoLetter}_${obsTimePadded}Z.pdf`;
  const wavFilename = `${activeAirport?.icao ?? form.icao}_${form.opMode}_INFO_${form.infoLetter}_${obsTimePadded}Z${manualSpoken !== null ? '_EDITED' : ''}.wav`;
  const batchBaseName = `${activeAirport?.icao ?? form.icao}_ARR_DEP_INFO_${form.infoLetter}_${obsTimePadded}Z`;

  const goToOutput = useCallback(() => {
    setView('output');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const goToBuilder = useCallback(() => {
    setView('builder');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  return (
    <div className="min-h-dvh bg-slate-50 text-slate-900 flex flex-col">
      {/* Non-blocking offline notice bar */}
      {!isOnline && (
        <div
          className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 sm:px-6 lg:px-8 py-2 text-xs"
          role="status"
          aria-live="polite"
        >
          <div className="w-full max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              Offline mode — D-ATIS builder, PDF export, Aerodromes &amp; cached audio remain active. Live METAR and uncached TTS require internet.
            </span>
            <button
              type="button"
              onClick={() => void handleRetryConnection()}
              disabled={checkingConnection}
              className="inline-flex items-center gap-1.5 font-semibold text-amber-900 hover:text-amber-950 underline whitespace-nowrap"
            >
              {checkingConnection ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <RefreshCw className="w-3 h-3" />
              )}
              Retry
            </button>
          </div>
        </div>
      )}

      {/* Responsive Header with FSTC Simulators Logo */}
      <header className="border-b border-slate-200 bg-white">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 min-h-14 sm:h-16 py-2 sm:py-0 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 sm:gap-8">
          <button
            type="button"
            onClick={() => setView('builder')}
            aria-label="FSTC Simulators — Home"
            className="flex items-center shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-600"
          >
            <span className="h-9 sm:h-11 w-[104px] sm:w-[128px] flex items-center justify-center overflow-hidden shrink-0">
              <img
                src="/assets/aistudio/FSTC_5d797f62.jpg"
                alt="FSTC Simulators"
                className="h-[84px] sm:h-[104px] w-auto max-w-none object-contain mix-blend-multiply select-none"
              />
            </span>
          </button>

          <nav
            className="flex items-center gap-3.5 sm:gap-6 text-xs sm:text-sm font-medium overflow-x-auto no-scrollbar w-full order-3 sm:order-none sm:w-auto justify-between sm:justify-start"
            aria-label="Primary"
          >
            {(
              [
                { id: 'builder', label: 'Console' },
                { id: 'output', label: 'Output' },
                { id: 'history', label: 'History', count: historyEntries.length },
                { id: 'airports', label: 'Aerodromes', count: airportList.length },
                { id: 'phonetics', label: 'RTF Ref' },
              ] as Array<{ id: AppView; label: string; count?: number }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  view === item.id
                    ? 'border-red-600 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="hidden sm:inline ml-1 text-slate-400 tabular-nums font-normal">
                    ({item.count})
                  </span>
                )}
              </button>
            ))}
          </nav>
        </div>
      </header>

      {/* Main Content */}
      <main className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 py-5 sm:py-6 flex-1">
        {view === 'airports' && (
          <AirportsView
            airports={airportList}
            activeIcao={form.icao}
            onSelectAirport={(icao) => {
              handleSelectAirport(icao);
              setView('builder');
              pushToast(`Station ${icao} active.`);
            }}
            onEditCustomAirport={(ap) => {
              setEditingAirport(ap);
              setAddModalOpen(true);
            }}
            onDeleteCustomAirport={handleDeleteCustomAirport}
            onOpenAddModal={() => {
              setEditingAirport(null);
              setAddModalOpen(true);
            }}
            onImportCustomAirports={handleImportCustomAirports}
          />
        )}

        {view === 'phonetics' && <PhoneticsView />}

        {view === 'history' && (
          <HistoryLogPanel
            entries={historyEntries}
            currentDatis={datisText}
            currentSpoken={spokenText}
            playingHistoryId={playingHistoryId}
            onReplayEntry={(entry) => void handleReplayHistory(entry)}
            onStopReplay={stopHistoryReplay}
            onDownloadEntryAudio={(entry) => void handleDownloadHistoryAudio(entry)}
            onDownloadEntryPdf={(entry) => void handleDownloadHistoryPdf(entry)}
            onLoadEntry={handleLoadHistoryEntry}
            onDeleteEntry={handleDeleteHistoryEntry}
            onClearAll={handleClearHistory}
            onExportBackup={() => void handleExportHistoryBackup()}
            onImportBackup={(file) => void handleImportHistoryBackup(file)}
            onGoToOutput={goToOutput}
          />
        )}

        {view === 'output' && (
          <BroadcastConsole
            headerLabel={autoHeader}
            metaSummary={metaSummary}
            pdfFilename={pdfFilename}
            wavFilename={wavFilename}
            batchBaseName={batchBaseName}
            validationIssues={validationIssues}
            onBackToEdit={goToBuilder}
            datisText={datisText}
            spokenText={spokenText}
            isDatisEdited={manualDatis !== null}
            isSpokenEdited={manualSpoken !== null}
            staleOverrideWarning={staleOverrideWarning}
            onChangeDatis={(val) => setManualDatis(val)}
            onChangeSpoken={(val) => setManualSpoken(val)}
            onResetDatis={() => {
              setManualDatis(null);
              if (manualSpoken === null) setStaleOverrideWarning(false);
            }}
            onResetSpoken={() => {
              setManualSpoken(null);
              if (manualDatis === null) setStaleOverrideWarning(false);
            }}
            onResetAllOverrides={handleResetAllOverrides}
            onCopy={handleCopy}
            studioVoice={audio.studioVoice}
            onChangeStudioVoice={audio.setStudioVoice}
            studioLanguage={audio.studioLanguage}
            onChangeStudioLanguage={audio.setStudioLanguage}
            synthesisLabel={audio.synthesisLabel}
            synthesisProgress={audio.synthesisProgress}
            hasGeneratedAudio={audio.hasGeneratedAudio}
            audioDuration={audio.audioDuration}
            audioCurrentTime={audio.audioCurrentTime}
            activeAction={audio.activeAction}
            onSeekAudio={audio.handleSeekAudio}
            onGenerateAudio={audio.handleGenerateOnly}
            onBatchExport={(fmt) => void audio.handleBatchExport(fmt)}
            onDownloadAudio={audio.handleDownloadAudio}
            onDownloadMp3={() => void audio.handleDownloadMp3()}
            mp3Busy={audio.mp3Busy}
            onExportPdf={handleExportPdf}
            audioError={audio.audioError}
            onPreviewVoice={audio.handlePreviewVoice}
            rate={audio.rate}
            loopEnabled={audio.loopEnabled}
            onChangeRate={audio.setRate}
            onToggleLoop={audio.toggleLoop}
            speechStatus={audio.speechStatus}
            modelReady={audio.modelReady}
            onEnsureVoiceModel={() => void audio.ensureVoiceModel()}
            onPlay={() => audio.synthesizeAndPlay()}
            onPauseResume={audio.handlePauseResume}
            onStop={audio.stopSpeech}
          />
        )}

        {view === 'builder' && (
          <div className="space-y-5 pb-20">
            {/* Active ATIS summary header */}
            <div className="pb-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 font-mono">
                  {autoHeader}
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5 font-mono tabular-nums">
                  {metaSummary}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {SCENARIO_PRESETS.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => handleLoadPreset(sc.preset, sc.label)}
                    className="px-2.5 py-1.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-[11px] font-mono text-slate-700 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Live GRF & MET validation alerts */}
            {validationIssues.length > 0 && (
              <div
                className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-1.5"
                role="alert"
              >
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-800 font-mono uppercase">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  {validationIssues.length}{' '}
                  {validationIssues.length === 1 ? 'advisory' : 'advisories'} detected
                </div>
                <ul className="space-y-0.5 text-xs text-amber-900 list-disc list-inside">
                  {validationIssues.map((issue) => (
                    <li key={issue.id}>{issue.message}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Full-Width 2-Column Builder Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* LEFT COLUMN: Station & Runway Condition */}
              <section className="lg:col-span-7 space-y-5">
                {/* 1. Station, Mode, Letter, Time & Runway */}
                <div className="rounded-xl bg-white border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
                      01. Aerodrome &amp; RWY in use
                    </h2>
                    <span className="text-xs font-mono tabular-nums font-semibold text-amber-700">
                      {activeAirport?.freq}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                    <div className="md:col-span-7 min-w-0">
                      <label
                        htmlFor="airportSelect"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Aerodrome (A–Z · {airportList.length})
                      </label>
                      <select
                        id="airportSelect"
                        value={form.icao}
                        onChange={(e) => handleSelectAirport(e.target.value)}
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2.5 text-sm font-medium focus:bg-white focus:border-sky-600"
                      >
                        {airportList.map((ap) => (
                          <option key={ap.icao} value={ap.icao}>
                            {ap.displayName}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="md:col-span-5">
                      <span className="block text-xs font-medium text-slate-700 mb-1.5">
                        ATIS mode
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200">
                        {(['ARR', 'DEP'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => handleSetOpMode(mode)}
                            aria-pressed={form.opMode === mode}
                            className={`py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                              form.opMode === mode
                                ? 'bg-sky-600 text-white shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {mode === 'ARR' ? 'Arrival (ARR)' : 'Departure (DEP)'}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200">
                    <div>
                      <div className="flex items-center justify-between mb-1.5 gap-2">
                        <label
                          htmlFor="infoLetter"
                          className="text-xs font-medium text-slate-700"
                        >
                          Info designator
                        </label>
                        <button
                          type="button"
                          onClick={handleCycleInfoLetter}
                          className="text-[11px] font-medium text-sky-700 hover:text-sky-800 inline-flex items-center gap-1 whitespace-nowrap"
                          title="Advance to next NATO letter and update UTC time"
                        >
                          <SkipForward className="w-3 h-3" />
                          +1 Letter
                        </button>
                      </div>
                      <select
                        id="infoLetter"
                        value={form.infoLetter}
                        onChange={(e) => updateForm({ infoLetter: e.target.value })}
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2.5 text-sm font-mono focus:bg-white focus:border-sky-600"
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
                          className="text-xs font-medium text-slate-700"
                        >
                          Obs time (UTC)
                        </label>
                        <button
                          type="button"
                          onClick={handleUseCurrentUtc}
                          className="text-[11px] font-medium text-sky-700 hover:text-sky-800 inline-flex items-center gap-1 whitespace-nowrap"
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
                          className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2.5 pr-8 text-sm font-mono tabular-nums focus:bg-white focus:border-sky-600"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-mono text-slate-500">
                          Z
                        </span>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="approachType"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        {form.opMode === 'ARR' ? 'Approach type' : 'Approach (ARR only)'}
                      </label>
                      <select
                        id="approachType"
                        disabled={form.opMode === 'DEP'}
                        value={form.approachType ?? 'ILS'}
                        onChange={(e) =>
                          updateForm({ approachType: e.target.value as ApproachType })
                        }
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2.5 text-sm font-mono focus:bg-white focus:border-sky-600 disabled:opacity-45 disabled:bg-slate-100"
                      >
                        {APPROACH_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Active runway selector — strictly scoped to selected airport */}
                  <div className="space-y-2.5 pt-4 border-t border-slate-200">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-700">
                        Runway in use ({activeAirport?.icao})
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {activeAirportRunways.length}{' '}
                        {activeAirportRunways.length === 1 ? 'runway' : 'runways'} ·{' '}
                        {activeAirport?.spokenName} only
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {activeAirportRunways.map((rwy) => {
                        const isSelected = rwy === activeRunway;
                        return (
                          <button
                            key={`${activeAirport?.icao}-${rwy}`}
                            type="button"
                            onClick={() => updateForm({ runway: rwy })}
                            aria-pressed={isSelected}
                            className={`px-3 py-1.5 rounded-md text-xs font-mono font-semibold border transition-colors whitespace-nowrap ${
                              isSelected
                                ? 'bg-amber-50 border-amber-400 text-amber-800 shadow-[0_1px_2px_rgba(217,119,6,0.12)]'
                                : 'bg-white border-slate-300 text-slate-700 hover:text-slate-900 hover:border-slate-400'
                            }`}
                          >
                            RWY {rwy}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live METAR fetch + Raw METAR paste */}
                  <div className="space-y-2.5 pt-4 border-t border-slate-200">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="metarIcaoInput"
                        className="text-xs font-medium text-slate-700"
                      >
                        Live METAR auto-fill (ICAO)
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowRawPaste((p) => !p)}
                        className="text-[11px] font-mono text-sky-700 hover:text-sky-800"
                      >
                        {showRawPaste ? 'Hide raw paste' : 'Paste raw METAR'}
                      </button>
                    </div>
                    <form
                      className="flex flex-wrap items-stretch gap-2"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void handleFetchMetar();
                      }}
                    >
                      <input
                        id="metarIcaoInput"
                        type="text"
                        maxLength={4}
                        value={metarIcaoInput}
                        onChange={(e) => {
                          setMetarIcaoInput(
                            e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
                          );
                          if (metarError) setMetarError(null);
                        }}
                        placeholder="VOHS"
                        className="w-28 rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono uppercase tracking-wider focus:bg-white focus:border-sky-600"
                      />
                      <button
                        type="submit"
                        disabled={metarLoading}
                        className="px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-50 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                      >
                        {metarLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Fetching...
                          </>
                        ) : (
                          <>
                            <CloudDownload className="w-3.5 h-3.5" />
                            Fetch METAR
                          </>
                        )}
                      </button>
                      {metarIcaoInput !== form.icao && (
                        <button
                          type="button"
                          onClick={() => {
                            setMetarIcaoInput(form.icao);
                            setMetarError(null);
                          }}
                          className="px-2.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-mono text-slate-600 hover:text-slate-900 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                        >
                          Use {form.icao}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleImportVatsimAtis()}
                        disabled={vatsimLoading}
                        className="px-3.5 py-2 rounded-lg bg-white border border-emerald-600/60 text-emerald-700 hover:bg-emerald-50 disabled:opacity-50 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        title="Import the live ATIS text published by this station on the VATSIM network"
                      >
                        {vatsimLoading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Importing...
                          </>
                        ) : (
                          <>
                            <CloudDownload className="w-3.5 h-3.5" />
                            Import VATSIM ATIS
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleFetchSimWeather()}
                        className="px-3.5 py-2 rounded-lg bg-white border border-sky-600/60 text-sky-700 hover:bg-sky-50 text-xs font-semibold transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                        title="Use weather sent to this server by a simulator bridge (SimConnect / X-Plane / sender script) in the last 10 minutes"
                      >
                        <CloudDownload className="w-3.5 h-3.5" />
                        Fetch simulator WX
                      </button>
                    </form>

                    {showRawPaste && (
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={rawMetarPaste}
                          onChange={(e) => setRawMetarPaste(e.target.value)}
                          placeholder="VIDP 190340Z 27007KT 0800 R29R/0550 FG VV002 10/09 Q1017 NOSIG"
                          aria-label="Paste raw METAR or SPECI string"
                          className="flex-1 rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-xs font-mono uppercase focus:bg-white focus:border-sky-600"
                        />
                        <button
                          type="button"
                          onClick={handleParseRawMetar}
                          className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                        >
                          Parse &amp; Apply
                        </button>
                      </div>
                    )}

                    {metarError && (
                      <p className="text-xs text-rose-600" role="alert">
                        {metarError}
                      </p>
                    )}

                    {lastLiveMetar && (
                      <div className="rounded-lg bg-sky-50/70 border border-sky-200 p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-sky-800 font-semibold">
                            METAR {lastLiveMetar.icao}
                            {lastLiveMetar.obsTimeHHMM ? ` · ${lastLiveMetar.obsTimeHHMM}Z` : ''}
                            {lastLiveMetar.isVariableWind ? ' · VRB WIND' : ''}
                            {lastLiveMetar.gustKt ? ` · GUST ${lastLiveMetar.gustKt}KT` : ''}
                            {lastLiveMetar.cached ? ' · CACHED' : ''}
                            {(() => {
                              const ageMs = lastLiveMetar.obsDate
                                ? nowTick - lastLiveMetar.obsDate.getTime()
                                : null;
                              if (ageMs === null || ageMs < 0) return null;
                              const stale = ageMs > 90 * 60000;
                              const aging = ageMs > 45 * 60000;
                              return (
                                <span
                                  className={`ml-1.5 rounded px-1 py-px ${
                                    stale
                                      ? 'bg-rose-600 text-white'
                                      : aging
                                      ? 'bg-amber-500 text-white'
                                      : 'bg-emerald-600 text-white'
                                  }`}
                                  title="Age of this METAR observation"
                                >
                                  {stale ? 'STALE · ' : ''}
                                  {formatObsAge(ageMs)}
                                </span>
                              );
                            })()}
                          </span>
                          <button
                            type="button"
                            onClick={() => setLastLiveMetar(null)}
                            aria-label="Dismiss raw METAR readout"
                            className="p-0.5 rounded text-slate-500 hover:text-slate-900 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] font-mono text-slate-700 break-words leading-relaxed">
                          {lastLiveMetar.rawOb}
                        </p>
                      </div>
                    )}

                    {vatsimAtis && (
                      <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-2.5 space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-mono text-emerald-800 font-semibold">
                            VATSIM ATIS · {vatsimAtis.callsign} (loaded into Output as editable text)
                          </span>
                          <button
                            type="button"
                            onClick={() => setVatsimAtis(null)}
                            aria-label="Dismiss VATSIM ATIS readout"
                            className="p-0.5 rounded text-slate-500 hover:text-slate-900 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <p className="text-[11px] font-mono text-slate-700 break-words leading-relaxed whitespace-pre-wrap">
                          {vatsimAtis.lines.join('\n')}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Runway Condition Report (RCR / GRF) */}
                <div className="rounded-xl bg-white border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
                        02. Runway condition report (RCR / GRF)
                      </h2>
                      <p className="text-xs text-slate-500 mt-0.5">
                        RWYCC, coverage, and contaminant per runway third
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={handleApplyFirstThirdToAll}
                        className="text-xs font-medium text-sky-700 hover:text-sky-800 whitespace-nowrap"
                      >
                        Apply 1st third
                      </button>
                      <div className="flex items-center gap-1.5">
                        <label
                          htmlFor="rcrTime"
                          className="text-xs text-slate-600 whitespace-nowrap"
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
                            className="w-full rounded-md bg-slate-50 border border-slate-300 text-slate-900 px-2 py-1 pr-5 text-xs font-mono tabular-nums focus:bg-white focus:border-amber-600"
                          />
                          <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-slate-500">
                            Z
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <RunwayConditionStrip runway={activeRunway} thirds={form.thirds} />

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 md:gap-0 md:divide-x divide-slate-200 pt-4 border-t border-slate-200">
                    {form.thirds.map((third, i) => {
                      const idx = i as 0 | 1 | 2;
                      const depthAllowed = DEPTH_CONTAMINANTS.has(third.contam);
                      return (
                        <div
                          key={THIRD_LABELS[idx].title}
                          className={`space-y-3 ${
                            idx === 0 ? 'md:pr-4' : idx === 1 ? 'md:px-4' : 'md:pl-4'
                          }`}
                        >
                          <div className="flex items-baseline justify-between">
                            <span className="text-xs font-semibold text-amber-700">
                              {THIRD_LABELS[idx].title}
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {THIRD_LABELS[idx].role}
                            </span>
                          </div>

                          <div>
                            <div className="flex items-center justify-between mb-1">
                              <label
                                htmlFor={`t${idx + 1}Code`}
                                className="block text-[11px] text-slate-600"
                              >
                                RWYCC
                              </label>
                              <span
                                className="text-[10px] font-mono text-slate-400"
                                title="Press keys 0–6 when focused to select instantly"
                              >
                                0–6
                              </span>
                            </div>
                            <select
                              id={`t${idx + 1}Code`}
                              value={third.code}
                              onChange={(e) => handleUpdateThird(idx, { code: e.target.value })}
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
                              className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-2.5 py-2 text-xs font-mono focus:bg-white focus:border-sky-600"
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
                              className="block text-[11px] text-slate-600 mb-1"
                            >
                              Coverage
                            </label>
                            <select
                              id={`t${idx + 1}Cov`}
                              value={third.cov}
                              onChange={(e) => handleUpdateThird(idx, { cov: e.target.value })}
                              className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-2.5 py-2 text-xs font-mono focus:bg-white focus:border-sky-600"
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
                              className="block text-[11px] text-slate-600 mb-1"
                            >
                              Contaminant
                            </label>
                            <select
                              id={`t${idx + 1}Contam`}
                              value={third.contam}
                              onChange={(e) => handleUpdateThird(idx, { contam: e.target.value })}
                              className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-2.5 py-2 text-xs focus:bg-white focus:border-sky-600"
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
                              className="block text-[11px] text-slate-600 mb-1"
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
                              onChange={(e) => handleUpdateThird(idx, { depth: e.target.value })}
                              placeholder={depthAllowed ? '04' : '—'}
                              className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-2.5 py-2 text-xs font-mono tabular-nums focus:bg-white focus:border-sky-600 disabled:opacity-45 disabled:bg-slate-100 disabled:cursor-not-allowed"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>

              {/* RIGHT COLUMN: Wind, Visibility & MET */}
              <section className="lg:col-span-5 space-y-5">
                {/* 3. Wind & Visibility */}
                <div className="rounded-xl bg-white border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
                      03. Surface wind &amp; visibility
                    </h2>
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(form.windVariable)}
                        onChange={(e) => updateForm({ windVariable: e.target.checked })}
                        className="rounded border-slate-300 accent-sky-600"
                      />
                      VRB wind
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                    {/* Wind direction */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="windDirNum"
                          className="text-xs font-medium text-slate-700"
                        >
                          Direction (MAG)
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            id="windDirNum"
                            type="number"
                            min={0}
                            max={360}
                            step={10}
                            disabled={Boolean(form.windVariable)}
                            value={form.windDir}
                            onChange={(e) =>
                              updateForm({
                                windDir: Math.max(0, Math.min(360, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-16 rounded-md bg-slate-50 border border-slate-300 text-sky-700 text-center px-1.5 py-1 text-xs font-mono tabular-nums font-semibold focus:bg-white focus:border-sky-600 disabled:opacity-45 disabled:bg-slate-100"
                          />
                          <span className="text-xs font-mono text-slate-500">°</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={360}
                        step={10}
                        disabled={Boolean(form.windVariable)}
                        aria-label="Wind direction slider"
                        value={form.windDir}
                        onChange={(e) => updateForm({ windDir: Number(e.target.value) })}
                        className="w-full range-sky disabled:opacity-40"
                      />
                    </div>

                    {/* Wind speed */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="windSpdNum"
                          className="text-xs font-medium text-slate-700"
                        >
                          Speed (KT)
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            id="windSpdNum"
                            type="number"
                            min={0}
                            max={80}
                            step={1}
                            value={form.windSpeed}
                            onChange={(e) =>
                              updateForm({
                                windSpeed: Math.max(0, Math.min(80, Number(e.target.value) || 0)),
                              })
                            }
                            className="w-16 rounded-md bg-slate-50 border border-slate-300 text-emerald-700 text-center px-1.5 py-1 text-xs font-mono tabular-nums font-semibold focus:bg-white focus:border-emerald-600"
                          />
                          <span className="text-xs font-mono text-slate-500">KT</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={80}
                        step={1}
                        aria-label="Wind speed slider"
                        value={form.windSpeed}
                        onChange={(e) => updateForm({ windSpeed: Number(e.target.value) })}
                        className="w-full range-emerald"
                      />
                    </div>

                    {/* Wind gust */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label
                          htmlFor="windGustNum"
                          className="text-xs font-medium text-slate-700"
                        >
                          Gust (opt.)
                        </label>
                        <span className="text-[11px] font-mono text-slate-500">KT</span>
                      </div>
                      <input
                        id="windGustNum"
                        type="number"
                        min={1}
                        max={120}
                        value={form.windGust ?? ''}
                        onChange={(e) => updateForm({ windGust: e.target.value })}
                        placeholder="e.g. 22"
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-1.5 text-xs font-mono tabular-nums focus:bg-white focus:border-sky-600"
                      />
                    </div>
                  </div>

                  <WindRunwayCompass
                    runway={activeRunway}
                    windDir={form.windDir}
                    windSpeed={form.windSpeed}
                    windGust={form.windGust}
                    windVariable={form.windVariable}
                  />

                  {/* Visibility & RVR */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 items-end">
                    <div className="sm:col-span-2 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label
                          htmlFor="visKmNum"
                          className="text-xs font-medium text-slate-700"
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
                            className="w-16 rounded-md bg-slate-50 border border-slate-300 text-slate-900 text-center px-1.5 py-1 font-semibold focus:bg-white focus:border-amber-600"
                          />
                          <span className="text-slate-500">km =</span>
                          <span className="text-amber-700 font-semibold">
                            {form.visKm >= 10 ? '9999 (10 KM+)' : `${visMeters}M`}
                          </span>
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
                    </div>

                    <div>
                      <label
                        htmlFor="rvrMeters"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        RVR (m, opt.)
                      </label>
                      <input
                        id="rvrMeters"
                        type="number"
                        min={50}
                        max={2000}
                        step={25}
                        value={form.rvrMeters ?? ''}
                        onChange={(e) => updateForm({ rvrMeters: e.target.value })}
                        placeholder="550"
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-xs font-mono tabular-nums focus:bg-white focus:border-amber-600"
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="extraRvr"
                      className="block text-xs font-medium text-slate-700 mb-1.5"
                    >
                      Other runways RVR (opt.)
                    </label>
                    <input
                      id="extraRvr"
                      type="text"
                      value={form.extraRvr ?? ''}
                      onChange={(e) => updateForm({ extraRvr: e.target.value })}
                      placeholder="R27L/1200, R09R/0800"
                      className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-xs font-mono uppercase focus:bg-white focus:border-amber-600"
                    />
                  </div>
                </div>

                {/* 4. Meteorological & Altimeter Parameters */}
                <div className="rounded-xl bg-white border border-slate-200 shadow-[0_1px_2px_rgba(15,23,42,0.03)] p-4 sm:p-5 space-y-4">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
                    04. MET, cloud, trend &amp; altimeter
                  </h2>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <div>
                      <label
                        htmlFor="transLevel"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Transition level
                      </label>
                      <input
                        id="transLevel"
                        type="text"
                        value={form.transLevel}
                        onChange={(e) => updateForm({ transLevel: e.target.value })}
                        placeholder="FL80 or 70"
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono uppercase focus:bg-white focus:border-sky-600"
                      />
                    </div>

                    <div className="col-span-2">
                      <label
                        htmlFor="wxClouds"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Present WX / cloud
                      </label>
                      <input
                        id="wxClouds"
                        type="text"
                        value={form.wxClouds}
                        onChange={(e) => updateForm({ wxClouds: e.target.value })}
                        placeholder="e.g. FG VV002 or CAVOK"
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono uppercase focus:bg-white focus:border-sky-600"
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-3 flex flex-wrap items-center gap-1.5 -mt-1">
                      <span className="text-[11px] text-slate-500 mr-1">MET tokens:</span>
                      {WX_QUICK_TOKENS.map((tok) => {
                        const isActive = activeWxTokens.has(tok);
                        return (
                          <button
                            key={tok}
                            type="button"
                            onClick={() => handleAppendWxToken(tok)}
                            aria-pressed={isActive}
                            className={`px-2 py-0.5 rounded border text-[11px] font-mono transition-colors ${
                              isActive
                                ? 'bg-sky-600 border-sky-600 text-white font-semibold'
                                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700 hover:text-sky-800'
                            }`}
                          >
                            {tok}
                          </button>
                        );
                      })}
                    </div>

                    <div>
                      <label
                        htmlFor="tempC"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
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
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono tabular-nums focus:bg-white focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="dewPt"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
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
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono tabular-nums focus:bg-white focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="qnhHpa"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        QNH (hPa)
                      </label>
                      <input
                        id="qnhHpa"
                        type="number"
                        min={870}
                        max={1085}
                        value={form.qnhHpa}
                        onChange={(e) => updateForm({ qnhHpa: e.target.value })}
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono tabular-nums focus:bg-white focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="qfeHpa"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        QFE (hPa, opt.)
                      </label>
                      <input
                        id="qfeHpa"
                        type="number"
                        min={700}
                        max={1085}
                        value={form.qfeHpa ?? ''}
                        onChange={(e) => updateForm({ qfeHpa: e.target.value })}
                        placeholder="950"
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono tabular-nums focus:bg-white focus:border-sky-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="atisTrend"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Trend
                      </label>
                      <select
                        id="atisTrend"
                        value={form.trend ?? 'NOSIG'}
                        onChange={(e) => updateForm({ trend: e.target.value as AtisTrend })}
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono focus:bg-white focus:border-sky-600"
                      >
                        {TREND_OPTIONS.map((t) => (
                          <option key={t.value} value={t.value}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <label
                        htmlFor="remarks"
                        className="block text-xs font-medium text-slate-700 mb-1.5"
                      >
                        Remarks / NOTAM
                      </label>
                      <input
                        id="remarks"
                        type="text"
                        value={form.remarks ?? ''}
                        onChange={(e) => updateForm({ remarks: e.target.value })}
                        placeholder="BIRDS IN VCNTY"
                        className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono uppercase focus:bg-white focus:border-sky-600"
                      />
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Compact Sticky Bottom Preview Bar (Builder view only) */}
      {view === 'builder' && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur shadow-[0_-4px_12px_rgba(15,23,42,0.05)]">
          <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-10 pt-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] flex items-center justify-between gap-3 sm:gap-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-[11px] font-mono text-slate-500">
                <span className="uppercase tracking-wider">Live D-ATIS</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{datisText.length} chars</span>
                {(manualDatis !== null || manualSpoken !== null) && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-amber-700 font-semibold">Edited</span>
                  </>
                )}
              </div>
              <p className="text-xs font-mono text-sky-800 truncate mt-0.5">
                {datisText || 'Configure station and weather parameters above.'}
              </p>
            </div>

            <button
              type="button"
              onClick={goToOutput}
              className="min-h-[40px] px-4 sm:px-5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold text-xs sm:text-sm transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              Generate Output
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <AddAirportModal
        open={addModalOpen}
        editingAirport={editingAirport}
        onClose={() => {
          setAddModalOpen(false);
          setEditingAirport(null);
        }}
        onSave={handleSaveAirport}
      />

      <ToastStack toasts={toasts} />
    </div>
  );
}
