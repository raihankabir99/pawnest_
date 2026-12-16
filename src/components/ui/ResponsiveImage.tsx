import type { CSSProperties } from 'react';
import { imageManifest } from '../../data/imageManifest';

interface Props {
  src: string;
  alt: string;
  className?: string;
  sizes?: string;
  /** Above-the-fold images get eager loading and high fetch priority. */
  priority?: boolean;
  width?: number;
  height?: number;
  style?: CSSProperties;
  ariaHidden?: boolean;
  /** Lets a card swap to its own graceful fallback when an image fails to load. */
  onError?: () => void;
}

function variant(src: string, width: number): string {
  return src.replace(/\.(jpe?g|png)$/i, `-${width}.webp`);
}

/**
 * Responsive image with explicit intrinsic dimensions (no layout shift) and a
 * WebP srcset when derivatives exist. Falls back to the original JPEG.
 */
export default function ResponsiveImage({
  src,
  alt,
  className,
  sizes = '100vw',
  priority = false,
  width,
  height,
  style,
  ariaHidden,
  onError,
}: Props) {
  const meta = imageManifest[src];
  const dimensions = {
    width: width ?? meta?.width,
    height: height ?? meta?.height,
  };

  const srcSet = meta ? meta.widths.map((w) => `${variant(src, w)} ${w}w`).join(', ') : undefined;

  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? sizes : undefined}
      alt={alt}
      aria-hidden={ariaHidden || undefined}
      width={dimensions.width}
      height={dimensions.height}
      loading={priority ? 'eager' : 'lazy'}
      decoding={priority ? 'sync' : 'async'}
      {...({ fetchpriority: priority ? 'high' : 'auto' } as Record<string, string>)}
      className={className}
      style={style}
      onError={onError}
    />
  );
}
