import { GameState } from './types';

export type EasterEggSearchKey =
  | 'mr-robot'
  | 'fsociety'
  | 'hello-friend'
  | 'e-corp'
  | 'leave-me-here'
  | 'red-wheelbarrow'
  | 'root'
  | 'linux'
  | 'control'
  | 'mask'
  | '404'
  | 'elliot'
  | 'daemons'
  | 'privacy';

export interface CatalogBookRecord {
  id: string;
  callNumber: string;
  title: string;
  author: string;
  year: number | string;
  category: string;
  status: string;
  shelf: string;
  description: string;
  quote?: string;
  publisher?: string;
  readerNote?: string;
  librarianNote?: string;
  lastCheckedOut?: string;
  borrower?: string;
  technicalNote?: string;
  isAnomaly?: boolean;
  corrupted?: boolean;
  /** External link opened when the book title is clicked */
  url?: string;
  /** External link opened when the author name is clicked */
  authorUrl?: string;
}

export interface FsocietySearchPayload {
  asciiArt: string[];
  headline: string;
  subtitle: string;
  progressionLine: string | null;
  secondaryLines: string[];
  revisitNote: string | null;
}

export interface EasterEggSearchResolution {
  key: EasterEggSearchKey | null;
  mode: 'normal' | 'records' | 'fsociety' | 'not-found';
  records: CatalogBookRecord[];
  fsocietyPayload?: FsocietySearchPayload;
  statusBanner?: string;
}

export interface GuestbookEntry {
  id: string;
  name: string;
  date: string;
  location: string;
  message: string;
  linkLabel?: string;
  linkTargetHash?: string;
  isStrange?: boolean;
}

