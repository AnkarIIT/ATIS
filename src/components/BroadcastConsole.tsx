import {
  Check,
  Copy,
  Download,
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
import type {
  SpeechStatus,
  StudioLanguage,
  StudioVoice,
  VoiceGender,
} from '../types/atis';
import { FlightTakeoffLoader } from './FlightTakeoffLoader';

interface BroadcastConsoleProps {
  datisText: string;
  spokenText: string;
  isDatisEdited: boolean;
  isSpokenEdited: boolean;
  onChangeDatis: (val: string) => void;
  onChangeSpoken: (val: string) => void;
  onResetDatis: () => void;
  onResetSpoken: () => void;
  onCopy: (text: string, label: string) => void;
  studioVoice: StudioVoice;
  onChangeStudioVoice: (voice: StudioVoice) => void;
  studioLanguage: StudioLanguage;
  onChangeStudioLanguage: (lang: StudioLanguage) => void;
  synthesisLabel: string;
  synthesisProgress: number | null;
  hasGeneratedAudio: boolean;
  onDownloadAudio: () => void;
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
}

export function BroadcastConsole({
  datisText,
  spokenText,
  isDatisEdited,
  isSpokenEdited,
  onChangeDatis,
  onChangeSpoken,
  onResetDatis,
  onResetSpoken,
  onCopy,
  studioVoice,
  onChangeStudioVoice,
  studioLanguage,
  onChangeStudioLanguage,
  synthesisLabel,
  synthesisProgress,
  hasGeneratedAudio,
  onDownloadAudio,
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
  const estSeconds = wordCount > 0 ? Math.max(1, Math.round(wordCount / (2.5 * rate))) : 0;
  const playDisabled = speechStatus === 'LOADING' || !spokenText.trim();

  const activeGender: VoiceGender =
    STUDIO_VOICES.find((v) => v.value === studioVoice)?.gender ?? 'male';
  const filteredVoices = STUDIO_VOICES.filter(
    (v) => v.gender === activeGender && v.language === studioLanguage
  );

  const handleSelectGender = (gender: VoiceGender) => {
    if (gender === activeGender) return;
    const match =
      STUDIO_VOICES.find(
        (v) => v.gender === gender && v.language === studioLanguage
      ) ?? STUDIO_VOICES.find((v) => v.gender === gender);
    if (match) {
      onChangeStudioVoice(match.value);
    }
  };

  const handleSelectLanguage = (lang: StudioLanguage) => {
    onChangeStudioLanguage(lang);
    const match =
      STUDIO_VOICES.find((v) => v.gender === activeGender && v.language === lang) ??
      STUDIO_VOICES.find((v) => v.language === lang);
    if (match) {
      onChangeStudioVoice(match.value);
    }
  };

  return (
    <div className="space-y-4 lg:sticky lg:top-6">
      {/* D-ATIS & Spoken Outputs Panel */}
      <div className="rounded-xl bg-[#111820] border border-[#1f2a37] divide-y divide-[#1f2a37]">
        {/* D-ATIS Text Format */}
        <div className="p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
                D-ATIS uplink message
              </h2>
              <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                {datisText.length} chars
                {isDatisEdited ? ' · Manual override' : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isDatisEdited && (
                <button
                  type="button"
                  onClick={onResetDatis}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors flex items-center gap-1 whitespace-nowrap"
                  title="Restore auto-generated D-ATIS"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Sync
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy('datis', datisText, 'D-ATIS text')}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-sky-300 hover:text-sky-200 hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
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
            rows={4}
            value={datisText}
            onChange={(e) => onChangeDatis(e.target.value)}
            aria-label="D-ATIS text format output"
            placeholder="D-ATIS text will appear here..."
            className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-sky-300 p-3 text-xs leading-relaxed font-mono focus:border-sky-400 resize-y"
          />
        </div>

        {/* ICAO Spoken Voice Script */}
        <div className="p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
                RTF voice script
              </h2>
              <p className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                {wordCount} words · ~{estSeconds}s TX
                {isSpokenEdited ? ' · Manual override' : ''}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {isSpokenEdited && (
                <button
                  type="button"
                  onClick={onResetSpoken}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors flex items-center gap-1 whitespace-nowrap"
                  title="Restore auto-generated spoken script"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Sync
                </button>
              )}
              <button
                type="button"
                onClick={() => handleCopy('spoken', spokenText, 'Spoken script')}
                className="px-2.5 py-1.5 rounded-md text-xs font-medium text-amber-300 hover:text-amber-200 hover:bg-slate-800 transition-colors flex items-center gap-1.5 whitespace-nowrap"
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
            rows={6}
            value={spokenText}
            onChange={(e) => onChangeSpoken(e.target.value)}
            aria-label="ICAO spoken voice script output"
            placeholder="ICAO spoken radiotelephony script will appear here..."
            className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 p-3 text-sm leading-relaxed focus:border-amber-400 resize-y"
          />
        </div>
      </div>

      {/* Voice Broadcast Console */}
      <div className="rounded-xl bg-[#111820] border border-[#1f2a37] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
              ATIS broadcast console
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Kokoro-82M · Free unlimited HD WAV
            </p>
          </div>

          {/* Real audio playback state indicator paired with text label */}
          <div className="flex items-center gap-2 text-xs font-mono shrink-0">
            {speechStatus === 'LOADING' && (
              <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" aria-hidden="true" />
            )}
            {speechStatus === 'SPEAKING' && (
              <span className="inline-flex items-end gap-0.5 h-3.5" aria-hidden="true">
                <span className="w-0.5 h-full bg-emerald-400 animate-eq-bar" style={{ animationDelay: '0ms' }} />
                <span className="w-0.5 h-full bg-emerald-400 animate-eq-bar" style={{ animationDelay: '180ms' }} />
                <span className="w-0.5 h-full bg-emerald-400 animate-eq-bar" style={{ animationDelay: '360ms' }} />
              </span>
            )}
            <span
              className={
                speechStatus === 'SPEAKING'
                  ? 'text-emerald-400 font-semibold'
                  : speechStatus === 'LOADING'
                  ? 'text-sky-300 font-semibold'
                  : speechStatus === 'PAUSED'
                  ? 'text-amber-300 font-semibold'
                  : 'text-slate-400'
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

        {speechStatus === 'LOADING' && (
          <FlightTakeoffLoader
            variant="inline"
            label={synthesisLabel}
            progress={synthesisProgress}
          />
        )}

        <div className="space-y-3">
          {/* Male / Female toggle + US / UK Accent */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-medium text-slate-300 mb-1.5">
                Voice gender
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0b1117] border border-[#253242]">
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
                        ? 'bg-emerald-500 text-slate-950'
                        : 'text-slate-400 hover:text-slate-200'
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
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                RTF accent
              </label>
              <select
                id="studioLangSelect"
                value={studioLanguage}
                onChange={(e) =>
                  handleSelectLanguage(e.target.value as StudioLanguage)
                }
                className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-xs focus:border-emerald-400 h-[38px]"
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
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Voice profile
            </label>
            <div className="flex items-stretch gap-2">
              <select
                id="studioVoiceSelect"
                value={studioVoice}
                onChange={(e) => onChangeStudioVoice(e.target.value as StudioVoice)}
                className="flex-1 min-w-0 rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2.5 text-sm focus:border-emerald-400"
              >
                {filteredVoices.map((v) => (
                  <option key={v.value} value={v.value}>
                    {v.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={onPreviewVoice}
                disabled={speechStatus === 'LOADING'}
                className="px-3 rounded-lg bg-[#0b1117] hover:bg-slate-800 border border-[#253242] disabled:opacity-40 text-xs font-medium text-emerald-300 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                title="Run short RTF voice check using active profile"
              >
                <Volume2 className="w-4 h-4" />
                Test TX
              </button>
            </div>
          </div>

          {/* Playback Speed */}
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="rateRange" className="text-slate-300 font-medium">
                TX speed
              </label>
              <span className="font-mono tabular-nums text-amber-300 font-semibold">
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

          {audioError && (
            <div
              className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200 space-y-2"
              role="alert"
            >
              <p>{audioError}</p>
              <button
                type="button"
                onClick={onPlay}
                className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 underline"
              >
                Retry synthesis
              </button>
            </div>
          )}
        </div>

        {/* Playback Controls */}
        <div className="grid grid-cols-3 gap-2 pt-1">
          <button
            type="button"
            onClick={onPlay}
            disabled={playDisabled}
            className="min-h-[42px] px-3 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 disabled:hover:bg-emerald-500 text-slate-950 font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            {speechStatus === 'LOADING' ? (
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
            className="min-h-[42px] px-3 py-2.5 rounded-lg bg-[#0b1117] hover:bg-slate-800 border border-[#253242] disabled:opacity-40 text-amber-300 font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Pause className="w-4 h-4 fill-current" />
            {speechStatus === 'PAUSED' ? 'Resume' : 'Pause'}
          </button>

          <button
            type="button"
            onClick={onStop}
            disabled={speechStatus === 'IDLE'}
            className="min-h-[42px] px-3 py-2.5 rounded-lg bg-[#0b1117] hover:bg-slate-800 border border-[#253242] disabled:opacity-40 text-rose-300 font-semibold text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Stop
          </button>
        </div>

        {/* Continuous Loop & Download Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-[#1f2a37]">
          <button
            type="button"
            onClick={onToggleLoop}
            aria-pressed={loopEnabled}
            className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              loopEnabled
                ? 'bg-sky-500/15 border-sky-500/50 text-sky-300'
                : 'bg-[#0b1117] border-[#253242] text-slate-400 hover:text-slate-200'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            Repeat TX {loopEnabled ? 'on' : 'off'}
          </button>

          <button
            type="button"
            onClick={onDownloadAudio}
            disabled={!hasGeneratedAudio}
            className="px-3 py-1.5 rounded-md text-xs font-medium border border-[#253242] bg-[#0b1117] text-slate-200 hover:text-white hover:border-slate-500 disabled:opacity-40 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export WAV
          </button>
        </div>
      </div>
    </div>
  );
}
