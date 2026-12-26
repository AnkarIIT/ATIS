import type { ToastItem } from '../types/atis';

interface ToastStackProps {
  toasts: ToastItem[];
}

export function ToastStack({ toasts }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 pointer-events-none max-w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const borderTone =
          toast.tone === 'warning'
            ? 'border-amber-300 bg-amber-50 text-amber-900'
            : toast.tone === 'success'
            ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
            : 'border-slate-200 bg-white text-slate-800';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto px-4 py-2.5 rounded-lg border shadow-md text-xs font-medium transition-opacity duration-200 ${borderTone}`}
          >
            {toast.message}
          </div>
        );
      })}
    </div>
  );
}