export const FSOCIETY_MASK_ASCII: string[] = [
  "XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "XX                                                                          XX",
  "XX   MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM   XX",
  "XX   MMMMMMMMMMMMMMMMMMMMMssssssssssssssssssssssssssMMMMMMMMMMMMMMMMMMMMM   XX",
  "XX   MMMMMMMMMMMMMMMMss'''                          '''ssMMMMMMMMMMMMMMMM   XX",
  "XX   MMMMMMMMMMMMyy''                                    ''yyMMMMMMMMMMMM   XX",
  "XX   MMMMMMMMyy''                                            ''yyMMMMMMMM   XX",
  "XX   MMMMMy''                                                    ''yMMMMM   XX",
  "XX   MMMy'                                                          'yMMM   XX",
  "XX   Mh'                                                              'hM   XX",
  "XX   -                                                                  -   XX",
  "XX                                                                          XX",
  "XX   ::                                                                ::   XX",
  "XX   MMhh.        ..hhhhhh..                      ..hhhhhh..        .hhMM   XX",
  "XX   MMMMMh   ..hhMMMMMMMMMMhh.                .hhMMMMMMMMMMhh..   hMMMMM   XX",
  "XX   ---MMM .hMMMMdd:::dMMMMMMMhh..        ..hhMMMMMMMd:::ddMMMMh. MMM---   XX",
  "XX   MMMMMM MMmm''      'mmMMMMMMMMyy.  .yyMMMMMMMMmm'      ''mmMM MMMMMM   XX",
  "XX   ---mMM ''             'mmMMMMMMMM  MMMMMMMMmm'             '' MMm---   XX",
  "XX   yyyym'    .              'mMMMMm'  'mMMMMm'              .    'myyyy   XX",
  "XX   mm''    .y'     ..yyyyy..  ''''      ''''  ..yyyyy..     'y.    ''mm   XX",
  "XX           MN    .sMMMMMMMMMss.   .    .   .ssMMMMMMMMMs.    NM           XX",
  "XX           N`    MMMMMMMMMMMMMN   M    M   NMMMMMMMMMMMMM    `N           XX",
  "XX            +  .sMNNNNNMMMMMN+   `N    N`   +NMMMMMNNNNNMs.  +            XX",
  "XX              o+++     ++++Mo    M      M    oM++++     +++o              XX",
  "XX                                oo      oo                                XX",
  "XX           oM                 oo          oo                 Mo           XX",
  "XX         oMMo                M              M                oMMo         XX",
  "XX       +MMMM                 s              s                 MMMM+       XX",
  "XX      +MMMMM+            +++NNNN+        +NNNN+++            +MMMMM+      XX",
  "XX     +MMMMMMM+       ++NNMMMMMMMMN+    +NMMMMMMMMNN++       +MMMMMMM+     XX",
  "XX     MMMMMMMMMNN+++NNMMMMMMMMMMMMMMNNNNMMMMMMMMMMMMMMNN+++NNMMMMMMMMM     XX",
  "XX     yMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMy     XX",
  "XX   m  yMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMy  m   XX",
  "XX   MMm yMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMy mMM   XX",
  "XX   MMMm .yyMMMMMMMMMMMMMMMM     MMMMMMMMMM     MMMMMMMMMMMMMMMMyy. mMMM   XX",
  "XX   MMMMd   ''''hhhhh       odddo          obbbo        hhhh''''   dMMMM   XX",
  "XX   MMMMMd             'hMMMMMMMMMMddddddMMMMMMMMMMh'             dMMMMM   XX",
  "XX   MMMMMMd              'hMMMMMMMMMMMMMMMMMMMMMMh'              dMMMMMM   XX",
  "XX   MMMMMMM-               ''ddMMMMMMMMMMMMMMdd''               -MMMMMMM   XX",
  "XX   MMMMMMMM                   '::dddddddd::'                   MMMMMMMM   XX",
  "XX   MMMMMMMM-                                                  -MMMMMMMM   XX",
  "XX   MMMMMMMMM                                                  MMMMMMMMM   XX",
  "XX   MMMMMMMMMy                                                yMMMMMMMMM   XX",
  "XX   MMMMMMMMMMy.                                            .yMMMMMMMMMM   XX",
  "XX   MMMMMMMMMMMMy.                                        .yMMMMMMMMMMMM   XX",
  "XX   MMMMMMMMMMMMMMy.                                    .yMMMMMMMMMMMMMM   XX",
  "XX   MMMMMMMMMMMMMMMMs.                                .sMMMMMMMMMMMMMMMM   XX",
  "XX   MMMMMMMMMMMMMMMMMMss.           ....           .ssMMMMMMMMMMMMMMMMMM   XX",
  "XX   MMMMMMMMMMMMMMMMMMMMNo         oNNNNo         oNMMMMMMMMMMMMMMMMMMMM   XX",
  "XX                                                                          XX",
  "XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX",
  "",
  "    .o88o.                               o8o                .",
  "    888 `\"                               `\"'              .o8",
  "   o888oo   .oooo.o  .ooooo.   .ooooo.  oooo   .ooooo.  .o888oo oooo    ooo",
  "    888    d88(  \"8 d88' `88b d88' `\"Y8 `888  d88' `88b   888    `88.  .8'",
  "    888    `\"Y88b.  888   888 888        888  888ooo888   888     `88..8'",
  "    888    o.  )88b 888   888 888   .o8  888  888    .o   888 .    `888'",
  "   o888o   8\"\"888P' `Y8bod8P' `Y8bod8P' o888o `Y8bod8P'   \"888\"      d8'",
  "                                                                .o...P'",
];

export function hasConnectedToCs30(state: GameState): boolean {
  return (
    state.activeServer === 'BKUW300PS345672' ||
    state.discoveredClues.includes('ecorp-ssh-connected') ||
    state.canonical.visitedFsocietyDir ||
    state.ending !== null
  );
}

