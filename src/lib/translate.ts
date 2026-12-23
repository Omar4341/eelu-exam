const translationCache = new Map<string, string>();

function isMostlyArabic(text: string): boolean {
  const arabicChars = (text.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latinChars = (text.match(/[A-Za-z]/g) ?? []).length;
  return arabicChars >= latinChars;
}

/**
 * Translates question prompts or explanations between Arabic and English.
 * Uses an in-memory cache + MyMemory public API with graceful offline fallback.
 */
export async function translateText(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) return '';
  if (translationCache.has(trimmed)) {
    return translationCache.get(trimmed)!;
  }

  const fromArabic = isMostlyArabic(trimmed);
  const langPair = fromArabic ? 'ar|en' : 'en|ar';

  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(trimmed)}&langpair=${langPair}`
    );
    if (!res.ok) throw new Error('Translation service unavailable');
    const data = (await res.json()) as {
      responseData?: { translatedText?: string };
    };
    const translated = data.responseData?.translatedText?.trim();
    if (translated) {
      translationCache.set(trimmed, translated);
      return translated;
    }
  } catch {
    // Graceful fallback when offline or blocked
  }

  return fromArabic
    ? 'Translation is currently unavailable offline — please check your connection.'
    : 'الترجمة غير متاحة حالياً بدون اتصال بالإنترنت — تأكد من اتصالك وحاول مجدداً.';
}
