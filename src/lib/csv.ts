// Spreadsheet readers may ignore leading spaces, control characters or direction marks.
const FORMULA_PREFIX = /^[\s\p{Cc}\p{Cf}]*[=+@-]/u;

export function csvCell(value: string | number | null | undefined): string {
  const text = String(value ?? '');
  const prefix = typeof value === 'string' && FORMULA_PREFIX.test(text) ? "'" : '';
  return '"' + prefix + text.replace(/"/g, '""') + '"';
}
