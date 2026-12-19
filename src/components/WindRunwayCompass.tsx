import {
  calculateWindComponents,
  runwayToHeadingDegrees,
} from '../utils/atisFormatter';

interface WindRunwayCompassProps {
  runway: string;
  windDir: number;
  windSpeed: number;
}

export function WindRunwayCompass({
  runway,
  windDir,
  windSpeed,
}: WindRunwayCompassProps) {
  const rwyHeading = runwayToHeadingDegrees(runway);
  const { headwind, crosswind, crosswindSide } = calculateWindComponents(
    rwyHeading,
    windDir,
    windSpeed
  );

  const windDirStr = String(Math.max(0, Math.min(360, Math.round(windDir)))).padStart(3, '0');
  const hwLabel =
    windSpeed === 0
      ? 'Calm'
      : headwind > 0
      ? `${headwind} kt headwind`
      : headwind < 0
      ? `${Math.abs(headwind)} kt tailwind`
      : 'No headwind';

  const xwLabel =
    windSpeed === 0 || crosswind === 0
      ? 'No crosswind'
      : `${crosswind} kt from ${crosswindSide === 'R' ? 'right' : 'left'}`;

  return (
    <div className="flex items-center gap-4 pt-3 border-t border-[#1f2a37]">
      <div className="shrink-0">
        <svg
          width="88"
          height="88"
          viewBox="0 0 100 100"
          className="block"
          aria-label={`Compass rose showing runway ${runway} and wind ${windDirStr} degrees at ${windSpeed} knots`}
        >
          {/* Outer ring */}
          <circle cx="50" cy="50" r="44" fill="#0d141c" stroke="#253242" strokeWidth="1.25" />
          <circle cx="50" cy="50" r="36" fill="none" stroke="#1b2532" strokeWidth="1" strokeDasharray="2 3" />

          {/* Cardinal ticks */}
          <line x1="50" y1="6" x2="50" y2="13" stroke="#64748b" strokeWidth="1.5" />
          <line x1="50" y1="87" x2="50" y2="94" stroke="#475569" strokeWidth="1.2" />
          <line x1="6" y1="50" x2="13" y2="50" stroke="#475569" strokeWidth="1.2" />
          <line x1="87" y1="50" x2="94" y2="50" stroke="#475569" strokeWidth="1.2" />

          {/* Cardinal labels */}
          <text x="50" y="21" textAnchor="middle" fill="#94a3b8" fontSize="8" fontFamily="IBM Plex Mono, monospace" fontWeight="600">
            N
          </text>
          <text x="50" y="84" textAnchor="middle" fill="#64748b" fontSize="7.5" fontFamily="IBM Plex Mono, monospace">
            S
          </text>
          <text x="19" y="52.5" textAnchor="middle" fill="#64748b" fontSize="7.5" fontFamily="IBM Plex Mono, monospace">
            W
          </text>
          <text x="81" y="52.5" textAnchor="middle" fill="#64748b" fontSize="7.5" fontFamily="IBM Plex Mono, monospace">
            E
          </text>

          {/* Active runway strip aligned to magnetic heading */}
          <g transform={`rotate(${rwyHeading} 50 50)`}>
            <rect x="46.5" y="22" width="7" height="56" rx="1" fill="#1e293b" stroke="#f59e0b" strokeWidth="1" />
            <line x1="50" y1="26" x2="50" y2="74" stroke="#fbbf24" strokeWidth="0.9" strokeDasharray="3 3" opacity="0.7" />
          </g>

          {/* Wind vector arrow pointing from wind direction toward center */}
          {windSpeed > 0 ? (
            <g transform={`rotate(${windDir} 50 50)`}>
              <line x1="50" y1="9" x2="50" y2="33" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
              <polygon points="50,38 45.5,29 54.5,29" fill="#38bdf8" />
            </g>
          ) : (
            <circle cx="50" cy="50" r="4" fill="#10b981" opacity="0.85" />
          )}

          {/* Center hub */}
          <circle cx="50" cy="50" r="2.2" fill="#e2e8f0" />
        </svg>
      </div>

      <div className="min-w-0 space-y-1 text-xs">
        <div className="font-medium text-slate-200">
          Runway <span className="font-mono tabular-nums text-amber-300">{runway}</span> heading{' '}
          <span className="font-mono tabular-nums text-slate-300">
            {String(rwyHeading).padStart(3, '0')}°
          </span>
        </div>
        <div className="text-slate-400">
          Wind vector{' '}
          <span className="font-mono tabular-nums text-sky-300">
            {windSpeed === 0 ? 'CALM' : `${windDirStr}° / ${String(windSpeed).padStart(2, '0')} KT`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-slate-400 font-mono tabular-nums">
          <span>{hwLabel}</span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span>{xwLabel}</span>
        </div>
      </div>
    </div>
  );
}
