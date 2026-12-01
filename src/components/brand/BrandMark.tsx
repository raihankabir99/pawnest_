interface BrandMarkProps {
  className?: string;
  /** `light` swaps to the brighter brass for the emerald surfaces. */
  tone?: 'gold' | 'light';
  alt?: string;
}

/**
 * The house mark: the PawNest bird-and-heart line drawing, keyed out of its
 * studio backdrop. `gold` is the emerald stroke for ivory surfaces, `light` the
 * cream stroke for the emerald ones. Decorative by default — the wordmark
 * beside it carries the accessible name.
 */
export default function BrandMark({ className = 'h-10 w-10', tone = 'gold', alt }: BrandMarkProps) {
  return (
    <img
      src={tone === 'light' ? '/brand/emblem-light-128.png' : '/brand/emblem-128.png'}
      alt={alt ?? ''}
      aria-hidden={alt ? undefined : true}
      width={128}
      height={128}
      decoding="async"
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
}
