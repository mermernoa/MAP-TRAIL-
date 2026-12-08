import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { COLLECTIONS } from '../lib/collections';
import { formatShortDate } from '../lib/dates';
import { normalize } from '../lib/filters';
import { MASSIFS } from '../lib/massifs';
import { trailsSite, type TrailsKind, type TrailsPageData } from '../lib/trailPages';
import { eventsWord } from '../lib/words';
import { useCatalog } from '../store/catalog';
import { useFilterStore } from '../store/filters';
import { useToday } from '../store/useToday';
import { CloseIcon, SearchIcon } from './Icons';

interface Result {
  key: string;
  group: 'Lieux et formats' | 'Courses' | 'Massifs et collections';
  label: string;
  detail: string;
  to: string;
}

const KIND_LABEL: Record<TrailsKind, string> = {
  index: '',
  region: 'Région',
  departement: 'Département',
  ville: 'Autour de la ville',
  format: 'Format',
  mois: 'Mois',
  croisement: 'Format et lieu',
};
/** Les pages simples passent avant les croisements (« Ultra-trails en Isère »). */
const KIND_WEIGHT: Record<TrailsKind, number> = { index: 0, region: 6, departement: 6, ville: 6, format: 5, mois: 5, croisement: 2 };

/** Mots qui ne disent rien de ce qu'on cherche : « trail en Isère » cherche « isère ». */
const STOP = new Set(['trail', 'trails', 'course', 'courses', 'en', 'dans', 'de', 'du', 'des', 'la', 'le', 'les', 'l', 'd', 'a', 'au', 'aux', 'pres', 'autour']);
const ALIASES: Record<string, string> = { kv: 'kilometre vertical', nocturne: 'nocturne', nuit: 'nocturne', neige: 'blanc', relai: 'relais' };

