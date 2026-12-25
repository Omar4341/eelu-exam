import React, { useEffect, useState } from 'react';
import { safeMediaPreviewUrl } from '../lib/safeUrl';
import { fileService, isServerFileRef } from '../services/fileService';

interface ProtectedImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string;
}

/**
 * Renders either a safe public image URL or a private `/api/files/:id` R2 asset
 * fetched with `Authorization: Bearer` (never putting JWTs in URL query strings).
 */
export const ProtectedImage: React.FC<ProtectedImageProps> = ({ src, alt = '', ...rest }) => {
  const [resolved, setResolved] = useState<string>(() =>
    isServerFileRef(src) ? '' : (safeMediaPreviewUrl(src) ?? '')
  );

  useEffect(() => {
    if (!isServerFileRef(src)) {
      setResolved(safeMediaPreviewUrl(src) ?? '');
      return;
    }
    let active = true;
    setResolved('');
    void fileService.getFileDisplayUrl(src).then((url) => {
      if (active && url) setResolved(url);
    });
    return () => {
      active = false;
    };
  }, [src]);

  if (!resolved) return null;
  return <img src={resolved} alt={alt} {...rest} />;
};
