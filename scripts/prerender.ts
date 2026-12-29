/**
 * Après `vite build` : une page HTML par adresse du site, pour Google et les aperçus de partage.
 *
 * Chaque page reprend dist/index.html (le site complet démarre ensuite normalement) avec
 * son titre, sa description, son adresse canonique, ses balises Open Graph, ses données
 * structurées (schema.org) et un contenu lisible sans JavaScript. GitHub Pages sert
 * « /course/xyz » depuis « course/xyz.html ». Écrit aussi sitemap.xml, robots.txt et 404.html.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { RaceEvent } from '../src/data/types';
import { collectionItems, COLLECTIONS } from '../src/lib/collections';
import { formatRange } from '../src/lib/dates';
import { DEPARTEMENTS, departementOf, monthPage, monthsWithRaces, REGIONS } from '../src/lib/departements';
import { FORMATS } from '../src/lib/formats';
import { massifEvents, MASSIFS } from '../src/lib/massifs';
import { courseNearbyLinks } from '../src/lib/cities';
import { type TrailItem, trailsSite } from '../src/lib/trailPages';
import { collectionTitle, infoTitle, massifTitle, raceTitle, seasonLabel, TITLES, trailsTitle } from '../src/lib/seoTitles';
import { coursesWord, eventsWord } from '../src/lib/words';
import { cardPhoto, isIllustration } from '../src/lib/photos';

const DIST = 'dist';
const env = Object.fromEntries(
  readFileSync('.env.production', 'utf8')
    .split('\n')
    .map((l) => l.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => [m[1], m[2]]),
);
const SITE_URL = (process.env.VITE_SITE_URL ?? env.VITE_SITE_URL ?? '').replace(/\/$/, '');
if (!SITE_URL) throw new Error('VITE_SITE_URL manquant (.env.production)');
const OG_IMAGE = `${SITE_URL}/og-image.png`;

/** Image d'une page : aperçu de partage (og:image), vignette Google et photo du contenu pré-rendu. */
interface PageImage {
  /** Adresse absolue. */
  url: string;
  alt: string;
  credit?: string;
  width?: number;
  height?: number;
}

/** Largeur × hauteur d'une image WebP fournie avec le site (public/…), pour og:image et <img>. */
function webpSize(file: string): { width: number; height: number } | undefined {
  try {
    const b = readFileSync(file);
    if (b.toString('ascii', 0, 4) !== 'RIFF' || b.toString('ascii', 8, 12) !== 'WEBP') return undefined;
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') {
      const v = b.readUInt32LE(21);
      return { width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff) };
    }
  } catch {
    /* fichier absent : pas de dimensions */
  }
  return undefined;
}

