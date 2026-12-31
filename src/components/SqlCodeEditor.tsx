import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Code2, Database, Sparkles, Terminal, Trash2, Wand2 } from 'lucide-react';
import {
  extractSchemaFromText,
  formatSqlCode,
  getSqlSuggestions,
  tokenizeSql,
  type SqlSuggestion,
  type SqlSuggestionKind,
  type SqlTokenKind,
} from '../lib/sqlAssistant';

interface SqlCodeEditorProps {
  value: string;
  onChange: (nextCode: string) => void;
  language?: string;
  schemaHint?: string;
  disabled?: boolean;
  placeholder?: string;
}

const TOKEN_COLORS: Record<SqlTokenKind, string> = {
  plain: 'text-slate-100',
  keyword: 'font-bold text-sky-400',
  function: 'font-semibold text-purple-300',
  type: 'font-semibold text-teal-300',
  string: 'text-amber-300',
  number: 'text-emerald-300',
  comment: 'italic text-slate-500',
};

const SUGGESTION_BADGE: Record<SqlSuggestionKind, { label: string; cls: string }> = {
  table: { label: 'TABLE', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' },
  column: { label: 'COL', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' },
  keyword: { label: 'SQL', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/40' },
  function: { label: 'FUNC', cls: 'bg-purple-500/20 text-purple-300 border-purple-500/40' },
  type: { label: 'TYPE', cls: 'bg-teal-500/20 text-teal-300 border-teal-500/40' },
  snippet: { label: 'SNIP', cls: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/40' },
};

export const SqlCodeEditor: React.FC<SqlCodeEditorProps> = ({
  value,
  onChange,
  language = 'sql',
  schemaHint = '',
  disabled = false,
  placeholder = '-- اكتب كود الـ SQL هنا... اضغط Ctrl + Space للاقتراحات (SSMS IntelliSense)',
}) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const highlightRef = useRef<HTMLPreElement | null>(null);
  const gutterRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [acOpen, setAcOpen] = useState(false);
  const [acIndex, setAcIndex] = useState(0);
  const [cursorPos, setCursorPos] = useState(0);
  const [formatNotice, setFormatNotice] = useState(false);

  const isSql = language.toLowerCase().includes('sql');
  const schema = useMemo(() => (isSql ? extractSchemaFromText(schemaHint) : { tables: [] }), [isSql, schemaHint]);
  const tokens = useMemo(() => (isSql ? tokenizeSql(value) : [{ kind: 'plain' as const, text: value }]), [isSql, value]);
  const lineCount = useMemo(() => Math.max(8, value.split('\n').length + 1), [value]);

  const acContext = useMemo(() => {
    if (!acOpen || !isSql) return null;
    return getSqlSuggestions(value, cursorPos, schema);
  }, [acOpen, isSql, value, cursorPos, schema]);

  const suggestions = acContext?.suggestions ?? [];

  useEffect(() => {
    if (acIndex >= suggestions.length) {
      setAcIndex(0);
    }
  }, [acIndex, suggestions.length]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAcOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const syncScroll = () => {
    const ta = textareaRef.current;
    if (!ta) return;
    if (highlightRef.current) {
      highlightRef.current.scrollTop = ta.scrollTop;
      highlightRef.current.scrollLeft = ta.scrollLeft;
    }
    if (gutterRef.current) {
      gutterRef.current.scrollTop = ta.scrollTop;
    }
  };

  const openAutocomplete = (pos?: number) => {
    if (!isSql || disabled) return;
    const ta = textareaRef.current;
    const nextPos = pos ?? ta?.selectionStart ?? value.length;
    setCursorPos(nextPos);
    setAcIndex(0);
    setAcOpen(true);
    ta?.focus();
  };

  const applySuggestion = (item: SqlSuggestion) => {
    const ta = textareaRef.current;
    const ctx = acContext ?? getSqlSuggestions(value, ta?.selectionStart ?? value.length, schema);
    const before = value.slice(0, ctx.replaceStart);
    const after = value.slice(ctx.replaceEnd);
    const needsSpace =
      item.kind === 'keyword' && !after.startsWith(' ') && !after.startsWith('\n') && !after.startsWith('(');
    const inserted = item.insertText + (needsSpace ? ' ' : '');
    const nextValue = before + inserted + after;
    const nextCursor =
      item.insertText.endsWith('()')
        ? ctx.replaceStart + item.insertText.length - 1
        : ctx.replaceStart + inserted.length;

    onChange(nextValue);
    setAcOpen(false);
    setCursorPos(nextCursor);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCursor, nextCursor);
      }
    });
  };

  const handleFormat = () => {
    if (!isSql || disabled || !value.trim()) return;
    const formatted = formatSqlCode(value);
    onChange(formatted);
    setAcOpen(false);
    setFormatNotice(true);
    window.setTimeout(() => setFormatNotice(false), 1600);
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const ta = e.currentTarget;

    // Ctrl + Space (or Alt + Space fallback on Arabic keyboards) -> SSMS IntelliSense
    if ((e.ctrlKey || e.metaKey || e.altKey) && e.code === 'Space') {
      e.preventDefault();
      openAutocomplete(ta.selectionStart);
      return;
    }

    // Shift + Alt + F -> Format SQL
    if (e.shiftKey && e.altKey && (e.key === 'F' || e.key === 'f')) {
      e.preventDefault();
      handleFormat();
      return;
    }

    if (acOpen && suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setAcIndex((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setAcIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault();
        const chosen = suggestions[acIndex] ?? suggestions[0];
        if (chosen) applySuggestion(chosen);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setAcOpen(false);
        return;
      }
    }

    // Tab inserts 4 spaces inside code editor instead of losing focus
    if (e.key === 'Tab' && !e.shiftKey) {
      e.preventDefault();
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const next = value.slice(0, start) + '    ' + value.slice(end);
      onChange(next);
      requestAnimationFrame(() => {
        ta.setSelectionRange(start + 4, start + 4);
      });
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextVal = e.target.value;
    const pos = e.target.selectionStart;
    onChange(nextVal);
    setCursorPos(pos);

    if (isSql) {
      // Automatically open IntelliSense right after typing a dot (e.g., `employee.`)
      if (pos > 1 && nextVal[pos - 1] === '.' && /[A-Za-z0-9_]/.test(nextVal[pos - 2])) {
        setAcIndex(0);
        setAcOpen(true);
      } else if (acOpen) {
        const prevChar = nextVal[pos - 1] ?? '';
        if (!/[A-Za-z0-9_.]/.test(prevChar)) {
          setAcOpen(false);
        }
      }
    }
  };

  const insertQuickSnippet = (text: string) => {
    if (disabled) return;
    const ta = textareaRef.current;
    const start = ta?.selectionStart ?? value.length;
    const end = ta?.selectionEnd ?? value.length;
    const sep = start > 0 && !/[\s(]$/.test(value.slice(0, start)) ? ' ' : '';
    const next = value.slice(0, start) + sep + text + ' ' + value.slice(end);
    const nextPos = start + sep.length + text.length + 1;
    onChange(next);
    setCursorPos(nextPos);
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextPos, nextPos);
      }
    });
  };

  return (
    <div
      ref={containerRef}
      className="relative overflow-hidden rounded-2xl border-2 border-slate-700/90 bg-[#0D1526] shadow-[0_14px_34px_-14px_rgba(2,6,23,0.65)]"
    >
      {/* SSMS-Style Dark IDE Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#111C33] px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
            <Terminal className="h-4 w-4" />
          </span>
          <div className="text-right">
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs font-black tracking-wide text-slate-100 uppercase">
                {language || 'SQL'} Editor
              </span>
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                تدريب بدون درجات
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {isSql && (
            <>
              <button
                type="button"
                disabled={disabled}
                onClick={() => openAutocomplete()}
                title="اقتراحات SQL (Ctrl + Space)"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-extrabold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-45"
              >
                <Sparkles className="h-3.5 w-3.5 text-sky-400" />
                <span>اقتراحات</span>
                <kbd className="hidden rounded bg-slate-900/80 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 sm:inline">
                  Ctrl+Space
                </kbd>
              </button>

              <button
                type="button"
                disabled={disabled || !value.trim()}
                onClick={handleFormat}
                title="تنسيق كود SQL تلقائياً (Shift + Alt + F)"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-extrabold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-40"
              >
                <Wand2 className="h-3.5 w-3.5 text-indigo-300" />
                <span>{formatNotice ? 'تم التنسيق ✓' : 'تنسيق الكود'}</span>
              </button>
            </>
          )}

          {value.trim().length > 0 && !disabled && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                setAcOpen(false);
                textareaRef.current?.focus();
              }}
              title="مسح الكود"
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-700 bg-slate-800/80 px-2 py-1.5 text-[11px] font-bold text-slate-300 transition hover:border-rose-500/50 hover:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Detected Tables Quick-Insert Strip (SSMS Object Explorer mini-bar) */}
      {isSql && schema.tables.length > 0 && (
        <div
          dir="ltr"
          className="flex flex-wrap items-center gap-1.5 border-b border-slate-800/80 bg-[#0F192E] px-3.5 py-2 text-left"
        >
          <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wide text-slate-400 uppercase">
            <Database className="h-3 w-3 text-emerald-400" />
            Tables:
          </span>
          {schema.tables.map((tbl) => (
            <button
              key={tbl.name}
              type="button"
              disabled={disabled}
              onClick={() => insertQuickSnippet(tbl.name)}
              title={`${tbl.name} (${tbl.columns.join(', ')})`}
              className="cursor-pointer rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[11px] font-bold text-emerald-300 transition hover:bg-emerald-500/20"
            >
              {tbl.name}
              <span className="ml-1 text-[10px] font-normal text-slate-400">
                ({tbl.columns.length})
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Editor Body: Line Numbers + Syntax Highlight Overlay + Editable Textarea */}
      <div dir="ltr" className="relative flex min-h-[210px] font-mono text-xs leading-6 sm:min-h-[220px] sm:text-[13.5px]">
        {/* Line Numbers Gutter */}
        <div
          ref={gutterRef}
          aria-hidden="true"
          className="w-8 shrink-0 select-none overflow-hidden border-r border-slate-800 bg-[#0A101E] py-3.5 pr-2 text-right text-[11px] leading-6 text-slate-600 sm:w-11 sm:pr-2.5 sm:text-xs"
        >
          {Array.from({ length: lineCount }, (_, idx) => (
            <div key={idx}>{idx + 1}</div>
          ))}
        </div>

        {/* Layered Syntax Mirror & Textarea */}
        <div className="relative flex-1 overflow-hidden">
          <pre
            ref={highlightRef}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 m-0 overflow-hidden whitespace-pre-wrap break-words p-3 font-mono text-xs leading-6 sm:p-3.5 sm:text-[13.5px]"
          >
            {value ? (
              tokens.map((tok, i) => (
                <span key={i} className={TOKEN_COLORS[tok.kind]}>
                  {tok.text}
                </span>
              ))
            ) : (
              <span className="text-slate-500/80">{placeholder}</span>
            )}
            {'\n'}
          </pre>

          <textarea
            ref={textareaRef}
            value={value}
            disabled={disabled}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            onScroll={syncScroll}
            onClick={(e) => setCursorPos(e.currentTarget.selectionStart)}
            onKeyUp={(e) => setCursorPos(e.currentTarget.selectionStart)}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            rows={9}
            aria-label="محرر كود SQL"
            className="relative z-10 h-full min-h-[210px] w-full resize-y bg-transparent p-3 font-mono text-xs leading-6 text-transparent caret-sky-400 selection:bg-sky-500/30 focus:outline-none disabled:cursor-not-allowed sm:min-h-[220px] sm:p-3.5 sm:text-[13.5px]"
          />
        </div>
      </div>

      {/* SSMS IntelliSense Autocomplete Popup */}
      {acOpen && isSql && (
        <div
          dir="ltr"
          role="listbox"
          aria-label="SQL Autocomplete Suggestions"
          className="border-t border-sky-500/35 bg-[#0F1B33] shadow-2xl"
        >
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-1.5 text-[11px] font-bold text-slate-400">
            <span className="inline-flex items-center gap-1.5 text-sky-300">
              <Code2 className="h-3.5 w-3.5" />
              <span>SSMS IntelliSense ({suggestions.length})</span>
            </span>
            <span className="hidden text-[10px] text-slate-500 sm:inline">↑↓ تنقل • Enter/Tab إدراج • Esc إغلاق</span>
          </div>

          {suggestions.length === 0 ? (
            <div className="px-3.5 py-3 text-xs text-slate-400">
              No matching SQL suggestions for &ldquo;{acContext?.prefix ?? ''}&rdquo;
            </div>
          ) : (
            <div className="max-h-52 overflow-y-auto py-1">
              {suggestions.map((item, idx) => {
                const badge = SUGGESTION_BADGE[item.kind];
                const isSelected = idx === acIndex;
                return (
                  <button
                    key={`${item.kind}-${item.label}-${idx}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applySuggestion(item);
                    }}
                    onMouseEnter={() => setAcIndex(idx)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 px-3.5 py-1.5 text-left text-xs transition ${
                      isSelected
                        ? 'bg-sky-500/25 text-white'
                        : 'text-slate-200 hover:bg-slate-800/70'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className={`inline-flex w-12 shrink-0 items-center justify-center rounded border px-1 py-0.5 font-mono text-[9px] font-black ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                      <span className="truncate font-mono font-bold">{item.label}</span>
                    </div>
                    <span className="hidden truncate text-[11px] text-slate-400 sm:inline">{item.detail}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Compact Footer Hint Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#0A101E] px-3.5 py-2 text-[11px] font-semibold text-slate-400">
        <span>
          اضغط <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-sky-300">Ctrl + Space</kbd> للاقتراحات • يمكنك التعديل بحرية حتى بعد إظهار الحل
        </span>
        <span dir="ltr" className="font-mono text-[10px] text-slate-500">
          {value.length} chars • {value ? value.split('\n').length : 0} lines
        </span>
      </div>
    </div>
  );
};
