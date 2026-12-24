import React from 'react';

interface FolderCoverImageProps {
  src: string;
  alt: string;
  fit?: 'contain' | 'cover';
  compact?: boolean;
  zoomOnHover?: boolean;
}

/**
 * Seamless folder & exam cover renderer:
 * - `contain` (default): full-brightness blurred edge-bleed background matching the image's exact edge colors
 *   + crisp uncropped centered foreground image (no dark box seam around logos/square artwork!)
 * - `cover`: full-bleed edge-to-edge fill for wide landscape photos
 */
export const FolderCoverImage: React.FC<FolderCoverImageProps> = ({
  src,
  alt,
  fit = 'contain',
  compact = false,
  zoomOnHover = true,
}) => {
  if (fit === 'cover') {
    return (
      <div className="relative h-full w-full overflow-hidden">
        <img
          src={src}
          alt={alt}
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
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden">
      {/* Full-brightness edge-matched blurred bleed so logos/square images blend seamlessly */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full scale-[2.2] object-cover blur-3xl saturate-110"
      />

      {/* Crisp, completely uncropped foreground image */}
      <div
        className={`relative z-10 flex h-full w-full items-center justify-center ${
          compact ? 'p-0.5' : 'px-4 py-2.5'
        }`}
      >
        <img
          src={src}
          alt={alt}
          className={`max-h-full max-w-full object-contain ${
            compact ? 'rounded-md' : 'rounded-xl'
          } ${zoomOnHover ? 'transition-transform duration-300 group-hover:scale-[1.03]' : ''}`}
        />
      </div>
    </div>
  );
};
