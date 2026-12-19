interface FlightTakeoffLoaderProps {
  variant?: 'screen' | 'inline';
  label?: string;
  progress?: number | null;
}

function TakeoffGraphic({ compact = false }: { compact?: boolean }) {
  return (
    <svg
      viewBox="0 0 280 112"
      className={
        compact
          ? 'w-full max-w-[230px] h-auto mx-auto'
          : 'w-full max-w-[300px] h-auto mx-auto'
      }
      fill="none"
      role="img"
      aria-label="Minimal line-art aircraft taking off"
    >
      {/* Minimal dashed climb trajectory */}
      <path
        d="M 110 88 Q 168 80 242 26"
        stroke="#94a3b8"
        strokeWidth="1.1"
        strokeLinecap="round"
        className="animate-takeoff-trail"
      />

      {/* Base runway line */}
      <line
        x1="16"
        y1="89"
        x2="264"
        y2="89"
        stroke="#e2e8f0"
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.45"
      />

      {/* Scrolling minimal dashed runway ticks */}
      <line
        x1="24"
        y1="95"
        x2="256"
        y2="95"
        stroke="#64748b"
        strokeWidth="1"
        strokeDasharray="8 10"
        strokeLinecap="round"
        className="animate-runway-scroll"
      />

      {/* Minimal monoline side-profile aircraft */}
      <g className="animate-takeoff-plane">
        <g
          transform="translate(8, 70)"
          stroke="#e2e8f0"
          strokeWidth="1.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        >
          {/* Tail fin */}
          <path d="M 4 11 L 1 2 L 6 2 L 12 11" />
          {/* Fuselage outline */}
          <path d="M 4 11 L 34 11 C 39 11, 42 12.6, 43 14 C 42 15.4, 39 16, 34 16 L 8 16 C 5 16, 4 14.5, 4 11 Z" />
          {/* Wing stroke */}
          <path d="M 17 13.5 L 27 13.5 L 20 18.2 L 13 18.2" />
          {/* Minimal landing gear ticks */}
          <line x1="15" y1="16" x2="15" y2="18.6" strokeWidth="1.1" opacity="0.7" />
          <line x1="34" y1="16" x2="34" y2="18.6" strokeWidth="1.1" opacity="0.7" />
        </g>
      </g>
    </svg>
  );
}

export function FlightTakeoffLoader({
  variant = 'screen',
  label,
  progress = null,
}: FlightTakeoffLoaderProps) {
  if (variant === 'inline') {
    return (
      <div
        className="rounded-lg bg-[#0b1117] border border-[#1f2a37] px-3 py-3 text-center space-y-2"
        role="status"
        aria-live="polite"
      >
        <TakeoffGraphic compact />
        <p className="text-xs font-mono tracking-wide text-slate-300">
          {label ?? 'SYNTHESISING RTF AUDIO...'}
        </p>
        {typeof progress === 'number' && (
          <div className="mx-auto w-full max-w-[210px] h-1 rounded-full bg-[#1f2a37] overflow-hidden">
            <div
              className="h-full rounded-full bg-slate-200 transition-all duration-150"
              style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b1117] text-slate-100 flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-sm text-center space-y-5">
        <TakeoffGraphic />

        <div className="space-y-1.5">
          <h1 className="text-lg font-semibold tracking-wider text-white font-mono">
            ATS · ATIS / GRF
          </h1>
          <p
            className="text-xs font-mono tracking-wide text-slate-400"
            role="status"
            aria-live="polite"
          >
            {label ?? 'INITIALISING ATIS TERMINAL...'}
          </p>
        </div>
      </div>
    </div>
  );
}
