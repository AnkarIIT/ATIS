import { Loader2, RefreshCw } from 'lucide-react';

interface NoInternetPageProps {
  checking: boolean;
  stillOfflineHint: boolean;
  onRetry: () => void;
}

export function NoInternetPage({
  checking,
  stillOfflineHint,
  onRetry,
}: NoInternetPageProps) {
  return (
    <div className="min-h-screen bg-[#0b1117] text-slate-100 flex flex-col">
      {/* Matching top bar */}
      <header className="border-b border-[#1f2a37] bg-[#0b1117]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center">
          <span className="text-base sm:text-lg font-semibold tracking-wider text-white font-mono whitespace-nowrap">
            ATS · ATIS / GRF
          </span>
        </div>
      </header>

      {/* Centered offline notice */}
      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md rounded-2xl bg-[#111820] border border-[#1f2a37] p-8 sm:p-10 text-center space-y-6">
          {/* Animated circular loader */}
          <div className="mx-auto w-16 h-16 flex items-center justify-center">
            <div
              className={`w-14 h-14 rounded-full border-4 border-[#1f2a37] animate-spin ${
                checking
                  ? 'border-t-emerald-400 [animation-duration:0.65s]'
                  : 'border-t-amber-400 [animation-duration:1.1s]'
              }`}
              role="status"
              aria-label={
                checking
                  ? 'Checking internet connection'
                  : 'Waiting for internet connection'
              }
            />
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Oops.. No Internet
          </h1>

          {stillOfflineHint && (
            <p
              className="text-xs text-amber-300 font-medium"
              role="status"
              aria-live="polite"
            >
              Network link unavailable. Verify connection and retry.
            </p>
          )}

          <button
            type="button"
            onClick={onRetry}
            disabled={checking}
            className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-75 text-slate-950 font-semibold text-sm transition-colors inline-flex items-center justify-center gap-2"
          >
            {checking ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking connection...
              </>
            ) : (
              <>
                <RefreshCw className="w-4 h-4" />
                Try again
              </>
            )}
          </button>
        </div>
      </main>
    </div>
  );
}
