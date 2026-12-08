import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CloseIcon, MenuIcon, SearchIcon, UserIcon } from './components/Icons';
import { LoadingGauge } from './components/LoadingGauge';
import { SiteFooter } from './components/SiteFooter';
import { AccountPage } from './pages/AccountPage';
import { CalendarPage } from './pages/CalendarPage';
import { CollectionPage } from './pages/CollectionPage';
import { HighlightsPage } from './pages/HighlightsPage';
import { HomePage } from './pages/HomePage';
import { MapPage } from './pages/MapPage';
import { MassifPage } from './pages/MassifPage';
import { RacePage } from './pages/RacePage';
import { SeasonPage } from './pages/SeasonPage';
import { ROUTER_BASENAME } from './lib/base';
import { useTilt } from './lib/motion';
import { startAccount, useAccount } from './store/account';
import { useCatalog } from './store/catalog';
import { useSeasonStore } from './store/season';
import { trackView, useSiteSettings } from './store/siteSettings';
import { ConsentBanner } from './components/ConsentBanner';

// Espace admin : chargé seulement quand on l'ouvre.
const AdminPage = lazy(() => import('./pages/AdminPage'));
// Pages d'information et formulaires : peu visitées, chargées à la demande.
const AboutPage = lazy(() => import('./pages/InfoPages').then((m) => ({ default: m.AboutPage })));
const LegalPage = lazy(() => import('./pages/InfoPages').then((m) => ({ default: m.LegalPage })));
const PrivacyPage = lazy(() => import('./pages/InfoPages').then((m) => ({ default: m.PrivacyPage })));
const ContactPage = lazy(() => import('./pages/MessagePages').then((m) => ({ default: m.ContactPage })));
const ProposePage = lazy(() => import('./pages/MessagePages').then((m) => ({ default: m.ProposePage })));
const ReportPage = lazy(() => import('./pages/MessagePages').then((m) => ({ default: m.ReportPage })));
const OrganizersPage = lazy(() => import('./pages/InfoPages').then((m) => ({ default: m.OrganizersPage })));
// Pages Trails (régions, villes, formats…) : chargées à la demande, comme l'espace admin.
const TrailsPage = lazy(() => import('./pages/TrailsPage').then((m) => ({ default: m.TrailsPage })));
// Recherche de l'en-tête : chargée au premier survol de la loupe ou à l'ouverture.
const loadSiteSearch = () => import('./components/SiteSearch');
const SiteSearch = lazy(loadSiteSearch);

/** Sur l'accueil, l'en-tête se fond dans la nuit du décor tant qu'on ne l'a pas quitté. */
function useOverHero(active: boolean) {
  const [over, setOver] = useState(active);
  useEffect(() => {
    if (!active) {
      setOver(false);
      return;
    }
    const update = () => setOver(window.scrollY < window.innerHeight * 0.85);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [active]);
  return over;
}

/** Entrées du menu « burger » sur téléphone, avec une ligne d'explication chacune. */
const MOBILE_LINKS = [
  { to: '/', label: 'Accueil', hint: 'Trouve ta prochaine course' },
  { to: '/carte', label: 'Carte', hint: 'Toutes les courses, en relief et en 3D' },
  { to: '/calendrier', label: 'Calendrier', hint: 'Mois par mois, avec les inscriptions' },
  { to: '/a-la-une', label: 'À la une', hint: 'Coups de projecteur et ce week-end' },
  { to: '/trails/', label: 'Par lieu et format', hint: 'Ville, département, région, format, mois' },
  { to: '/ma-saison', label: 'Ma saison', hint: 'Tes objectifs et tes dates clés' },
];

/**
 * Page figée derrière un panneau plein écran (menu, recherche), y compris sur iPhone (où
 * « overflow: hidden » ne suffit pas) : on fixe le corps de page à sa position, puis on la rend
 * à la fermeture. Échap ferme le panneau.
 */
function usePageLock(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    const y = window.scrollY;
    const body = document.body.style;
    const before = { position: body.position, top: body.top, width: body.width };
    document.body.classList.add('menu-open');
    body.position = 'fixed';
    body.top = `-${y}px`;
    body.width = '100%';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('menu-open');
      Object.assign(body, before);
      window.scrollTo(0, y);
    };
  }, [open, close]);
}

const closeNothing = () => {};

