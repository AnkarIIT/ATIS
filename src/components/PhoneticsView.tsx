import {
  ICAO_DIGITS,
  NATO_PHONETIC,
  RCR_CODES,
  WX_DICT,
} from '../data/aviationData';

export function PhoneticsView() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-white tracking-tight font-mono uppercase">
          ICAO RTF reference
        </h1>
        <p className="text-sm text-slate-400 mt-1">
          Standard ICAO Annex 10 phraseology applied during D-ATIS uplink to RTF conversion
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* NATO Phonetic Alphabet */}
        <section className="lg:col-span-7 rounded-xl bg-[#111820] border border-[#1f2a37] p-5 space-y-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
            ATIS designators (A–Z)
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-4 gap-y-2 text-sm">
            {Object.entries(NATO_PHONETIC).map(([letter, word]) => (
              <div
                key={letter}
                className="flex items-baseline justify-between py-1.5 border-b border-[#1f2a37]"
              >
                <span className="font-mono font-semibold text-sky-300">{letter}</span>
                <span className="text-slate-200">{word}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Digits & Weather Dictionary */}
        <div className="lg:col-span-5 space-y-5">
          <section className="rounded-xl bg-[#111820] border border-[#1f2a37] p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
              Radiotelephony numerals (0–9)
            </h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
              {Object.entries(ICAO_DIGITS).map(([digit, spoken]) => (
                <div
                  key={digit}
                  className="flex items-baseline justify-between py-1 border-b border-[#1f2a37]"
                >
                  <span className="font-mono tabular-nums font-semibold text-amber-300">
                    {digit}
                  </span>
                  <span className="text-slate-200">{spoken}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl bg-[#111820] border border-[#1f2a37] p-5 space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
              MET abbreviations
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
              {Object.entries(WX_DICT).map(([code, meaning]) => (
                <div
                  key={code}
                  className="flex items-baseline justify-between gap-2 py-1 border-b border-[#1f2a37]"
                >
                  <span className="font-mono font-semibold text-emerald-300">{code}</span>
                  <span className="text-slate-300 text-xs text-right">{meaning}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* GRF RCR Code Table */}
      <section className="rounded-xl bg-[#111820] border border-[#1f2a37] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#1f2a37]">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-white font-mono">
            GRF runway condition codes (RWYCC)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1f2a37] text-xs font-medium text-slate-400">
                <th className="py-2.5 px-5">RWYCC</th>
                <th className="py-2.5 px-5">Braking action</th>
                <th className="py-2.5 px-5">Typical runway surface</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f2a37] text-sm">
              {RCR_CODES.map((rc) => (
                <tr key={rc.val}>
                  <td className="py-2.5 px-5 font-mono tabular-nums font-semibold text-amber-300">
                    {rc.val}
                  </td>
                  <td className="py-2.5 px-5 text-slate-100 font-medium">{rc.brakingAction}</td>
                  <td className="py-2.5 px-5 text-slate-400">{rc.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
