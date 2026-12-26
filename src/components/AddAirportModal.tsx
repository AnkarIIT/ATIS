import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { Airport } from '../types/atis';

interface AddAirportModalProps {
  open: boolean;
  editingAirport?: Airport | null;
  onClose: () => void;
  onSave: (airport: Airport, originalIcao?: string) => void;
}

const RUNWAY_REGEX = /^(0[1-9]|[12][0-9]|3[0-6])[LRC]?$/;

export function AddAirportModal({
  open,
  editingAirport = null,
  onClose,
  onSave,
}: AddAirportModalProps) {
  const [icao, setIcao] = useState('');
  const [freq, setFreq] = useState('');
  const [spokenName, setSpokenName] = useState('');
  const [airportTitle, setAirportTitle] = useState('');
  const [runwaysInput, setRunwaysInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    if (editingAirport) {
      setIcao(editingAirport.icao);
      setFreq(editingAirport.freq.replace(/\s*MHZ$/i, '').trim());
      setSpokenName(editingAirport.spokenName);
      const parts = editingAirport.displayName.split('—');
      setAirportTitle(parts.length > 1 ? parts.slice(1).join('—').trim() : '');
      setRunwaysInput(editingAirport.runways.join(', '));
    } else {
      setIcao('');
      setFreq('');
      setSpokenName('');
      setAirportTitle('');
      setRunwaysInput('');
    }
    setError('');
  }, [open, editingAirport]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleanIcao = icao.trim().toUpperCase();
    const cleanName = spokenName.trim();
    const rawFreq = freq.trim().replace(/\s*MHZ$/i, '') || '126.400';
    const rwys = runwaysInput
      .split(',')
      .map((r) => r.trim().toUpperCase())
      .filter(Boolean);

    if (!/^[A-Z][A-Z0-9]{3}$/.test(cleanIcao)) {
      setError('Enter a valid 4-character ICAO indicator (e.g. VABB, VOHS).');
      return;
    }
    if (!cleanName) {
      setError('Enter the aerodrome callsign / city name.');
      return;
    }
    const freqNum = Number(rawFreq);
    if (!/^\d{3}(?:\.\d{1,3})?$/.test(rawFreq) || Number.isNaN(freqNum) || freqNum < 108 || freqNum > 137) {
      setError('Enter a valid VHF/VOR ATIS frequency between 108.000 and 137.000 MHz.');
      return;
    }
    if (rwys.length === 0) {
      setError('Enter at least one runway designator (comma-separated, e.g. 09R, 27L).');
      return;
    }
    const invalidRwy = rwys.find((r) => !RUNWAY_REGEX.test(r));
    if (invalidRwy) {
      setError(
        `Invalid runway designator "${invalidRwy}". Use 01–36 with optional L, R, or C (e.g. 09, 27L).`
      );
      return;
    }

    const formattedFreq = `${freqNum.toFixed(3)} MHz`;
    const displaySuffix = airportTitle.trim() ? ` — ${airportTitle.trim()}` : '';
    onSave(
      {
        icao: cleanIcao,
        displayName: `${cleanName} (${cleanIcao})${displaySuffix}`,
        spokenName: cleanName,
        freq: formattedFreq,
        runways: Array.from(new Set(rwys)),
        isCustom: true,
      },
      editingAirport?.icao
    );

    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-airport-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-xl p-5 sm:p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2
            id="add-airport-title"
            className="text-sm font-semibold uppercase tracking-wider text-slate-900 font-mono"
          >
            {editingAirport ? `Edit station · ${editingAirport.icao}` : 'Add aerodrome station'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-500 hover:text-slate-900 hover:bg-slate-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="newIcao" className="block text-xs font-medium text-slate-700 mb-1.5">
                ICAO code
              </label>
              <input
                id="newIcao"
                type="text"
                maxLength={4}
                value={icao}
                onChange={(e) => {
                  setIcao(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                  setError('');
                }}
                placeholder="VABB"
                className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono uppercase focus:border-sky-600 focus:bg-white"
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="newFreq" className="block text-xs font-medium text-slate-700 mb-1.5">
                ATIS frequency (MHz)
              </label>
              <input
                id="newFreq"
                type="text"
                value={freq}
                onChange={(e) => {
                  setFreq(e.target.value);
                  setError('');
                }}
                placeholder="126.400"
                className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono tabular-nums focus:border-sky-600 focus:bg-white"
              />
            </div>
          </div>

          <div>
            <label htmlFor="newName" className="block text-xs font-medium text-slate-700 mb-1.5">
              Callsign / city name
            </label>
            <input
              id="newName"
              type="text"
              value={spokenName}
              onChange={(e) => {
                setSpokenName(e.target.value);
                setError('');
              }}
              placeholder="Dehradun"
              className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm focus:border-sky-600 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="newTitle" className="block text-xs font-medium text-slate-700 mb-1.5">
              Facility name (optional)
            </label>
            <input
              id="newTitle"
              type="text"
              value={airportTitle}
              onChange={(e) => setAirportTitle(e.target.value)}
              placeholder="Jolly Grant Airport"
              className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm focus:border-sky-600 focus:bg-white"
            />
          </div>

          <div>
            <label htmlFor="newRunways" className="block text-xs font-medium text-slate-700 mb-1.5">
              Runway designators (comma-separated)
            </label>
            <input
              id="newRunways"
              type="text"
              value={runwaysInput}
              onChange={(e) => {
                setRunwaysInput(e.target.value);
                setError('');
              }}
              placeholder="08, 26"
              className="w-full rounded-lg bg-slate-50 border border-slate-300 text-slate-900 px-3 py-2 text-sm font-mono uppercase focus:border-sky-600 focus:bg-white"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-600 font-medium" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            >
              {editingAirport ? 'Update station' : 'Save station'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
