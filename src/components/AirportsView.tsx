import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Download, Pencil, Search, Trash2, Upload } from 'lucide-react';
import type { Airport } from '../types/atis';

interface AirportsViewProps {
  airports: Airport[];
  activeIcao: string;
  onSelectAirport: (icao: string) => void;
  onEditCustomAirport: (airport: Airport) => void;
  onDeleteCustomAirport: (icao: string) => void;
  onOpenAddModal: () => void;
  onImportCustomAirports: (imported: Airport[]) => void;
}

export function AirportsView({
  airports,
  activeIcao,
  onSelectAirport,
  onEditCustomAirport,
  onDeleteCustomAirport,
  onOpenAddModal,
  onImportCustomAirports,
}: AirportsViewProps) {
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sortedAndFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...airports].sort((a, b) =>
      a.spokenName.localeCompare(b.spokenName, 'en', { sensitivity: 'base' })
    );
    if (!q) return sorted;
    return sorted.filter(
      (ap) =>
        ap.icao.toLowerCase().includes(q) ||
        ap.spokenName.toLowerCase().includes(q) ||
        ap.displayName.toLowerCase().includes(q) ||
        ap.runways.some((r) => r.toLowerCase().includes(q))
    );
  }, [airports, search]);

  const customAirports = useMemo(
    () => airports.filter((a) => a.isCustom),
    [airports]
  );

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(customAirports, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'atis_custom_airports.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const list = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object'
        ? Object.values(parsed as Record<string, unknown>)
        : [];
      const valid: Airport[] = [];
      list.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const ap = item as Partial<Airport>;
        if (
          typeof ap.icao === 'string' &&
          /^[A-Z][A-Z0-9]{3}$/i.test(ap.icao.trim()) &&
          typeof ap.spokenName === 'string' &&
          ap.spokenName.trim() &&
          Array.isArray(ap.runways) &&
          ap.runways.length > 0
        ) {
          const cleanIcao = ap.icao.trim().toUpperCase();
          const cleanName = ap.spokenName.trim();
          const cleanRwys = Array.from(
            new Set(
              ap.runways
                .map((r) => String(r).trim().toUpperCase())
                .filter((r) => /^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/.test(r))
            )
          );
          if (cleanRwys.length > 0) {
            valid.push({
              icao: cleanIcao,
              spokenName: cleanName,
              displayName:
                typeof ap.displayName === 'string' && ap.displayName.trim()
                  ? ap.displayName.trim()
                  : `${cleanName} (${cleanIcao})`,
              freq:
                typeof ap.freq === 'string' && ap.freq.trim()
                  ? ap.freq.trim()
                  : '126.400 MHz',
              runways: cleanRwys,
              isCustom: true,
            });
          }
        }
      });
      if (valid.length === 0) {
        setImportError('No valid airport records found in that JSON file.');
        return;
      }
      onImportCustomAirports(valid);
    } catch {
      setImportError('Unable to read JSON file. Please check formatting.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-white tracking-tight font-mono uppercase">
            Aerodrome directory
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {airports.length} ATS stations configured · Sorted alphabetically (A–Z)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3 py-2 rounded-lg bg-[#111820] hover:bg-slate-800 border border-[#253242] text-xs font-medium text-slate-200 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            disabled={customAirports.length === 0}
            className="px-3 py-2 rounded-lg bg-[#111820] hover:bg-slate-800 border border-[#253242] disabled:opacity-40 text-xs font-medium text-slate-200 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export Local
          </button>
          <button
            type="button"
            onClick={onOpenAddModal}
            className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-sm font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0"
          >
            Add station
          </button>
        </div>
      </div>

      {/* Search bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="relative w-full sm:max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ICAO, city, or runway..."
            aria-label="Search aerodrome directory"
            className="w-full rounded-lg bg-[#111820] border border-[#253242] text-slate-100 pl-9 pr-3 py-2 text-sm focus:border-sky-400"
          />
        </div>
        <span className="text-xs font-mono text-slate-400 tabular-nums">
          Showing {sortedAndFiltered.length} of {airports.length}
        </span>
      </div>

      {importError && (
        <p className="text-xs text-rose-300" role="alert">
          {importError}
        </p>
      )}

      <div className="rounded-xl bg-[#111820] border border-[#1f2a37] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-[#1f2a37] text-xs font-medium text-slate-400">
                <th className="py-3 px-4">ICAO</th>
                <th className="py-3 px-4">Aerodrome (A–Z)</th>
                <th className="py-3 px-4">ATIS Freq</th>
                <th className="py-3 px-4">Runways</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1f2a37] text-sm">
              {sortedAndFiltered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 px-4 text-center text-sm text-slate-400">
                    No matching aerodromes found for &ldquo;{search}&rdquo;.
                  </td>
                </tr>
              ) : (
                sortedAndFiltered.map((ap) => {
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
                        {ap.isCustom ? 'Local' : 'India Default'}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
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

                          {ap.isCustom && (
                            <>
                              <button
                                type="button"
                                onClick={() => onEditCustomAirport(ap)}
                                aria-label={`Edit ${ap.icao}`}
                                className="p-1.5 rounded-md text-slate-400 hover:text-sky-300 hover:bg-slate-800 transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {confirmDelete === ap.icao ? (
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
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
