/**
 * Titres des pages (balise <title>), partagés entre le pré-rendu (scripts/prerender.ts)
 * et le site : Google lit le titre de la page affichée, il doit donc être le même des deux
 * côtés. 60 caractères au plus (au-delà, Google coupe) : le nom du site n'est ajouté que
 * s'il tient. Les mots cherchés d'abord (« trail », le lieu, « calendrier », la saison).
 */
const SITE = 'Take Ton Trail';
export const TITLE_MAX = 60;

/** Ajoute « – Take Ton Trail » si le titre reste sous 60 caractères. */
export const withSite = (s: string) => (`${s} – ${SITE}`.length <= TITLE_MAX ? `${s} – ${SITE}` : s);

/** Premier titre de la liste qui tient en 60 caractères (sinon le plus court). */
export function fitTitle(...candidates: string[]): string {
  for (const c of candidates) {
    const t = withSite(c);
    if (t.length <= TITLE_MAX) return t;
  }
  return candidates.reduce((a, b) => (b.length < a.length ? b : a));
}

/**
 * Saison affichée dans les titres : « 2026-2027 » d'août à décembre (le calendrier court
 * sur l'année suivante), « 2027 » de janvier à juillet.
 */
export function seasonLabel(now: Date = new Date()): string {
  const y = now.getFullYear();
  return now.getMonth() >= 7 ? `${y}-${y + 1}` : String(y);
}
const SEASON = seasonLabel();

export const TITLES = {
  home: `${SITE} : calendrier et carte des trails ${SEASON}`,
  map: withSite(`Carte des trails en France ${SEASON}`),
  calendar: withSite(`Calendrier des trails ${SEASON} en France`),
  highlights: withSite('Trails à la une : nos coups de cœur'),
};

export const massifTitle = (name: string) => fitTitle(`Trail ${name} : calendrier ${SEASON}`, `Trail ${name} ${SEASON}`, `Trail ${name}`);
export const collectionTitle = (title: string) => fitTitle(`${title} : trails ${SEASON}`, title);
export const infoTitle = (title: string) => withSite(title);
/** Pages Trails (src/lib/trailPages.ts) : le titre y est déjà calibré, on ajoute le nom du site s'il tient. */
export const trailsTitle = (title: string) => withSite(title);

const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const nfTitle = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

export interface RaceTitleInfo {
  name: string;
  city: string;
  edition?: string;
  dateStart: string;
  dateEnd: string;
  dateStatus?: string;
  courses: { distanceKm: number }[];
}

/** « 14 mars », « 13-14 mars » ; à cheval sur deux mois : le premier jour. */
function shortDate(start: string, end: string): string {
  const [, m, d] = start.split('-').map(Number);
  const [, m2, d2] = end.split('-').map(Number);
  const day = d === 1 && (end === start || m !== m2) ? '1er' : String(d);
  return m === m2 && d2 > d ? `${d}-${d2} ${MOIS[m - 1]}` : `${day} ${MOIS[m - 1]}`;
}

/** « 24 km », « 12 et 24 km », « 8 à 50 km ». */
function shortDistances(courses: { distanceKm: number }[]): string {
  const kms = [...new Set(courses.map((c) => c.distanceKm).filter((v) => v > 0))].sort((a, b) => a - b).map((v) => nfTitle.format(v));
  if (!kms.length) return '';
  if (kms.length === 1) return `${kms[0]} km`;
  return kms.length === 2 ? `${kms[0]} et ${kms[1]} km` : `${kms[0]} à ${kms[kms.length - 1]} km`;
}

/**
 * Titre d'une fiche : nom + année (ce que les gens tapent), puis la date et les distances
 * (ce qui fait cliquer) : « Trail des Vikings 2027 : 14 mars, 12 et 24 km ». Une date
 * seulement estimée n'est pas annoncée : la ville la remplace. Raccourci à 60 caractères.
 */
export function raceTitle(e: RaceTitleInfo): string {
  const year = e.edition ?? e.dateStart.slice(0, 4);
  const hasTrail = /trail|ultra|kv|kilom[eè]tre vertical|skyrace/i.test(e.name);
  // Certains noms portent déjà l'année.
  const head = e.name.includes(year) ? e.name : `${e.name} ${year}`;
  const date = e.dateStatus === 'estimated' ? '' : shortDate(e.dateStart, e.dateEnd);
  const dist = shortDistances(e.courses);
  const noun = hasTrail ? '' : 'trail ';
  const candidates = [
    date && dist && `${head} : ${date}, ${noun}${dist}`,
    date && dist && `${head} : ${date}, ${dist}`,
    !date && dist && `${head} à ${e.city} : ${noun}${dist}`,
    !date && dist && `${head} : ${noun}${dist}`,
    dist && `${head} : ${dist}`,
    hasTrail ? `${head} à ${e.city}` : `${head}, trail à ${e.city}`,
    head,
    e.name,
  ].filter((c): c is string => !!c);
  return fitTitle(...candidates);
}
