import type { Bilingual } from './index';

export type ArticleStatus = 'draft' | 'published';

export type FaqStatus = 'draft' | 'published';

export interface FaqItem {
  id: string;
  question: Bilingual;
  answer: Bilingual;
  sortOrder: number;
  status: FaqStatus;
  updatedAt: string;
}

/** Editable About / brand-story / trust copy. */
export interface SiteContent {
  brandName: Bilingual;
  tagline: Bilingual;
  storyTitle: Bilingual;
  storyParagraphs: Bilingual[];
  standardsTitle: Bilingual;
  standardsIntro: Bilingual;
  trustTitle: Bilingual;
  trustIntro: Bilingual;
  showroomNote: Bilingual;
  updatedAt: string | null;
}

export interface StoreSettings {
  storeName: string;
  logoUrl: string;
  whatsapp: string;
  phone: string;
  email: string;
  address: string;
  openingHours: string;
  socialLinks: {
    instagram: string;
    tiktok: string;
    x: string;
    facebook: string;
    snapchat: string;
  };
  seoTitle: string;
  seoDescription: string;
  deliveryZones: Array<{
    id: string;
    name: Bilingual;
    eta: Bilingual;
    fee: number;
    freeOver: number;
  }>;
  updatedAt: string | null;
}

export interface ActivityEntry {
  id: string;
  actorId: string;
  actorLabel: string;
  action: string;
  targetType: string;
  targetId: string;
  detail: string;
  createdAt: string;
}