/** Image d'une page à partir d'une photo du site (chemin relatif à public/) ou d'une adresse externe. */
function pageImage(src: string, alt: string, credit?: string): PageImage {
  if (/^https?:\/\//.test(src)) return { url: src, alt, credit };
  const path = src.replace(/^\/+/, '');
  return { url: `${SITE_URL}/${path.split('/').map(encodeURIComponent).join('/')}`, alt, credit, ...(path.endsWith('.webp') ? webpSize(join('public', path)) : {}) };
}

/** Photo en tête du contenu pré-rendu : Google la voit sans JavaScript et peut en faire la vignette du résultat. */
const figure = (img: PageImage | undefined) =>
  img
    ? `<figure><img src="${esc(img.url)}" alt="${esc(img.alt)}"${img.width && img.height ? ` width="${img.width}" height="${img.height}"` : ''} />${
        img.credit ? `<figcaption>Photo : ${esc(img.credit)}</figcaption>` : ''
      }</figure>`
    : '';
const today = new Date().toISOString().slice(0, 10);

const template = readFileSync(join(DIST, 'index.html'), 'utf8');
const { events, generatedAt } = JSON.parse(readFileSync(join(DIST, 'data/races.json'), 'utf8')) as { events: RaceEvent[]; generatedAt?: string };
/** Date de la dernière mise à jour de la base : les pages Trails changent avec elle (plan du site). */
const DATA_DAY = generatedAt?.slice(0, 10);
const upcoming = events.filter((e) => e.dateEnd >= today).sort((a, b) => a.dateStart.localeCompare(b.dateStart));
// Un événement (une fiche) regroupe une ou plusieurs courses (ses parcours).
const upcomingCourses = upcoming.reduce((n, e) => n + e.courses.filter((c) => c.start.slice(0, 10) >= today).length, 0);
const COUNT = `${eventsWord(upcoming.length)} de trail à venir, soit ${coursesWord(upcomingCourses)}`;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const km = (v: number) => `${nf.format(v)} km`;
/** Phrase de base + les compléments qui tiennent entiers en 155 caractères. */
const longest = (core: string, extras: string[]) => extras.reduce((out, x) => (x && `${out} ${x}`.length <= 155 ? `${out} ${x}` : out), core);
/** Phrases entières qui tiennent en `max` caractères (jamais de phrase coupée par « … »). */
const sentences = (text: string, max = 155) => {
  let out = '';
  for (const part of text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text]) {
    const next = `${out}${part}`.trim();
    if (next.length > max) break;
    out = `${next} `;
  }
  return out.trim() || clip(text, max);
};
const clip = (s: string, n = 158) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/[\s,;:·–-]+\S*$/, '')}…`);
const place = (e: RaceEvent) => `${e.city}${e.department ? `, ${e.department}` : e.region ? `, ${e.region}` : ''}`;

interface Page {
  path: string; // sans barre initiale ; '' pour l'accueil
  title: string;
  description: string;
  body: string;
  jsonLd?: object[];
  noindex?: boolean;
  lastmod?: string;
  /** Adresse canonique d'une autre page (même course saisie deux fois dans la feuille). */
  canonicalPath?: string;
  /** Photo de la page (sinon l'image générique du site). */
  image?: PageImage;
}

function raceLink(e: RaceEvent) {
  const longest = Math.max(...e.courses.map((c) => c.distanceKm));
  return `<li><a href="course/${e.id}">${esc(e.name)}</a> · ${esc(place(e))} · ${esc(formatRange(e.dateStart, e.dateEnd))} · jusqu’à ${km(longest)}</li>`;
}

const massifLink = (name: string | undefined) => {
  const m = MASSIFS.find((x) => x.name === name);
  return m ? ` · Massif : <a href="massif/${m.slug}">${esc(m.name)}</a>` : '';
};

const nearbyLinks = (e: RaceEvent) => {
  const links = courseNearbyLinks(e, events, today);
  return links.length ? `<h2>Dans le coin</h2><ul>${links.map((l) => `<li><a href="${l.path}">${esc(l.label)}</a> (${l.count})</li>`).join('')}</ul>` : '';
};

const depLink = (e: RaceEvent) => {
  const d = departementOf(e);
  return d ? ` · <a href="trails/${d.slug}">Trails ${esc(d.inName)}</a>` : '';
};

const NAV = `<nav><a href="./">Accueil</a> · <a href="carte">Carte</a> · <a href="calendrier">Calendrier</a> · <a href="a-la-une">À la une</a> · <a href="ma-saison">Ma saison</a></nav>`;
const FOOT = `<footer><p><a href="trails/">Par lieu et format</a> · <a href="a-propos">À propos</a> · <a href="contact">Contact</a> · <a href="proposer-une-course">Proposer une course</a> · <a href="organisateurs">Organisateurs</a> · <a href="mentions-legales">Mentions légales</a> · <a href="confidentialite">Confidentialité</a></p></footer>`;
const MASSIF_LINKS = `<h2>Par massif</h2><ul>${MASSIFS.map((m) => `<li><a href="massif/${m.slug}">${esc(m.name)}</a></li>`).join('')}</ul>`;
const COLLECTION_LINKS = `<h2>Par envie</h2><ul>${COLLECTIONS.map((c) => `<li><a href="collection/${c.slug}">${esc(c.title)}</a> : ${esc(c.tagline)}</li>`).join('')}</ul>`;

function render(p: Page): string {
  const url = p.path ? `${SITE_URL}/${p.path}` : `${SITE_URL}/`;
  const head = [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    `<link rel="canonical" href="${p.canonicalPath != null ? `${SITE_URL}/${p.canonicalPath}` : url}" />`,
    // Grandes vignettes autorisées dans les résultats Google (et Discover).
    p.noindex ? '<meta name="robots" content="noindex" />' : '<meta name="robots" content="max-image-preview:large" />',
    '<meta property="og:site_name" content="Take Ton Trail" />',
    '<meta property="og:locale" content="fr_FR" />',
    `<meta property="og:type" content="${p.path.startsWith('course/') ? 'article' : 'website'}" />`,
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    ...(p.image
      ? [
          `<meta property="og:image" content="${esc(p.image.url)}" />`,
          ...(p.image.width && p.image.height ? [`<meta property="og:image:width" content="${p.image.width}" />`, `<meta property="og:image:height" content="${p.image.height}" />`] : []),
          `<meta property="og:image:alt" content="${esc(p.image.alt)}" />`,
        ]
      : [`<meta property="og:image" content="${OG_IMAGE}" />`, '<meta property="og:image:width" content="1200" />', '<meta property="og:image:height" content="630" />']),
    '<meta name="twitter:card" content="summary_large_image" />',
    ...(p.jsonLd ?? []).map((j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`),
  ]
    .filter(Boolean)
    .join('\n    ');
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/<meta name="description"[^>]*>/, '')
    .replace('</head>', `    ${head}\n  </head>`)
    .replace(/\n\s*\n/g, '\n');
  // Contenu lisible sans JavaScript ; le site le remplace dès qu'il démarre.
  const absolute = (h: string) => h.replace(/href="(?!https?:|\/|#|mailto:)(\.\/)?/g, 'href="/');
  html = html.replace('<div id="root"></div>', `<div id="root"><div class="prerender">${absolute(NAV + p.body + FOOT)}</div></div>`);
  return html;
}

