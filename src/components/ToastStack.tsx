import type { ToastItem } from '../types/atis';

interface ToastStackProps {
  toasts: ToastItem[];
}

export function ToastStack({ toasts }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const borderTone =
          toast.tone === 'warning'
            ? 'border-amber-500/40 text-amber-200'
            : toast.tone === 'success'
            ? 'border-emerald-500/40 text-emerald-200'
            : 'border-sky-500/40 text-sky-100';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto px-4 py-2.5 rounded-lg bg-[#111820] border text-xs font-medium transition-opacity duration-200 ${borderTone}`}
          >
            {toast.message}
          </div>
        );
      })}
    </div>
  );
}
