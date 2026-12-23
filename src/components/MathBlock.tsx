import React, { useMemo } from 'react';
import katex from 'katex';

interface MathBlockProps {
  latex: string;
  displayMode?: boolean;
}

export const MathBlock: React.FC<MathBlockProps> = ({ latex, displayMode = true }) => {
  const html = useMemo(() => {
    try {
      return katex.renderToString(latex, {
        throwOnError: false,
        displayMode,
      });
    } catch {
      return latex;
    }
  }, [latex, displayMode]);

  return (
    <div
      dir="ltr"
      className="my-3 overflow-x-auto rounded-xl bg-slate-50 px-4 py-3 text-center dark:bg-slate-800/70"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
