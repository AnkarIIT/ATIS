import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileArchive,
  FileText,
  Layers,
  Loader2,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import { useState } from 'react';
import { STUDIO_LANGUAGES, STUDIO_VOICES } from '../data/aviationData';
import type { ActiveAudioAction } from '../hooks/useBroadcastAudio';
import type {
  SpeechStatus,
  StudioLanguage,
  StudioVoice,
  ValidationIssue,
  VoiceGender,
} from '../types/atis';
import { FlightTakeoffLoader } from './FlightTakeoffLoader';

interface BroadcastConsoleProps {
  headerLabel: string;
  metaSummary: string;
  pdfFilename: string;
  wavFilename: string;
  batchBaseName: string;
  validationIssues: ValidationIssue[];
  onBackToEdit: () => void;
  datisText: string;
  spokenText: string;
  isDatisEdited: boolean;
  isSpokenEdited: boolean;
  staleOverrideWarning: boolean;
  onChangeDatis: (val: string) => void;
  onChangeSpoken: (val: string) => void;
  onResetDatis: () => void;
  onResetSpoken: () => void;
  onResetAllOverrides: () => void;
  onCopy: (text: string, label: string) => void;
  studioVoice: StudioVoice;
  onChangeStudioVoice: (voice: StudioVoice) => void;
  studioLanguage: StudioLanguage;
  onChangeStudioLanguage: (lang: StudioLanguage) => void;
  synthesisLabel: string;
  synthesisProgress: number | null;
  hasGeneratedAudio: boolean;
  audioDuration: number;
  audioCurrentTime: number;
  activeAction: ActiveAudioAction;
  onSeekAudio: (seconds: number) => void;
  onGenerateAudio: () => void;
  onBatchExport: (format: 'zip' | 'wav') => void;
  onDownloadAudio: () => void;
  onDownloadMp3: () => void;
  mp3Busy: boolean;
  onExportPdf: () => void;
  audioError: string | null;
  onPreviewVoice: () => void;
  rate: number;
  loopEnabled: boolean;
  onChangeRate: (val: number) => void;
  onToggleLoop: () => void;
  speechStatus: SpeechStatus;
  onPlay: () => void;
  onPauseResume: () => void;
  onStop: () => void;
  modelReady: boolean;
  onEnsureVoiceModel: () => void;
}

