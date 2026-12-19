import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Airport } from '../types/atis';

interface AirportsViewProps {
  airports: Airport[];
  activeIcao: string;
  onSelectAirport: (icao: string) => void;
  onDeleteCustomAirport: (icao: string) => void;
  onOpenAddModal: () => void;
}

export function AirportsView({
  airports,
  activeIcao,
  onSelectAirport,
  onDeleteCustomAirport,
  onOpenAddModal,
}: AirportsViewProps) {
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white tracking-tight font-mono uppercase">
            Aerodrome directory
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {airports.length} ATS stations configured · Local stations stored in browser
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenAddModal}
          className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-sm font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          Add station
        </button>
      </div>

      <div className="rounded-xl bg-[#111820] border border-[#1f2a37] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1f2a37] text-xs font-medium text-slate-400">
                <th className="py-3 px-4">ICAO</th>
                <th className="py-3 px-4">Aerodrome</th>
                <th className="py-3 px-4">ATIS Freq</th>
                <th className="py-3 px-4">Runways</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f2a37] text-sm">
              {airports.map((ap) => {
                const isActive = ap.icao === activeIcao;
                return (
                  <tr
                    key={ap.icao}
                    className="hover:bg-white/[0.02] transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-sky-300 whitespace-nowrap">
                      {ap.icao}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-100 font-medium">{ap.spokenName}</div>
                      <div className="text-xs text-slate-400 truncate max-w-xs">
                        {ap.displayName}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums text-amber-300 whitespace-nowrap">
                      {ap.freq}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-300">
                      {ap.runways.join(', ')}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-400 whitespace-nowrap">
                      {ap.isCustom ? 'Local' : 'Default'}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectAirport(ap.icao)}
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                            isActive
                              ? 'bg-sky-500/15 text-sky-300'
                              : 'text-slate-300 hover:text-white hover:bg-slate-800'
                          }`}
                        >
                          {isActive ? 'Active' : 'Load station'}
                        </button>

                        {ap.isCustom &&
                          (confirmDelete === ap.icao ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  onDeleteCustomAirport(ap.icao);
                                  setConfirmDelete(null);
                                }}
                                className="px-2.5 py-1.5 rounded-md text-xs font-semibold text-rose-300 bg-rose-500/15 hover:bg-rose-500/25 transition-colors"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDelete(null)}
                                className="px-2 py-1.5 rounded-md text-xs text-slate-400 hover:text-slate-200"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDelete(ap.icao)}
                              aria-label={`Remove ${ap.icao}`}
                              className="p-1.5 rounded-md text-slate-400 hover:text-rose-300 hover:bg-slate-800 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
