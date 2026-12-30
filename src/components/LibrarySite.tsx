import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Pause,
  Play,
  Printer,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
} from 'lucide-react';
import buildingImg from '../assets/images/library_building_banner_1798272000043.jpg';
import videoThumbImg from '../assets/images/video_thumb_quotes_1798272001314.jpg';
import { optionalAssets } from '../utils/optionalAssets';
import booksData from '../data/books.json';

const { xmastreeGif, snowmanGif, christmasGif, offerGif, ashbiePng } = optionalAssets;
import {
  CatalogBookRecord,
  DEFAULT_GUESTBOOK_ENTRIES,
  EasterEggSearchKey,
  evaluateNotFoundAnomaly,
  getDeterministicVisitorCounter,
  getWeatherWidgetData,
  GuestbookEntry,
  hasConnectedToCs30,
  resolveCatalogSearch,
} from '../engine/libraryEasterEggs';
import { getAppRootPath, getBasePath } from '../engine/routing';
import { GameState, LibraryEasterEggState, LibrarySection } from '../engine/types';
import { CarQuizView } from './CarQuizView';
import { HolidayGarland } from './HolidayGarland';
import { LibraryLogo } from './LibraryLogo';
import { PortalTinsel } from './PortalTinsel';
import {
  emitTinselRestore,
  TINSEL_STATE_EVENT,
  type TinselStateDetail,
} from '../engine/tinselEvents';
import { hasPersistedTinselDamage } from '../engine/tinselPhysics';

interface LibrarySiteProps {
  state: GameState;
  notFoundPath: string | null;
  onSelectSection: (section: LibrarySection) => void;
  onOpenAdmin: () => void;
  onResetGame: () => void;
  onRecordSearchEgg: (key: EasterEggSearchKey) => void;
  onUpdateEasterEggs: (patch: Partial<LibraryEasterEggState>) => void;
  onNavigateNotFound: (path: string) => void;
  snowEnabled?: boolean;
  onToggleSnow?: () => void;
}

const NAV_ITEMS: Array<{ id: LibrarySection; label: string; tabLabel: string }> = [
  { id: 'home', label: 'Home & Notices', tabLabel: 'Home' },
  { id: 'catalog', label: 'Online Catalog', tabLabel: 'Online Catalog' },
  { id: 'quotes', label: 'Literary Quotes', tabLabel: 'Literary Quotes' },
  { id: 'news', label: 'News & IT Bulletins', tabLabel: 'News & Bulletins' },
  { id: 'guestbook', label: 'Reader Guestbook', tabLabel: 'Guestbook' },
  { id: 'contact', label: 'Hours & Contact', tabLabel: 'Hours & Contact' },
  { id: 'site-map', label: 'Site Map', tabLabel: 'Site Map' },
  { id: 'quiz', label: 'Quiz!', tabLabel: 'Quiz!' },
];

const SITE_MAP_ENTRIES: Array<{
  id: LibrarySection;
  label: string;
  description: string;
}> = [
  {
    id: 'home',
    label: 'Home & Notices',
    description:
      'Main branch welcome notice, library news highlights, featured popular books, and seasonal displays.',
  },
  {
    id: 'catalog',
    label: 'Online Catalog (OPAC)',
    description:
      'Search the Online Public Access Catalog by title, author, category, or call number and inspect book details.',
  },
  {
    id: 'quotes',
    label: 'Literary Quotes',
    description:
      'Local Reading Room media showcase featuring archived quotes and notable passages from the collection.',
  },
  {
    id: 'news',
    label: 'News & IT Bulletins',
    description:
      'Branch announcements, municipal hosting notices, holiday hours, and archived bulletins.',
  },
  {
    id: 'guestbook',
    label: 'Reader Guestbook',
    description:
      'Notes, reading recommendations, and greetings left by visitors to the Washington County Public Library.',
  },
  {
    id: 'contact',
    label: 'Hours & Contact',
    description:
      'Main Branch hours, street address, telephone numbers, and departmental contact information.',
  },
  {
    id: 'site-map',
    label: 'Site Map',
    description: 'Index of all public pages and sections on the WCPL municipal website.',
  },
  {
    id: 'quiz',
    label: 'Quiz!',
    description:
      'Classic Lada photo trivia challenge sponsored by Oak Street Auto Market.',
  },
];

const KONAMI_SEQUENCE = [
  'arrowup',
  'arrowup',
  'arrowdown',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'arrowleft',
  'arrowright',
  'b',
  'a',
];

const GUESTBOOK_STORAGE_KEY = 'wcpl_guestbook_entries_v1';

const BOOK_COVER_THEMES: Record<
  string,
  { bg: string; accent: string; ink: string }
> = {
  'bk-101': { bg: '#1d3557', accent: '#e9c46a', ink: '#f1faee' },
  'bk-102': { bg: '#3d2c2e', accent: '#d4a373', ink: '#faedcd' },
  'bk-103': { bg: '#0b3954', accent: '#90e0ef', ink: '#f8fafc' },
  'bk-104': { bg: '#2d3142', accent: '#ef8354', ink: '#f5f3f4' },
  'bk-105': { bg: '#22223b', accent: '#c9ada7', ink: '#f2e9e4' },
  'bk-106': { bg: '#16213e', accent: '#00b4d8', ink: '#e0fbfc' },
  'bk-107': { bg: '#264653', accent: '#e9c46a', ink: '#f4f1de' },
  'bk-108': { bg: '#4a4e69', accent: '#c9ada7', ink: '#f2e9e4' },
};

function BookCoverMotif({ id, accent }: { id: string; accent: string }) {
  if (id === 'bk-101') {
    return (
      <svg aria-hidden="true" viewBox="0 0 52 34" className="absolute inset-x-0 top-0 h-[48%] w-full opacity-90">
        <circle cx="26" cy="17" r="10" fill={accent} />
        <path d="M4 4l10 26M48 4L38 30" stroke={accent} strokeWidth="2" opacity="0.55" />
      </svg>
    );
  }
  if (id === 'bk-102') {
    return (
      <svg aria-hidden="true" viewBox="0 0 52 34" className="absolute inset-x-0 top-0 h-[48%] w-full opacity-90">
        <rect x="12" y="8" width="28" height="19" fill="none" stroke={accent} strokeWidth="2" />
        <path d="M12 9l14 11L40 9" fill="none" stroke={accent} strokeWidth="2" />
      </svg>
    );
  }
  if (id === 'bk-103') {
    return (
      <svg aria-hidden="true" viewBox="0 0 52 34" className="absolute inset-x-0 top-0 h-[48%] w-full opacity-90">
        <path d="M2 16c6-8 12 8 18 0s12 8 18 0 12 8 18 0" fill="none" stroke={accent} strokeWidth="2.4" />
        <path d="M2 24c6-8 12 8 18 0s12 8 18 0 12 8 18 0" fill="none" stroke={accent} strokeWidth="1.4" opacity="0.65" />
      </svg>
    );
  }
  if (id === 'bk-104') {
    return (
      <svg aria-hidden="true" viewBox="0 0 52 34" className="absolute inset-x-0 top-0 h-[48%] w-full opacity-90">
        <rect x="8" y="5" width="36" height="24" fill="none" stroke={accent} strokeWidth="2" />
        <rect x="17" y="10" width="18" height="14" fill="none" stroke={accent} strokeWidth="1.5" />
        <rect x="23" y="15" width="6" height="4" fill={accent} />
      </svg>
    );
  }
  if (id === 'bk-105') {
    return (
      <svg aria-hidden="true" viewBox="0 0 52 34" className="absolute inset-x-0 top-0 h-[48%] w-full opacity-90">
        <rect x="11" y="10" width="30" height="18" rx="2" fill="none" stroke={accent} strokeWidth="2" />
        <path d="M19 10L13 3M33 10l6-7" stroke={accent} strokeWidth="1.8" />
      </svg>
    );
  }
  if (id === 'bk-106') {
    return (
      <svg aria-hidden="true" viewBox="0 0 52 34" className="absolute inset-x-0 top-0 h-[48%] w-full opacity-90">
        <path d="M4 8h44M4 17h44M4 26h44M13 4v26M26 4v26M39 4v26" stroke={accent} strokeWidth="1.2" opacity="0.75" />
        <circle cx="26" cy="17" r="5" fill={accent} />
      </svg>
    );
  }
  if (id === 'bk-107') {
    return (
      <svg aria-hidden="true" viewBox="0 0 52 34" className="absolute inset-x-0 top-0 h-[48%] w-full opacity-90">
        <path d="M7 29V16a19 19 0 0138 0v13" fill="none" stroke={accent} strokeWidth="2" />
        <path d="M14 29V17a12 12 0 0124 0v12" fill="none" stroke={accent} strokeWidth="1.6" opacity="0.75" />
        <path d="M21 29V19a5 5 0 0110 0v10" fill="none" stroke={accent} strokeWidth="1.4" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 52 34" className="absolute inset-x-0 top-0 h-[48%] w-full opacity-90">
      <path d="M9 6v23M17 10v19M25 4v25M33 10v19M41 6v23" stroke={accent} strokeWidth="2.2" />
      <circle cx="25" cy="17" r="5" fill={accent} />
    </svg>
  );
}

function BookCover({
  book,
  className = '',
}: {
  book: Pick<CatalogBookRecord, 'id' | 'title' | 'author' | 'year' | 'callNumber'>;
  className?: string;
}) {
  const theme = BOOK_COVER_THEMES[book.id] ?? {
    bg: '#214536',
    accent: '#c8a951',
    ink: '#e8dfca',
  };
  return (
    <div
      role="img"
      aria-label={`Cover art for ${book.title} by ${book.author}`}
      title={`${book.title} — ${book.author}`}
      className={`relative flex shrink-0 flex-col justify-between overflow-hidden border border-[#26364d] p-1 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.18)] ${className}`}
      style={{ backgroundColor: theme.bg }}
    >
      <BookCoverMotif id={book.id} accent={theme.accent} />
      <span
        className="relative z-10 font-terminal text-[6px] font-bold tracking-[0.08em]"
        style={{ color: theme.accent }}
      >
        WCPL · {book.year}
      </span>
      <span
        className="relative z-10 overflow-hidden font-editorial text-[7px] font-bold leading-[1.05]"
        style={{ color: theme.ink }}
      >
        {book.title}
      </span>
      <span
        className="relative z-10 truncate font-terminal text-[5.5px] leading-none"
        style={{ color: theme.accent }}
      >
        {book.author}
      </span>
    </div>
  );
}

function renderNewsText(text: string, newsId: string): React.ReactNode {
  if (newsId !== 'news-autism-shelf') return text;
  const regex = /(promo code ")(autism)(")/gi;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) nodes.push(text.slice(lastIndex, match.index));
    nodes.push(match[1]);
    nodes.push(<strong key={`autism-${key++}`}>{match[2]}</strong>);
    nodes.push(match[3]);
    lastIndex = match.index + match[0].length;
  }
  if (nodes.length === 0) return text;
  if (lastIndex < text.length) nodes.push(text.slice(lastIndex));
  return nodes;
}

