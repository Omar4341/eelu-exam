import { isSupabaseConfigured, supabase } from './supabase';

const translationCache = new Map<string, string>();

function isMostlyArabic(text: string): boolean {
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latinChars = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabicChars >= latinChars;
}

/**
 * Translates question prompts or explanations between English and Arabic
 * via our server-side Worker AI endpoint (`POST /api/ai/translate-question`).
 * Preserves KaTeX math and code identifiers; caches results in memory.
 */
export async function translateText(
  text: string,
  targetLangOverride?: 'ar' | 'en'
): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';
  const fromArabic = isMostlyArabic(trimmed);
  const targetLang = targetLangOverride ?? (fromArabic ? 'en' : 'ar');
  const cacheKey = `${targetLang}:${trimmed}`;
  if (translationCache.has(cacheKey)) {
    return translationCache.get(cacheKey)!;
  }

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (isSupabaseConfigured && supabase) {
      const { data } = await supabase.auth.getSession();
      if (data.session?.access_token) {
        headers.Authorization = `Bearer ${data.session.access_token}`;
      }
    }

    const res = await fetch('/api/ai/translate-question', {
      method: 'POST',
      headers,
      body: JSON.stringify({ text: trimmed, targetLang }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      translatedText?: string;
      error?: string;
    };

    if (res.ok && data.ok && data.translatedText?.trim()) {
      const translated = data.translatedText.trim();
      translationCache.set(cacheKey, translated);
      return translated;
    }

    if (data.error) {
      return data.error;
    }
  } catch {
    // Graceful fallback when offline or blocked
  }

  return fromArabic
    ? 'Translation is currently unavailable offline — please check your connection.'
    : 'الترجمة غير متاحة حالياً بدون اتصال بالإنترنت — تأكد من اتصالك وحاول مجدداً.';
}
