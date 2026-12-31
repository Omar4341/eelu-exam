/**
 * SSMS-inspired SQL Assistant for ETQAN's `coding` question type.
 * Provides:
 *  - Dynamic schema extraction (tables & columns) from the question prompt/snippet
 *  - Context-aware IntelliSense suggestions (`Ctrl + Space` and table-dot completion)
 *  - Lightweight SQL formatter (uppercases keywords + breaks major clauses cleanly)
 *  - Syntax highlighter tokenizer for dark SSMS IDE preview
 */

export type SqlSuggestionKind = 'table' | 'column' | 'keyword' | 'function' | 'type' | 'snippet';

export interface SqlSuggestion {
  label: string;
  insertText: string;
  kind: SqlSuggestionKind;
  detail: string;
}

export interface ExtractedSchema {
  tables: Array<{ name: string; columns: string[] }>;
}

export const SQL_KEYWORDS = [
  'SELECT',
  'DISTINCT',
  'FROM',
  'WHERE',
  'INNER JOIN',
  'LEFT OUTER JOIN',
  'RIGHT OUTER JOIN',
  'FULL OUTER JOIN',
  'NATURAL JOIN',
  'JOIN',
  'ON',
  'USING',
  'AS',
  'AND',
  'OR',
  'NOT',
  'IN',
  'NOT IN',
  'EXISTS',
  'NOT EXISTS',
  'BETWEEN',
  'LIKE',
  'IS NULL',
  'IS NOT NULL',
  'GROUP BY',
  'HAVING',
  'ORDER BY',
  'ASC',
  'DESC',
  'UNION',
  'UNION ALL',
  'INTERSECT',
  'EXCEPT',
  'SOME',
  'ALL',
  'CREATE TABLE',
  'PRIMARY KEY',
  'FOREIGN KEY',
  'REFERENCES',
  'NOT NULL',
  'UNIQUE',
  'CHECK',
  'DEFAULT',
  'ON DELETE CASCADE',
  'ON UPDATE CASCADE',
  'INSERT INTO',
  'VALUES',
  'UPDATE',
  'SET',
  'DELETE FROM',
  'ALTER TABLE',
  'DROP TABLE',
  'ADD',
  'CREATE VIEW',
  'WITH',
  'CASE',
  'WHEN',
  'THEN',
  'ELSE',
  'END',
] as const;

export const SQL_FUNCTIONS = [
  { label: 'COUNT(*)', insertText: 'COUNT(*)', detail: 'Count matching rows' },
  { label: 'COUNT(DISTINCT )', insertText: 'COUNT(DISTINCT )', detail: 'Count distinct non-null values' },
  { label: 'SUM()', insertText: 'SUM()', detail: 'Total sum of numeric column' },
  { label: 'AVG()', insertText: 'AVG()', detail: 'Average of numeric column' },
  { label: 'MIN()', insertText: 'MIN()', detail: 'Minimum value' },
  { label: 'MAX()', insertText: 'MAX()', detail: 'Maximum value' },
  { label: 'COALESCE()', insertText: 'COALESCE()', detail: 'First non-null value' },
  { label: 'UPPER()', insertText: 'UPPER()', detail: 'Convert string to uppercase' },
  { label: 'LOWER()', insertText: 'LOWER()', detail: 'Convert string to lowercase' },
] as const;

export const SQL_DATA_TYPES = [
  { label: 'VARCHAR(20)', insertText: 'VARCHAR(20)', detail: 'Variable-length string (max n)' },
  { label: 'VARCHAR(50)', insertText: 'VARCHAR(50)', detail: 'Variable-length string (max 50)' },
  { label: 'CHAR(5)', insertText: 'CHAR(5)', detail: 'Fixed-length character string' },
  { label: 'NUMERIC(8,2)', insertText: 'NUMERIC(8,2)', detail: 'Fixed-point number (p digits, d decimals)' },
  { label: 'NUMERIC(10,2)', insertText: 'NUMERIC(10,2)', detail: 'Fixed-point number (10 digits, 2 decimals)' },
  { label: 'INT', insertText: 'INT', detail: 'Integer number' },
  { label: 'SMALLINT', insertText: 'SMALLINT', detail: 'Small integer' },
  { label: 'FLOAT', insertText: 'FLOAT', detail: 'Floating-point number' },
  { label: 'DATE', insertText: 'DATE', detail: 'Calendar date (YYYY-MM-DD)' },
] as const;

