import React from 'react';

interface FolderCoverImageProps {
  src: string;
  alt: string;
  fit?: 'contain' | 'cover';
  compact?: boolean;
  zoomOnHover?: boolean;
}

/**
 * Crisp folder cover image renderer that handles square logos, portrait book covers,
 * and wide banners cleanly without ugly zooming or cropping.
 * - `contain` (default): color-matched soft blurred ambient backdrop + 100% intact centered foreground image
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
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/35 via-transparent to-slate-950/15"
          />
        )}
      </div>
    );
  }

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-slate-900">
      {/* Ambient color-matched blurred backdrop fills edges smoothly */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-2xl saturate-125"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-slate-950/20"
      />

      {/* Crisp, completely uncropped foreground image */}
      <div
        className={`relative z-10 flex h-full w-full items-center justify-center ${
          compact ? 'p-1' : 'px-5 py-3.5'
        }`}
      >
        <img
          src={src}
          alt={alt}
          className={`max-h-full max-w-full object-contain ${
            compact
              ? 'rounded-lg'
              : 'rounded-xl drop-shadow-[0_8px_20px_rgba(0,0,0,0.28)]'
          } ${zoomOnHover ? 'transition-transform duration-300 group-hover:scale-[1.04]' : ''}`}
        />
      </div>
    </div>
  );
};
