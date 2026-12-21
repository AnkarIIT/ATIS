import { DEPTH_CONTAMINANTS } from '../data/aviationData';
import type { RcrThird } from '../types/atis';

interface RunwayConditionStripProps {
  runway: string;
  thirds: [RcrThird, RcrThird, RcrThird];
}

const ZONE_LABELS = ['TDZ (1st)', 'MID (2nd)', 'STOP END (3rd)'];

function getCodeTone(code: string): { bar: string; text: string; label: string } {
  switch (code) {
    case '6':
      return { bar: 'bg-emerald-600', text: 'text-emerald-700', label: 'Dry' };
    case '5':
      return { bar: 'bg-emerald-500', text: 'text-emerald-700', label: 'Good' };
    case '4':
      return { bar: 'bg-sky-500', text: 'text-sky-700', label: 'Good–Med' };
    case '3':
      return { bar: 'bg-amber-500', text: 'text-amber-700', label: 'Medium' };
    case '2':
      return { bar: 'bg-orange-500', text: 'text-orange-700', label: 'Med–Poor' };
    case '1':
      return { bar: 'bg-rose-500', text: 'text-rose-700', label: 'Poor' };
    case '0':
    default:
      return { bar: 'bg-rose-600', text: 'text-rose-700', label: 'Nil' };
  }
}

export function RunwayConditionStrip({ runway, thirds }: RunwayConditionStripProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs text-slate-600">
        <span>
          Runway <span className="font-mono font-semibold text-amber-700">{runway}</span> surface profile
        </span>
        <span className="font-mono tabular-nums font-semibold text-slate-800">
          {thirds.map((t) => t.code).join('/')}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {thirds.map((third, idx) => {
          const tone = getCodeTone(third.code);
          const hasDepth = DEPTH_CONTAMINANTS.has(third.contam) && third.depth.trim() !== '';
          return (
            <div key={ZONE_LABELS[idx]} className="space-y-1.5">
              <div className={`h-2 rounded-xs ${tone.bar} transition-colors duration-150`} />
              <div className="flex items-baseline justify-between gap-1 text-[11px]">
                <span className="text-slate-600 truncate">{ZONE_LABELS[idx]}</span>
                <span className={`font-mono tabular-nums font-semibold shrink-0 ${tone.text}`}>
                  {third.code} · {tone.label}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-500 truncate">
                {third.cov} · {third.contam}
                {hasDepth ? ` ${third.depth.padStart(2, '0')}MM` : ''}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