/** Texte comparable : sans accents, sans apostrophes ni ponctuation. */
const clean = (text: string) =>
  normalize(text)
    .replace(/[’'`«»"().,:;!?/-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

function tokensOf(query: string): string[] {
  const all = clean(query)
    .split(' ')
    .flatMap((t) => (ALIASES[t] ?? t).split(' '))
    .filter(Boolean);
  const useful = all.filter((t) => !STOP.has(t));
  return useful.length ? useful : all;
}

/**
 * Un mot cherché est trouvé tel quel, ou par sa racine en début de mot pour les mots longs
 * (« vertical » trouve « verticaux », mais « annecy » ne trouve pas « Sainte-Anne »).
 */
const has = (text: string, t: string) =>
  t.length <= 3
    ? ` ${text} `.includes(` ${t} `) // mots courts (« ain », « kv ») : le mot entier seulement
    : text.includes(t) || (t.length >= 7 && ` ${text}`.includes(` ${t.slice(0, -2)}`));

/**
 * Recherche de tout le site, ouverte depuis la loupe de l'en-tête : pages par lieu et par format,
 * courses à venir, massifs et collections. Entrée sans choix : la recherche part sur la carte.
 */
export default function SiteSearch({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const today = useToday();
  const status = useCatalog((s) => s.status);
  const events = useCatalog((s) => s.events);
  const load = useCatalog((s) => s.load);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    load();
    inputRef.current?.focus();
  }, [load]);

  const ready = status === 'ready';
  const site = useMemo(() => (ready ? trailsSite(events, today) : null), [ready, events, today]);
  const pages = useMemo(
    () =>
      (site?.pages ?? [])
        .filter((p) => p.kind !== 'index' && !p.noindex)
        .map((p) => ({ p, h1: clean(p.h1), text: clean(`${p.h1} ${p.title}`) })),
    [site],
  );

  /** Accès rapides, quand rien n'est encore tapé. */
  const quick = useMemo(() => {
    if (!site) return [] as TrailsPageData[];
    const slugs = [
      'ultra-trails',
      'trails-nocturnes',
      ...site.months.slice(0, 2).map((m) => m.month.slug),
      ...site.topDepartements.slice(0, 3).map((d) => d.dep.slug),
      'pres-de-paris',
    ];
    return slugs.map((s) => site.page(s)).filter((p): p is TrailsPageData => !!p && !p.noindex);
  }, [site]);

  const results = useMemo<Result[]>(() => {
    const tokens = tokensOf(query);
    if (clean(query).length < 2 || !tokens.length) return [];
    const out: Result[] = [];
    const phrase = tokens.join(' ');
    const foundPages = pages
      .filter(({ text }) => tokens.every((t) => has(text, t)))
      .map(({ p, h1 }) => {
        const words = h1.split(' ');
        const exact = tokens.filter((t) => words.includes(t)).length;
        return { p, score: KIND_WEIGHT[p.kind] + exact * 2 + Math.log10(p.items.length + 1) };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 6);
    for (const { p } of foundPages) {
      out.push({ key: `p-${p.slug}`, group: 'Lieux et formats', label: p.h1, detail: `${KIND_LABEL[p.kind]} · ${eventsWord(p.items.length)}`, to: `/${p.path}` });
    }
    const named = events
      .filter((e) => !e.custom && e.dateEnd >= today)
      .map((e) => ({ e, name: clean(e.name), where: clean(`${e.name} ${e.city} ${e.department}`) }))
      .filter(({ where }) => tokens.every((t) => has(where, t)))
      .sort(
        (a, b) =>
          Number(b.name.includes(phrase)) - Number(a.name.includes(phrase)) ||
          Number(b.name.startsWith(tokens[0])) - Number(a.name.startsWith(tokens[0])) ||
          b.e.popularity - a.e.popularity ||
          a.e.dateStart.localeCompare(b.e.dateStart),
      )
      .slice(0, 5);
    for (const { e } of named) {
      out.push({ key: `c-${e.id}`, group: 'Courses', label: e.name, detail: `${e.city} · ${formatShortDate(e.dateStart)}`, to: `/course/${e.id}` });
    }
    for (const m of MASSIFS) {
      if (tokens.every((t) => has(clean(`${m.title} ${m.name}`), t))) out.push({ key: `m-${m.slug}`, group: 'Massifs et collections', label: m.title, detail: 'Massif', to: `/massif/${m.slug}` });
    }
    for (const c of COLLECTIONS) {
      if (tokens.every((t) => has(clean(c.title), t))) out.push({ key: `k-${c.slug}`, group: 'Massifs et collections', label: c.title, detail: 'Collection', to: `/collection/${c.slug}` });
    }
    return out.slice(0, 14);
  }, [query, pages, events, today]);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };
  const searchMap = () => {
    const store = useFilterStore.getState();
    store.reset();
    store.setFilters({ query: query.trim() });
    go('/carte');
  };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (active >= 0 && results[active]) go(results[active].to);
    else if (results.length) go(results[0].to);
    else if (query.trim()) searchMap();
  };

  const typed = clean(query).length >= 2;
  return (
    <div className="site-search" role="dialog" aria-modal="true" aria-label="Rechercher sur Take Ton Trail" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="site-search-panel">
        <form className="site-search-field" role="search" onSubmit={submit}>
          <SearchIcon size={22} />
          <label className="sr-only" htmlFor={`${listId}-input`}>
            Chercher une course, une ville, un département, un format…
          </label>
          <input
            ref={inputRef}
            id={`${listId}-input`}
            type="search"
            role="combobox"
            aria-expanded={results.length > 0}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
            autoComplete="off"
            enterKeyHint="search"
            placeholder="Course, ville, format, mois…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(-1);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown' && results.length) {
                e.preventDefault();
                setActive((a) => (a + 1) % results.length);
              } else if (e.key === 'ArrowUp' && results.length) {
                e.preventDefault();
                setActive((a) => (a <= 0 ? results.length - 1 : a - 1));
              }
            }}
          />
          <button type="button" className="site-search-close" onClick={onClose} aria-label="Fermer la recherche">
            <CloseIcon size={20} />
          </button>
        </form>

        {!typed && (
          <div className="site-search-quick">
            <p className="site-search-group">Accès rapides</p>
            {quick.length ? (
              <ul>
                {quick.map((p) => (
                  <li key={p.slug}>
                    <Link to={`/${p.path}`} onClick={onClose}>
                      {p.h1}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="site-search-empty">{status === 'error' ? 'Impossible de charger les courses.' : 'Chargement des courses…'}</p>
            )}
          </div>
        )}

        {typed && results.length > 0 && (
          <ul className="site-search-list" id={listId} role="listbox" aria-label="Résultats">
            {results.map((r, i) => (
              <li key={r.key} role="presentation">
                {(i === 0 || results[i - 1].group !== r.group) && (
                  <span className="site-search-group" aria-hidden="true">
                    {r.group}
                  </span>
                )}
                <Link
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  className={i === active ? 'is-active' : ''}
                  to={r.to}
                  onClick={onClose}
                  onMouseEnter={() => setActive(i)}
                >
                  <span className="site-search-label">{r.label}</span>
                  <span className="site-search-detail">{r.detail}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}

        {typed && !results.length && ready && <p className="site-search-empty">Aucune page ni course pour « {query.trim()} ».</p>}

        {typed && (
          <button type="button" className="site-search-map" onClick={searchMap}>
            Chercher « {query.trim()} » sur la carte →
          </button>
        )}
      </div>
    </div>
  );
}