export const SQL_SNIPPETS: SqlSuggestion[] = [
  {
    label: 'SELECT ... FROM ... WHERE',
    insertText: 'SELECT \nFROM \nWHERE ;',
    kind: 'snippet',
    detail: 'Basic SQL query template',
  },
  {
    label: 'SELECT ... GROUP BY ...',
    insertText: 'SELECT , AVG()\nFROM \nGROUP BY ;',
    kind: 'snippet',
    detail: 'Aggregation query with GROUP BY',
  },
  {
    label: 'CREATE TABLE ...',
    insertText: 'CREATE TABLE table_name (\n    ID CHAR(5),\n    name VARCHAR(20) NOT NULL,\n    PRIMARY KEY (ID)\n);',
    kind: 'snippet',
    detail: 'DDL table creation with constraints',
  },
];

const KEYWORD_SET = new Set<string>([
  'SELECT', 'DISTINCT', 'ALL', 'FROM', 'WHERE', 'JOIN', 'INNER', 'LEFT', 'RIGHT', 'FULL', 'OUTER',
  'NATURAL', 'CROSS', 'ON', 'USING', 'AS', 'AND', 'OR', 'NOT', 'IN', 'EXISTS', 'BETWEEN', 'LIKE',
  'IS', 'NULL', 'GROUP', 'BY', 'HAVING', 'ORDER', 'ASC', 'DESC', 'UNION', 'INTERSECT', 'EXCEPT',
  'SOME', 'ANY', 'CREATE', 'TABLE', 'VIEW', 'INDEX', 'PRIMARY', 'FOREIGN', 'KEY', 'REFERENCES',
  'UNIQUE', 'CHECK', 'DEFAULT', 'CASCADE', 'INSERT', 'INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE',
  'ALTER', 'DROP', 'ADD', 'WITH', 'CASE', 'WHEN', 'THEN', 'ELSE', 'END', 'TOP', 'LIMIT', 'GRANT',
  'REVOKE', 'TO', 'CONSTRAINT',
]);

const FUNCTION_SET = new Set<string>([
  'COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'COALESCE', 'UPPER', 'LOWER', 'LEN', 'LENGTH', 'SUBSTRING',
  'TRIM', 'CAST', 'CONVERT', 'NULLIF', 'ROUND', 'ABS', 'GETDATE',
]);

const TYPE_SET = new Set<string>([
  'VARCHAR', 'CHAR', 'CHARACTER', 'VARYING', 'NVARCHAR', 'NCHAR', 'NUMERIC', 'DECIMAL', 'DEC',
  'INT', 'INTEGER', 'SMALLINT', 'BIGINT', 'FLOAT', 'REAL', 'DOUBLE', 'PRECISION', 'DATE', 'TIME',
  'TIMESTAMP', 'BOOLEAN', 'BIT', 'TEXT', 'BLOB', 'CLOB',
]);

const SCHEMA_STOPWORDS = new Set([
  'select', 'from', 'where', 'join', 'table', 'create', 'insert', 'update', 'delete',
  'primary', 'foreign', 'key', 'references', 'values', 'group', 'order', 'having',
  'numeric', 'varchar', 'char', 'int', 'integer', 'decimal', 'float', 'count', 'sum', 'avg',
  'min', 'max', 'like', 'between', 'exists', 'check', 'not', 'null', 'and', 'or', 'in', 'as',
  'example', 'note', 'hint', 'group', 'model', 'quiz', 'chapter', 'sql', 'ddl', 'dml',
]);

/**
 * Extracts relational schema patterns such as:
 *   employee (ID, person_name, street, city)
 *   works (ID, company_name, salary)
 * and attribute bullet lists such as:
 *   Create the department table:
 *   dept_name : Variable-length string ...
 *   budget : Fixed-point number ...
 */
