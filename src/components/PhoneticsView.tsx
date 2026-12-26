import { useMemo, useState } from 'react';
import { Search, Volume2 } from 'lucide-react';
import {
  ICAO_DIGITS,
  NATO_PHONETIC,
  RCR_CODES,
  WX_DICT,
} from '../data/aviationData';

function speakPhrase(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 0.92;
    utter.lang = 'en-GB';
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore browser TTS unavailability
  }
}

export function PhoneticsView() {
  const [search, setSearch] = useState('');
  const q = search.trim().toLowerCase();

  const filteredNato = useMemo(
    () =>
      Object.entries(NATO_PHONETIC).filter(
        ([letter, word]) =>
          !q || letter.toLowerCase().includes(q) || word.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredDigits = useMemo(
    () =>
      Object.entries(ICAO_DIGITS).filter(
        ([digit, spoken]) => !q || digit.includes(q) || spoken.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredWx = useMemo(
    () =>
      Object.entries(WX_DICT).filter(
        ([code, meaning]) =>
          !q || code.toLowerCase().includes(q) || meaning.toLowerCase().includes(q)
      ),
    [q]
  );

  const filteredRcr = useMemo(
    () =>
      RCR_CODES.filter(
        (rc) =>
          !q ||
          rc.val.includes(q) ||
          rc.brakingAction.toLowerCase().includes(q) ||
          rc.description.toLowerCase().includes(q)
      ),
    [q]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight font-mono uppercase">
            ICAO RTF reference
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Standard ICAO Annex 10 phraseology · Click any item to hear pronunciation
          </p>
        </div>

        <div className="relative w-full sm:max-w-xs">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter letters, MET, RWYCC..."
            aria-label="Filter ICAO RTF reference"
            className="w-full rounded-lg bg-white border border-slate-300 text-slate-900 pl-9 pr-3 py-2 text-sm focus:border-sky-600"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* NATO Phonetic Alphabet */}
        <section className="lg:col-span-7 rounded-xl bg-white border border-slate-200 p-5 space-y-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
            ATIS designators (A–Z)
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-4 gap-y-2 text-sm">
            {filteredNato.map(([letter, word]) => (
              <button
                key={letter}
                type="button"
                onClick={() => speakPhrase(word)}
                className="flex items-center justify-between py-1.5 px-1.5 -mx-1.5 rounded border-b border-slate-100 hover:bg-slate-50 transition-colors text-left group"
                title={`Pronounce ${word}`}
              >
                <span className="font-mono font-semibold text-sky-700">{letter}</span>
                <span className="text-slate-800 inline-flex items-center gap-1">
                  {word}
                  <Volume2 className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Digits & Weather Dictionary */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
              Radiotelephony numerals (0–9)
            </h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
              {filteredDigits.map(([digit, spoken]) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => speakPhrase(spoken)}
                  className="flex items-center justify-between py-1 px-1.5 -mx-1.5 rounded border-b border-slate-100 hover:bg-slate-50 transition-colors group"
                  title={`Pronounce ${spoken}`}
                >
                  <span className="font-mono tabular-nums font-semibold text-amber-700">
                    {digit}
                  </span>
                  <span className="text-slate-800 inline-flex items-center gap-1">
                    {spoken}
                    <Volume2 className="w-3 h-3 text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="rounded-xl bg-white border border-slate-200 p-5 space-y-3 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
              MET abbreviations
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
              {filteredWx.map(([code, meaning]) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => speakPhrase(meaning)}
                  className="flex items-baseline justify-between gap-2 py-1 px-1.5 -mx-1.5 rounded border-b border-slate-100 hover:bg-slate-50 transition-colors text-left"
                  title={`Pronounce ${meaning}`}
                >
                  <span className="font-mono font-semibold text-emerald-700 shrink-0">
                    {code}
                  </span>
                  <span className="text-slate-600 text-xs text-right">{meaning}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* GRF RCR Code Table */}
      <section className="rounded-xl bg-white border border-slate-200 overflow-hidden shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-900 font-mono">
            GRF runway condition codes (RWYCC)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-2.5 px-3 sm:px-5">RWYCC</th>
                <th className="py-2.5 px-3 sm:px-5">Braking action</th>
                <th className="py-2.5 px-3 sm:px-5">Typical runway surface</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-sm">
              {filteredRcr.map((rc) => (
                <tr key={rc.val} className="hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 px-3 sm:px-5 font-mono tabular-nums font-semibold text-amber-700">
                    {rc.val}
                  </td>
                  <td className="py-2.5 px-3 sm:px-5 text-slate-900 font-medium">{rc.brakingAction}</td>
                  <td className="py-2.5 px-3 sm:px-5 text-slate-600">{rc.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