const pages: Page[] = [];
// Liens vers les pages Trails depuis l'accueil (pré-rendu seulement) : Google découvre et
// renforce ainsi les régions, les grandes villes, les formats et les départements les plus fournis.
const DEP_HOME_LINKS = (() => {
  const site = trailsSite(events, today);
  const index = site.page('');
  const list = (title: string) =>
    (index?.sections.find((sec) => sec.title === title)?.links ?? [])
      .map((l) => `<li><a href="${l.path}">${esc(l.label.startsWith('Près') ? `Trail ${l.label.charAt(0).toLowerCase()}${l.label.slice(1)}` : l.label)}</a>${l.count != null ? ` (${l.count})` : ''}</li>`)
      .join('');
  return `<h2>Trail par région</h2><ul>${list('Par région')}</ul><h2>Trail près des grandes villes</h2><ul>${list('Près des grandes villes')}</ul><h2>Par format</h2><ul>${list('Par format')}</ul><h2>Par département</h2><ul>${site.topDepartements
    .slice(0, 15)
    .map(({ dep, count }) => `<li><a href="trails/${dep.slug}">Trail ${esc(dep.inName)}</a> (${count})</li>`)
    .join('')}</ul><p><a href="trails/">Tous les trails par région, département, ville, format et mois</a></p>`;
})();
const ORG = { '@type': 'Organization', name: 'Take Ton Trail', url: `${SITE_URL}/`, logo: `${SITE_URL}/icon-512.png` };