function formatClock(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function BroadcastConsole({
  headerLabel,
  metaSummary,
  pdfFilename,
  wavFilename,
  batchBaseName,
  validationIssues,
  onBackToEdit,
  datisText,
  spokenText,
  isDatisEdited,
  isSpokenEdited,
  staleOverrideWarning,
  onChangeDatis,
  onChangeSpoken,
  onResetDatis,
  onResetSpoken,
  onResetAllOverrides,
  onCopy,
  studioVoice,
  onChangeStudioVoice,
  studioLanguage,
  onChangeStudioLanguage,
  synthesisLabel,
  synthesisProgress,
  hasGeneratedAudio,
  audioDuration,
  audioCurrentTime,
  activeAction,
  onSeekAudio,
  onGenerateAudio,
  onBatchExport,
  onDownloadAudio,
  onDownloadMp3,
  mp3Busy,
  onExportPdf,
  audioError,
  onPreviewVoice,
  rate,
  loopEnabled,
  onChangeRate,
  onToggleLoop,
  speechStatus,
  onPlay,
  onPauseResume,
  onStop,
  modelReady,
  onEnsureVoiceModel,
}: BroadcastConsoleProps) {
  const [copiedTarget, setCopiedTarget] = useState<'datis' | 'spoken' | null>(null);

  const handleCopy = (target: 'datis' | 'spoken', text: string, label: string) => {
    onCopy(text, label);
    setCopiedTarget(target);
    window.setTimeout(() => {
      setCopiedTarget((curr) => (curr === target ? null : curr));
    }, 1600);
  };

  const wordCount = spokenText.trim() ? spokenText.trim().split(/\s+/).length : 0;
  const estSeconds =
    audioDuration > 0 && hasGeneratedAudio
      ? Math.max(1, Math.round(audioDuration)) // blob already baked at TX speed
      : wordCount > 0
      ? Math.max(1, Math.round(wordCount / (2.5 * rate)))
      : 0;
  const playDisabled = speechStatus === 'LOADING' || !spokenText.trim();
  const isBatchBusy =
    speechStatus === 'LOADING' &&
    (activeAction === 'batch-zip' || activeAction === 'batch-wav');

  const activeGender: VoiceGender =
    STUDIO_VOICES.find((v) => v.value === studioVoice)?.gender ?? 'male';

  const filteredKokoroVoices = STUDIO_VOICES.filter(
    (v) => v.gender === activeGender && v.language === studioLanguage
  );

  const handleSelectGender = (gender: VoiceGender) => {
    if (gender === activeGender) return;
    const match =
      STUDIO_VOICES.find((v) => v.gender === gender && v.language === studioLanguage) ??
      STUDIO_VOICES.find((v) => v.gender === gender);
    if (match) onChangeStudioVoice(match.value);
  };

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Page Header */}
      <div className="pb-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onBackToEdit}
              className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-xs font-medium text-slate-700 hover:text-slate-900 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Edit
            </button>
            <h1 className="text-lg sm:text-2xl font-semibold tracking-tight text-slate-900 font-mono truncate">
              {headerLabel}
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-600 mt-1.5 font-mono tabular-nums">
            {metaSummary}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs font-mono text-slate-500 shrink-0">
          <span>Final Output</span>
          <span aria-hidden="true">·</span>
          <span>PDF · WAV · ZIP</span>
        </div>
      </div>

      {/* Validation advisory strip */}
      {validationIssues.length > 0 && (
        <div
          className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900"
          role="alert"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {validationIssues.length}{' '}
              {validationIssues.length === 1 ? 'advisory' : 'advisories'} active:{' '}
              {validationIssues.map((v) => v.message).join(' · ')}
            </span>
          </div>
          <button
            type="button"
            onClick={onBackToEdit}
            className="text-amber-800 hover:text-amber-950 font-semibold underline whitespace-nowrap shrink-0"
          >
            Review inputs
          </button>
        </div>
      )}

      {/* Stale manual override banner */}
      {staleOverrideWarning && (isDatisEdited || isSpokenEdited) && (
        <div
          className="rounded-xl bg-amber-50 border border-amber-300 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900"
          role="alert"
        >
          <div className="flex items-start gap-2 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Manual script override is active and may be out of sync with the updated station or
              parameters.
            </span>
          </div>
          <button
            type="button"
            onClick={onResetAllOverrides}
            className="px-2.5 py-1.5 rounded-md bg-amber-200/70 hover:bg-amber-200 text-amber-950 font-semibold whitespace-nowrap shrink-0"
          >
            Sync outputs
          </button>
        </div>
      )}

      {/* Primary Downloads Row (PDF · Single WAV · Batch ARR + DEP) */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
        {/* PDF Card */}
        <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">PDF Briefing Summary</h2>
            <p className="text-xs text-slate-600">
              A4 printable report · D-ATIS, RCR table, wind/MET &amp; RTF script
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">{pdfFilename}</p>
          </div>
          <button
            type="button"
            onClick={onExportPdf}
            className="w-full sm:w-auto sm:self-start min-h-[42px] px-5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
          >
            <FileText className="w-4 h-4" />
            Download PDF
          </button>
        </div>

        {/* Single WAV Card */}
        <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">Single Audio (WAV)</h2>
            <p className="text-xs text-slate-600 tabular-nums">
              Kokoro-82M ·{' '}
              {hasGeneratedAudio
                ? `Ready · ${audioDuration > 0 ? formatClock(audioDuration) : `~${estSeconds}s`}`
                : 'Synthesise current broadcast to download'}
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">{wavFilename}</p>
          </div>
          {!hasGeneratedAudio ? (
            <button
              type="button"
              onClick={onGenerateAudio}
              disabled={playDisabled}
              className="w-full sm:w-auto sm:self-start min-h-[42px] px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
            >
              {speechStatus === 'LOADING' && activeAction === 'generate' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Generating
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  Generate WAV
                </>
              )}
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onDownloadAudio}
                className="w-full sm:w-auto min-h-[42px] px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download WAV
              </button>
              <button
                type="button"
                onClick={onDownloadMp3}
                disabled={mp3Busy}
                className="min-h-[42px] px-4 py-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-300 text-emerald-700 font-semibold text-sm transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-50"
                title="Same broadcast encoded as MP3 (~128 kbps, much smaller to share)"
              >
                {mp3Busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                {mp3Busy ? 'Encoding MP3' : 'MP3'}
              </button>
            </div>
          )}
        </div>

        {/* Batch ARR + DEP Card */}
        <div className="md:col-span-2 xl:col-span-1 rounded-xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="min-w-0 space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">Batch Export (ARR + DEP)</h2>
            <p className="text-xs text-slate-600">
              Both Arrival &amp; Departure recordings with D-ATIS &amp; scripts
            </p>
            <p className="text-[11px] font-mono text-slate-500 truncate">
              {batchBaseName}.zip / _COMBINED.wav
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onBatchExport('zip')}
              disabled={speechStatus === 'LOADING'}
              className="flex-1 sm:flex-none min-h-[42px] px-4 py-2.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-300 hover:border-amber-400 disabled:opacity-45 text-amber-800 font-semibold text-xs sm:text-sm transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {speechStatus === 'LOADING' && activeAction === 'batch-zip' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileArchive className="w-4 h-4" />
              )}
              ZIP Pack
            </button>

            <button
              type="button"
              onClick={() => onBatchExport('wav')}
              disabled={speechStatus === 'LOADING'}
              className="flex-1 sm:flex-none min-h-[42px] px-4 py-2.5 rounded-lg bg-white hover:bg-sky-50 border border-slate-300 hover:border-sky-400 disabled:opacity-45 text-sky-700 font-semibold text-xs sm:text-sm transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {speechStatus === 'LOADING' && activeAction === 'batch-wav' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Layers className="w-4 h-4" />
              )}
              Combined WAV
            </button>
          </div>
        </div>
      </div>

      {/* Inline synthesis bar when batch or generate is running */}
      {isBatchBusy && (
        <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center gap-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex-1 min-w-0">
            <FlightTakeoffLoader
              variant="inline"
              label={synthesisLabel}
              progress={synthesisProgress}
            />
          </div>
          <button
            type="button"
            onClick={onStop}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-white hover:bg-rose-50 border border-rose-300 text-rose-700 font-semibold text-xs inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Cancel
          </button>
        </div>
      )}

      {/* Side-by-Side Unclipped Text Outputs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* D-ATIS Uplink Message */}
        <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-col gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
                D-ATIS uplink message
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {datisText.length} chars
                {isDatisEdited ? ' · Manual override' : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isDatisEdited && (
                <button
                  type="button"
                  onClick={onResetDatis}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors flex items-center gap-1 whitespace-nowrap"
                  title="Restore auto-generated D-ATIS"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Sync
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy('datis', datisText, 'D-ATIS text')}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-sky-700 hover:text-sky-800 hover:bg-sky-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedTarget === 'datis' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <textarea
            id="datisOutput"
            rows={7}
            value={datisText}
            onChange={(e) => onChangeDatis(e.target.value)}
            aria-label="D-ATIS text format output"
            placeholder="D-ATIS text will appear here..."
            className="flex-1 min-h-[190px] w-full rounded-lg bg-slate-50 border border-slate-300 text-sky-900 p-3.5 text-sm leading-relaxed font-mono focus:border-sky-600 focus:bg-white resize-y"
          />
        </div>

        {/* ICAO Spoken Voice Script */}
        <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-5 flex flex-col gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
                RTF voice script
              </h2>
              <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                {wordCount} words · {audioDuration > 0 && hasGeneratedAudio ? '' : '~'}
                {estSeconds}s TX
                {isSpokenEdited ? ' · Manual override' : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isSpokenEdited && (
                <button
                  type="button"
                  onClick={onResetSpoken}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors flex items-center gap-1 whitespace-nowrap"
                  title="Restore auto-generated spoken script"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Sync
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy('spoken', spokenText, 'Spoken script')}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-amber-700 hover:text-amber-800 hover:bg-amber-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                {copiedTarget === 'spoken' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <textarea
            id="spokenOutput"
            rows={7}
            value={spokenText}
            onChange={(e) => onChangeSpoken(e.target.value)}
            aria-label="ICAO spoken voice script output"
            placeholder="ICAO spoken radiotelephony script will appear here..."
            className="flex-1 min-h-[190px] w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 p-3.5 text-sm leading-relaxed focus:border-amber-600 focus:bg-white resize-y"
          />
        </div>
      </div>

      {/* Full-Width Kokoro-82M Broadcast Console */}
      <div className="rounded-xl bg-white border border-slate-200 p-4 sm:p-6 space-y-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
              ATIS broadcast console
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Kokoro-82M · Free unlimited HD WAV
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-mono shrink-0">
            {speechStatus === 'LOADING' && (
              <Loader2 className="w-3.5 h-3.5 text-sky-600 animate-spin" aria-hidden="true" />
            )}
            {speechStatus === 'SPEAKING' && (
              <span className="inline-flex items-end gap-0.5 h-3.5" aria-hidden="true">
                <span
                  className="w-0.5 h-full bg-emerald-600 animate-eq-bar"
                  style={{ animationDelay: '0ms' }}
                />
                <span
                  className="w-0.5 h-full bg-emerald-600 animate-eq-bar"
                  style={{ animationDelay: '180ms' }}
                />
                <span
                  className="w-0.5 h-full bg-emerald-600 animate-eq-bar"
                  style={{ animationDelay: '360ms' }}
                />
              </span>
            )}
            <span
              className={
                speechStatus === 'SPEAKING'
                  ? 'text-emerald-700 font-semibold'
                  : speechStatus === 'LOADING'
                  ? 'text-sky-700 font-semibold'
                  : speechStatus === 'PAUSED'
                  ? 'text-amber-700 font-semibold'
                  : 'text-slate-500'
              }
            >
              {speechStatus === 'LOADING'
                ? 'SYNTHESISING'
                : speechStatus === 'SPEAKING'
                ? 'ON AIR'
                : speechStatus === 'PAUSED'
                ? 'HOLD'
                : 'STANDBY'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Voice Parameters */}
          <div className="lg:col-span-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Voice gender
                </span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 border border-slate-200">
                  {(
                    [
                      { id: 'male', label: 'Male' },
                      { id: 'female', label: 'Female' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectGender(opt.id)}
                      aria-pressed={activeGender === opt.id}
                      className={`py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                        activeGender === opt.id
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label
                  htmlFor="studioLangSelect"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  RTF accent
                </label>
                <select
                  id="studioLangSelect"
                  value={studioLanguage}
                  onChange={(e) => onChangeStudioLanguage(e.target.value as StudioLanguage)}
                  className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-xs focus:border-emerald-600 focus:bg-white h-[38px]"
                >
                  {STUDIO_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>
                      {lang.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="studioVoiceSelect"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Voice profile
              </label>
              <div className="flex items-stretch gap-2">
                <select
                  id="studioVoiceSelect"
                  value={studioVoice}
                  onChange={(e) => onChangeStudioVoice(e.target.value as StudioVoice)}
                  className="flex-1 min-w-0 rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2.5 text-sm focus:border-emerald-600 focus:bg-white"
                >
                  {filteredKokoroVoices.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={onPreviewVoice}
                  disabled={speechStatus === 'LOADING'}
                  className="px-3.5 rounded-lg bg-white hover:bg-emerald-50 border border-slate-300 hover:border-emerald-400 disabled:opacity-40 text-xs font-medium text-emerald-700 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  title="Run short RTF voice check using active profile"
                >
                  {speechStatus === 'LOADING' && activeAction === 'preview' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Volume2 className="w-4 h-4" />
                  )}
                  Test TX
                </button>
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <label htmlFor="rateRange" className="text-slate-700 font-medium">
                  TX speed
                </label>
                <span className="font-mono tabular-nums text-amber-700 font-semibold">
                  {rate.toFixed(2)}x
                </span>
              </div>
              <input
                id="rateRange"
                type="range"
                min="0.7"
                max="1.4"
                step="0.05"
                value={Math.max(0.7, Math.min(1.4, rate))}
                onChange={(e) => onChangeRate(parseFloat(e.target.value))}
                className="w-full range-amber"
              />
            </div>

            {modelReady ? (
              <p className="flex items-center gap-1.5 text-xs text-emerald-700">
                <Check className="w-3.5 h-3.5 shrink-0" />
                Voice model cached on this device — TTS works fully offline.
              </p>
            ) : (
              <button
                type="button"
                onClick={onEnsureVoiceModel}
                disabled={speechStatus === 'LOADING'}
                className="w-full px-3 py-2 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-300 text-xs font-medium text-sky-700 inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
                title="Copy the bundled Kokoro voice model into this browser's cache so synthesis works without internet"
              >
                {speechStatus === 'LOADING' && activeAction === 'model' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Download voice model for offline (~98MB, from this device)
              </button>
            )}
          </div>

          {/* Right: Synthesis Status & Playback Controls */}
          <div className="lg:col-span-6 space-y-4">
            {speechStatus === 'LOADING' && !isBatchBusy && (
              <FlightTakeoffLoader
                variant="inline"
                label={synthesisLabel}
                progress={synthesisProgress}
              />
            )}

            {audioDuration > 0 && (speechStatus === 'SPEAKING' || speechStatus === 'PAUSED') && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono tabular-nums text-slate-600">
                  <span>{formatClock(audioCurrentTime)}</span>
                  <span>{formatClock(audioDuration)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={audioDuration}
                  step={0.1}
                  aria-label="Audio playback position"
                  value={Math.min(audioCurrentTime, audioDuration)}
                  onChange={(e) => onSeekAudio(parseFloat(e.target.value))}
                  className="w-full range-emerald"
                />
              </div>
            )}

            {audioError && (
              <div
                className="rounded-lg bg-rose-50 border border-rose-300 p-3 text-xs text-rose-800 space-y-2"
                role="alert"
              >
                <p>{audioError}</p>
                <button
                  type="button"
                  onClick={onPlay}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 underline"
                >
                  Retry synthesis
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={onPlay}
                disabled={playDisabled}
                className="min-h-[44px] px-3 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 disabled:hover:bg-emerald-600 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                {speechStatus === 'LOADING' && activeAction === 'play' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Loading
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-current" />
                    Play
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onPauseResume}
                disabled={speechStatus === 'IDLE' || speechStatus === 'LOADING'}
                className="min-h-[44px] px-3 py-2.5 rounded-lg bg-white hover:bg-amber-50 border border-slate-300 disabled:opacity-40 text-amber-700 font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Pause className="w-4 h-4 fill-current" />
                {speechStatus === 'PAUSED' ? 'Resume' : 'Pause'}
              </button>

              <button
                type="button"
                onClick={onStop}
                disabled={speechStatus === 'IDLE'}
                className="min-h-[44px] px-3 py-2.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-300 disabled:opacity-40 text-rose-700 font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                Stop
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200">
              <button
                type="button"
                onClick={onToggleLoop}
                aria-pressed={loopEnabled}
                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  loopEnabled
                    ? 'bg-sky-50 border-sky-300 text-sky-700'
                    : 'bg-white border-slate-300 text-slate-600 hover:text-slate-900'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                Repeat TX {loopEnabled ? 'on' : 'off'}
              </button>

              <span className="text-xs text-slate-500 font-mono">
                {hasGeneratedAudio ? 'WAV cached for download' : 'Click Play or Generate WAV'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
