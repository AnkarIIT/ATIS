import {
  Download,
  FileArchive,
  FileText,
  GitCompare,
  History,
  Play,
  RotateCcw,
  Square,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import type { AtisHistoryEntry, OpMode } from '../types/atis';

interface HistoryLogPanelProps {
  entries: AtisHistoryEntry[];
  currentDatis: string;
  currentSpoken: string;
  playingHistoryId: string | null;
  onReplayEntry: (entry: AtisHistoryEntry) => void;
  onStopReplay: () => void;
  onDownloadEntryAudio: (entry: AtisHistoryEntry) => void;
  onDownloadEntryPdf: (entry: AtisHistoryEntry) => void;
  onLoadEntry: (entry: AtisHistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
  onGoToOutput: () => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '—';
  const total = Math.round(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatSavedTime(timestamp: number): string {
  try {
    const d = new Date(timestamp);
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    const mon = d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' });
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${day} ${mon} · ${hh}:${mm}Z`;
  } catch {
    return '—';
  }
}

function DiffTokenView({
  baseText,
  compareText,
  mode,
}: {
  baseText: string;
  compareText: string;
  mode: 'saved' | 'current';
}) {
  const baseTokens = baseText.trim() ? baseText.trim().split(/(\s+)/) : [];
  const otherWords = new Set(
    (compareText.trim() ? compareText.trim().split(/\s+/) : []).map((w) => w.toUpperCase())
  );

  if (baseTokens.length === 0) {
    return <span className="text-slate-400 italic">Empty</span>;
  }

  return (
    <p className="whitespace-pre-wrap break-words leading-relaxed">
      {baseTokens.map((tok, i) => {
        if (/^\s+$/.test(tok)) return tok;
        const isUnique = !otherWords.has(tok.toUpperCase());
        if (!isUnique) {
          return <span key={i}>{tok}</span>;
        }
        return (
          <mark
            key={i}
            className={
              mode === 'saved'
                ? 'bg-amber-100 text-amber-900 rounded px-0.5'
                : 'bg-emerald-100 text-emerald-900 rounded px-0.5'
            }
          >
            {tok}
          </mark>
        );
      })}
    </p>
  );
}

export function HistoryLogPanel({
  entries,
  currentDatis,
  currentSpoken,
  playingHistoryId,
  onReplayEntry,
  onStopReplay,
  onDownloadEntryAudio,
  onDownloadEntryPdf,
  onLoadEntry,
  onDeleteEntry,
  onClearAll,
  onExportBackup,
  onImportBackup,
  onGoToOutput,
}: HistoryLogPanelProps) {
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const handleImportFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onImportBackup(file);
  };
  const [filterMode, setFilterMode] = useState<'ALL' | OpMode>('ALL');
  const [filterType, setFilterType] = useState<'ALL' | 'WAV' | 'PDF'>('ALL');
  const [query, setQuery] = useState('');
  const [compareId, setCompareId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const wavCount = useMemo(() => entries.filter((e) => e.hasAudio).length, [entries]);
  const pdfCount = useMemo(() => entries.filter((e) => e.hasPdf).length, [entries]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((item) => {
      if (filterMode !== 'ALL' && item.opMode !== filterMode) return false;
      if (filterType === 'WAV' && !item.hasAudio) return false;
      if (filterType === 'PDF' && !item.hasPdf) return false;
      if (!q) return true;
      return (
        item.icao.toLowerCase().includes(q) ||
        item.airportName.toLowerCase().includes(q) ||
        item.infoLetter.toLowerCase().includes(q) ||
        item.datisText.toLowerCase().includes(q) ||
        item.runway.toLowerCase().includes(q) ||
        (item.wavFilename ?? '').toLowerCase().includes(q) ||
        (item.pdfFilename ?? '').toLowerCase().includes(q)
      );
    });
  }, [entries, filterMode, filterType, query]);

  const compareEntry = useMemo(
    () => entries.find((e) => e.id === compareId) ?? null,
    [entries, compareId]
  );

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Header */}
      <div className="pb-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 font-mono">
            History Log
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1 font-mono tabular-nums">
            {entries.length} saved · {wavCount} WAV audio · {pdfCount} PDF reports
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToOutput}
          className="self-start sm:self-auto px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 hover:border-sky-400 text-xs font-semibold text-sky-700 transition-colors whitespace-nowrap shrink-0"
        >
          Go to Output
        </button>
      </div>

      {/* Main Card */}
      <section
        className="rounded-xl bg-white border border-slate-200 p-4 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]"
        aria-label="Saved WAV audio and PDF report history"
      >
        {/* Filter Toolbar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search ICAO, letter, runway or filename..."
              aria-label="Search history log"
              className="w-full sm:w-64 rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-xs font-mono focus:border-sky-600 focus:bg-white"
            />

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200">
              {(['ALL', 'WAV', 'PDF'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilterType(t)}
                  aria-pressed={filterType === t}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono font-semibold transition-colors whitespace-nowrap ${
                    filterType === t
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'ALL' ? 'All files' : t}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-100 border border-slate-200">
              {(['ALL', 'ARR', 'DEP'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFilterMode(m)}
                  aria-pressed={filterMode === m}
                  className={`px-2.5 py-1.5 rounded-md text-[11px] font-mono font-semibold transition-colors whitespace-nowrap ${
                    filterMode === m
                      ? 'bg-sky-600 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <input
              ref={importInputRef}
              type="file"
              accept=".zip,application/zip"
              onChange={handleImportFile}
              className="hidden"
              aria-label="Import history backup ZIP"
            />
            <button
              type="button"
              onClick={onExportBackup}
              disabled={entries.length === 0}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-sky-300 hover:text-sky-200 hover:bg-slate-800/70 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-40"
              title="Download a ZIP backup of all history entries and their audio/PDF files"
            >
              <FileArchive className="w-3.5 h-3.5" />
              Export backup
            </button>
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="px-3 py-1.5 rounded-md text-xs font-medium text-emerald-300 hover:text-emerald-200 hover:bg-slate-800/70 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
              title="Restore history entries from a backup ZIP"
            >
              <Upload className="w-3.5 h-3.5" />
              Import backup
            </button>
          </div>

          {entries.length > 0 && (
            <div className="shrink-0">
              {confirmClear ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAll();
                      setCompareId(null);
                      setConfirmClear(false);
                    }}
                    className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap"
                  >
                    Confirm clear
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2.5 py-1.5 rounded-md text-xs text-slate-600 hover:text-slate-900 whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="px-3 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-rose-700 hover:bg-rose-50 transition-colors whitespace-nowrap"
                >
                  Clear all
                </button>
              )}
            </div>
          )}
        </div>

        {/* Comparison Diff Panel */}
        {compareEntry && (
          <div className="rounded-lg bg-slate-50 border border-sky-200 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
              <div className="text-xs font-mono text-sky-800 min-w-0 truncate">
                Comparing{' '}
                <span className="font-semibold text-slate-900">
                  {compareEntry.icao} {compareEntry.opMode} INFO {compareEntry.infoLetter} (
                  {compareEntry.obsTime}Z)
                </span>{' '}
                vs current output
              </div>
              <button
                type="button"
                onClick={() => setCompareId(null)}
                aria-label="Close comparison"
                className="p-1 rounded text-slate-500 hover:text-slate-900 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              <div className="space-y-2">
                <div className="font-mono text-[11px] uppercase tracking-wider text-amber-700 font-semibold">
                  Saved · {compareEntry.icao} {compareEntry.opMode} INFO {compareEntry.infoLetter}
                </div>
                <div className="font-mono text-slate-800 border-b border-slate-200 pb-2.5">
                  <DiffTokenView
                    baseText={compareEntry.datisText}
                    compareText={currentDatis}
                    mode="saved"
                  />
                </div>
                <div className="text-slate-700 pt-1">
                  <DiffTokenView
                    baseText={compareEntry.spokenText}
                    compareText={currentSpoken}
                    mode="saved"
                  />
                </div>
              </div>

              <div className="space-y-2 lg:border-l lg:border-slate-200 lg:pl-4">
                <div className="font-mono text-[11px] uppercase tracking-wider text-emerald-700 font-semibold">
                  Current output
                </div>
                <div className="font-mono text-slate-800 border-b border-slate-200 pb-2.5">
                  <DiffTokenView
                    baseText={currentDatis}
                    compareText={compareEntry.datisText}
                    mode="current"
                  />
                </div>
                <div className="text-slate-700 pt-1">
                  <DiffTokenView
                    baseText={currentSpoken}
                    compareText={compareEntry.spokenText}
                    mode="current"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* History List */}
        {filteredEntries.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <History className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="text-sm text-slate-800 font-medium">
              {entries.length === 0 ? 'No saved WAV or PDF exports yet' : 'No matching history entries'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {entries.length === 0
                ? 'Generate WAV audio, batch-export ARR/DEP recordings, or download a PDF briefing from the Output page to keep a searchable history here.'
                : 'Try adjusting your search query or file type / mode filter.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredEntries.map((entry) => {
              const isPlaying = playingHistoryId === entry.id;
              const isComparing = compareId === entry.id;
              return (
                <div
                  key={entry.id}
                  className="py-4 first:pt-1 last:pb-1 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-mono tabular-nums">
                      <span className="font-semibold text-slate-900">
                        {entry.icao} {entry.opMode} INFO {entry.infoLetter}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-amber-700 font-medium">RWY {entry.runway}</span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-600">{entry.obsTime}Z</span>
                      {entry.hasAudio && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-emerald-700 font-medium">
                            WAV {formatClock(entry.durationSec)}
                          </span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-slate-600">{entry.voiceLabel}</span>
                        </>
                      )}
                      {entry.hasPdf && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-sky-700 font-medium">PDF</span>
                        </>
                      )}
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-500">{formatSavedTime(entry.createdAt)}</span>
                    </div>
                    <p className="text-xs font-mono text-sky-800 truncate">{entry.datisText}</p>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] font-mono text-slate-500">
                      {entry.hasAudio && entry.wavFilename && (
                        <span className="truncate max-w-full">{entry.wavFilename}</span>
                      )}
                      {entry.hasPdf && entry.pdfFilename && (
                        <span className="truncate max-w-full">{entry.pdfFilename}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {entry.hasAudio && (
                      <button
                        type="button"
                        onClick={() => (isPlaying ? onStopReplay() : onReplayEntry(entry))}
                        className={`min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                          isPlaying
                            ? 'bg-rose-50 border-rose-300 text-rose-700'
                            : 'bg-white border-slate-300 text-emerald-700 hover:border-emerald-400 hover:bg-emerald-50'
                        }`}
                      >
                        {isPlaying ? (
                          <>
                            <Square className="w-3 h-3 fill-current" />
                            Stop
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3 fill-current" />
                            Replay
                          </>
                        )}
                      </button>
                    )}

                    {entry.hasAudio && (
                      <button
                        type="button"
                        onClick={() => onDownloadEntryAudio(entry)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-300 bg-white text-emerald-700 hover:bg-emerald-50 hover:border-emerald-400 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                        title={`Download ${entry.wavFilename}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        WAV
                      </button>
                    )}

                    {entry.hasPdf && (
                      <button
                        type="button"
                        onClick={() => onDownloadEntryPdf(entry)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-300 bg-white text-sky-700 hover:bg-sky-50 hover:border-sky-400 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                        title={`Download ${entry.pdfFilename ?? 'PDF report'}`}
                      >
                        <FileText className="w-3.5 h-3.5" />
                        PDF
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setCompareId(isComparing ? null : entry.id)}
                      aria-pressed={isComparing}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                        isComparing
                          ? 'bg-sky-50 border-sky-300 text-sky-800'
                          : 'bg-white border-slate-300 text-slate-700 hover:text-slate-900 hover:bg-slate-50'
                      }`}
                    >
                      <GitCompare className="w-3.5 h-3.5" />
                      Compare
                    </button>

                    <button
                      type="button"
                      onClick={() => onLoadEntry(entry)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-md text-xs font-medium border border-slate-300 bg-white text-slate-700 hover:text-slate-900 hover:bg-slate-50 transition-colors inline-flex items-center gap-1 whitespace-nowrap"
                      title="Load saved D-ATIS and script into Output editor"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Load
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (compareId === entry.id) setCompareId(null);
                        onDeleteEntry(entry.id);
                      }}
                      aria-label={`Delete ${entry.icao} ${entry.opMode} INFO ${entry.infoLetter}`}
                      className="min-h-[36px] px-2 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