export function extractSchemaFromText(text: string): ExtractedSchema {
  const tableMap = new Map<string, Set<string>>();

  // Pattern 1: relation_name (col1, col2, col3)
  const relRegex = /\b([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*([A-Za-z_][A-Za-z0-9_]*(?:\s*,\s*[A-Za-z_][A-Za-z0-9_]*)+)\s*\)/g;
  let match: RegExpExecArray | null;
  while ((match = relRegex.exec(text)) !== null) {
    const tbl = match[1];
    if (SCHEMA_STOPWORDS.has(tbl.toLowerCase())) continue;
    const cols = match[2]
      .split(',')
      .map((c) => c.trim())
      .filter((c) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(c) && !SCHEMA_STOPWORDS.has(c.toLowerCase()));
    if (cols.length === 0) continue;
    if (!tableMap.has(tbl)) tableMap.set(tbl, new Set());
    const set = tableMap.get(tbl)!;
    cols.forEach((c) => set.add(c));
  }

  // Pattern 2: "Create the <tableName> table" + lines starting with "col_name :"
  const lines = text.split(/\r?\n/);
  let currentDeclaredTable: string | null = null;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const createHeading = /\b(?:create|define)\s+(?:the\s+)?["'`]?([A-Za-z_][A-Za-z0-9_]*)["'`]?\s+table\b/i.exec(line);
    if (createHeading) {
      const tbl = createHeading[1];
      if (!SCHEMA_STOPWORDS.has(tbl.toLowerCase())) {
        currentDeclaredTable = tbl;
        if (!tableMap.has(tbl)) tableMap.set(tbl, new Set());
      }
      continue;
    }
    const tableWordAfter = /\btable\s+["'`]?([A-Za-z_][A-Za-z0-9_]*)["'`]?/i.exec(line);
    if (tableWordAfter && !currentDeclaredTable) {
      const tbl = tableWordAfter[1];
      if (!SCHEMA_STOPWORDS.has(tbl.toLowerCase())) {
        currentDeclaredTable = tbl;
        if (!tableMap.has(tbl)) tableMap.set(tbl, new Set());
      }
    }
    const attrDef = /^[-•*]?\s*`?([A-Za-z_][A-Za-z0-9_]*)`?\s*:\s+/.exec(line);
    if (attrDef && currentDeclaredTable) {
      const col = attrDef[1];
      if (!SCHEMA_STOPWORDS.has(col.toLowerCase()) && col.length <= 40) {
        tableMap.get(currentDeclaredTable)!.add(col);
      }
    }
  }

  return {
    tables: Array.from(tableMap.entries()).map(([name, cols]) => ({
      name,
      columns: Array.from(cols),
    })),
  };
}

/**
 * Extracts table aliases currently typed by the user in their SQL buffer,
 * e.g. `FROM employee e JOIN works AS w` -> { e: 'employee', w: 'works' }.
 */
function extractAliasesFromSql(code: string, knownTables: Set<string>): Record<string, string> {
  const aliases: Record<string, string> = {};
  const re = /\b(?:FROM|JOIN|,)\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s+(?:AS\s+)?([A-Za-z_][A-Za-z0-9_]*))?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    const tbl = m[1];
    const alias = m[2];
    if (alias && !KEYWORD_SET.has(alias.toUpperCase()) && knownTables.has(tbl.toLowerCase())) {
      aliases[alias.toLowerCase()] = tbl.toLowerCase();
    }
  }
  return aliases;
}

export interface AutocompleteContext {
  replaceStart: number;
  replaceEnd: number;
  prefix: string;
  suggestions: SqlSuggestion[];
}

/**
 * Computes ranked SSMS-like autocomplete suggestions at the current cursor offset.
 */
