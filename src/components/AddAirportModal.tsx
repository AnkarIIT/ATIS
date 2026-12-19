import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { Airport } from '../types/atis';

interface AddAirportModalProps {
  open: boolean;
  onClose: () => void;
  onSave: (airport: Airport) => void;
}

export function AddAirportModal({ open, onClose, onSave }: AddAirportModalProps) {
  const [icao, setIcao] = useState('');
  const [freq, setFreq] = useState('');
  const [spokenName, setSpokenName] = useState('');
  const [airportTitle, setAirportTitle] = useState('');
  const [runwaysInput, setRunwaysInput] = useState('');
  const [error, setError] = useState('');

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
    const cleanFreq = freq.trim() || '126.000';
    const rwys = runwaysInput
      .split(',')
      .map((r) => r.trim().toUpperCase())
      .filter(Boolean);

    if (cleanIcao.length < 3) {
      setError('Enter a valid 3 to 4 character ICAO indicator.');
      return;
    }
    if (!cleanName) {
      setError('Enter the aerodrome callsign / spoken name.');
      return;
    }
    if (rwys.length === 0) {
      setError('Enter at least one runway designator (comma-separated).');
      return;
    }

    const displaySuffix = airportTitle.trim() ? ` — ${airportTitle.trim()}` : '';
    onSave({
      icao: cleanIcao,
      displayName: `${cleanName} (${cleanIcao})${displaySuffix}`,
      spokenName: cleanName,
      freq: cleanFreq.toUpperCase().includes('MHZ') ? cleanFreq : `${cleanFreq} MHz`,
      runways: Array.from(new Set(rwys)),
      isCustom: true,
    });

    setIcao('');
    setFreq('');
    setSpokenName('');
    setAirportTitle('');
    setRunwaysInput('');
    setError('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-airport-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[#111820] border border-[#253242] p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-5">
          <h2 id="add-airport-title" className="text-sm font-semibold uppercase tracking-wider text-white font-mono">
            Add aerodrome station
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="newIcao" className="block text-xs font-medium text-slate-300 mb-1.5">
                ICAO code
              </label>
              <input
                id="newIcao"
                type="text"
                maxLength={4}
                value={icao}
                onChange={(e) => {
                  setIcao(e.target.value);
                  setError('');
                }}
                placeholder="VABB"
                className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm font-mono uppercase focus:border-sky-400"
                autoFocus
              />
            </div>

            <div>
              <label htmlFor="newFreq" className="block text-xs font-medium text-slate-300 mb-1.5">
                ATIS frequency (MHz)
              </label>
              <input
                id="newFreq"
                type="text"
                value={freq}
                onChange={(e) => setFreq(e.target.value)}
                placeholder="126.400"
                className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm font-mono tabular-nums focus:border-sky-400"
              />
            </div>
          </div>

          <div>
            <label htmlFor="newName" className="block text-xs font-medium text-slate-300 mb-1.5">
              Callsign / aerodrome name
            </label>
            <input
              id="newName"
              type="text"
              value={spokenName}
              onChange={(e) => {
                setSpokenName(e.target.value);
                setError('');
              }}
              placeholder="Mumbai"
              className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm focus:border-sky-400"
            />
          </div>

          <div>
            <label htmlFor="newTitle" className="block text-xs font-medium text-slate-300 mb-1.5">
              Facility name (optional)
            </label>
            <input
              id="newTitle"
              type="text"
              value={airportTitle}
              onChange={(e) => setAirportTitle(e.target.value)}
              placeholder="Chhatrapati Shivaji Maharaj Intl"
              className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm focus:border-sky-400"
            />
          </div>

          <div>
            <label htmlFor="newRunways" className="block text-xs font-medium text-slate-300 mb-1.5">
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
              placeholder="09, 27, 14, 32"
              className="w-full rounded-lg bg-[#0b1117] border border-[#253242] text-slate-100 px-3 py-2 text-sm font-mono uppercase focus:border-sky-400"
            />
          </div>

          {error && (
            <p className="text-xs text-rose-400" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-sm font-semibold text-slate-950 transition-colors whitespace-nowrap shrink-0"
            >
              Save station
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