export function normalizeSearchQuery(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function matchEasterEggSearchKey(raw: string): EasterEggSearchKey | null {
  const q = normalizeSearchQuery(raw);
  if (!q) return null;

  // Allow punctuation variations explicitly listed for multi-word queries
  const compact = q.replace(/[.\-_]/g, ' ').replace(/\s+/g, ' ').trim();
  const collapsed = q.replace(/[\s.\-_]/g, '');

  if (q === 'mr.robot' || q === 'mr robot' || q === 'mr-robot' || compact === 'mr robot') {
    return 'mr-robot';
  }
  if (q === 'fsociety') {
    return 'fsociety';
  }
  if (q === 'hello friend' || q === 'hello, friend') {
    return 'hello-friend';
  }
  if (
    q === 'e corp' ||
    q === 'ecorp' ||
    q === 'e-corp' ||
    q === 'e.corp' ||
    collapsed === 'ecorp'
  ) {
    return 'e-corp';
  }
  if (q === 'leave me here') {
    return 'leave-me-here';
  }
  if (q === 'red wheelbarrow') {
    return 'red-wheelbarrow';
  }
  if (q === 'root') {
    return 'root';
  }
  if (q === 'linux') {
    return 'linux';
  }
  if (q === 'control') {
    return 'control';
  }
  if (q === 'mask') {
    return 'mask';
  }
  if (q === '404') {
    return '404';
  }
  if (q === 'elliot') {
    return 'elliot';
  }
  if (q === 'daemons') {
    return 'daemons';
  }
  if (q === 'privacy') {
    return 'privacy';
  }

  return null;
}

export function resolveCatalogSearch(
  rawQuery: string,
  state: GameState
): EasterEggSearchResolution {
  const key = matchEasterEggSearchKey(rawQuery);
  if (!key) {
    return { key: null, mode: 'normal', records: [] };
  }

  const cs30Reached = hasConnectedToCs30(state);
  const searchedBefore = state.easterEggs?.searchedKeys?.includes(key) ?? false;

  switch (key) {
    case 'mr-robot':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-mr-robot',
            callNumber: '813.6 ALD',
            title: 'The Robot in the Attic',
            author: 'R. Alderson',
            year: 2008,
            category: 'Fiction & Literature',
            status: 'Available',
            shelf: '2nd Floor — Special Stacks',
            description:
              'A story about a man who knows more than he should about the people around him.',
            quote:
              'Behind the quiet hum of an upstairs terminal, every neighbor becomes an open file.',
            readerNote: 'You were expected.',
            librarianNote: cs30Reached
              ? 'Circulation note: Card signature cross-checked during overnight host sync.'
              : undefined,
            isAnomaly: true,
          },
        ],
      };

    case 'fsociety': {
      const secondaryLines: string[] = [];
      if (state.canonical.readReadme) {
        secondaryLines.push('Folder lock bypassed. The quiet note was read.');
      }
      if (state.ending === 'A') {
        secondaryLines.push('Audit clean. Something missing from memory.');
      } else if (state.ending === 'B') {
        secondaryLines.push('Still sleeping behind root permissions.');
      } else if (state.ending === 'C') {
        secondaryLines.push('Originals intact. Verified mirror preserved beyond the fence.');
      } else if (state.ending === 'D') {
        secondaryLines.push('Same commands as Elliot. Same silence in the machine.');
      }

      return {
        key,
        mode: 'fsociety',
        records: [],
        fsocietyPayload: {
          asciiArt: FSOCIETY_MASK_ASCII,
          headline: 'ARE YOU SEEING THIS?',
          subtitle: 'The system is not what it seems.',
          progressionLine: cs30Reached ? 'You made it further than expected.' : null,
          secondaryLines,
          revisitNote: searchedBefore
            ? 'OPAC notice: Identical query already cached in branch session index.'
            : null,
        },
      };
    }

    case 'hello-friend':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-hello-friend',
            callNumber: '158.2 ANON',
            title: 'Hello, Friend: Notes on Human Connection',
            author: 'Anonymous',
            year: 2009,
            category: 'Psychology & Society',
            status: 'Available',
            shelf: '2nd Floor — Quiet Reading',
            description:
              'Short essays on modern isolation, silent observers, and the conversations people hold inside their own heads.',
            quote:
              "Maybe I don't know who is listening, only that someone is finally reading the line.",
            readerNote: 'You were expected.',
            librarianNote:
              state.ending !== null
                ? 'Archival stamp: Returning patron trace verified.'
                : undefined,
            isAnomaly: true,
          },
        ],
      };

    case 'e-corp':
      return {
        key,
        mode: 'records',
        statusBanner: 'External corporate imprint index synchronized (E-CORP).',
        records: [
          {
            id: 'ee-ecorp-1',
            callNumber: '658.4 ECO',
            title: 'The Future of Enterprise Systems',
            author: 'E-CORP Strategy Group',
            year: 2007,
            category: 'Business & Infrastructure',
            publisher: 'E-CORP',
            status: 'Available',
            shelf: '1st Floor — Business Reference',
            description:
              'Corporate whitepaper outlining municipal hosting consolidation and centralized financial data stewardship.',
          },
          {
            id: 'ee-ecorp-2',
            callNumber: '004.6 ECO',
            title: 'Corporate Infrastructure and Digital Transformation',
            author: 'E-CORP Systems Architecture Division',
            year: 2008,
            category: 'Computing & Networks',
            publisher: 'E-CORP',
            status: 'Restricted access',
            shelf: 'Vault — Offsite Storage',
            description:
              'Technical manual covering site-to-site municipal relays, regional archive clusters, and closed compliance perimeters.',
            librarianNote: cs30Reached
              ? 'Routing addendum: Remote cluster audit state flagged for review.'
              : 'Access limited to municipal IT liaisons.',
            isAnomaly: true,
          },
          {
            id: 'ee-ecorp-3',
            callNumber: '005.8 ECO',
            title: 'Modern Information Security',
            author: 'E-CORP Risk & Governance Press',
            year: 2009,
            category: 'Computing & Networks',
            publisher: 'E-CORP',
            status: 'Restricted access',
            shelf: 'Restricted Desk — Request Only',
            description:
              'Compliance guidelines on access control, audit logging, and silent containment of anomalous internal hosts.',
            borrower: '[REDACTED]',
            lastCheckedOut: 'Never returned',
            isAnomaly: true,
          },
        ],
      };

    case 'leave-me-here':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-leave-me-here',
            callNumber: '[SUPPRESSED]',
            title: 'Unknown Record',
            author: 'Unattributed',
            year: '—',
            category: 'Suppressed Archive',
            status: 'Record unavailable',
            shelf: 'Unlisted',
            description: 'This item may still be in circulation.',
            librarianNote: state.canonical.readReadme
              ? 'System checksum matches an active restricted directory note.'
              : 'Catalog pointer marked dormant pending manual verification.',
            isAnomaly: true,
          },
        ],
      };

    case 'red-wheelbarrow':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-red-wheelbarrow',
            callNumber: '811.52 WIL',
            title: 'The Red Wheelbarrow and Other Poems',
            author: 'William Carlos Williams',
            year: 1923,
            category: 'Poetry & Literature',
            status: 'Available',
            shelf: '2nd Floor — American Verse',
            description:
              'Collected imagist verse anchored by the iconic sixteen-word meditation on everyday weight, rain, and attention.',
            quote: 'so much depends / upon / a red wheel / barrow / glazed with rain / water...',
            librarianNote:
              'Librarian Note: Requested repeatedly in late autumn alongside an unsigned yellow notepad.',
          },
        ],
      };

    case 'root':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-root',
            callNumber: '005.43 UID0',
            title: 'Superuser Privileges & Access Control (UID 0 Reference)',
            author: 'POSIX Working Archive',
            year: 2005,
            category: 'Computing & Networks',
            status: 'Restricted access',
            shelf: 'Server Closet Reference',
            description:
              'Internal handbook on administrative privilege boundaries, sudo escalation policies, and locked directory ownership.',
            technicalNote:
              'Notice: UID 0 sessions are blocked from public OPAC reading terminals.',
          },
        ],
      };

    case 'linux':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-linux-1',
            callNumber: '005.43 SOB',
            title: 'A Practical Guide to Linux Commands, Editors, and Shell Programming',
            author: 'Mark G. Sobell',
            year: 2006,
            category: 'Computing & Networks',
            status: 'Available',
            shelf: '1st Floor — Reference & Tech',
            description:
              'Comprehensive manual covering bash navigation, file permissions, ssh tunnels, and classic terminal text editors.',
          },
          {
            id: 'ee-linux-2',
            callNumber: '005.43 DEB',
            title: 'Debian System Administration Notes (Etch / Lenny)',
            author: 'WCPL IT Operations',
            year: 2008,
            category: 'Computing & Networks',
            status: 'Available',
            shelf: '1st Floor — Reference & Tech',
            description:
              'Local municipal binder documenting apache/nginx hosting, syslog rotation, and scheduled remote backup scripts.',
          },
          {
            id: 'ee-linux-3',
            callNumber: '005.44 KRN',
            title: 'Kernel Internals & Rootkits (2nd Edition)',
            author: 'H. Vasquez',
            year: 2004,
            category: 'Computing & Networks',
            status: 'Missing',
            shelf: '1st Floor — Reference & Tech',
            description:
              'Technical text on hidden kernel modules, background daemons, and anomalous filesystem instrumentation.',
            lastCheckedOut: 'Never returned',
            borrower: '[REDACTED]',
            isAnomaly: true,
          },
        ],
      };

    case 'control':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-control',
            callNumber: '123.5 ILL',
            title: 'The Illusion of Control in Modern Bureaucracies',
            author: 'S. Mercer',
            year: 2006,
            category: 'Philosophy',
            status: 'Available',
            shelf: '2nd Floor — Humanities',
            description:
              'Essays exploring why centralized hierarchies mistake clean audit dashboards for genuine stability.',
            quote: 'Control can sometimes be an illusion. Sometimes we just need it.',
            readerNote: 'Check what stays behind the dashboard.',
          },
        ],
      };

    case 'mask':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-mask',
            callNumber: '302.5 MAS',
            title: 'Behind Two Faces: Masks and Dual Identity in Civic Life',
            author: 'C. Lindqvist',
            year: 2001,
            category: 'Sociology',
            status: 'Under review',
            shelf: '2nd Floor — Humanities',
            description:
              'A study of theatrical masks, anonymity in public protest, and the personas adopted behind closed screens.',
            lastCheckedOut: 'Never returned',
            isAnomaly: true,
          },
        ],
      };

    case '404':
      return {
        key,
        mode: 'not-found',
        records: [],
      };

    case 'elliot':
      return {
        key,
        mode: 'records',
        statusBanner: 'Partial index corruption encountered in patron sector 0x0E.',
        records: [
          {
            id: 'ee-elliot-1',
            callNumber: '005.███',
            title: 'Volunteer Cataloging Shift Log — Alderson, E.',
            author: 'E. Alderson',
            year: '200█',
            category: 'Internal Staff Log',
            status: 'Record partial',
            shelf: 'Archive Sector [DAMAGED]',
            description:
              'Digitized margin notes from late evening catalog cleanups. Several timestamps between 02:11 and 02:18 are unreadable.',
            corrupted: true,
            isAnomaly: true,
          },
          {
            id: 'ee-elliot-2',
            callNumber: '155.2 ███',
            title: '[FRAGMENTED ENTRY // DO NOT CIRC███]',
            author: 'Unknown',
            year: '—',
            category: 'Damaged Record',
            status: 'Under review',
            shelf: 'Unindexed',
            description:
              'Metadata block overwritten during remote synchronization. Original slip missing from circulation desk.',
            corrupted: true,
            isAnomaly: true,
          },
        ],
      };

    case 'daemons':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-daemons',
            callNumber: '005.43 DAE',
            title: 'UNIX Daemons and Background Services',
            author: 'W. Richard Stevens & Associates',
            year: 2003,
            category: 'Computing & Networks',
            status: 'Available',
            shelf: '1st Floor — Reference & Tech',
            description:
              'Architecture reference on detached server processes, systemd/init watchdogs, and persistent journal streams.',
            technicalNote:
              'Technical note: Background watchdogs continue logging even after interactive SSH sessions close.',
          },
        ],
      };

    case 'privacy':
      return {
        key,
        mode: 'records',
        records: [
          {
            id: 'ee-privacy',
            callNumber: '323.44 PRI',
            title: 'Digital Privacy in Municipal Networks',
            author: 'H. Vance',
            year: 2007,
            category: 'Law & Public Policy',
            status: 'Under review',
            shelf: '1st Floor — Reference & Tech',
            description:
              'Policy review of patron circulation confidentiality, automated log retention, and corporate hosting agreements.',
            lastCheckedOut: 'Never returned',
            borrower: '[REDACTED]',
            librarianNote:
              'Circulation card returned empty; patron signature overwritten three times.',
            isAnomaly: true,
          },
        ],
      };
  }
}