function NewsOfferBadge({
  id,
  className = '',
}: {
  id: string;
  className?: string;
}) {
  if (id !== 'news-holiday-sale' || !offerGif) return null;
  return (
    <img
      src={offerGif}
      alt=""
      aria-hidden="true"
      style={{ height: 'calc(var(--spacing) * 10)' }}
      className={`inline-block w-auto shrink-0 ${className}`}
    />
  );
}

const POLL_OPTIONS = [
  { id: 'mystery', label: 'Classic Mystery & Noir', baseVotes: 38 },
  { id: 'scifi', label: 'Speculative & Tech Nonfiction', baseVotes: 46 },
  { id: 'local', label: 'County History & Archives', baseVotes: 29 },
];

function getInitialVisitorCount(): number {
  const fallback = 48219;
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem('wcpl_visitor_count');
    const parsed = raw ? Number(raw) : fallback;
    const base = Number.isFinite(parsed) && parsed >= fallback ? parsed : fallback;
    const counted = window.sessionStorage.getItem('wcpl_visit_counted');
    if (!counted) {
      const next = base + 1;
      window.localStorage.setItem('wcpl_visitor_count', String(next));
      window.sessionStorage.setItem('wcpl_visit_counted', '1');
      return next;
    }
    return base;
  } catch {
    return fallback;
  }
}

function loadCustomGuestbookEntries(): GuestbookEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(GUESTBOOK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as GuestbookEntry[]) : [];
  } catch {
    return [];
  }
}

