import React, { useEffect, useState } from 'react';
import { inlineImageUrl, safeHttpsUrl } from '../lib/safeUrl';
import { fileService, isServerFileRef } from '../services/fileService';

interface ProtectedImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src: string;
}

/** Resolve private R2 references with authenticated requests before rendering them. */
export function useImageSource(src: string): string | null {
  const [download, setDownload] = useState<{ src: string; url: string } | null>(null);
  const serverFile = isServerFileRef(src);
  useEffect(() => {
    if (!serverFile) return;
    let active = true;
    setDownload(null);
    void fileService.getFileDisplayUrl(src).then(url => {
      if (active && url) setDownload({ src, url });
    });
    return () => { active = false; };
  }, [serverFile, src]);
  if (!serverFile) return inlineImageUrl(src);
  return download?.src === src ? download.url : null;
}

export const ProtectedImage: React.FC<ProtectedImageProps> = ({ src, alt = '', ...rest }) => {
  const resolved = useImageSource(src);
  if (resolved) return <img src={resolved} alt={alt} {...rest} />;
  const external = safeHttpsUrl(src);
  return external ? (
    <a href={external} target="_blank" rel="noopener noreferrer" className="font-bold underline">
      فتح {alt || 'الصورة'} في نافذة جديدة
    </a>
  ) : null;
};