function Header() {
  const count = useSeasonStore((s) => s.entries.length);
  const user = useAccount((s) => s.user);
  const { pathname } = useLocation();
  const overHero = useOverHero(pathname === '/');
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  // Menu et recherche se referment à chaque changement de page.
  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);
  usePageLock(menuOpen || searchOpen, searchOpen ? closeSearch : menuOpen ? closeMenu : closeNothing);
  // Raccourcis clavier : « / » ou Ctrl+K (⌘K sur Mac) ouvrent la recherche.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
      if ((e.key === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setMenuOpen(false);
        setSearchOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const trailsActive = pathname.startsWith('/trails');
  return (
    <header className={`app-header ${overHero && !menuOpen ? 'is-over-hero' : ''} ${menuOpen ? 'is-menu-open' : ''}`}>
      <Link to="/" className="brand" aria-label="Take Ton Trail, accueil">
        <img className="brand-wordmark" src="brand/wordmark.webp" alt="" width={74} height={48} />
        <span className="brand-name">Take Ton Trail</span>
      </Link>
      <nav className="app-nav" aria-label="Navigation principale">
        <NavLink to="/carte">Carte</NavLink>
        <NavLink to="/calendrier">Calendrier</NavLink>
        <NavLink to="/a-la-une" className="nav-optional">
          À la une
        </NavLink>
        <NavLink to="/trails/" className={({ isActive }) => (isActive || trailsActive ? 'active' : '')}>
          Par lieu et format
        </NavLink>
        <NavLink to="/ma-saison">
          Ma saison
          {count > 0 && <span className="badge">{count}</span>}
        </NavLink>
      </nav>
      <button
        type="button"
        className="search-toggle"
        aria-label="Rechercher (raccourci : /)"
        aria-haspopup="dialog"
        onClick={() => {
          setMenuOpen(false);
          setSearchOpen(true);
        }}
        onPointerEnter={loadSiteSearch}
        onFocus={loadSiteSearch}
      >
        <SearchIcon size={20} />
        <span className="search-toggle-label">Rechercher</span>
      </button>
      <NavLink to="/compte" className="account-link" aria-label={user ? `Mon compte (${user.name || user.email})` : 'Mon compte'}>
        {user ? (
          <span className="account-avatar is-small" aria-hidden="true">
            {(user.name || user.email).trim().slice(0, 1).toUpperCase()}
          </span>
        ) : (
          <UserIcon size={20} />
        )}
        <span className="account-link-label">{user ? user.name || 'Mon compte' : 'Mon compte'}</span>
      </NavLink>
      <button
        type="button"
        className="menu-toggle"
        aria-expanded={menuOpen}
        aria-controls="mobile-menu"
        aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
        onClick={() => setMenuOpen((v) => !v)}
      >
        <MenuIcon size={24} />
        {count > 0 && <span className="menu-toggle-dot" aria-hidden="true" />}
      </button>
      {menuOpen && (
        <nav id="mobile-menu" className="mobile-menu" aria-label="Menu" role="dialog" aria-modal="true">
          <div className="mobile-menu-top">
            <Link to="/" className="brand" aria-label="Take Ton Trail, accueil" onClick={() => setMenuOpen(false)}>
              <img className="brand-wordmark" src="brand/wordmark.webp" alt="" width={74} height={48} />
            </Link>
            <button type="button" className="mobile-menu-close" aria-label="Fermer le menu" onClick={() => setMenuOpen(false)} autoFocus>
              <CloseIcon size={24} />
            </button>
          </div>
          <ul>
            {MOBILE_LINKS.map((l, i) => (
              <li key={l.to} style={{ '--i': i } as React.CSSProperties}>
                <NavLink to={l.to} className={({ isActive }) => (isActive || (l.to === '/trails/' && trailsActive) ? 'active' : '')} end={l.to === '/'}>
                  <span className="mobile-menu-label">
                    {l.label}
                    {l.to === '/ma-saison' && count > 0 && <span className="badge">{count}</span>}
                  </span>
                  <span className="mobile-menu-hint">{l.hint}</span>
                </NavLink>
              </li>
            ))}
          </ul>
          <NavLink to="/compte" className="mobile-menu-account">
            <UserIcon size={18} />
            {user ? user.name || 'Mon compte' : 'Mon compte'}
          </NavLink>
        </nav>
      )}
      {searchOpen && (
        <Suspense fallback={null}>
          <SiteSearch onClose={closeSearch} />
        </Suspense>
      )}
    </header>
  );
}

/** Charge la base des courses avant d'afficher les pages qui en ont besoin. */
function CatalogGate({ children }: { children: React.ReactNode }) {
  const status = useCatalog((s) => s.status);
  const load = useCatalog((s) => s.load);
  // Jauge de chargement : affichée tant que les courses arrivent, puis le temps de se remplir.
  const [gauge, setGauge] = useState(() => status !== 'ready');
  useEffect(() => {
    load();
  }, [load]);
  if (status === 'error') {
    return (
      <div className="page-message">
        <img src="brand/boussole.webp" alt="" width={142} height={180} />
        <h1>Impossible de charger les courses</h1>
        <p>Vérifie ta connexion, puis réessaie.</p>
        <button
          type="button"
          className="button button-primary"
          onClick={() => {
            useCatalog.setState({ status: 'idle' });
            load();
          }}
        >
          Réessayer
        </button>
      </div>
    );
  }
  return (
    <>
      {status === 'ready' && children}
      {(gauge || status !== 'ready') && <LoadingGauge done={status === 'ready'} onFinish={() => setGauge(false)} />}
    </>
  );
}

/** Compteur de pages vues anonyme (voir la page Confidentialité). */
function TrackViews() {
  const { pathname } = useLocation();
  useEffect(() => {
    trackView(pathname);
  }, [pathname]);
  return null;
}

/** Bandeau d'annonce réglé depuis l'espace admin. */
function SiteBanner() {
  const banner = useSiteSettings((s) => s.banner);
  const { pathname } = useLocation();
  const [closed, setClosed] = useState(() => {
    try {
      return sessionStorage.getItem('ttt-bandeau') === banner.text;
    } catch {
      return false;
    }
  });
  if (!banner.active || !banner.text || closed || pathname === '/carte' || pathname.startsWith('/admin')) return null;
  const close = () => {
    setClosed(true);
    try {
      sessionStorage.setItem('ttt-bandeau', banner.text);
    } catch {
      /* stockage indisponible */
    }
  };
  const internal = banner.link.startsWith('#/') || banner.link.startsWith('/');
  return (
    <div className="site-banner" role="status">
      <p>
        {banner.text}{' '}
        {banner.link &&
          (internal ? (
            <Link to={banner.link.replace(/^#/, '')}>En savoir plus</Link>
          ) : (
            <a href={banner.link} target="_blank" rel="noreferrer">
              En savoir plus
            </a>
          ))}
      </p>
      <button type="button" onClick={close} aria-label="Fermer l’annonce">
        ×
      </button>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  // Accolades obligatoires : Chrome récent renvoie une promesse depuis scrollTo, que React
  // prendrait pour une fonction de nettoyage et appellerait au changement de page (écran vide).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function LazyPage({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="page-message"><p>Chargement…</p></div>}>{children}</Suspense>;
}

function PageRoutes() {
  const { pathname } = useLocation();
  return (
    <ErrorBoundary key={pathname}>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/carte" element={<MapPage />} />
        <Route path="/calendrier" element={<CalendarPage />} />
        <Route path="/a-la-une" element={<HighlightsPage />} />
        {/* Anciennes adresses (Explorer, Trouve ta course). */}
        <Route path="/explorer" element={<Navigate to="/a-la-une" replace />} />
        <Route path="/trouver" element={<Navigate to="/a-la-une" replace />} />
        <Route path="/collection/:slug" element={<CollectionPage />} />
        <Route path="/massif/:slug" element={<MassifPage />} />
        <Route path="/trails" element={<LazyPage><TrailsPage /></LazyPage>} />
        <Route path="/trails/:slug" element={<LazyPage><TrailsPage /></LazyPage>} />
        <Route path="/a-propos" element={<LazyPage><AboutPage /></LazyPage>} />
        <Route path="/contact" element={<LazyPage><ContactPage /></LazyPage>} />
        <Route path="/signaler" element={<LazyPage><ReportPage /></LazyPage>} />
        <Route path="/proposer-une-course" element={<LazyPage><ProposePage /></LazyPage>} />
        <Route path="/organisateurs" element={<LazyPage><OrganizersPage /></LazyPage>} />
        <Route path="/mentions-legales" element={<LazyPage><LegalPage /></LazyPage>} />
        <Route path="/confidentialite" element={<LazyPage><PrivacyPage /></LazyPage>} />
        <Route path="/course/:id" element={<RacePage />} />
        <Route path="/ma-saison" element={<SeasonPage />} />
        <Route path="/compte" element={<AccountPage />} />
        <Route
          path="/admin"
          element={
            <Suspense fallback={<div className="page-message"><p>Chargement…</p></div>}>
              <AdminPage />
            </Suspense>
          }
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  );
}

/** Pied de page partout, sauf sur la carte qui occupe tout l'écran. */
function Footer() {
  const { pathname } = useLocation();
  const ready = useCatalog((s) => s.status === 'ready');
  if (pathname === '/carte' || !ready) return null;
  return <SiteFooter />;
}

function NotFound() {
  return (
    <div className="page-message">
      <img src="brand/3t.webp" alt="" width={136} height={100} />
      <h1>Page introuvable</h1>
      <p>Cette adresse ne correspond à aucune page.</p>
      <Link to="/" className="button button-primary">
        Revenir à l’accueil
      </Link>
    </div>
  );
}

export function App() {
  useTilt('.course-tab', 4);
  useEffect(() => {
    startAccount();
    // Réglages du site (bandeau, coups de cœur, courses masquées) : les courses masquées
    // sont retirées du catalogue dès qu'ils arrivent.
    const unsubscribe = useSiteSettings.subscribe((s, prev) => {
      if (s.hidden !== prev.hidden) useCatalog.getState().setHidden(s.hidden);
    });
    void useSiteSettings.getState().load();
    return unsubscribe;
  }, []);
  return (
    // Changements de page immédiats : en mode « transition », React attendait que le
    // navigateur soit libre, ce que les cartes WebGL retardaient parfois de plusieurs secondes.
    <BrowserRouter basename={ROUTER_BASENAME} useTransitions={false}>
      <ScrollToTop />
      <TrackViews />
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          // Avec la balise <base>, « #main » changerait de page : on déplace seulement le focus.
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Aller au contenu
      </a>
      <Header />
      <SiteBanner />
      <main id="main" className="app-main" tabIndex={-1}>
        <CatalogGate>
          <PageRoutes />
        </CatalogGate>
      </main>
      <Footer />
      <ConsentBanner />
    </BrowserRouter>
  );
}
