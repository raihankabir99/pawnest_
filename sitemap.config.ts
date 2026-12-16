import type { Plugin } from 'vite';
import fs from 'fs';
import path from 'path';

const CHANGE_FREQ = 'monthly';
const PRIORITY = 0.8;

const MAIN_ROUTES = [
  '/',
  '/shop',
  '/birds',
  '/about',
  '/contact',
  '/journal',
  '/gallery',
];

const DETAIL_ROUTES = [
  { route: (id: string) => `/product/${id}`, ids: ['ahsa-domed-salon-cage', 'cold-pressed-grey-pellets', 'olive-wood-foraging-ladder'] },
  { route: (slug: string) => `/journal/${slug}`, ids: ['african-grey-for-beginners', 'feeding-the-african-grey', 'early-signs-of-illness', 'sizing-a-habitat-correctly', 'indoor-flight-and-enrichment', 'the-first-week-at-home'] },
  { route: (id: string) => `/birds/${id}`, ids: ['african-grey-congo', 'blue-fronted-amazon', 'sun-conure'] },
];

function xmlEscape(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildPaths(): string[] {
  const paths = new Set<string>(MAIN_ROUTES);
  for (const entry of DETAIL_ROUTES) {
    for (const id of entry.ids) {
      paths.add(entry.route(id));
    }
  }
  return Array.from(paths).sort();
}

export function normalizeSitemapUrl(raw: string | undefined): string {
  return (raw ?? 'https://pawnest.example').replace(/\/$/, '');
}

export default function sitemapPlugin(): Plugin {
  const siteUrl = normalizeSitemapUrl(process.env.VITE_SITE_URL);
  return {
    name: 'pawnest-sitemap',
    apply: 'build',
    async writeBundle() {
      const paths = buildPaths();
      const today = new Date().toISOString().slice(0, 10);
      const lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ...paths.map((path) => {
          const loc = `${siteUrl}${path}`;
          return [
            '  <url>',
            `    <loc>${xmlEscape(loc)}</loc>`,
            `    <changefreq>${CHANGE_FREQ}</changefreq>`,
            `    <priority>${PRIORITY}</priority>`,
            `    <lastmod>${today}</lastmod>`,
            '  </url>',
          ].join('\n');
        }),
        '</urlset>',
      ];
      const xml = lines.join('\n') + '\n';
      const outDir = 'public';
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, 'sitemap.xml'), xml, 'utf-8');
    },
  };
}
