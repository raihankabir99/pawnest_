import type { HeroSlide, MobileHeroFocalPreset, MobileHeroImageMeta, MobileHeroTone } from '../types';

export const BIRDS_LEGACY_MOBILE_FRAMES: readonly string[];
export const MOBILE_HERO_LIGHT_IMAGES: ReadonlySet<string>;
export const MOBILE_HERO_DARK_IMAGES: ReadonlySet<string>;
export const MOBILE_HERO_OBJECT_CLASS: Readonly<Record<string, string>>;
export const MOBILE_HERO_LIGHT_SCRIM_CLASS: Readonly<Record<string, string> & { default: string }>;
export const MOBILE_HERO_FOCAL_CLASS: Readonly<Record<MobileHeroFocalPreset, string>>;
export const MOBILE_HERO_FOCAL_OPTIONS: ReadonlyArray<{
  value: '' | MobileHeroFocalPreset;
  en: string;
  ar: string;
}>;

export function isValidHeroImageSrc(value: unknown): value is string;
export function dedupeValidMobileImages(list: unknown): string[];
export function sanitizeMobileImageMeta(raw: unknown): Record<string, MobileHeroImageMeta>;
export function resolveSlideMobileFrames(slide: Partial<HeroSlide> | null | undefined): string[];
export function getMobileFallbackCandidates(frames: string[], desktopImage?: string): string[];
export function resolveMobileImageTone(
  src: string,
  slide: Partial<HeroSlide> | null | undefined,
  options?: { defaultCustomTone?: MobileHeroTone },
): MobileHeroTone;
export function resolveMobileImageObjectClass(
  src: string,
  slide: Partial<HeroSlide> | null | undefined,
): string;
export function resolveMobileLightScrimClass(src: string): string;
export function appendMobileImage(
  list: string[] | undefined,
  url: string,
): { list: string[]; added: boolean; duplicate: boolean };
export function removeMobileImageAt(list: string[] | undefined, index: number): string[];
export function moveMobileImage(list: string[] | undefined, index: number, direction: -1 | 1): string[];
export function getEditableMobileImages(slide: Partial<HeroSlide> | null | undefined): string[];