pages.push({
  path: '',
  title: TITLES.home,
  description: sentences(`${COUNT} en France et outre-mer. Carte en relief, calendrier, D+ et prix : trouve ton prochain trail !`),
  body: `<h1>Du petit trail du coin à l’ultra mythique</h1><p>${COUNT} en France et outre-mer, sur une carte en relief et dans un calendrier. Filtre par distance, dénivelé, technicité, massif et date, puis construis ta saison.</p>${MASSIF_LINKS}${COLLECTION_LINKS}`,
  jsonLd: [
    { '@context': 'https://schema.org', '@type': 'WebSite', name: 'Take Ton Trail', alternateName: ['TakeTonTrail', 'Take Ton Trail – trails en France'], url: `${SITE_URL}/`, inLanguage: 'fr-FR' },
    { '@context': 'https://schema.org', ...ORG },
  ],
});
pages.push({
  path: 'carte',
  title: TITLES.map,
  description: 'Tous les trails de France sur une carte en relief 3D. Filtre par distance, D+, date et prix, et trouve les courses près de chez toi.',
  body: `<h1>La carte des trails</h1><p>Toutes les courses de trail de France et d’outre-mer sur une carte en relief, avec leurs distances, leur dénivelé et leurs dates.</p>${MASSIF_LINKS}`,
});

// Calendrier : toutes les courses à venir, mois par mois (le meilleur point d'entrée pour Google).
const byMonth = new Map<string, RaceEvent[]>();
for (const e of upcoming) {
  const k = e.dateStart.slice(0, 7);
  byMonth.set(k, [...(byMonth.get(k) ?? []), e]);
}
const monthSlug = (k: string) => monthsWithRaces(events, today).find((x) => x.month.key === k)?.month.slug ?? '';
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
pages.push({
  path: 'calendrier',
  title: TITLES.calendar,
  description: sentences(`Calendrier trail ${seasonLabel()} : ${eventsWord(upcoming.length)} en France, mois par mois. Dates, lieux, distances, D+, prix et ouverture des inscriptions.`),
  body: `<h1>Calendrier des trails</h1>${[...byMonth]
    .map(([k, list]) => `<h2><a href="trails/${monthSlug(k)}">${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}</a></h2><ul>${list.map(raceLink).join('')}</ul>`)
    .join('')}`,
});
pages.push({
  path: 'a-la-une',
  title: TITLES.highlights,
  description: 'Nos coups de cœur du moment : une course par thème (défi, mythique, pépite, nocturne, ultra, KV) et le prochain week-end de trail.',
  body: '<h1>À la une</h1><p>Nos coups de cœur, une course par thème et le prochain week-end de course.</p>',
});

for (const m of MASSIFS) {
  const list = massifEvents(m, events, today);
  pages.push({
    path: `massif/${m.slug}`,
    title: massifTitle(m.name),
    description: longest(`${eventsWord(list.length)} de trail dans le massif ${m.name} en ${seasonLabel()}.`, [sentences(m.text, 150), 'Dates, prix et inscriptions : trouve ton prochain dossard !']),
    body: `<h1>Trails ${esc(m.name)}</h1><p>${esc(m.text)}</p><ul>${list.map(raceLink).join('')}</ul>`,
  });
}
for (const c of COLLECTIONS) {
  const items = collectionItems(c, events, today);
  pages.push({
    path: `collection/${c.slug}`,
    title: collectionTitle(c.title),
    description: [`${c.tagline} ${c.text}`, c.text, sentences(`${c.tagline} ${c.text}`)].filter((d) => d.length <= 155).sort((a, b) => b.length - a.length)[0],
    body: `<h1>${esc(c.title)}</h1><p>${esc(c.text)}</p><ul>${items.map((i) => raceLink(i.event)).join('')}</ul>`,
  });
}

