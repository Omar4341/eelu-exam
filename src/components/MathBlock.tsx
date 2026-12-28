import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathBlockProps {
  latex: string;
  displayMode?: boolean;
}

function renderKatexSafe(latex: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(latex, {
      throwOnError: true,
      displayMode,
      trust: false,
      maxExpand: 1000,
      maxSize: 100,
    });
  } catch {
    return null;
  }
}

/**
 * Renders standalone LaTeX safely with KaTeX:
 * - Explicitly sets `trust: false` and expansion/size limits.
 * - On any parse/render error, renders raw text as a plain React text node (NEVER via dangerouslySetInnerHTML).
 */
export const MathBlock: React.FC<MathBlockProps> = ({ latex, displayMode = true }) => {
  const html = useMemo<string | null>(() => renderKatexSafe(latex, displayMode), [latex, displayMode]);

  if (html === null) {
    return (
      <div
        dir="ltr"
        className="my-3 overflow-x-auto rounded-xl bg-slate-50 px-4 py-3 text-center font-mono text-xs text-slate-700 dark:bg-slate-800/70 dark:text-slate-200"
      >
        {latex}
      </div>
    );
  }

  return (
    <div
      dir="ltr"
      className="etqan-math-block my-3 overflow-x-auto rounded-xl bg-slate-50 px-4 py-3 text-center dark:bg-slate-800/70"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

interface InlineMathProps {
  latex: string;
}

const InlineMath: React.FC<InlineMathProps> = ({ latex }) => {
  const html = useMemo<string | null>(() => renderKatexSafe(latex, false), [latex]);
  if (html === null) {
    return (
      <code dir="ltr" className="etqan-code-inline">
        {latex}
      </code>
    );
  }
  return (
    <span
      dir="ltr"
      className="etqan-math-inline"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};

type RichSegment =
  | { kind: 'text'; value: string }
  | { kind: 'codeblock'; lang: string; value: string }
  | { kind: 'display_math'; value: string }
  | { kind: 'inline_math'; value: string }
  | { kind: 'inline_code'; value: string };

/**
 * Tokenizes plain Arabic/English text containing:
 * - Fenced code blocks: ```lang\n...\n```
 * - Display math: $$...$$ or \[...\]
 * - Inline math: $...$ (excluding currency like $100) or \(...\)
 * - Inline code: `...`
 */
function parseRichSegments(input: string): RichSegment[] {
  if (!input) return [];
  const tokenRe =
    /```([a-zA-Z0-9_+#.-]*)\r?\n([\s\S]*?)```|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)|\$([^$\n]+?)\$|`([^`\n]+?)`/g;

  const segments: RichSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(input)) !== null) {
    // Skip single-$ currency patterns like "$50" or "$ 100" when followed by non-math prose
    if (match[6] !== undefined) {
      const candidate = match[6].trim();
      if (!candidate || /^\d+(?:[.,]\d+)?$/.test(candidate)) {
        continue;
      }
    }

    if (match.index > lastIndex) {
      segments.push({ kind: 'text', value: input.slice(lastIndex, match.index) });
    }

    if (match[2] !== undefined) {
      segments.push({
        kind: 'codeblock',
        lang: (match[1] ?? '').trim(),
        value: match[2].replace(/\r?\n$/, ''),
      });
    } else if (match[3] !== undefined || match[4] !== undefined) {
      segments.push({
        kind: 'display_math',
        value: (match[3] ?? match[4] ?? '').trim(),
      });
    } else if (match[5] !== undefined || match[6] !== undefined) {
      segments.push({
        kind: 'inline_math',
        value: (match[5] ?? match[6] ?? '').trim(),
      });
    } else if (match[7] !== undefined) {
      segments.push({
        kind: 'inline_code',
        value: match[7],
      });
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < input.length) {
    segments.push({ kind: 'text', value: input.slice(lastIndex) });
  }
  return segments;
}

interface RichMathTextProps {
  text: string;
  className?: string;
}

/**
 * Renders mixed Arabic/English text with properly isolated, spaced inline/display KaTeX math
 * and inline/fenced code blocks so math symbols never collide with Arabic RTL text.
 */
export const RichMathText: React.FC<RichMathTextProps> = ({ text, className }) => {
  const segments = useMemo(() => parseRichSegments(text), [text]);

  if (segments.length === 0) return null;
  if (segments.length === 1 && segments[0].kind === 'text') {
    return <span className={className}>{text}</span>;
  }

  return (
    <span className={className}>
      {segments.map((seg, i) => {
        if (seg.kind === 'text') {
          return <React.Fragment key={i}>{seg.value}</React.Fragment>;
        }
        if (seg.kind === 'inline_math') {
          return <InlineMath key={i} latex={seg.value} />;
        }
        if (seg.kind === 'display_math') {
          return <MathBlock key={i} latex={seg.value} displayMode />;
        }
        if (seg.kind === 'inline_code') {
          return (
            <code key={i} dir="ltr" className="etqan-code-inline">
              {seg.value}
            </code>
          );
        }
        return (
          <pre
            key={i}
            dir="ltr"
            className="code-block my-3 overflow-x-auto rounded-xl bg-slate-900 p-3.5 text-left font-mono text-xs leading-relaxed text-slate-100"
          >
            {seg.lang && (
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-400">
                {seg.lang}
              </div>
            )}
            <code>{seg.value}</code>
          </pre>
        );
      })}
    </span>
  );
};
