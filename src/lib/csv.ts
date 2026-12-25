// Spreadsheet readers may ignore leading spaces, control characters or direction marks.
const FORMULA_PREFIX = /^[\s\p{Cc}\p{Cf}]*[=+@-]/u;

const MAX_CELL_LENGTH = 5000;

export function csvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  // Bound the cell content before quoting, without splitting a surrogate pair.
  const text = raw.length > MAX_CELL_LENGTH
    ? raw.slice(0, MAX_CELL_LENGTH).replace(/[\uD800-\uDBFF]$/, '')
    : raw;
  const prefix = typeof value === 'string' && FORMULA_PREFIX.test(text) ? "'" : '';
  return '"' + prefix + text.replace(/"/g, '""') + '"';
}