// Pages Trails (/trails/…) : régions, départements, grandes villes, formats, croisements et mois.
// Mêmes données que le site (src/lib/trailPages.ts), avec fil d'Ariane et liste en données structurées.
const site = trailsSite(events, today);
const abs = (path: string) => (path ? `${SITE_URL}/${path}` : `${SITE_URL}/`);
const href = (path: string) => (path ? path : './');
const itemLink = (i: TrailItem) => {
  const longest = Math.max(...i.courses.map((c) => c.distanceKm));
  const far = i.km != null ? ` · à ${Math.round(i.km)} km` : '';
  return `<li><a href="course/${i.event.id}">${esc(i.event.name)}</a> · ${esc(place(i.event))}${far} · ${esc(formatRange(i.event.dateStart, i.event.dateEnd))} · ${
    i.courses.length > 1 ? 'jusqu’à ' : ''
  }${km(longest)}</li>`;
};
for (const p of site.pages) {
  const crumbs = [...p.breadcrumb, { label: p.h1, path: p.path }];
  const jsonLd: object[] = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, n) => ({ '@type': 'ListItem', position: n + 1, name: c.label, item: abs(c.path) })),
    },
  ];
  if (p.items.length) {
    jsonLd.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: p.h1,
      numberOfItems: p.items.length,
      itemListOrder: 'https://schema.org/ItemListOrderAscending',
      itemListElement: p.items.map((i, n) => ({ '@type': 'ListItem', position: n + 1, name: i.event.name, url: `${SITE_URL}/course/${i.event.id}` })),
    });
  }
  const sections = p.sections
    .map(
      (sec) =>
        `<h2>${esc(sec.title)}</h2><ul>${sec.links
          .map((l) => `<li><a href="${href(l.path)}">${esc(l.label)}</a>${l.count != null ? ` (${l.count})` : ''}</li>`)
          .join('')}</ul>`,
    )
    .join('');
  const image = p.photo ? pageImage(p.photo, p.h1) : undefined;
  pages.push({
    path: p.path,
    lastmod: DATA_DAY,
    title: trailsTitle(p.title),
    description: p.description,
    image,
    body: `<nav aria-label="Fil d’Ariane">${p.breadcrumb.map((l) => `<a href="${href(l.path)}">${esc(l.label)}</a>`).join(' / ')}</nav>${figure(image)}<h1>${esc(p.h1)}</h1>${
      p.subtitle ? `<p>${esc(p.subtitle)}</p>` : ''
    }<p>${esc(p.intro)}</p>${p.items.length ? `<h2>${esc(p.listTitle)}</h2><ul>${p.items.map(itemLink).join('')}</ul>` : ''}${
      p.story ? `<h2>${esc(p.story.title)}</h2>${p.story.paragraphs.map((t) => `<p>${esc(t)}</p>`).join('')}` : ''
    }${sections}`,
    jsonLd,
    noindex: p.noindex,
  });
}

/** « SaintéLyon 2026 à Lyon (Rhône), 5 décembre 2026 : 81, 46 et 23 km, jusqu’à 2 100 m D+. Dès 25 €. … » (155 caractères au plus). */
function raceDescription(e: RaceEvent, courses: RaceEvent['courses'], year: string, when: string, estimated: boolean): string {
  const dep = departementOf(e);
  const kms = [...new Set(courses.map((c) => c.distanceKm))].sort((a, b) => b - a);
  const listKm = kms.length === 1 ? km(kms[0]) : kms.length <= 3 ? `${kms.slice(0, -1).map((v) => nf.format(v)).join(', ')} et ${km(kms[kms.length - 1])}` : `${kms.length} parcours de ${nf.format(kms[kms.length - 1])} à ${km(kms[0])}`;
  const gain = Math.max(0, ...courses.map((c) => c.elevationGain ?? 0));
  const prices = courses.map((c) => c.priceEur).filter((v): v is number => v != null);
  const range = when.split(' – ');
  const date = `${estimated ? 'prévu ' : ''}${range.length === 2 ? `du ${range[0]} au ${range[1]}` : `le ${when}`}`;
  const cores = [
    `${e.name} ${year} à ${e.city}${dep ? ` (${dep.name})` : ''}, ${date} : ${listKm}${gain ? `, jusqu’à ${nf.format(gain)} m D+` : ''}.`,
    `${e.name} ${year} à ${e.city}, ${date} : ${listKm}${gain ? `, jusqu’à ${nf.format(gain)} m D+` : ''}.`,
    `${e.name} ${year} à ${e.city}, ${date} : ${listKm}.`,
    `${e.name} ${year}, ${date} : ${listKm}.`,
  ];
  let out = cores.find((c) => c.length <= 155) ?? clip(cores[cores.length - 1], 155);
  for (const extra of [prices.length ? `Dès ${nf.format(Math.min(...prices))} €.` : '', 'Inscriptions, carte et profil du parcours.', 'Inscriptions et parcours.']) {
    if (extra && out.length + 1 + extra.length <= 155 && !(extra.startsWith('Inscriptions et') && out.includes('Inscriptions'))) out += ` ${extra}`;
  }
  return out;
}