export function getSqlSuggestions(
  code: string,
  cursorPos: number,
  schema: ExtractedSchema
): AutocompleteContext {
  const before = code.slice(0, cursorPos);

  // Check for table/alias dot access: e.g. `employee.per` or `e.`
  const dotMatch = /([A-Za-z_][A-Za-z0-9_]*)\.([A-Za-z0-9_]*)$/.exec(before);
  if (dotMatch) {
    const qualifier = dotMatch[1].toLowerCase();
    const colPrefix = dotMatch[2];
    const replaceStart = cursorPos - colPrefix.length;
    const knownTableNames = new Set(schema.tables.map((t) => t.name.toLowerCase()));
    const aliases = extractAliasesFromSql(code, knownTableNames);
    const resolvedTable = aliases[qualifier] ?? qualifier;
    const matchedTable = schema.tables.find((t) => t.name.toLowerCase() === resolvedTable);

    const cols = matchedTable
      ? matchedTable.columns.map((col) => ({
          label: col,
          insertText: col,
          kind: 'column' as const,
          detail: `Column of ${matchedTable.name}`,
        }))
      : schema.tables.flatMap((t) =>
          t.columns.map((col) => ({
            label: col,
            insertText: col,
            kind: 'column' as const,
            detail: `Column of ${t.name}`,
          }))
        );

    const lowerPrefix = colPrefix.toLowerCase();
    const filtered = cols.filter((c) => c.label.toLowerCase().startsWith(lowerPrefix));
    return {
      replaceStart,
      replaceEnd: cursorPos,
      prefix: colPrefix,
      suggestions: filtered.slice(0, 14),
    };
  }

  // Standard word prefix at cursor
  const wordMatch = /([A-Za-z_][A-Za-z0-9_]*)$/.exec(before);
  const prefix = wordMatch ? wordMatch[1] : '';
  const replaceStart = cursorPos - prefix.length;
  const lowerPrefix = prefix.toLowerCase();

  // Detect previous SQL keyword to boost contextual relevance (e.g., after FROM/JOIN -> tables!)
  const prevWords = before.slice(0, replaceStart).trim().toUpperCase();
  const expectsTable = /\b(FROM|JOIN|INTO|UPDATE|REFERENCES|TABLE)\s*$/.test(prevWords);
  const expectsColumn = /\b(SELECT|DISTINCT|WHERE|AND|OR|ON|GROUP BY|ORDER BY|HAVING|SET|,)\s*$/.test(prevWords);

  const pool: Array<SqlSuggestion & { rank: number }> = [];
  const seen = new Set<string>();

  const push = (item: SqlSuggestion, rank: number) => {
    const key = `${item.kind}:${item.label.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    pool.push({ ...item, rank });
  };

  for (const tbl of schema.tables) {
    push(
      {
        label: tbl.name,
        insertText: tbl.name,
        kind: 'table',
        detail: `Table (${tbl.columns.join(', ')})`,
      },
      expectsTable ? 1 : 3
    );
    for (const col of tbl.columns) {
      push(
        {
          label: col,
          insertText: col,
          kind: 'column',
          detail: `Column in ${tbl.name}`,
        },
        expectsColumn ? 1 : 4
      );
    }
  }

  for (const kw of SQL_KEYWORDS) {
    push(
      {
        label: kw,
        insertText: kw,
        kind: 'keyword',
        detail: 'SQL Keyword',
      },
      expectsTable ? 6 : 2
    );
  }

  for (const fn of SQL_FUNCTIONS) {
    push(
      {
        label: fn.label,
        insertText: fn.insertText,
        kind: 'function',
        detail: fn.detail,
      },
      expectsColumn ? 2 : 5
    );
  }

  for (const dt of SQL_DATA_TYPES) {
    push(
      {
        label: dt.label,
        insertText: dt.insertText,
        kind: 'type',
        detail: dt.detail,
      },
      5
    );
  }

  if (!lowerPrefix) {
    for (const sn of SQL_SNIPPETS) {
      push(sn, 2);
    }
  }

  const matches = pool.filter((item) => {
    if (!lowerPrefix) return true;
    const lbl = item.label.toLowerCase();
    return lbl.startsWith(lowerPrefix) || lbl.includes(lowerPrefix);
  });

  matches.sort((a, b) => {
    const aStarts = lowerPrefix && a.label.toLowerCase().startsWith(lowerPrefix) ? 0 : 1;
    const bStarts = lowerPrefix && b.label.toLowerCase().startsWith(lowerPrefix) ? 0 : 1;
    if (aStarts !== bStarts) return aStarts - bStarts;
    if (a.rank !== b.rank) return a.rank - b.rank;
    return a.label.localeCompare(b.label);
  });

  return {
    replaceStart,
    replaceEnd: cursorPos,
    prefix,
    suggestions: matches.slice(0, 14).map(({ rank: _rank, ...rest }) => rest),
  };
}

/**
 * Formats an SQL query cleanly (SSMS style): uppercases keywords/functions/types
 * while preserving quoted string literals and breaking major clauses onto new lines.
 */
export function formatSqlCode(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Protect single/double quoted string literals and line comments
  const placeholders: string[] = [];
  const masked = trimmed.replace(
    /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*")/g,
    (m) => {
      const idx = placeholders.push(m) - 1;
      return `__SQL_LIT_${idx}__`;
    }
  );

  // Normalize whitespace outside literals
  let formatted = masked.replace(/\s+/g, ' ').trim();

  // Uppercase known SQL keywords, functions, and data types
  formatted = formatted.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g, (word) => {
    const up = word.toUpperCase();
    if (KEYWORD_SET.has(up) || FUNCTION_SET.has(up) || TYPE_SET.has(up)) {
      return up;
    }
    return word;
  });

  // Insert clean line breaks before major SQL clauses
  const clauseBreakRe =
    /\s+\b(FROM|WHERE|INNER JOIN|LEFT OUTER JOIN|RIGHT OUTER JOIN|FULL OUTER JOIN|NATURAL JOIN|LEFT JOIN|RIGHT JOIN|FULL JOIN|JOIN|GROUP BY|HAVING|ORDER BY|UNION ALL|UNION|INTERSECT|EXCEPT|VALUES|SET)\b/g;
  formatted = formatted.replace(clauseBreakRe, '\n$1');

  // Format CREATE TABLE bodies nicely across lines using balanced parentheses
  formatted = formatCreateTableBlocks(formatted);

  // Break multiple statements separated by `;`
  formatted = formatted.replace(/;\s*(?=\S)/g, ';\n\n');

  // Restore literals
  formatted = formatted.replace(/__SQL_LIT_(\d+)__/g, (_m, idxStr: string) => {
    return placeholders[Number(idxStr)] ?? '';
  });

  return formatted;
}

function formatCreateTableBlocks(sql: string): string {
  const headerRe = /\bCREATE TABLE\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gi;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = headerRe.exec(sql)) !== null) {
    const start = match.index;
    const tblName = match[1];
    const openIdx = headerRe.lastIndex - 1;

    let depth = 1;
    let i = openIdx + 1;
    while (i < sql.length && depth > 0) {
      if (sql[i] === '(') depth++;
      else if (sql[i] === ')') depth--;
      i++;
    }
    if (depth !== 0) continue; // unbalanced parens: leave untouched

    const body = sql.slice(openIdx + 1, i - 1);
    let afterClose = i;
    let semi = '';
    while (afterClose < sql.length && sql[afterClose] === ' ') afterClose++;
    if (sql[afterClose] === ';') {
      semi = ';';
      afterClose++;
    }

    const parts: string[] = [];
    let partDepth = 0;
    let buf = '';
    for (const ch of body) {
      if (ch === '(') partDepth++;
      else if (ch === ')') partDepth = Math.max(0, partDepth - 1);
      if (ch === ',' && partDepth === 0) {
        if (buf.trim()) parts.push(buf.trim());
        buf = '';
      } else {
        buf += ch;
      }
    }
    if (buf.trim()) parts.push(buf.trim());

    result += sql.slice(lastIndex, start);
    result += `CREATE TABLE ${tblName} (\n    ${parts.join(',\n    ')}\n)${semi}`;
    lastIndex = afterClose;
    headerRe.lastIndex = afterClose;
  }

  result += sql.slice(lastIndex);
  return result;
}

export type SqlTokenKind = 'plain' | 'keyword' | 'function' | 'type' | 'string' | 'number' | 'comment';

export interface SqlToken {
  kind: SqlTokenKind;
  text: string;
}

const TOKEN_RE =
  /(--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

/**
 * Tokenizes SQL code into lightweight syntax spans for dark IDE display.
 */
export function tokenizeSql(code: string): SqlToken[] {
  const tokens: SqlToken[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  TOKEN_RE.lastIndex = 0;

  while ((match = TOKEN_RE.exec(code)) !== null) {
    if (match.index > lastIdx) {
      tokens.push({ kind: 'plain', text: code.slice(lastIdx, match.index) });
    }
    const text = match[0];
    let kind: SqlTokenKind = 'plain';
    if (text.startsWith('--') || text.startsWith('/*')) {
      kind = 'comment';
    } else if (text.startsWith("'") || text.startsWith('"')) {
      kind = 'string';
    } else if (/^\d/.test(text)) {
      kind = 'number';
    } else {
      const up = text.toUpperCase();
      if (KEYWORD_SET.has(up)) kind = 'keyword';
      else if (FUNCTION_SET.has(up)) kind = 'function';
      else if (TYPE_SET.has(up)) kind = 'type';
    }
    tokens.push({ kind, text });
    lastIdx = match.index + text.length;
  }

  if (lastIdx < code.length) {
    tokens.push({ kind: 'plain', text: code.slice(lastIdx) });
  }
  return tokens;
}
