import type { StudyKeyPoint, StudyKeyPointTable } from '../types/domain';

export interface ParsedKeyPointVisual {
  kind: 'table' | 'trap' | 'note';
  table: StudyKeyPointTable | null;
  bullets: string[];
  leadText: string;
  trailingText: string;
  badge?: string;
}

const TRAP_TITLE_RE = /فخ|فخاخ|تنبيه|تحذير|خطأ شائع|أخطاء شائعة|exam\s*trap|pitfall|watch\s*out/i;
const COMPARISON_TITLE_RE = /\bvs\.?\b|مقارنة|الفرق|جدول|table|layers|protocols|types|modes|methods|codes|devices|topolog/i;

/**
 * Parses a GitHub-style Markdown pipe table from plain text, returning the table plus
 * any lead/trailing explanatory text around it.
 */
export function parseMarkdownTable(body: string): {
  table: StudyKeyPointTable;
  leadText: string;
  trailingText: string;
} | null {
  const lines = body.split(/\r?\n/);
  let start = -1;
  let end = -1;

  const isSeparator = (line: string) =>
    /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line);

  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].includes('|') && isSeparator(lines[i + 1])) {
      start = i;
      end = i + 2;
      while (end < lines.length && lines[end].includes('|') && lines[end].trim() !== '') {
        end++;
      }
      break;
    }
  }

  if (start === -1 || end <= start + 2) return null;

  const splitRow = (line: string): string[] => {
    const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
    return trimmed.split('|').map((cell) => cell.trim());
  };

  const headers = splitRow(lines[start]).filter((c) => c.length > 0);
  if (headers.length < 2) return null;

  const rows: string[][] = [];
  for (let r = start + 2; r < end; r++) {
    const cells = splitRow(lines[r]);
    if (cells.every((c) => !c)) continue;
    const normalized = headers.map((_, idx) => cells[idx] ?? '');
    rows.push(normalized);
  }

  if (rows.length === 0) return null;

  const leadText = lines.slice(0, start).join('\n').trim();
  const trailingText = lines.slice(end).join('\n').trim();

  return {
    table: { headers, rows },
    leadText,
    trailingText,
  };
}

/**
 * Splits structured comparison / key-value descriptions like:
 *   "TCP: reliable و in-order delivery... . UDP: unreliable و unordered delivery..."
 * or multi-line "Label: details" into clean tabular rows so even legacy keyPoints
 * render as crisp academic comparison tables instead of loose paragraphs.
 */
export function parseLabeledRows(body: string): Array<{ label: string; detail: string }> | null {
  const trimmed = body.trim();
  if (!trimmed) return null;

  const normalized = trimmed.replace(
    /([.،؛\n])\s+([A-Za-z\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF /+()-]{0,30}):\s+/g,
    '$1\n$2: '
  );
  const rawLines = normalized
    .split(/\r?\n+/)
    .map((l) => l.replace(/^[-•*▪●]\s*/, '').trim())
    .filter(Boolean);

  if (rawLines.length < 2) return null;

  const parsed: Array<{ label: string; detail: string }> = [];
  for (const line of rawLines) {
    const m = /^([A-Za-z\u0600-\u06FF][A-Za-z0-9\u0600-\u06FF /+()-]{0,34})\s*:\s*(.+)$/.exec(line);
    if (m) {
      parsed.push({ label: m[1].trim(), detail: m[2].trim() });
    } else if (parsed.length > 0) {
      parsed[parsed.length - 1].detail += ` ${line}`;
    } else {
      return null;
    }
  }

  return parsed.length >= 2 ? parsed : null;
}

/**
 * Converts multi-line or bulleted text into clean bullet points.
 */
export function extractBulletPoints(body: string): string[] {
  const trimmed = body.trim();
  if (!trimmed) return [];

  const lines = trimmed
    .split(/\r?\n+/)
    .map((l) => l.replace(/^[-•*▪●]\s*/, '').trim())
    .filter(Boolean);

  if (lines.length >= 2) return lines;

  // Single paragraph with middle-dot or semicolon bullet separators
  const byMidDot = trimmed
    .split(/\s+[·•]\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byMidDot.length >= 3) return byMidDot;

  return lines;
}

/**
 * Determines the richest, cleanest structured visual representation for any StudyKeyPoint
 * (works seamlessly for both upgraded structured JSON tables AND legacy plain-text keyPoints).
 */
export function parseKeyPointVisual(kp: StudyKeyPoint): ParsedKeyPointVisual {
  const isTrap = kp.kind === 'trap' || TRAP_TITLE_RE.test(kp.title);

  // 1. Explicit structured table from JSON / Admin editor
  if (kp.table && kp.table.headers.length >= 2 && kp.table.rows.length >= 1) {
    return {
      kind: 'table',
      table: kp.table,
      bullets: [],
      leadText: kp.body.trim(),
      trailingText: '',
      badge: kp.badge,
    };
  }

  // 2. Markdown pipe table inside body
  const mdTable = parseMarkdownTable(kp.body);
  if (mdTable) {
    return {
      kind: 'table',
      table: mdTable.table,
      bullets: [],
      leadText: mdTable.leadText,
      trailingText: mdTable.trailingText,
      badge: kp.badge,
    };
  }

  // 3. Exam trap callout (amber warning card with crisp bullets)
  if (isTrap) {
    return {
      kind: 'trap',
      table: null,
      bullets: extractBulletPoints(kp.body),
      leadText: '',
      trailingText: '',
      badge: kp.badge || 'فخ امتحان',
    };
  }

  // 4. Labeled comparison / structured rows ("TCP: ... . UDP: ..." or "Mode: ...")
  const labeled = parseLabeledRows(kp.body);
  if (labeled) {
    const isComparison = kp.kind === 'table' || kp.kind === 'comparison' || COMPARISON_TITLE_RE.test(kp.title);
    const firstColHeader = isComparison ? 'البند / المقارنة' : 'المفهوم';
    const secondColHeader = isComparison ? 'التفاصيل والخصائص' : 'الشرح والقاعدة';
    return {
      kind: 'table',
      table: {
        headers: [firstColHeader, secondColHeader],
        rows: labeled.map((item) => [item.label, item.detail]),
      },
      bullets: [],
      leadText: '',
      trailingText: '',
      badge: kp.badge,
    };
  }

  // 5. Clean structured note / rule sheet
  return {
    kind: 'note',
    table: null,
    bullets: extractBulletPoints(kp.body),
    leadText: '',
    trailingText: '',
    badge: kp.badge,
  };
}

/**
 * Formats a StudyKeyPointTable back into Markdown pipe-table text for quick admin editing.
 */
export function tableToMarkdown(table: StudyKeyPointTable): string {
  if (!table.headers.length) return '';
  const headerLine = `| ${table.headers.join(' | ')} |`;
  const sepLine = `| ${table.headers.map(() => '---').join(' | ')} |`;
  const rowLines = table.rows.map(
    (row) => `| ${table.headers.map((_, i) => (row[i] ?? '').replace(/\|/g, '/')).join(' | ')} |`
  );
  return [headerLine, sepLine, ...rowLines].join('\n');
}