/** Fil d'Ariane de la fiche (données structurées) : Accueil › Trails › département › course. */
function raceBreadcrumb(e: RaceEvent): object {
  const dep = departementOf(e);
  const items = [
    { name: 'Accueil', item: `${SITE_URL}/` },
    { name: 'Par lieu et format', item: `${SITE_URL}/trails/` },
    ...(dep ? [{ name: `Trail ${dep.inName}`, item: `${SITE_URL}/trails/${dep.slug}` }] : []),
    { name: e.name, item: `${SITE_URL}/course/${e.id}` },
  ];
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, ...x })) };
}

for (const e of events) {
  const courses = [...e.courses].sort((a, b) => b.distanceKm - a.distanceKm);
  const year = e.edition ?? e.dateStart.slice(0, 4);
  const dist = courses.map((c) => (c.elevationGain != null ? `${km(c.distanceKm)} (${nf.format(c.elevationGain)} m D+)` : km(c.distanceKm))).join(', ');
  const when = formatRange(e.dateStart, e.dateEnd);
  const estimated = e.dateStatus === 'estimated';
  const prices = courses.map((c) => c.priceEur).filter((v): v is number => v != null);
  // Vraie photo de la course, sinon le paysage de son massif : aperçu de partage et vignette Google.
  // Une image d'illustration (photo générique du département) passe après le paysage du massif.
  const photo = (isIllustration(e) ? cardPhoto({ ...e, image: undefined }) : null) ?? cardPhoto(e);
  const image = photo ? pageImage(photo.src, `${e.name} ${year}, trail à ${e.city}`, photo.credit) : undefined;
  const ld: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: e.name,
    sport: 'Trail running',
    startDate: e.dateStart,
    endDate: e.dateEnd,
    eventStatus: 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    url: `${SITE_URL}/course/${e.id}`,
    // La vraie photo de la course (sinon le paysage du massif) : meilleure chance de vignette.
    image: image ? [image.url, OG_IMAGE] : [OG_IMAGE],
    description: clip(`${e.name}, course de trail à ${place(e)}. Parcours : ${dist}.`, 300),
    location: {
      '@type': 'Place',
      name: e.city,
      address: { '@type': 'PostalAddress', addressLocality: e.city, addressRegion: e.region, addressCountry: e.country },
      geo: { '@type': 'GeoCoordinates', latitude: e.lat, longitude: e.lng },
    },
  };
  if (prices.length) {
    ld.offers = {
      '@type': 'AggregateOffer',
      priceCurrency: 'EUR',
      lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices),
      ...(e.website ? { url: e.website } : {}),
    };
  }
  pages.push({
    path: `course/${e.id}`,
    title: raceTitle(e),
    description: raceDescription(e, courses, year, when, estimated),
    lastmod: e.updatedAt,
    image,
    body: `${figure(image)}<h1>${esc(e.name)}</h1><p>${esc(place(e))}${depLink(e)} · ${estimated ? 'Date prévisionnelle : ' : ''}${esc(when)}${massifLink(e.massif)}</p><h2>Parcours</h2><ul>${courses
      .map((c) => `<li>${esc(c.name)} : ${km(c.distanceKm)}${c.elevationGain != null ? `, ${nf.format(c.elevationGain)} m D+` : ''}${c.priceEur != null ? `, ${nf.format(c.priceEur)} €` : ''}</li>`)
      .join('')}</ul>${e.description ? `<p>${esc(e.description)}</p>` : ''}${e.website ? `<p><a href="${esc(e.website)}" rel="nofollow">Site de l’organisation</a></p>` : ''}${nearbyLinks(e)}`,
    // Date pas encore publiée : pas de données d'événement (Google demande une date sûre).
    jsonLd: [...(estimated ? [] : [ld]), raceBreadcrumb(e)],
  });
}