export function getDeterministicVisitorCounter(
  baseCount: number,
  state: GameState
): { display: string; anomalyTitle?: string } {
  if (state.ending === 'A') {
    return {
      display: '048219',
      anomalyTitle: 'Counter baseline restored after corporate audit.',
    };
  }
  if (state.ending === 'B') {
    return {
      display: '00000001',
      anomalyTitle: 'Session counter locked.',
    };
  }
  if (state.ending === 'C') {
    return {
      display: state.easterEggs?.siteVisitsAfterCs30 > 1 ? '00000216' : '00000003',
      anomalyTitle: 'Archived session checksum echoed.',
    };
  }
  if (state.ending === 'D') {
    return {
      display: '00000002',
      anomalyTitle: 'Dulles command sequence replayed in local session log.',
    };
  }

  if (hasConnectedToCs30(state)) {
    const visits = state.easterEggs?.siteVisitsAfterCs30 ?? 0;
    if (visits >= 2) {
      return {
        display: '00000216',
        anomalyTitle: 'Clock drift detected in local visit counter (02:16).',
      };
    }
    return {
      display: '00000001',
      anomalyTitle: 'Visitor counter reset during remote tunnel handshake.',
    };
  }

  return {
    display: String(baseCount).padStart(6, '0'),
  };
}

