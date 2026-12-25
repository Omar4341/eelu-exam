import React, { useEffect, useRef, useState } from 'react';
import { fileService, isServerFileRef } from '../services/fileService';

interface FolderCoverImageProps {
  src: string;
  alt: string;
  fit?: 'auto' | 'contain' | 'cover';
  compact?: boolean;
  zoomOnHover?: boolean;
}

interface ImageAnalysis {
  solidBg: string | null;
  aspectRatio: number;
}

function getUniformOpaqueColor(samples: Uint8ClampedArray[]): string | null {
  if (samples.length === 0 || samples.some((s) => s[3] < 220)) {
    return null;
  }
  const base = samples[0];
  const isUniform = samples.every((s) => {
    const dr = s[0] - base[0];
    const dg = s[1] - base[1];
    const db = s[2] - base[2];
    return Math.sqrt(dr * dr + dg * dg + db * db) < 40;
  });
  if (!isUniform) return null;

  const r = Math.round(samples.reduce((acc, s) => acc + s[0], 0) / samples.length);
  const g = Math.round(samples.reduce((acc, s) => acc + s[1], 0) / samples.length);
  const b = Math.round(samples.reduce((acc, s) => acc + s[2], 0) / samples.length);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Samples the edges of an image on a tiny offscreen canvas (<1ms) to detect:
 * 1) Solid-background square or rounded-corner logos/icons (e.g. square/squircle EX logo) ->
 *    returns that exact edge rgb() color so the card blends 100% seamlessly edge-to-edge with zero seam!
 * 2) Truly floating transparent cutouts -> returns `'transparent'`.
 * 3) Real photographs / textured artwork -> returns `null` so `auto` fills cleanly with `object-cover`.
 */
function analyzeImageEdges(img: HTMLImageElement): ImageAnalysis {
  const aspectRatio =
    img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;

  try {
    const canvas = document.createElement('canvas');
    const size = 24;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { solidBg: null, aspectRatio };

    ctx.drawImage(img, 0, 0, size, size);
    const mid = Math.floor(size / 2);

    const cornerPts: Array<[number, number]> = [
      [1, 1],
      [size - 2, 1],
      [1, size - 2],
      [size - 2, size - 2],
    ];
    const edgeMidPts: Array<[number, number]> = [
      [mid, 2],
      [mid, size - 3],
      [2, mid],
      [size - 3, mid],
    ];

    const cornerSamples = cornerPts.map(([x, y]) => ctx.getImageData(x, y, 1, 1).data);
    const edgeMidSamples = edgeMidPts.map(([x, y]) => ctx.getImageData(x, y, 1, 1).data);

    // Case 1: Full square solid-background graphic (corners + edge midpoints all match)
    const fullSolid = getUniformOpaqueColor([...cornerSamples, ...edgeMidSamples]);
    if (fullSolid) {
      return { solidBg: fullSolid, aspectRatio };
    }

    // Case 2: Rounded-corner / squircle app icon on transparent PNG (transparent corners, uniform opaque side edges)
    if (cornerSamples.every((s) => s[3] < 120)) {
      const roundedIconBg = getUniformOpaqueColor(edgeMidSamples);
      if (roundedIconBg) {
        return { solidBg: roundedIconBg, aspectRatio };
      }
      // Case 3: Truly floating transparent cutout (both corners & edges are transparent)
      if (edgeMidSamples.every((s) => s[3] < 20)) {
        return { solidBg: 'transparent', aspectRatio };
      }
    }
  } catch {
    // Cross-origin image without CORS — fall back gracefully
  }

  return { solidBg: null, aspectRatio };
}

/**
 * Smart Folder & Exam Cover Renderer:
 * - `auto` (default):
 *   - Logos / solid-background or rounded-corner icons -> exact pixel-matched background fill + seamless edge-to-edge fit (ZERO seam, ZERO cropping!)
 *   - Real photographs / wide banners -> crisp edge-to-edge `object-cover` (ZERO empty side gaps!)
 * - `contain`: forces uncropped view with exact corner color fill (or soft blur fallback)
 * - `cover`: forces full-bleed `object-cover`
 */
export const FolderCoverImage: React.FC<FolderCoverImageProps> = ({
  src,
  alt,
  fit = 'auto',
  compact = false,
  zoomOnHover = true,
}) => {
  const [resolvedSrc, setResolvedSrc] = useState<string>(() =>
    isServerFileRef(src) ? '' : src
  );
  const [analysis, setAnalysis] = useState<ImageAnalysis | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  useEffect(() => {
    if (!isServerFileRef(src)) {
      setResolvedSrc(src);
      return;
    }
    let active = true;
    setResolvedSrc('');
    void fileService.getFileDisplayUrl(src).then((url) => {
      if (active && url) setResolvedSrc(url);
    });
    return () => {
      active = false;
    };
  }, [src]);

  useEffect(() => {
    setAnalysis(null);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setAnalysis(analyzeImageEdges(el));
    }
  }, [resolvedSrc]);

  if (!resolvedSrc) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-slate-100 dark:bg-slate-900" />
    );
  }

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    setAnalysis(analyzeImageEdges(e.currentTarget));
  };

  const hasExactEdgeColor = Boolean(analysis?.solidBg && analysis.solidBg !== 'transparent');
  const isTransparentGraphic = analysis?.solidBg === 'transparent';

  // Determine effective render mode
  const useCover =
    fit === 'cover' ||
    (fit === 'auto' && analysis !== null && !hasExactEdgeColor && !isTransparentGraphic);

  if (useCover) {
    return (
      <div className="relative h-full w-full overflow-hidden">
        <img
          ref={imgRef}
          src={resolvedSrc}
          alt={alt}
          onLoad={handleLoad}
          className={`h-full w-full object-cover object-center ${
            zoomOnHover ? 'transition-transform duration-300 group-hover:scale-105' : ''
          }`}
        />
        {!compact && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/25 via-transparent to-slate-950/10"
          />
        )}
      </div>
    );
  }

  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={hasExactEdgeColor ? { backgroundColor: analysis!.solidBg! } : undefined}
    >
      {/* Only use blurred bleed when there is NO exact solid edge color (e.g. forced contain on a photo) */}
      {!hasExactEdgeColor && !isTransparentGraphic && (
        <img
          src={resolvedSrc}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full scale-[2.2] object-cover blur-3xl saturate-110"
        />
      )}

      {/* Seamless uncropped foreground image — zero seam when edge color matches! */}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        onLoad={handleLoad}
        className={`relative z-10 h-full w-full object-contain ${
          isTransparentGraphic ? (compact ? 'p-1' : 'p-4') : ''
        } ${zoomOnHover ? 'transition-transform duration-300 group-hover:scale-[1.04]' : ''}`}
      />
    </div>
  );
};