const STATIC: [string, string, string, boolean?][] = [
  ['a-propos', 'À propos', 'Toutes les courses de trail au même endroit : où, quand, combien de km et de D+, à quel prix, et quand ouvrent les inscriptions.'],
  ['contact', 'Contact', 'Une question, une idée, un partenariat ? Écris à Take Ton Trail : chaque message est lu.'],
  ['proposer-une-course', 'Proposer une course', 'Une course de trail manque à la carte ? Donne-nous l’essentiel : elle sera vérifiée sur son site officiel, puis ajoutée.'],
  ['organisateurs', 'Organisateurs : le badge Take Ton Trail', 'Ta course est sur Take Ton Trail ? Colle notre badge sur ton site : tes coureurs retrouvent la fiche, la carte et le calendrier.'],
  ['signaler', 'Signaler une erreur', 'Une date a changé, un prix est faux ? Signale-le : la base est corrigée à la main.'],
  ['mentions-legales', 'Mentions légales', 'Éditeur, hébergement, sources des données et responsabilité du site Take Ton Trail.'],
  ['confidentialite', 'Confidentialité', 'Ce que Take Ton Trail conserve, pourquoi, où, combien de temps, et comment l’effacer.'],
  ['ma-saison', 'Ma saison', 'Ta saison de trail : tes courses, tes objectifs et les dates d’inscription.', true],
  ['compte', 'Mon compte', 'Ton compte Take Ton Trail : ta saison sur tous tes appareils.', true],
];
for (const [path, title, description, noindex] of STATIC) {
  pages.push({ path, title: infoTitle(title), description, body: `<h1>${esc(title)}</h1><p>${esc(description)}</p>`, noindex });
}

// Même course saisie deux fois dans la feuille (signalée dans data/rapport-import.md) : même nom, même année, même ville.
// La fiche à date officielle (sinon la plus récente) reste la page de référence pour Google.
const byTitle = new Map<string, Page[]>();
for (const p of pages) {
  if (!p.path.startsWith('course/')) continue;
  const e = events.find((x) => `course/${x.id}` === p.path)!;
  const key = `${e.name}|${e.edition ?? e.dateStart.slice(0, 4)}|${e.city}`.toLowerCase();
  byTitle.set(key, [...(byTitle.get(key) ?? []), p]);
}
for (const group of byTitle.values()) {
  if (group.length < 2) continue;
  const ev = (p: Page) => events.find((e) => `course/${e.id}` === p.path)!;
  const [keep, ...others] = [...group].sort(
    (a, b) => Number(ev(b).dateStatus === 'official') - Number(ev(a).dateStatus === 'official') || (ev(b).updatedAt ?? '').localeCompare(ev(a).updatedAt ?? ''),
  );
  for (const p of others) p.canonicalPath = keep.path;
}

for (const p of pages) {
  const file = join(DIST, !p.path ? 'index.html' : p.path.endsWith('/') ? `${p.path}index.html` : `${p.path}.html`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, render(p));
}
/**
 * Croisements format × lieu sans page en ce moment (plus assez de courses) : l'adresse, déjà
 * connue de Google, renvoie vers la page du lieu au lieu de répondre 404. GitHub Pages ne sait
 * pas faire de redirection 301 : Google traite « refresh » à 0 seconde comme une redirection
 * permanente. Même chose pour les mois passés, vers le calendrier. Hors du plan du site.
 */