export function getWeatherWidgetData(state: GameState): {
  temp: string;
  condition: string;
  detail: string;
  isStrange: boolean;
} {
  if (hasConnectedToCs30(state) && state.ending !== 'A') {
    return {
      temp: '34°F',
      condition: 'Overcast',
      detail: 'There is something in the air tonight.',
      isStrange: true,
    };
  }
  return {
    temp: '36°F',
    condition: 'Overcast · Light Flurries',
    detail: 'Forecast: Cold evening across Washington County.',
    isStrange: false,
  };
}

export function evaluateNotFoundAnomaly(
  path: string | null,
  state: GameState
): {
  requestedPath: string;
  isSpecialGameUrl: boolean;
  anomalyLines: string[];
} {
  const clean = (path ?? '/missing').trim() || '/missing';
  const lower = clean.toLowerCase();
  const isSpecialGameUrl =
    lower === '/cs30' ||
    lower === '/leave-me-here' ||
    lower === '/fsociety' ||
    lower === '/sys-lost';

  const anomalyLines: string[] = [];
  if (isSpecialGameUrl) {
    anomalyLines.push(
      `[ROUTE TRACE ${clean}] External HTTP listener is not bound for internal nodes.`
    );
    if (hasConnectedToCs30(state)) {
      anomalyLines.push('Remote console session trace detected elsewhere on this workstation.');
    }
  }

  return {
    requestedPath: clean,
    isSpecialGameUrl,
    anomalyLines,
  };
}

