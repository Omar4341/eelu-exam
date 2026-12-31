export interface LockedSubjectTeaser {
  id: string;
  title: string;
  code?: string;
  icon: string;
  examsCount: number;
  resourcesCount: number;
  subfoldersCount: number;
}

export interface YearCatalogTeaser {
  totalSubjects: number;
  guestSubjects: number;
  totalExams: number;
  totalResources: number;
  lockedSubjects: LockedSubjectTeaser[];
}

export interface FolderLockedCounts {
  subfolders: number;
  exams: number;
  resources: number;
}

export interface PublicCatalogTeaser {
  years: Record<number, YearCatalogTeaser>;
  lockedByFolder: Record<string, FolderLockedCounts>;
}

let cachedTeaser: PublicCatalogTeaser | null = null;
let inflightTeaser: Promise<PublicCatalogTeaser | null> | null = null;

/**
 * Fetches lightweight, non-sensitive catalog teaser counts & locked root subject titles
 * for guests (so locked academic years and folders never look empty to visitors).
 * Cached in memory for the session.
 */
export async function fetchPublicCatalogTeaser(): Promise<PublicCatalogTeaser | null> {
  if (cachedTeaser) return cachedTeaser;
  if (inflightTeaser) return inflightTeaser;

  inflightTeaser = (async () => {
    try {
      const res = await fetch('/api/public/catalog-teaser', {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      const payload = (await res.json()) as {
        ok?: boolean;
        years?: Record<string, YearCatalogTeaser>;
        lockedByFolder?: Record<string, FolderLockedCounts>;
      };
      if (!payload.ok || !payload.years) return null;
      const years: Record<number, YearCatalogTeaser> = {};
      for (const [k, v] of Object.entries(payload.years)) {
        const yr = Number(k);
        if (Number.isInteger(yr) && v) years[yr] = v;
      }
      cachedTeaser = {
        years,
        lockedByFolder: payload.lockedByFolder ?? {},
      };
      return cachedTeaser;
    } catch {
      return null;
    } finally {
      inflightTeaser = null;
    }
  })();

  return inflightTeaser;
}
