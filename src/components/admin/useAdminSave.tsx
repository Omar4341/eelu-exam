import { useRef, useState } from 'react';
import type { AdminSaveResult } from '../../services/adminCatalog';

/** Keep the dialog and its draft open until the requested write succeeds. */
export function useAdminSave() {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (write: () => Promise<AdminSaveResult>) => {
    if (busy.current) return false;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await write();
      if (!result.ok) setError(result.error);
      return result.ok;
    } catch {
      setError('تعذّر تأكيد الحفظ. راجع الاتصال والبيانات المحفوظة قبل إعادة المحاولة.');
      return false;
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  const feedback = <AdminSaveFeedback pending={pending} error={error} />;
  return { pending, run, feedback, clearError: () => setError(null) };
}

export function AdminSaveFeedback({ pending, error }: { pending: boolean; error: string | null }) {
  return error ? (
    <p role="alert" className="shrink-0 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-bold text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
      {error}
    </p>
  ) : pending ? (
    <p role="status" className="shrink-0 px-4 py-2 text-sm font-bold text-blue-700 dark:text-sky-300">
      جارٍ الحفظ…
    </p>
  ) : null;
}