export const DEFAULT_GUESTBOOK_ENTRIES: GuestbookEntry[] = [
  {
    id: 'gb-1',
    name: 'Martha H.',
    date: 'December 22',
    location: 'Oak Creek',
    message:
      'Thank you to the reference librarians for extending winter checkout dates and putting up the holiday lights again!',
  },
  {
    id: 'gb-2',
    name: 'sam_sepiol',
    date: '██/██/20██',
    location: 'Washington County',
    message:
      "You came back looking at the surface layer again. Don't mistake the front door for the whole building.",
    isStrange: true,
  },
  {
    id: 'gb-3',
    name: 'D. Kowalski (Teacher)',
    date: 'December 14',
    location: 'Main Branch',
    message:
      'Brought my eighth-grade history class to use the microfilm archive. Quiet study room on the 2nd floor was spotless.',
  },
  {
    id: 'gb-4',
    name: 'darlene_d',
    date: 'November 17',
    location: 'Off-site',
    message:
      'Left something untouched where nobody checks. Stop clicking through public shelves and inspect what this page sits on.',
    isStrange: true,
  },
  {
    id: 'gb-5',
    name: 'R. Patel',
    date: 'November 9',
    location: 'Pineview',
    message:
      'The Top 10 Literary Quotes display is a lovely touch, even if the computer stations feel a little slow this month.',
  },
  {
    id: 'gb-6',
    name: 'm_trent_ref',
    date: 'November 18',
    location: 'Reference Desk',
    message:
      'Quick note for IT: why did our catalog terminal log repeated searches after midnight when the front doors were locked?',
    isStrange: true,
  },
];