const published = new Set(pages.map((p) => p.path));
const redirects: [string, string][] = [];
const places = [...REGIONS, ...DEPARTEMENTS].map((p) => p.slug);
for (const f of FORMATS) {
  for (const place of places) {
    const from = `trails/${f.slug}-${place}`;
    if (!published.has(from)) redirects.push([from, published.has(`trails/${place}`) ? `trails/${place}` : 'trails/']);
  }
}
for (const place of places) if (!published.has(`trails/${place}`)) redirects.push([`trails/${place}`, 'trails/']);
for (let y = 2026, m = 10; `${y}-${String(m).padStart(2, '0')}` < today.slice(0, 7); m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
  const from = `trails/${monthPage(`${y}-${String(m).padStart(2, '0')}`).slug}`;
  if (!published.has(from)) redirects.push([from, 'calendrier']);
}
// Fiches fusionnées : l'ancienne adresse renvoie vers la bonne.
for (const [from, to] of [['course/evt1032-black-mountain-trail', 'course/evt1037-black-mountain-trail'], ['course/evt730-couse-nature-la-plaine-mer', 'course/evt730-course-nature-la-plaine-mer'], ['course/evt583-trail-de-la-montagne-ardechoise', 'course/evt582-trail-blanc-de-la-montagne-ardechoise'], ['course/evt1120-trail-de-la-double-siorac-de-riberac', 'course/evt766-trail-de-la-double'], ['course/evt635-tour-des-etangs', 'course/evt676-trail-des-etangs'], ['course/evt681-championnat-trail-trans-volcano-67-km', 'course/evt734-trail-transvolcano-et-trail-du-tangue'], ['course/evt682-championnat-trail-trans-volcano', 'course/evt734-trail-transvolcano-et-trail-du-tangue'], ['course/evt684-trail-trans-volcano-67-km', 'course/evt734-trail-transvolcano-et-trail-du-tangue'], ['course/evt686-trail-piton-de-la-fournaise', 'course/evt734-trail-transvolcano-et-trail-du-tangue'], ['course/evt704-trails-chantelle-sports-nature', 'course/evt692-trail-chantelle-sports-nature'], ['course/evt722-l-hivernal-de-la-grande-champagne', 'course/evt698-l-hivernale-de-la-grande-champagne'], ['course/evt788-tour-de-guip', 'course/evt762-trail-du-douvez-guipavas'], ['course/evt808-trail-nocturne-du-fresnes-camilly', 'course/evt798-trail-du-bessin-de-nuit']]) {
  if (!published.has(from) && published.has(to)) redirects.push([from, to]);
}
for (const [from, to] of redirects) {
  const url = `${SITE_URL}/${to}`;
  writeFileSync(
    join(DIST, `${from}.html`),
    `<!doctype html>\n<html lang="fr"><head><meta charset="utf-8"><title>Take Ton Trail</title><link rel="canonical" href="${url}"><meta http-equiv="refresh" content="0; url=${url}"></head><body><p><a href="${url}">Voir les courses</a></p></body></html>\n`,
  );
}
// Adresse inconnue (et espace admin) : GitHub Pages sert 404.html, le site s'y retrouve tout seul.
writeFileSync(
  join(DIST, '404.html'),
  render({ path: '', title: 'Take Ton Trail', description: 'Page introuvable.', body: '<h1>Chargement…</h1>', noindex: true }).replace(
    /<link rel="canonical"[^>]*>\n\s*/,
    '',
  ),
);

const paths = new Set(pages.map((p) => p.path));
if (paths.size !== pages.length) throw new Error('Deux pages ont la même adresse');
// GitHub Pages ne sait pas servir à la fois /x (x.html) et /x/ (x/index.html).
for (const p of pages) if (!p.path.endsWith('/') && paths.has(`${p.path}/`)) throw new Error(`Page et dossier en conflit : ${p.path}`);
const indexed = pages.filter((p) => !p.noindex && p.canonicalPath == null);
writeFileSync(
  join(DIST, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexed
    .map((p) => `  <url><loc>${p.path ? `${SITE_URL}/${p.path}` : `${SITE_URL}/`}</loc>${p.lastmod ? `<lastmod>${p.lastmod}</lastmod>` : ''}</url>`)
    .join('\n')}\n</urlset>\n`,
);
const basePath = new URL(`${SITE_URL}/`).pathname;
writeFileSync(join(DIST, 'robots.txt'), `User-agent: *\nAllow: /\nDisallow: ${basePath}admin\n\nSitemap: ${SITE_URL}/sitemap.xml\n`);
console.log(`${redirects.length} redirections, ${pages.length} pages, ${indexed.length} dans le plan du site (${SITE_URL})`);
