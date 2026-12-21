import {
  calculateWindComponents,
  getOppositeRunway,
  runwayToHeadingDegrees,
} from '../utils/atisFormatter';

interface WindRunwayCompassProps {
  runway: string;
  windDir: number;
  windSpeed: number;
  windGust?: string;
  windVariable?: boolean;
}

export function WindRunwayCompass({
  runway,
  windDir,
  windSpeed,
  windGust,
  windVariable,
}: WindRunwayCompassProps) {
  const rwyHeading = runwayToHeadingDegrees(runway);
  const oppositeRwy = getOppositeRunway(runway);
  const effectiveWindDir =
    windSpeed > 0 && windDir === 0 && !windVariable ? 360 : windDir;
  const { headwind, crosswind, crosswindSide } = windVariable
    ? { headwind: 0, crosswind: 0, crosswindSide: '' as const }
    : calculateWindComponents(rwyHeading, effectiveWindDir, windSpeed);

  const windDirStr = String(Math.max(0, Math.min(360, Math.round(effectiveWindDir)))).padStart(
    3,
    '0'
  );
  const gustNum = parseInt((windGust ?? '').trim(), 10);
  const gustLabel =
    windSpeed > 0 && !Number.isNaN(gustNum) && gustNum > windSpeed
      ? ` G${String(gustNum).padStart(2, '0')}`
      : '';

  const hwLabel =
    windSpeed === 0
      ? 'Calm'
      : windVariable
      ? 'Variable direction'
      : headwind > 0
      ? `${headwind} kt headwind`
      : headwind < 0
      ? `${Math.abs(headwind)} kt tailwind`
      : 'No headwind';

  const xwLabel =
    windSpeed === 0 || windVariable || crosswind === 0
      ? windVariable
        ? 'Check wind cone'
        : 'No crosswind'
      : `${crosswind} kt from ${crosswindSide === 'R' ? 'right' : 'left'}`;

  return (
    <div className="flex items-center gap-4 pt-3 border-t border-slate-200">
      <div className="shrink-0">
        <svg
          width="96"
          height="96"
          viewBox="0 0 100 100"
          className="block"
          aria-label={`Compass rose showing runway ${runway} and wind ${
            windVariable ? 'variable' : `${windDirStr} degrees`
          } at ${windSpeed} knots`}
        >
          {/* Outer ring */}
          <circle cx="50" cy="50" r="45" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.25" />
          <circle
            cx="50"
            cy="50"
            r="36"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="1"
            strokeDasharray="2 3"
          />

          {/* Cardinal ticks */}
          <line x1="50" y1="5" x2="50" y2="12" stroke="#334155" strokeWidth="1.5" />
          <line x1="50" y1="88" x2="50" y2="95" stroke="#94a3b8" strokeWidth="1.2" />
          <line x1="5" y1="50" x2="12" y2="50" stroke="#94a3b8" strokeWidth="1.2" />
          <line x1="88" y1="50" x2="95" y2="50" stroke="#94a3b8" strokeWidth="1.2" />

          {/* Cardinal labels */}
          <text
            x="50"
            y="20"
            textAnchor="middle"
            fill="#0f172a"
            fontSize="7.5"
            fontFamily="IBM Plex Mono, monospace"
            fontWeight="700"
          >
            N
          </text>
          <text
            x="50"
            y="84.5"
            textAnchor="middle"
            fill="#64748b"
            fontSize="7"
            fontFamily="IBM Plex Mono, monospace"
          >
            S
          </text>
          <text
            x="18.5"
            y="52.5"
            textAnchor="middle"
            fill="#64748b"
            fontSize="7"
            fontFamily="IBM Plex Mono, monospace"
          >
            W
          </text>
          <text
            x="81.5"
            y="52.5"
            textAnchor="middle"
            fill="#64748b"
            fontSize="7"
            fontFamily="IBM Plex Mono, monospace"
          >
            E
          </text>

          {/* Active runway strip aligned to magnetic heading */}
          <g transform={`rotate(${rwyHeading} 50 50)`}>
            <rect
              x="46"
              y="22"
              width="8"
              height="56"
              rx="1"
              fill="#1e293b"
              stroke="#d97706"
              strokeWidth="1"
            />
            <line
              x1="50"
              y1="26"
              x2="50"
              y2="74"
              stroke="#fbbf24"
              strokeWidth="0.9"
              strokeDasharray="3 3"
              opacity="0.85"
            />
            {/* Active threshold arrow marker */}
            <polygon points="50,24 47.4,28.5 52.6,28.5" fill="#fbbf24" />
            <text
              x="50"
              y="76"
              textAnchor="middle"
              fill="#fef3c7"
              fontSize="5.3"
              fontFamily="IBM Plex Mono, monospace"
              fontWeight="700"
            >
              {runway}
            </text>
            {oppositeRwy && (
              <text
                x="50"
                y="34"
                textAnchor="middle"
                fill="#cbd5e1"
                fontSize="4.6"
                fontFamily="IBM Plex Mono, monospace"
                transform="rotate(180 50 32.5)"
              >
                {oppositeRwy}
              </text>
            )}
          </g>

          {/* Wind vector arrow pointing from wind direction toward center */}
          {windSpeed > 0 && !windVariable ? (
            <g transform={`rotate(${effectiveWindDir} 50 50)`}>
              <line
                x1="50"
                y1="9"
                x2="50"
                y2="32"
                stroke="#0284c7"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              <polygon points="50,37.5 45.5,28.5 54.5,28.5" fill="#0284c7" />
            </g>
          ) : windVariable && windSpeed > 0 ? (
            <circle
              cx="50"
              cy="50"
              r="30"
              fill="none"
              stroke="#0284c7"
              strokeWidth="1.5"
              strokeDasharray="4 4"
            />
          ) : (
            <circle cx="50" cy="50" r="4" fill="#059669" opacity="0.9" />
          )}

          {/* Center hub */}
          <circle cx="50" cy="50" r="2.2" fill="#ffffff" stroke="#0f172a" strokeWidth="0.6" />
        </svg>
      </div>

      <div className="min-w-0 space-y-1 text-xs">
        <div className="font-medium text-slate-800">
          Runway <span className="font-mono tabular-nums text-amber-700 font-semibold">{runway}</span> heading{' '}
          <span className="font-mono tabular-nums text-slate-700">
            {String(rwyHeading).padStart(3, '0')}°
          </span>
        </div>
        <div className="text-slate-600">
          Wind vector{' '}
          <span className="font-mono tabular-nums text-sky-700 font-semibold">
            {windSpeed === 0
              ? 'CALM'
              : windVariable
              ? `VRB / ${String(windSpeed).padStart(2, '0')}${gustLabel} KT`
              : `${windDirStr}° / ${String(windSpeed).padStart(2, '0')}${gustLabel} KT`}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-slate-600 font-mono tabular-nums">
          <span>{hwLabel}</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span>{xwLabel}</span>
        </div>
      </div>
    </div>
  );
}