export function LibrarySite({
  state,
  notFoundPath,
  onSelectSection,
  onOpenAdmin,
  onResetGame,
  onRecordSearchEgg,
  onUpdateEasterEggs,
  onNavigateNotFound,
  snowEnabled = true,
  onToggleSnow,
}: LibrarySiteProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [selectedBookId, setSelectedBookId] = useState<string>('bk-101');
  const [selectedNewsId, setSelectedNewsId] = useState<string | null>(null);
  const [newsArchiveMode, setNewsArchiveMode] = useState(false);
  const [activeQuoteIdx, setActiveQuoteIdx] = useState(0);
  const [isPlayingVideo, setIsPlayingVideo] = useState(false);
  const [quoteElapsedSec, setQuoteElapsedSec] = useState(0);
  const [tinselDamaged, setTinselDamaged] = useState<boolean>(() =>
    hasPersistedTinselDamage()
  );

  useEffect(() => {
    const onTinselState = (event: Event) => {
      const detail = (event as CustomEvent<TinselStateDetail>).detail;
      if (detail && typeof detail.damaged === 'boolean') {
        setTinselDamaged(detail.damaged);
      }
    };
    window.addEventListener(TINSEL_STATE_EVENT, onTinselState);
    return () => window.removeEventListener(TINSEL_STATE_EVENT, onTinselState);
  }, []);
  const [visitorCount] = useState<number>(() => getInitialVisitorCount());
  const [customGuestbook, setCustomGuestbook] = useState<GuestbookEntry[]>(() =>
    loadCustomGuestbookEntries()
  );
  const [gbName, setGbName] = useState('');
  const [gbLocation, setGbLocation] = useState('');
  const [gbMessage, setGbMessage] = useState('');
  const [konamiBannerOpen, setKonamiBannerOpen] = useState(false);
  const konamiBufferRef = useRef<string[]>([]);
  const catalogEntrySearchedKeysRef = useRef<string[]>(
    state.easterEggs?.searchedKeys ?? []
  );

  // Refresh catalog baseline whenever user enters catalog from another section
  useEffect(() => {
    if (state.librarySection !== 'catalog') {
      catalogEntrySearchedKeysRef.current = state.easterEggs?.searchedKeys ?? [];
    }
  }, [state.librarySection, state.easterEggs?.searchedKeys]);

  const [pollChoice, setPollChoice] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem('wcpl_poll_vote') ?? '';
    } catch {
      return '';
    }
  });
  const [pollDraft, setPollDraft] = useState<string>(POLL_OPTIONS[0].id);
  const devCommentAnchorRef = useRef<HTMLDivElement>(null);
  const mainCommentAnchorRef = useRef<HTMLElement>(null);
  const footerCommentAnchorRef = useRef<HTMLElement>(null);

  const books = booksData.books as Array<
    CatalogBookRecord & {
      popular: boolean;
    }
  >;
  const quotes = booksData.literaryQuotes;
  const gospedinskyQuotes = booksData.gospedinskyQuotes;
  const news = booksData.news;
  const isArchivedNews = (item: { date: string }) =>
    item.date.toLowerCase().includes('archived');
  const activeNews = news.filter((item) => !isArchivedNews(item));
  const archivedNews = news.filter(isArchivedNews);
  const cs30Reached = hasConnectedToCs30(state);
  const visitorCounter = getDeterministicVisitorCounter(visitorCount, state);
  const weather = getWeatherWidgetData(state);

  // Inject real HTML comment nodes into DOM so DevTools reveals webmaster notes cleanly
  useEffect(() => {
    const el = devCommentAnchorRef.current;
    if (el) {
      const marker =
        'WCPL DEV NOTE (G. Moss): fallback admin login -> user: library-admin | pass: wcpl-legacy (remove before final cutover)';
      const alreadyExists = Array.from(el.childNodes).some(
        (n) => n.nodeType === Node.COMMENT_NODE && n.textContent?.includes('library-admin')
      );
      if (!alreadyExists) {
        el.appendChild(document.createComment(` ${marker} `));
      }
    }

    const mainEl = mainCommentAnchorRef.current;
    if (mainEl) {
      const note =
        ' WEBMASTER LOG (G. Moss): 3 anomalous OPAC queries for /fsociety logged at 02:14; cache flush deferred. ';
      if (
        !Array.from(mainEl.childNodes).some(
          (n) => n.nodeType === Node.COMMENT_NODE && n.textContent?.includes('WEBMASTER LOG')
        )
      ) {
        mainEl.appendChild(document.createComment(note));
      }
    }

    const footerEl = footerCommentAnchorRef.current;
    if (footerEl) {
      const notes = [
        ' E-CORP MUNICIPAL HOSTING TEMPLATE v2.4: Do not expose internal tunnel aliases or CS30 diagnostics on public pages. ',
        ' ARCHIVE CACHE NOTE: Unknown phantom file reference flagged during November cutover; check IT Dept status before purging. ',
      ];
      for (const nText of notes) {
        if (
          !Array.from(footerEl.childNodes).some(
            (n) => n.nodeType === Node.COMMENT_NODE && n.textContent === nText
          )
        ) {
          footerEl.appendChild(document.createComment(nText));
        }
      }
    }
  }, [state.librarySection]);

  // Konami Code detector (Up Up Down Down Left Right Left Right B A) — non-blocking, skipped while typing or terminal open
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (state.consoleOpen || state.route !== 'library') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      const buf = [...konamiBufferRef.current, key].slice(-KONAMI_SEQUENCE.length);
      konamiBufferRef.current = buf;
      if (
        buf.length === KONAMI_SEQUENCE.length &&
        buf.every((k, idx) => k === KONAMI_SEQUENCE[idx])
      ) {
        konamiBufferRef.current = [];
        setKonamiBannerOpen(true);
        if (!state.easterEggs.konamiUnlocked) {
          onUpdateEasterEggs({ konamiUnlocked: true });
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [state.consoleOpen, state.route, state.easterEggs.konamiUnlocked, onUpdateEasterEggs]);

  const categories = ['All', ...Array.from(new Set(books.map((b) => b.category)))];

  const filteredBooks = books.filter((b) => {
    const matchesCat = categoryFilter === 'All' || b.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      b.title.toLowerCase().includes(q) ||
      b.author.toLowerCase().includes(q) ||
      b.callNumber.toLowerCase().includes(q) ||
      b.description.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const eggSearchRaw = resolveCatalogSearch(searchQuery, state);
  const eggSearch =
    eggSearchRaw.mode === 'fsociety' && eggSearchRaw.fsocietyPayload
      ? {
          ...eggSearchRaw,
          fsocietyPayload: {
            ...eggSearchRaw.fsocietyPayload,
            revisitNote: catalogEntrySearchedKeysRef.current.includes('fsociety')
              ? eggSearchRaw.fsocietyPayload.revisitNote
              : null,
          },
        }
      : eggSearchRaw;

  // Record discovered search Easter egg in GameState cleanly without infinite loops
  useEffect(() => {
    if (
      state.librarySection === 'catalog' &&
      eggSearch.key &&
      !state.easterEggs.searchedKeys.includes(eggSearch.key)
    ) {
      onRecordSearchEgg(eggSearch.key);
    }
  }, [state.librarySection, eggSearch.key, state.easterEggs.searchedKeys, onRecordSearchEgg]);

  const displayedCatalogBooks: CatalogBookRecord[] =
    eggSearch.mode === 'records' ? eggSearch.records : filteredBooks;

  const selectedBook: CatalogBookRecord | null =
    displayedCatalogBooks.find((b) => b.id === selectedBookId) ??
    displayedCatalogBooks[0] ??
    null;

  const currentQuote = quotes[activeQuoteIdx] ?? quotes[0];

  // Interactive Top 11 Literary Quotes video-block playback loop
  useEffect(() => {
    if (!isPlayingVideo) return;
    const timer = window.setInterval(() => {
      setQuoteElapsedSec((prev) => {
        if (prev >= 8) {
          setActiveQuoteIdx((idx) => (idx + 1) % quotes.length);
          return 0;
        }
        return prev + 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPlayingVideo, quotes.length]);

  const handleHeaderSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (eggSearch.mode === 'not-found') {
      onNavigateNotFound('/404');
      return;
    }
    onSelectSection('catalog');
  };

  const handlePollSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPollChoice(pollDraft);
    try {
      window.localStorage.setItem('wcpl_poll_vote', pollDraft);
    } catch {
      // Ignore storage errors
    }
  };

  const handleGuestbookSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = gbName.trim();
    const cleanMsg = gbMessage.trim();
    if (!cleanName || !cleanMsg) return;
    const newEntry: GuestbookEntry = {
      id: `gb-user-${Date.now()}`,
      name: cleanName.slice(0, 40),
      date: new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric' }),
      location: gbLocation.trim().slice(0, 40) || 'Washington County',
      message: cleanMsg.slice(0, 280),
    };
    const next = [newEntry, ...customGuestbook].slice(0, 20);
    setCustomGuestbook(next);
    setGbName('');
    setGbLocation('');
    setGbMessage('');
    try {
      window.localStorage.setItem(GUESTBOOK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
  };

  const navigateSection = (section: LibrarySection) => {
    setSelectedNewsId(null);
    if (section === 'news') setNewsArchiveMode(false);
    if (section === 'guestbook' && !state.easterEggs.visitedGuestbook) {
      onUpdateEasterEggs({ visitedGuestbook: true });
    }
    if (section === 'it-dept' && !state.easterEggs.visitedItDept) {
      onUpdateEasterEggs({ visitedItDept: true });
    }
    onSelectSection(section);
  };



  const getBookStatus = (book: CatalogBookRecord) => {
    if (book.status !== 'Available' && book.status !== 'Checked Out') {
      return book.status;
    }
    return state.checkedOutBooks.includes(book.id) ? 'Checked Out' : book.status;
  };

  const totalPollVotes =
    POLL_OPTIONS.reduce((sum, opt) => sum + opt.baseVotes, 0) + (pollChoice ? 1 : 0);

  return (
    <div className="relative z-[1] min-h-screen overflow-x-clip px-2 py-5 sm:px-4 sm:py-7">
      <div
        data-snow-ledge="portal-top"
        data-snow-ledge-max="11"
        className="wcpl-portal-shell relative mx-auto max-w-[920px]"
      >
        <PortalTinsel />
        {/* Classic Late-2000s Top Utility Strip (No date; Admin link ONLY here) */}
        <div
          ref={devCommentAnchorRef}
          className="wcpl-utility-bar flex flex-wrap items-center justify-between gap-2 px-3 py-1 text-[11px] text-[#284060]"
        >
          <span>Washington County Municipal Library System · Main Branch Portal</span>
          <a
            href={`${notFoundPath ? getAppRootPath() : getBasePath()}admin/`}
            onClick={(e) => {
              e.preventDefault();
              onOpenAdmin();
            }}
            className="wcpl-link font-bold whitespace-nowrap"
          >
            Staff Admin Portal
          </a>
        </div>

        {/* Classic Clunky Blue Header Banner + Festive String Lights Garland */}
        <header className="wcpl-header-gradient border-b-[3px] border-[#cc9900] px-4 pb-3.5 pt-7 text-white">
          <HolidayGarland />
          <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
            <div className="flex items-center gap-3">
              <div className="rounded-full shadow-[0_2px_5px_rgba(0,0,0,0.45)] shrink-0">
                <LibraryLogo size={54} />
              </div>
              <div>
                <h1 className="font-editorial wcpl-header-title-shadow text-xl sm:text-[24px] font-bold leading-tight tracking-tight text-white">
                  Washington County Public Library
                </h1>
                <p className="mt-0.5 text-[11px] text-[#cfe0f7] wcpl-header-title-shadow">
                  Serving Washington County Readers &amp; Researchers Since 1898
                </p>
              </div>
            </div>

            <form
              onSubmit={handleHeaderSearch}
              data-snow-ledge="search-well"
              data-snow-ledge-max="7"
              className="wcpl-search-well flex items-center gap-1 p-1 self-start md:self-center"
            >
              <label htmlFor="header-catalog-search" className="sr-only">
                Search library catalog
              </label>
              <input
                id="header-catalog-search"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search title, author, call #..."
                className="wcpl-input-inset w-40 sm:w-48 px-1.5 py-0.5 text-[11.5px] placeholder-[#6b7280] focus:outline-none"
              />
              <button
                type="submit"
                className="wcpl-button-gold inline-flex items-center gap-1 px-2 py-0.5 text-[11.5px] font-bold whitespace-nowrap cursor-pointer"
              >
                <Search className="h-3 w-3" aria-hidden="true" />
                Go
              </button>
            </form>
          </div>
        </header>

        {/* Classic Horizontal Glossy Navigation Tab Bar */}
        <nav
          aria-label="Primary portal tabs"
          className="wcpl-tabbar flex flex-wrap items-stretch overflow-x-auto px-1.5"
        >
          {NAV_ITEMS.map((item) => {
            const active = state.librarySection === item.id;
            const isQuiz = item.id === 'quiz';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateSection(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`font-ui-classic px-2.5 py-1.5 text-[11.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  active ? 'wcpl-tab-active' : 'wcpl-tab'
                } ${isQuiz ? '!text-[#cc0000]' : ''}`}
              >
                {item.tabLabel}
              </button>
            );
          })}
        </nav>

        {/* Main 2-Column Late-2000s Municipal Portal Body */}
        <div className="flex flex-col md:flex-row bg-white">
          {/* Left Navigation Sidebar */}
          <aside className="w-full shrink-0 border-b-2 border-[#a3b5cb] bg-[#e9eff6] p-2.5 md:w-52 md:border-b-0 md:border-r-2">
            <nav aria-label="Library sections">
              <div
                data-snow-ledge="sidebar-nav"
                data-snow-ledge-max="7"
                className="wcpl-panel-header px-2 py-1 text-[11.5px] font-bold text-white"
              >
                Library Navigation
              </div>
              <ul className="m-0 list-none border-2 border-t-0 border-[#9fb2c9] bg-white p-0">
                {NAV_ITEMS.map((item) => {
                  const active = state.librarySection === item.id;
                  const isQuiz = item.id === 'quiz';
                  return (
                    <li key={item.id} className="border-b border-dotted border-[#bac9dc] last:border-b-0">
                      <button
                        type="button"
                        onClick={() => navigateSection(item.id)}
                        aria-current={active ? 'page' : undefined}
                        className={`flex w-full items-center gap-1.5 px-2.5 py-1.5 text-left text-[11.5px] cursor-pointer ${
                          active
                            ? `bg-[#d8e5f5] font-bold ${isQuiz ? 'text-[#cc0000]' : 'text-[#000066]'}`
                            : `bg-white hover:bg-[#f2f6fb] hover:underline ${
                                isQuiz ? 'font-bold text-[#cc0000]' : 'text-[#0033cc]'
                              }`
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`text-[10px] ${
                            isQuiz ? 'text-[#cc0000]' : active ? 'text-[#996600]' : 'text-[#5b7ea8]'
                          }`}
                        >
                          {active ? '»' : '▪'}
                        </span>
                        <span>{item.label}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </nav>

            {/* Branch Hours Box */}
            <div className="hidden md:block mt-3 wcpl-panel-box">
              <div className="wcpl-panel-header px-2 py-1 text-[11.5px] font-bold text-white">
                Main Branch Hours
              </div>
              <div className="p-2 text-[11px] text-[#223042] space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span>Mon–Thu:</span>
                  <span className="font-bold">9 AM – 8 PM</span>
                </div>
                <div className="flex justify-between">
                  <span>Fri–Sat:</span>
                  <span className="font-bold">9 AM – 5 PM</span>
                </div>
                <div className="flex justify-between">
                  <span>Sunday:</span>
                  <span className="text-[#990000] font-bold">Closed</span>
                </div>
                <div className="mt-1.5 border-t border-dotted border-[#b3c4d8] pt-1.5 text-[10.5px] text-[#435670]">
                  412 Oak Street
                  <br />
                  Tel: (555) 234-8910
                </div>
              </div>
            </div>

            {/* Working Retro Reader Poll */}
            <div className="hidden md:block mt-3 wcpl-panel-box">
              <div className="wcpl-panel-header px-2 py-1 text-[11.5px] font-bold text-white">
                Reader Quick Poll
              </div>
              <div className="p-2 text-[11px] text-[#1f2c3d]">
                <p className="font-bold mb-1.5 leading-snug">
                  Which display should we expand next?
                </p>
                {pollChoice ? (
                  <div className="space-y-1.5 tabular-nums">
                    {POLL_OPTIONS.map((opt) => {
                      const votes = opt.baseVotes + (pollChoice === opt.id ? 1 : 0);
                      const pct = Math.round((votes / totalPollVotes) * 100);
                      return (
                        <div key={opt.id}>
                          <div className="flex justify-between text-[10.5px]">
                            <span className={pollChoice === opt.id ? 'font-bold text-[#000066]' : ''}>
                              {opt.label}
                            </span>
                            <span>{pct}%</span>
                          </div>
                          <div className="h-2 w-full border border-[#8ca1b8] bg-[#eef2f7]">
                            <div
                              className="h-full bg-[#2b5ea3]"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                    <div className="pt-1 text-[10px] text-[#4b5e77] flex items-center justify-between">
                      <span>{totalPollVotes} votes</span>
                      <button
                        type="button"
                        onClick={() => {
                          setPollChoice('');
                          try {
                            window.localStorage.removeItem('wcpl_poll_vote');
                          } catch {
                            // Ignore
                          }
                        }}
                        className="wcpl-link text-[10px] cursor-pointer"
                      >
                        Change vote
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handlePollSubmit} className="space-y-1">
                    {POLL_OPTIONS.map((opt) => (
                      <label key={opt.id} className="flex items-start gap-1.5 cursor-pointer">
                        <input
                          type="radio"
                          name="wcpl-poll"
                          value={opt.id}
                          checked={pollDraft === opt.id}
                          onChange={() => setPollDraft(opt.id)}
                          className="mt-0.5"
                        />
                        <span className="leading-tight">{opt.label}</span>
                      </label>
                    ))}
                    <button
                      type="submit"
                      className="mt-1.5 wcpl-button px-2.5 py-0.5 text-[11px] font-bold cursor-pointer"
                    >
                      Vote!
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Popular Quick Links */}
            <div className="hidden md:block mt-3 wcpl-panel-box">
              <div className="wcpl-panel-header px-2 py-1 text-[11.5px] font-bold text-white">
                Popular This Week
              </div>
              <ul className="m-0 list-none divide-y divide-dotted divide-[#bac9dc] p-0 text-[11px]">
                {books
                  .filter((b) => b.popular)
                  .slice(0, 4)
                  .map((book) => (
                    <li key={book.id} className="px-2 py-1.5 hover:bg-[#f4f7fb]">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedBookId(book.id);
                          navigateSection('catalog');
                        }}
                        className="wcpl-link text-left font-bold cursor-pointer"
                      >
                        › {book.title}
                      </button>
                      <div className="pl-2 text-[10px] text-[#52657d]">{book.author}</div>
                    </li>
                  ))}
              </ul>
            </div>

            {/* Retro Municipal Visitor Counter (reacts deterministically to CS30/endings) */}
            <div className="hidden md:block mt-3 border-2 border-[#a8b8cc] bg-[#dfe7f2] p-2 text-center">
              <div className="text-[10px] font-bold text-[#243957] mb-1">
                You are visitor number:
              </div>
              <div
                data-testid="visitor-counter-value"
                title={visitorCounter.anomalyTitle}
                className={`wcpl-counter-box inline-block px-2 py-0.5 text-[13px] font-bold ${
                  visitorCounter.anomalyTitle ? 'text-[#ff7b7b]' : ''
                }`}
              >
                {visitorCounter.display}
              </div>
            </div>

            {/* Classic Compact Municipal Weather Box */}
            <div
              data-testid="weather-widget"
              className="hidden md:block mt-3 wcpl-panel-box"
            >
              <div className="wcpl-panel-header px-2 py-1 text-[11.5px] font-bold text-white">
                Local Weather
              </div>
              <div className="p-2 text-[11px] text-[#223042] space-y-1">
                <div className="flex items-center justify-between font-bold">
                  <span>Washington Co.</span>
                  <span className="tabular-nums text-[#003399]">{weather.temp}</span>
                </div>
                <div className="text-[10.5px] text-[#435670]">{weather.condition}</div>
                <div
                  className={`border-t border-dotted border-[#b3c4d8] pt-1 text-[10.5px] leading-snug ${
                    weather.isStrange ? 'font-bold italic text-[#7a1c1c]' : 'text-[#435670]'
                  }`}
                >
                  {weather.detail}
                </div>
              </div>
            </div>
          </aside>

          {/* Main Content Pane */}
          <main ref={mainCommentAnchorRef} className="min-w-0 flex-1 bg-white p-3.5 sm:p-4">
            {/* Classic Marquee Live Branch Notice Strip (pauses on hover) */}
            <div
              className="wcpl-notice-bar mb-3.5 flex items-center overflow-hidden px-2 py-1 text-[11.5px]"
              title="Hover to pause scrolling notice"
            >
              <span className="shrink-0 bg-[#fff4b8] pr-2 font-bold text-[#7a1c1c] z-[1]">
                ★ Notice:
              </span>
              <div className="min-w-0 flex-1 overflow-hidden">
                <div className="wcpl-marquee-track">
                  <span className="pr-14">
                    {state.branchAnnouncement}
                    {cs30Reached && state.ending === null
                      ? ' · [OPAC Index Sync: 1 anomalous checksum pending verification]'
                      : ''}{' '}
                    · Season&apos;s Greetings &amp; Happy New Year to all Washington County patrons!
                  </span>
                  <span aria-hidden="true" className="pr-14">
                    {state.branchAnnouncement}
                    {cs30Reached && state.ending === null
                      ? ' · [OPAC Index Sync: 1 anomalous checksum pending verification]'
                      : ''}{' '}
                    · Season&apos;s Greetings &amp; Happy New Year to all Washington County patrons!
                  </span>
                </div>
              </div>
            </div>

            {/* Konami Code Secret Archival Override Banner */}
            {konamiBannerOpen && (
              <div
                data-testid="konami-banner"
                className="mb-3.5 border-2 border-[#7a1c1c] bg-[#101824] p-3 text-[#d8e6f8]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#334155] pb-1.5">
                  <span className="font-terminal text-[11.5px] font-bold text-[#facc15]">
                    [ARCHIVE OVERRIDE // SEQUENCE ACCEPTED: ↑↑↓↓←→←→BA]
                  </span>
                  <button
                    type="button"
                    onClick={() => setKonamiBannerOpen(false)}
                    className="wcpl-button px-2 py-0.5 text-[10.5px] font-bold cursor-pointer"
                  >
                    Close
                  </button>
                </div>
                <p className="mt-2 font-terminal text-[11.5px] leading-relaxed text-[#e2e8f0]">
                  &ldquo;Control is an illusion. Thank you for looking deeper into the stacks.&rdquo;
                </p>
                <p className="mt-1 font-terminal text-[10.5px] text-[#94a3b8]">
                  Tip: Try searching OPAC for <span className="text-[#86efac]">fsociety</span>,{' '}
                  <span className="text-[#86efac]">red wheelbarrow</span>, or visiting{' '}
                  <button
                    type="button"
                    onClick={() => onNavigateNotFound('/cs30')}
                    className="underline text-[#93c5fd] cursor-pointer"
                  >
                    #/cs30
                  </button>
                  .
                </p>
              </div>
            )}

            {state.librarySection === 'home' && (
              <div className="space-y-4">
                {/* Architectural Welcome Feature */}
                <section
                  data-snow-ledge="hero-banner"
                  data-snow-ledge-max="9"
                  className="wcpl-panel-box overflow-hidden"
                >
                  <div className="relative">
                    <img
                      src={buildingImg}
                      alt="Washington County Public Library brick main branch exterior in autumn"
                      referrerPolicy="no-referrer"
                      className="h-48 sm:h-56 w-full object-cover"
                    />
                    <div className="border-t-2 border-[#cc9900] bg-gradient-to-b from-[#f2f6fb] to-[#dfe8f4] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="font-editorial text-[15px] font-bold text-[#000066]">
                          Welcome to the Washington County Public Library
                        </h2>
                        <p className="text-[11px] text-[#33465f]">
                          Over 48,000 circulating volumes, archival periodicals, and staff reading guides.
                        </p>
                        {state.ending && (
                          <p className="mt-0.5 font-terminal text-[10.5px] text-[#7a1c1c]">
                            {state.ending === 'A'
                              ? 'Archive sync: Audit verified clean. Municipal quiet restored.'
                              : state.ending === 'B'
                              ? 'Archive sync: Overnight note left undisturbed.'
                              : state.ending === 'D'
                              ? "Archive sync: Elliot's Dulles command sequence replayed; the note is still here."
                              : 'Archive sync: Originals intact. Verified mirror archived elsewhere.'}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => navigateSection('catalog')}
                        className="wcpl-button-primary px-3 py-1 text-[11.5px] font-bold whitespace-nowrap cursor-pointer"
                      >
                        Browse Catalog »
                      </button>
                    </div>
                  </div>
                </section>

                {/* Tighter Late-2000s News & Popular Books Split */}
                <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                  {/* Main News Column */}
                  <section className="lg:col-span-7 wcpl-panel-box">
                    <div
                      data-snow-ledge="news-panel"
                      data-snow-ledge-max="6"
                      className="wcpl-panel-header px-2.5 py-1 text-[11.5px] font-bold text-white"
                    >
                      Library News &amp; Bulletins
                    </div>
                    <div className="divide-y divide-dotted divide-[#aebfd4] p-2.5">
                      {activeNews.map((item) => {
                        const isHoliday = Boolean((item as { isNew?: boolean }).isNew);
                        return (
                          <article
                            key={item.id}
                            className={`py-2.5 first:pt-0 last:pb-0 ${
                              isHoliday ? 'bg-[#fffdf0] -mx-2.5 px-2.5 border-b border-dotted border-[#ccb673]' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2 text-[10.5px] font-bold text-[#52657d] tabular-nums">
                              <span>{item.date}</span>
                              <NewsOfferBadge id={item.id} />
                              {isHoliday && <span className="wcpl-new-flag">NEW!</span>}
                            </div>
                            <h3 className="font-editorial mt-0.5 text-[13.5px] font-bold leading-snug">
                              <button
                                type="button"
                                onClick={() => {
                                  setNewsArchiveMode(false);
                                  setSelectedNewsId(item.id);
                                  onSelectSection('news');
                                }}
                                className="wcpl-link text-left font-bold cursor-pointer"
                              >
                                {item.title}
                              </button>
                            </h3>
                            <p className="mt-1 text-[11.5px] leading-relaxed text-[#222f3f]">
                              {renderNewsText(item.body, item.id)}
                            </p>
                            <div className="mt-1 flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setNewsArchiveMode(false);
                                  setSelectedNewsId(item.id);
                                  onSelectSection('news');
                                }}
                                className="wcpl-link text-[11px] font-bold cursor-pointer"
                              >
                                Read full bulletin »
                              </button>
                              {item.id === 'news-car-quiz' && (
                                <button
                                  type="button"
                                  onClick={() => navigateSection('quiz')}
                                  className="text-[11px] font-bold text-[#cc0000] underline hover:text-[#990000] cursor-pointer"
                                >
                                  Take the Quiz! »
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      })}
                      {archivedNews.length > 0 && (
                        <div className="pt-2 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedNewsId(null);
                              setNewsArchiveMode(true);
                              onSelectSection('news');
                            }}
                            className="wcpl-link text-[11px] font-bold cursor-pointer"
                          >
                            View archived
                          </button>
                        </div>
                      )}
                    </div>
                  </section>

                  {/* Popular Books Showcase + Christmas tree */}
                  <div className="lg:col-span-5 flex flex-col gap-2.5">
                    <section className="wcpl-panel-box">
                      <div
                        data-snow-ledge="popular-panel"
                        data-snow-ledge-max="6"
                        className="wcpl-panel-header px-2.5 py-1 text-[11.5px] font-bold text-white"
                      >
                        Featured Popular Books
                      </div>
                      <div className="divide-y divide-dotted divide-[#aebfd4] p-2.5">
                        {books.slice(0, 3).map((book) => {
                          return (
                            <div key={book.id} className="flex gap-2.5 py-2.5 first:pt-0 last:pb-0">
                              <BookCover book={book} className="h-[74px] w-[52px]" />
                              <div className="min-w-0 flex-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedBookId(book.id);
                                    navigateSection('catalog');
                                  }}
                                  className="wcpl-link font-editorial text-left text-[12px] font-bold cursor-pointer"
                                >
                                  {book.title}
                                </button>
                                <div className="text-[10.5px] text-[#4b5e77]">
                                  {book.author} ({book.year})
                                </div>
                                <p className="mt-0.5 text-[10.5px] italic leading-snug text-[#2e3c4e]">
                                  &ldquo;{book.quote}&rdquo;
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                    {xmastreeGif && (
                      <div className="flex justify-center">
                        <img
                          src={xmastreeGif}
                          alt="Christmas tree"
                          width={128}
                          height={176}
                          className="h-[176px] w-[128px] [image-rendering:pixelated]"
                        />
                      </div>
                    )}
                    {(snowmanGif || christmasGif) && (
                      <div className="flex flex-wrap items-end justify-center gap-2.5">
                        {snowmanGif && (
                          <img
                            src={snowmanGif}
                            alt="Snowman"
                            width={100}
                            height={99}
                            className="h-[99px] w-[100px]"
                          />
                        )}
                        {christmasGif && (
                          <img
                            src={christmasGif}
                            alt="Merry Christmas"
                            width={150}
                            height={100}
                            className="h-[100px] w-[150px]"
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Teaser to Top 11 Literary Quotes */}
                <section className="border-2 [border-style:groove] border-[#9ab0c9] bg-[#f3f7fc] p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                  <div>
                    <h3 className="font-editorial text-[13.5px] font-bold text-[#000066]">
                      Video Feature: Top {quotes.length} Literary Quotes (Archive Edition)
                    </h3>
                    <p className="text-[11px] text-[#33465f]">
                      Watch our digitized reading room compilation featuring curated passages from classic literature and community marginalia.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateSection('quotes')}
                    className="wcpl-button px-3 py-1 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                  >
                    Open Video Showcase »
                  </button>
                </section>
              </div>
            )}

            {state.librarySection === 'catalog' && (
              <section className="space-y-3.5">
                <div className="border-b-2 border-[#cc9900] pb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-editorial text-base font-bold text-[#000066]">
                      Online Public Access Catalog (OPAC)
                    </h2>
                    <p className="text-[11px] text-[#4b5e77]">
                      Select any record to inspect shelf location, circulation status, and archival excerpts.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <label htmlFor="catalog-filter-input" className="sr-only">
                      Filter catalog
                    </label>
                    <input
                      id="catalog-filter-input"
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Filter titles..."
                      className="wcpl-input-inset px-1.5 py-0.5 text-[11.5px]"
                    />
                    <label htmlFor="catalog-category-select" className="sr-only">
                      Category filter
                    </label>
                    <select
                      id="catalog-category-select"
                      value={categoryFilter}
                      onChange={(e) => setCategoryFilter(e.target.value)}
                      className="wcpl-input-inset px-1.5 py-0.5 text-[11.5px]"
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {eggSearch.statusBanner && (
                  <div className="border border-[#a8b8cc] bg-[#f4f7fb] px-2.5 py-1.5 font-terminal text-[11px] text-[#334155]">
                    {eggSearch.statusBanner}
                  </div>
                )}

                {eggSearch.mode === 'fsociety' && eggSearch.fsocietyPayload ? (
                  <div
                    data-testid="fsociety-easter-egg"
                    className="border-2 border-[#475569] bg-[#0b1017] p-4 sm:p-5 text-[#e2e8f0]"
                  >
                    <div className="mb-2 flex items-center justify-between border-b border-[#1e293b] pb-1.5 font-terminal text-[10.5px] text-[#94a3b8]">
                      <span>OPAC // UNINDEXED STREAM</span>
                      <span>RECORD: 0xFS0C</span>
                    </div>
                    <pre className="mx-auto my-3 w-fit max-w-full overflow-x-auto text-left font-terminal text-[5.5px] sm:text-[8px] md:text-[9px] lg:text-[9.5px] leading-[1.08] text-[#f8fafc] whitespace-pre select-text">
                      {eggSearch.fsocietyPayload.asciiArt.join('\n')}
                    </pre>
                    <div className="mt-3 space-y-1.5 text-center font-terminal">
                      <p className="text-[14px] font-bold tracking-widest text-[#f87171]">
                        {eggSearch.fsocietyPayload.headline}
                      </p>
                      <p className="text-[12px] text-[#cbd5e1]">
                        {eggSearch.fsocietyPayload.subtitle}
                      </p>
                      {eggSearch.fsocietyPayload.progressionLine && (
                        <p className="pt-1 text-[12px] font-bold text-[#86efac]">
                          {eggSearch.fsocietyPayload.progressionLine}
                        </p>
                      )}
                      {eggSearch.fsocietyPayload.secondaryLines.map((line, idx) => (
                        <p key={idx} className="text-[11px] text-[#93c5fd]">
                          {line}
                        </p>
                      ))}
                      {eggSearch.fsocietyPayload.revisitNote && (
                        <p className="pt-1 text-[10.5px] text-[#64748b]">
                          {eggSearch.fsocietyPayload.revisitNote}
                        </p>
                      )}
                    </div>
                  </div>
                ) : eggSearch.mode === 'not-found' ? (
                  <div
                    data-testid="catalog-404-egg"
                    className="wcpl-panel-box bg-[#f8fafc] p-4 space-y-2"
                  >
                    <div className="font-terminal text-[11px] font-bold text-[#990000]">
                      OPAC QUERY STATUS: 404 — NO RECORDS FOUND
                    </div>
                    <p className="text-[12.5px] font-bold text-[#000066]">
                      The page you requested could not be found.
                    </p>
                    <p className="font-terminal text-[11.5px] text-[#334155]">
                      Hello, friend. You seem to be lost.
                    </p>
                    <button
                      type="button"
                      onClick={() => onNavigateNotFound('/404')}
                      className="wcpl-link text-[11px] cursor-pointer"
                    >
                      Inspect system 404 diagnostic page »
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="overflow-x-auto wcpl-panel-box">
                      <table className="w-full border-collapse text-left text-[11.5px]">
                        <thead>
                          <tr className="wcpl-panel-header text-white">
                            <th className="border-r border-[#3c6ca8] px-2.5 py-1.5 font-bold">Call No.</th>
                            <th className="border-r border-[#3c6ca8] px-2.5 py-1.5 font-bold">Title &amp; Author</th>
                            <th className="border-r border-[#3c6ca8] px-2.5 py-1.5 font-bold">Category</th>
                            <th className="px-2.5 py-1.5 font-bold">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayedCatalogBooks.length === 0 ? (
                            <tr>
                              <td colSpan={4} className="px-3 py-4 text-center text-[#52657d]">
                                No catalog entries matched your search query.
                              </td>
                            </tr>
                          ) : (
                            displayedCatalogBooks.map((book) => {
                              const status = getBookStatus(book);
                              const isSelected = selectedBook?.id === book.id;
                              const isGoodStatus = status === 'Available';
                              return (
                                <tr
                                  key={book.id}
                                  className={`border-t border-[#cbd6e4] ${
                                    isSelected
                                      ? 'bg-[#dde8f7]'
                                      : 'even:bg-[#f2f5fa] hover:bg-[#e8eff8]'
                                  }`}
                                >
                                  <td className="border-r border-[#dbe3ee] px-2.5 py-1.5 font-terminal text-[11px] text-[#334155] whitespace-nowrap">
                                    {book.callNumber}
                                  </td>
                                  <td className="border-r border-[#dbe3ee] px-2.5 py-1.5">
                                    {book.url ? (
                                      <a
                                        href={book.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={() => setSelectedBookId(book.id)}
                                        className={`wcpl-link font-bold text-left cursor-pointer ${
                                          book.corrupted ? 'font-terminal' : ''
                                        }`}
                                      >
                                        {book.title}
                                      </a>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setSelectedBookId(book.id)}
                                        className={`wcpl-link font-bold text-left cursor-pointer ${
                                          book.corrupted ? 'font-terminal' : ''
                                        }`}
                                      >
                                        {book.title}
                                      </button>
                                    )}
                                    <div className="text-[10.5px] text-[#52657d]">
                                      {book.authorUrl ? (
                                        <a
                                          href={book.authorUrl}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="text-[#0033cc] underline hover:text-[#cc0000]"
                                        >
                                          {book.author}
                                        </a>
                                      ) : (
                                        book.author
                                      )}{' '}
                                      · {book.year}
                                      {book.publisher ? ` · Publisher: ${book.publisher}` : ''}
                                    </div>
                                  </td>
                                  <td className="border-r border-[#dbe3ee] px-2.5 py-1.5 text-[#334155]">
                                    {book.category}
                                  </td>
                                  <td className="px-2.5 py-1.5 whitespace-nowrap">
                                    <span
                                      className={`font-bold ${
                                        isGoodStatus ? 'text-[#006600]' : 'text-[#990000]'
                                      }`}
                                    >
                                      {status}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>

                    {selectedBook && (
                      <div
                        data-testid="selected-book-card"
                        className="wcpl-panel-box bg-[#f4f7fc] p-3"
                      >
                        <div className="flex flex-col sm:flex-row gap-3.5">
                          <BookCover book={selectedBook} className="h-28 w-20" />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <h3 className="font-editorial text-[15px] font-bold text-[#000066]">
                                {selectedBook.url ? (
                                  <a
                                    href={selectedBook.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="underline hover:text-[#0033cc]"
                                  >
                                    {selectedBook.title}
                                  </a>
                                ) : (
                                  selectedBook.title
                                )}
                                {' — '}
                                {selectedBook.authorUrl ? (
                                  <a
                                    href={selectedBook.authorUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="underline hover:text-[#0033cc]"
                                  >
                                    {selectedBook.author}
                                  </a>
                                ) : (
                                  selectedBook.author
                                )}
                              </h3>
                              <button
                                type="button"
                                onClick={() => {
                                  if (typeof window !== 'undefined' && window.print) {
                                    window.print();
                                  }
                                }}
                                className="print:hidden wcpl-button inline-flex items-center gap-1 px-2 py-0.5 text-[10.5px] font-bold cursor-pointer"
                              >
                                <Printer className="h-3 w-3" aria-hidden="true" />
                                Print Slip
                              </button>
                            </div>
                            <div className="text-[11px] text-[#4b5e77] tabular-nums">
                              Call Number: <span className="font-terminal">{selectedBook.callNumber}</span> · Shelf:{' '}
                              {selectedBook.shelf} · Status: {getBookStatus(selectedBook)}
                              {selectedBook.publisher ? ` · Publisher: ${selectedBook.publisher}` : ''}
                            </div>
                            {(selectedBook.lastCheckedOut || selectedBook.borrower) && (
                              <div className="border border-dotted border-[#b3c4d8] bg-[#fffdf5] px-2 py-1 text-[11px] text-[#4b3818] flex flex-wrap gap-x-4 gap-y-0.5">
                                {selectedBook.lastCheckedOut && (
                                  <span>
                                    <strong>Last checked out:</strong> {selectedBook.lastCheckedOut}
                                  </span>
                                )}
                                {selectedBook.borrower && (
                                  <span>
                                    <strong>Borrower:</strong>{' '}
                                    <span className="font-terminal">{selectedBook.borrower}</span>
                                  </span>
                                )}
                              </div>
                            )}
                            <p className="text-[11.5px] leading-relaxed text-[#222f3f]">
                              {selectedBook.description}
                            </p>
                            {selectedBook.quote && (
                              <blockquote className="mt-1.5 border border-dotted border-[#8da2ba] bg-white px-2.5 py-1.5 text-[11.5px] italic text-[#1e293b]">
                                &ldquo;{selectedBook.quote}&rdquo;
                              </blockquote>
                            )}
                            {(selectedBook.readerNote ||
                              selectedBook.librarianNote ||
                              selectedBook.technicalNote ||
                              (selectedBook.id === 'bk-101' && cs30Reached)) && (
                              <div className="mt-1.5 border-t border-dotted border-[#b5c4d6] pt-1.5 space-y-0.5 text-[11px] text-[#334155]">
                                {selectedBook.readerNote && (
                                  <div>
                                    <strong>Reader note:</strong>{' '}
                                    <span className="font-terminal text-[#7a1c1c]">
                                      {selectedBook.readerNote}
                                    </span>
                                  </div>
                                )}
                                {selectedBook.librarianNote && (
                                  <div>{selectedBook.librarianNote}</div>
                                )}
                                {selectedBook.technicalNote && (
                                  <div className="font-terminal text-[10.5px] text-[#1e3a5f]">
                                    {selectedBook.technicalNote}
                                  </div>
                                )}
                                {selectedBook.id === 'bk-101' && cs30Reached && (
                                  <div className="font-terminal text-[10.5px] text-[#7a1c1c]">
                                    Circulation trace: Returned without slip after overnight cutover.
                                  </div>
                                )}
                              </div>
                            )}
                            {/* Visible ONLY when printing */}
                            <div className="hidden print:block mt-3 border-t border-black pt-2 font-terminal text-[10px] text-black">
                              WCPL Archival Print Record · Notice: Local terminal audit trail incomplete after 02:15 cutover.
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {state.librarySection === 'quotes' && (
              <section className="space-y-3.5">
                <div className="border-b-2 border-[#cc9900] pb-2">
                  <h2 className="font-editorial text-base font-bold text-[#000066]">
                    Top {quotes.length} Literary Quotes - Local Media Showcase
                  </h2>
                  <p className="text-[11px] text-[#4b5e77]">
                    WCPL Reading Room Presentation (Windows Media / Local Slideshow Fallback).
                  </p>
                </div>

                {/* Embedded Legacy Video Player Box */}
                <div className="border-2 [border-style:outset] border-[#6b82a0] bg-[#111827] text-white">
                  <div className="relative h-60 sm:h-68 overflow-hidden bg-black">
                    <img
                      src={videoThumbImg}
                      alt="Washington County Public Library reading room desk"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover opacity-35"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/55 to-black/35 flex flex-col justify-between p-4">
                      <div className="flex items-center justify-between text-[10.5px] font-terminal text-[#93c5fd]">
                        <span>WCPL_QUOTES.WMV · LOCAL ARCHIVE STREAM</span>
                        <span className="tabular-nums">
                          TRACK #{currentQuote.rank} / {quotes.length} · {currentQuote.duration}
                        </span>
                      </div>
                      <div className="max-w-lg mx-auto text-center space-y-1.5">
                        <p className="font-editorial text-base sm:text-lg italic leading-relaxed text-white">
                          &ldquo;{currentQuote.quote}&rdquo;
                        </p>
                        <p className="text-[11px] text-[#cbd5e1]">— {currentQuote.source}</p>
                      </div>
                      <div className="w-full bg-[#334155] h-1.5 border border-[#475569]">
                        <div
                          className="bg-gradient-to-r from-[#3b82f6] to-[#93c5fd] h-full transition-all duration-300"
                          style={{
                            width: `${((activeQuoteIdx + (isPlayingVideo ? quoteElapsedSec / 8 : 0)) / quotes.length) * 100}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Player Controls Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#4b5563] bg-gradient-to-b from-[#334155] via-[#1f2937] to-[#111827] px-3 py-1.5">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveQuoteIdx((i) => (i - 1 + quotes.length) % quotes.length);
                          setQuoteElapsedSec(0);
                        }}
                        aria-label="Previous quote"
                        className="border border-[#64748b] bg-gradient-to-b from-[#475569] to-[#1e293b] px-2 py-0.5 text-[11px] text-white hover:brightness-110 cursor-pointer"
                      >
                        <SkipBack className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsPlayingVideo((p) => !p)}
                        className="wcpl-button-primary inline-flex items-center gap-1 px-2.5 py-0.5 text-[11px] font-bold cursor-pointer"
                      >
                        {isPlayingVideo ? (
                          <>
                            <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play className="h-3.5 w-3.5" aria-hidden="true" />
                            Play Showcase
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveQuoteIdx((i) => (i + 1) % quotes.length);
                          setQuoteElapsedSec(0);
                        }}
                        aria-label="Next quote"
                        className="border border-[#64748b] bg-gradient-to-b from-[#475569] to-[#1e293b] px-2 py-0.5 text-[11px] text-white hover:brightness-110 cursor-pointer"
                      >
                        <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <span className="text-[10.5px] text-[#cbd5e1]">
                      {isPlayingVideo ? 'Playing local quote sequence' : 'Paused · Select any quote below'}
                    </span>
                  </div>
                </div>

                {/* Playlist Table */}
                <div className="wcpl-panel-box">
                  <div className="wcpl-panel-header px-2.5 py-1 text-[11.5px] font-bold text-white">
                    Complete Playlist (Quotes 1-{quotes.length})
                  </div>
                  <ol className="m-0 list-none divide-y divide-dotted divide-[#bac9dc] p-0">
                    {quotes.map((item, idx) => {
                      const active = idx === activeQuoteIdx;
                      return (
                        <li key={item.rank}>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveQuoteIdx(idx);
                              setQuoteElapsedSec(0);
                            }}
                            className={`w-full px-2.5 py-1.5 text-left text-[11.5px] flex items-start justify-between gap-3 cursor-pointer ${
                              active ? 'bg-[#dde8f7] font-bold text-[#000066]' : 'hover:bg-[#f2f5fa]'
                            }`}
                          >
                            <span>
                              <span className="font-terminal text-[#4b5e77] mr-1.5 tabular-nums">
                                {String(item.rank).padStart(2, '0')}.
                              </span>
                              &ldquo;{item.quote}&rdquo; —{' '}
                              <span className="text-[#4b5e77]">{item.source}</span>
                            </span>
                            <span className="font-terminal text-[10.5px] text-[#52657d] shrink-0 tabular-nums">
                              {item.duration}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {/* Additional Ray Gospedinsky quotes: static archival block, not part of the video playlist */}
                <div className="wcpl-panel-box">
                  <div className="wcpl-panel-header px-2.5 py-1 text-[11.5px] font-bold text-white">
                    Additional Archival Quotes — Ray Gospedinsky
                  </div>
                  <ol className="m-0 list-none divide-y divide-dotted divide-[#bac9dc] p-0">
                    {gospedinskyQuotes.map((item) => (
                      <li
                        key={item.rank}
                        className="px-2.5 py-1.5 text-[11.5px] flex items-start gap-2"
                      >
                        <span className="font-terminal text-[#4b5e77] tabular-nums shrink-0">
                          {item.rank}.
                        </span>
                        <span>
                          &ldquo;{item.quote}&rdquo; —{' '}
                          <span className="text-[#4b5e77]">{item.source}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>
            )}

            {state.librarySection === 'news' && (
              <section className="space-y-3.5">
                {selectedNewsId ? (
                  (() => {
                    const article = news.find((n) => n.id === selectedNewsId) ?? news[0];
                    const isHoliday = Boolean((article as { isNew?: boolean }).isNew);
                    const sourceNews = newsArchiveMode ? archivedNews : activeNews;
                    const otherNews = sourceNews.filter((n) => n.id !== article.id);
                    return (
                      <div className="space-y-3.5">
                        <div className="border-b-2 border-[#cc9900] pb-1.5 flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedNewsId(null)}
                            className="wcpl-link inline-flex items-center gap-1 text-[11.5px] font-bold cursor-pointer"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            {newsArchiveMode
                              ? 'Back to Archived News'
                              : 'Back to News & IT Bulletins'}
                          </button>
                          <span className="text-[10.5px] text-[#4b5e77] tabular-nums">
                            Bulletin ID: {article.id.toUpperCase()}
                          </span>
                        </div>

                        <article
                          className={`wcpl-panel-box p-4 space-y-2.5 ${
                            isHoliday ? 'bg-[#fffdf0]' : 'bg-[#fcfdff]'
                          }`}
                        >
                          <div className="flex items-center gap-2 text-[11px] text-[#4b5e77] tabular-nums">
                            <span>
                              {article.date} · By {article.author}
                            </span>
                            <NewsOfferBadge id={article.id} />
                            {isHoliday && <span className="wcpl-new-flag">NEW!</span>}
                          </div>
                          <h2 className="font-editorial text-lg font-bold text-[#000066]">
                            {article.title}
                          </h2>
                          {article.id === 'news-autism-shelf' && ashbiePng && (
                            <figure className="m-0 flex justify-center">
                              <img
                                src={ashbiePng}
                                alt="Ashbie"
                                className="max-h-[300px] w-auto max-w-full border border-[#a9bad0] bg-white p-1 object-contain"
                              />
                            </figure>
                          )}
                          <div className="space-y-2.5 border-t border-dotted border-[#a9bad0] pt-2.5 text-[12px] leading-relaxed text-[#1a2432]">
                            {(article.paragraphs ?? [article.body]).map((para, idx) => (
                              <p key={idx}>{renderNewsText(para, article.id)}</p>
                            ))}
                          </div>
                          {(article as { footnote?: string }).footnote && (
                            <p className="border-t border-dotted border-[#a9bad0] pt-2 text-[10.5px] italic leading-snug text-[#4b5e77]">
                              {(article as { footnote?: string }).footnote}
                            </p>
                          )}
                          {article.id === 'news-car-quiz' && (
                            <div className="pt-1">
                              <button
                                type="button"
                                onClick={() => navigateSection('quiz')}
                                className="wcpl-button-gold px-3 py-1 text-[11.5px] font-bold text-[#cc0000] cursor-pointer"
                              >
                                Take the Classic Auto Quiz! »
                              </button>
                            </div>
                          )}
                        </article>

                        <div className="wcpl-panel-box bg-[#f4f7fb] p-2.5">
                          <h3 className="text-[11.5px] font-bold text-[#000066] mb-1.5">
                            Other Library Bulletins
                          </h3>
                          <ul className="m-0 list-none space-y-1 p-0 text-[11.5px]">
                            {otherNews.map((other) => (
                              <li key={other.id}>
                                <button
                                  type="button"
                                  onClick={() => setSelectedNewsId(other.id)}
                                  className="wcpl-link text-left cursor-pointer"
                                >
                                  <span className="text-[#4b5e77] tabular-nums mr-1.5">
                                    [{other.date}]
                                  </span>
                                  <NewsOfferBadge
                                    id={other.id}
                                    className="mr-1.5 align-[-4px]"
                                  />
                                  {other.title}
                                </button>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <>
                    <div className="border-b-2 border-[#cc9900] pb-2">
                      <h2 className="font-editorial text-base font-bold text-[#000066]">
                        {newsArchiveMode
                          ? 'Archived News & IT Bulletins'
                          : 'Library News & IT Infrastructure Bulletins'}
                      </h2>
                      <p className="text-[11px] text-[#4b5e77]">
                        {newsArchiveMode
                          ? 'Past library and municipal hosting bulletins kept for reference.'
                          : 'Select any bulletin headline to open the full announcement page.'}
                      </p>
                    </div>
                    {newsArchiveMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedNewsId(null);
                          setNewsArchiveMode(false);
                        }}
                        className="wcpl-link inline-flex items-center gap-1 text-[11.5px] font-bold cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        Back to Current News
                      </button>
                    )}
                    <div className="space-y-2.5">
                      {(newsArchiveMode ? archivedNews : activeNews).map((item) => {
                        const isHoliday = Boolean((item as { isNew?: boolean }).isNew);
                        return (
                          <article
                            key={item.id}
                            className={`wcpl-panel-box p-3 ${
                              isHoliday ? 'bg-[#fffdf0]' : 'bg-[#fcfdff]'
                            }`}
                          >
                            <div className="flex items-center gap-2 text-[10.5px] font-bold text-[#4b5e77] tabular-nums">
                              <span>
                                {item.date} · {item.author}
                              </span>
                              <NewsOfferBadge id={item.id} />
                              {isHoliday && <span className="wcpl-new-flag">NEW!</span>}
                            </div>
                            <h3 className="font-editorial mt-0.5 text-[14.5px] font-bold">
                              <button
                                type="button"
                                onClick={() => setSelectedNewsId(item.id)}
                                className="wcpl-link text-left font-bold cursor-pointer"
                              >
                                {item.title}
                              </button>
                            </h3>
                            <p className="mt-1 text-[11.5px] leading-relaxed text-[#222f3f]">
                              {renderNewsText(item.summary, item.id)}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setSelectedNewsId(item.id)}
                                className="wcpl-button px-2.5 py-0.5 text-[11px] font-bold cursor-pointer"
                              >
                                Open Bulletin Page »
                              </button>
                              {item.id === 'news-car-quiz' && (
                                <button
                                  type="button"
                                  onClick={() => navigateSection('quiz')}
                                  className="wcpl-button-gold px-2.5 py-0.5 text-[11px] font-bold text-[#cc0000] cursor-pointer"
                                >
                                  Take the Quiz! »
                                </button>
                              )}
                            </div>
                          </article>
                        );
                      })}
                    </div>
                    {!newsArchiveMode && archivedNews.length > 0 && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedNewsId(null);
                            setNewsArchiveMode(true);
                          }}
                          className="wcpl-button px-3 py-1 text-[11px] font-bold cursor-pointer"
                        >
                          View archived
                        </button>
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {state.librarySection === 'guestbook' && (
              <section data-testid="guestbook-section" className="space-y-3.5">
                <div className="border-b-2 border-[#cc9900] pb-2">
                  <h2 className="font-editorial text-base font-bold text-[#000066]">
                    Patron Guestbook &amp; Reading Room Comments
                  </h2>
                  <p className="text-[11px] text-[#4b5e77]">
                    Leave a note for Washington County Public Library staff and fellow community readers.
                  </p>
                </div>

                <form
                  onSubmit={handleGuestbookSubmit}
                  className="wcpl-panel-box bg-[#f4f7fb] p-3 space-y-2.5 text-[11.5px]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="gb-name" className="block font-bold text-[#1e3556] mb-0.5">
                        Your Name:
                      </label>
                      <input
                        id="gb-name"
                        type="text"
                        value={gbName}
                        onChange={(e) => setGbName(e.target.value)}
                        placeholder="e.g. Jane Doe"
                        className="wcpl-input-inset w-full px-2 py-1 text-[11.5px]"
                      />
                    </div>
                    <div>
                      <label htmlFor="gb-location" className="block font-bold text-[#1e3556] mb-0.5">
                        Neighborhood / Branch:
                      </label>
                      <input
                        id="gb-location"
                        type="text"
                        value={gbLocation}
                        onChange={(e) => setGbLocation(e.target.value)}
                        placeholder="Washington County"
                        className="wcpl-input-inset w-full px-2 py-1 text-[11.5px]"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="gb-msg" className="block font-bold text-[#1e3556] mb-0.5">
                      Message:
                    </label>
                    <textarea
                      id="gb-msg"
                      rows={2}
                      value={gbMessage}
                      onChange={(e) => setGbMessage(e.target.value)}
                      placeholder="Write a comment..."
                      className="wcpl-input-inset w-full px-2 py-1 text-[11.5px]"
                    />
                  </div>
                  <button
                    type="submit"
                    className="wcpl-button-primary px-3 py-1 text-[11px] font-bold cursor-pointer"
                  >
                    Sign Guestbook »
                  </button>
                </form>

                <div className="wcpl-panel-box">
                  <div className="wcpl-panel-header px-2.5 py-1 text-[11.5px] font-bold text-white">
                    Signed Entries
                  </div>
                  <div className="divide-y divide-dotted divide-[#aebfd4]">
                    {[...customGuestbook, ...DEFAULT_GUESTBOOK_ENTRIES].map((entry) => (
                      <article
                        key={entry.id}
                        className={`p-2.5 text-[11.5px] ${
                          entry.isStrange ? 'bg-[#fcfdff]' : 'bg-white'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#4b5e77]">
                          <span>
                            <strong className="text-[#000066]">{entry.name}</strong> ·{' '}
                            {entry.location}
                          </span>
                          <span className="font-terminal tabular-nums">{entry.date}</span>
                        </div>
                        <p className="mt-1 leading-relaxed text-[#1e293b]">{entry.message}</p>
                        {entry.linkTargetHash && entry.linkLabel && (
                          <button
                            type="button"
                            onClick={() =>
                              onNavigateNotFound(entry.linkTargetHash!.replace(/^#/, ''))
                            }
                            className="wcpl-link mt-1 text-[10.5px] cursor-pointer"
                          >
                            {entry.linkLabel}
                          </button>
                        )}
                      </article>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {state.librarySection === 'contact' && (
              <section className="space-y-3.5">
                <div className="border-b-2 border-[#cc9900] pb-2">
                  <h2 className="font-editorial text-base font-bold text-[#000066]">
                    Contact &amp; Library Information
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-[11.5px]">
                  <div className="wcpl-panel-box">
                    <div className="wcpl-panel-header px-2.5 py-1 text-[11.5px] font-bold text-white">
                      Main Branch Directory
                    </div>
                    <div className="p-3 space-y-1">
                      <p className="font-bold text-[#000066]">Washington County Public Library</p>
                      <p>412 Oak Street, Washington County</p>
                      <p>Reference Desk: (555) 234-8910</p>
                      <p>Circulation Desk: (555) 234-8912</p>
                      <p>Email: reference@wcpl.lib.us</p>
                    </div>
                  </div>
                  <div className="wcpl-panel-box">
                    <div className="wcpl-panel-header px-2.5 py-1 text-[11.5px] font-bold text-white">
                      Technical &amp; Hosting Contact
                    </div>
                    <div className="p-3 space-y-1">
                      <p>Web Host: LIB-WEB-01 (Debian GNU/Linux)</p>
                      <p>Infrastructure Partner: E-CORP Enterprise Solutions</p>
                      <p>IT Liaison: Gideon Moss</p>
                      <p className="text-[#4b5e77]">
                        Site Template: WCPL Web v2.4 (Legacy Static Edition — Last revision archived after hosting cutover)
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            )}

            {state.librarySection === 'it-dept' && (
              <section data-testid="it-dept-section" className="space-y-3.5">
                <div className="border-b-2 border-[#cc9900] pb-2 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-editorial text-base font-bold text-[#000066]">
                      WCPL Information Technology Department (Archived Subpage)
                    </h2>
                    <p className="text-[11px] text-[#4b5e77]">
                      Internal Technical Notices · Last edited by G. Moss
                    </p>
                  </div>
                  <span
                    className="border border-[#7a5b00] px-2 py-0.5 font-terminal text-[10px] font-bold text-[#111827]"
                    style={{
                      backgroundImage:
                        'repeating-linear-gradient(135deg, #facc15 0px, #facc15 6px, #1f2937 6px, #1f2937 12px)',
                      color: '#ffffff',
                      textShadow: '0 1px 2px #000000',
                    }}
                  >
                    UNDER CONSTRUCTION
                  </span>
                </div>

                <div className="border-2 border-[#94a3b8] bg-[#eef2f7] p-3 text-[11.5px] space-y-2.5">
                  <div className="flex items-start gap-2.5 border border-[#b6c6da] bg-[#fffdf2] p-2.5">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-[#b45309] mt-0.5" aria-hidden="true" />
                    <div>
                      <strong className="text-[#7c2d12]">Section Under Maintenance:</strong> Digital signage
                      and network status scripts on this public page are offline pending E-CORP regional
                      template review.
                    </div>
                  </div>

                  <table className="w-full border-collapse border border-[#94a3b8] bg-white text-[11px]">
                    <thead>
                      <tr className="bg-[#dce5f2] text-[#0f294d]">
                        <th className="border border-[#94a3b8] px-2 py-1 text-left">Module</th>
                        <th className="border border-[#94a3b8] px-2 py-1 text-left">Maintainer</th>
                        <th className="border border-[#94a3b8] px-2 py-1 text-left">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td className="border border-[#cbd5e1] px-2 py-1 font-terminal">opac-web-sync</td>
                        <td className="border border-[#cbd5e1] px-2 py-1">G. Moss</td>
                        <td className="border border-[#cbd5e1] px-2 py-1 text-[#b45309]">Deferred</td>
                      </tr>
                      <tr>
                        <td className="border border-[#cbd5e1] px-2 py-1 font-terminal">patron-stats-counter</td>
                        <td className="border border-[#cbd5e1] px-2 py-1">Automated</td>
                        <td className="border border-[#cbd5e1] px-2 py-1 text-[#006600]">Online</td>
                      </tr>
                      <tr>
                        <td className="border border-[#cbd5e1] px-2 py-1 font-terminal">status_diagram.gif</td>
                        <td className="border border-[#cbd5e1] px-2 py-1">Missing Asset</td>
                        <td className="border border-[#cbd5e1] px-2 py-1 text-[#990000]">404 Not Found</td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Intentional hidden selectable white-on-light text */}
                  <div
                    data-testid="hidden-selectable-text"
                    className="p-2 text-[11px] font-terminal text-[#eef2f7] selection:bg-[#000080] selection:text-white"
                  >
                    Unsent note (02:16): Stop looking for answers in public folders. Nobody writes the real story where patrons can search it.
                  </div>
                </div>
              </section>
            )}

            {state.librarySection === 'quiz' && <CarQuizView />}

            {state.librarySection === 'site-map' && (
              <section data-testid="site-map-section" className="space-y-3.5">
                <div className="border-b-2 border-[#cc9900] pb-2">
                  <h2 className="font-editorial text-base font-bold text-[#000066]">
                    Site Map
                  </h2>
                  <p className="text-[11px] text-[#4b5e77]">
                    Index of public pages and sections available on the Washington County Public Library portal.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {SITE_MAP_ENTRIES.map((entry) => {
                    const current = state.librarySection === entry.id;
                    return (
                      <article
                        key={entry.id}
                        className={`border p-2.5 ${
                          current
                            ? 'border-[#cc9900] bg-[#fffdf0]'
                            : 'border-[#aebfd4] bg-[#f8fbff]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => navigateSection(entry.id)}
                          aria-current={current ? 'page' : undefined}
                          className={`wcpl-link font-editorial text-[13px] font-bold cursor-pointer ${
                            entry.id === 'quiz' ? '!text-[#cc0000]' : ''
                          }`}
                        >
                          {entry.label} »
                        </button>
                        {current && (
                          <span className="ml-1.5 font-terminal text-[10px] text-[#7a5b00]">
                            (you are here)
                          </span>
                        )}
                        <p className="mt-1 text-[11px] leading-snug text-[#33465f]">
                          {entry.description}
                        </p>
                      </article>
                    );
                  })}
                </div>

                <div className="border-2 [border-style:groove] border-[#9ab0c9] bg-[#f3f7fc] p-3 text-[11px] text-[#243957]">
                  <h3 className="font-editorial text-[13px] font-bold text-[#000066]">
                    Main Branch Directory
                  </h3>
                  <dl className="mt-1.5 grid grid-cols-1 gap-x-4 gap-y-1 sm:grid-cols-2">
                    <div className="flex justify-between gap-2 border-b border-dotted border-[#b8c8db] pb-0.5">
                      <dt>Circulation &amp; Borrowing</dt>
                      <dd className="font-terminal text-[10.5px]">Front Desk, ext. 2</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-dotted border-[#b8c8db] pb-0.5">
                      <dt>Reference &amp; Periodicals</dt>
                      <dd className="font-terminal text-[10.5px]">2nd Floor Desk, ext. 4</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-dotted border-[#b8c8db] pb-0.5">
                      <dt>Children &amp; Teen Services</dt>
                      <dd className="font-terminal text-[10.5px]">Story Room, ext. 6</dd>
                    </div>
                    <div className="flex justify-between gap-2 border-b border-dotted border-[#b8c8db] pb-0.5">
                      <dt>Computer Lab Support</dt>
                      <dd className="font-terminal text-[10.5px]">2nd Floor Lab, ext. 7</dd>
                    </div>
                  </dl>
                  <p className="mt-2 border-t border-dotted border-[#a9bdd4] pt-1.5 text-[10.5px] text-[#4b5e77]">
                    Main Branch: 412 Oak Street · Tel: (555) 234-8910 · Portal Template v2.4 ·
                    Maintained by the WCPL Web Committee.
                  </p>
                </div>
              </section>
            )}

            {state.librarySection === 'not-found' && (
              <section data-testid="library-404-page" className="space-y-3.5">
                <div className="border-b-2 border-[#990000] pb-2 flex items-center justify-between gap-2">
                  <h2 className="font-editorial text-base font-bold text-[#990000]">
                    HTTP 404 — Document Not Found
                  </h2>
                  <span className="font-terminal text-[10.5px] text-[#4b5e77]">
                    LIB-WEB-01 / nginx Legacy Handler
                  </span>
                </div>

                {(() => {
                  const anomaly = evaluateNotFoundAnomaly(notFoundPath, state);
                  return (
                    <div className="wcpl-panel-box bg-[#f8fafc] p-4 space-y-2.5 text-[12px]">
                      <p className="font-bold text-[#0f172a]">
                        The page you requested could not be found.
                      </p>
                      <p className="font-terminal text-[11.5px] text-[#7a1c1c]">
                        Hello, friend. You seem to be lost.
                      </p>
                      <div className="font-terminal text-[11px] text-[#475569] border-t border-dotted border-[#cbd5e1] pt-2">
                        Requested resource: <span className="text-[#0f172a]">{anomaly.requestedPath}</span>
                      </div>
                      {anomaly.anomalyLines.length > 0 && (
                        <div className="border border-[#94a3b8] bg-[#0f172a] p-2.5 font-terminal text-[11px] text-[#86efac] space-y-1">
                          {anomaly.anomalyLines.map((line, i) => (
                            <div key={i}>{line}</div>
                          ))}
                        </div>
                      )}
                      <div className="pt-1 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => navigateSection('home')}
                          className="wcpl-button-primary px-3 py-1 text-[11px] font-bold cursor-pointer"
                        >
                          « Return to Library Home
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateSection('catalog')}
                          className="wcpl-button px-3 py-1 text-[11px] font-bold cursor-pointer"
                        >
                          Search Catalog
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </section>
            )}
          </main>
        </div>

        {/* Compact Mobile Strip for Reactive Visitor Counter & Weather Box */}
        <div className="md:hidden grid grid-cols-1 sm:grid-cols-2 gap-2.5 border-t-2 border-[#a3b5cb] bg-[#e9eff6] p-2.5">
          <div className="border-2 border-[#a8b8cc] bg-[#dfe7f2] p-2 text-center flex flex-col justify-center">
            <div className="text-[10px] font-bold text-[#243957] mb-1">
              You are visitor number:
            </div>
            <div>
              <span
                data-testid="mobile-visitor-counter-value"
                title={visitorCounter.anomalyTitle}
                className={`wcpl-counter-box inline-block px-2 py-0.5 text-[13px] font-bold ${
                  visitorCounter.anomalyTitle ? 'text-[#ff7b7b]' : ''
                }`}
              >
                {visitorCounter.display}
              </span>
            </div>
          </div>

          <div data-testid="mobile-weather-widget" className="wcpl-panel-box">
            <div className="wcpl-panel-header px-2 py-1 text-[11px] font-bold text-white">
              Local Weather
            </div>
            <div className="p-2 text-[11px] text-[#223042] space-y-1">
              <div className="flex items-center justify-between font-bold">
                <span>Washington Co.</span>
                <span className="tabular-nums text-[#003399]">{weather.temp}</span>
              </div>
              <div className="text-[10.5px] text-[#435670]">{weather.condition}</div>
              <div
                className={`border-t border-dotted border-[#b3c4d8] pt-1 text-[10.5px] leading-snug ${
                  weather.isStrange ? 'font-bold italic text-[#7a1c1c]' : 'text-[#435670]'
                }`}
              >
                {weather.detail}
              </div>
            </div>
          </div>
        </div>

        {/* Classic Late-2000s Municipal Footer (No admin link here — strictly top-right header only) */}
        <footer
          ref={footerCommentAnchorRef}
          className="wcpl-footer-gradient px-3.5 py-2.5 text-[11px] text-[#2f435e] print:hidden"
        >
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-dotted border-[#93a8c2] pb-1.5 mb-2">
            {NAV_ITEMS.map((item, idx) => (
              <React.Fragment key={item.id}>
                <button
                  type="button"
                  onClick={() => navigateSection(item.id)}
                  className="wcpl-link cursor-pointer"
                >
                  {item.tabLabel}
                </button>
                {idx < NAV_ITEMS.length - 1 && (
                  <span aria-hidden="true" className="text-[#6d84a0]">|</span>
                )}
              </React.Fragment>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <div className="font-bold text-[#102646]">
                &copy; Washington County Public Library. All rights reserved.
              </div>
              <div className="text-[#425773]">
                Infrastructure &amp; Municipal Hosting powered by{' '}
                <span className="font-bold text-[#0c2752]">
                  E-CORP Enterprise Solutions
                </span>
                {' · '}
                <span>Portal Template v2.4 (Legacy Unmaintained Build)</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span
                  className="wcpl-micro-badge"
                  style={{ background: '#ffffff', color: '#8f0000' }}
                >
                  <span className="flex flex-col">
                    <span className="text-[7px] text-[#555555]">GET</span>
                    <span>ADOBE PDF</span>
                  </span>
                </span>
                {/* One 88x31 badge links to an unusual archived 404 route; others remain static */}
                <button
                  type="button"
                  data-testid="xhtml-badge-link"
                  onClick={() => onNavigateNotFound('/sys-lost')}
                  title="W3C Markup Validation Check (Legacy Mirror)"
                  className="wcpl-micro-badge cursor-pointer hover:brightness-95"
                  style={{ background: '#fff9e6', color: '#003399' }}
                >
                  <span className="flex flex-col">
                    <span className="text-[7px] text-[#996600]">VALID</span>
                    <span>XHTML 1.0</span>
                  </span>
                </button>
                <span
                  className="wcpl-micro-badge"
                  style={{ background: '#eef4ff', color: '#1a3c73' }}
                >
                  <span className="flex flex-col">
                    <span className="text-[7px] text-[#555555]">BEST IN</span>
                    <span>1024 × 768</span>
                  </span>
                </span>
                <button
                  type="button"
                  data-testid="under-construction-btn"
                  onClick={() => navigateSection('it-dept')}
                  title="WCPL IT Department Archive (Under Construction)"
                  className="wcpl-micro-badge cursor-pointer hover:brightness-105"
                  style={{
                    backgroundImage:
                      'repeating-linear-gradient(135deg, #facc15 0px, #facc15 5px, #111827 5px, #111827 10px)',
                    color: '#ffffff',
                    textShadow: '0 1px 2px #000000',
                  }}
                >
                  <span className="bg-[#111827]/85 px-1 py-0.5 text-[7px] leading-none">
                    UNDER CONSTR.
                  </span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap shrink-0 items-center gap-x-2.5 gap-y-1 self-start sm:self-end">
              {tinselDamaged && (
                <button
                  type="button"
                  data-testid="restore-tinsel-btn"
                  onClick={() => emitTinselRestore()}
                  className="wcpl-link cursor-pointer whitespace-nowrap"
                >
                  Restore Tinsel
                </button>
              )}
              {onToggleSnow && (
                <button
                  type="button"
                  onClick={onToggleSnow}
                  className="wcpl-link cursor-pointer whitespace-nowrap"
                >
                  Snowfall: {snowEnabled ? 'On' : 'Off'}
                </button>
              )}
              <button
                type="button"
                onClick={onResetGame}
                className="wcpl-link inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                Reset Progress
              </button>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
