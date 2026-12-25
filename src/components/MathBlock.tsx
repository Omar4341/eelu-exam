import React, { useMemo } from 'react';
import katex from 'katex';
import 'katex/dist/katex.min.css';

interface MathBlockProps {
  latex: string;
  displayMode?: boolean;
}

/**
 * Renders LaTeX safely with KaTeX:
 * - Explicitly sets `trust: false` and expansion/size limits.
 * - On any parse/render error, renders raw text as a plain React text node (NEVER via dangerouslySetInnerHTML).
 */
export const MathBlock: React.FC<MathBlockProps> = ({ latex, displayMode = true }) => {
  const html = useMemo<string | null>(() => {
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
  }, [latex, displayMode]);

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
      className="my-3 overflow-x-auto rounded-xl bg-slate-50 px-4 py-3 text-center dark:bg-slate-800/70"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
