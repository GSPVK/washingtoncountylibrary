import React, { useState } from 'react';
import {
  ArrowLeft,
  Award,
  Database,
  Globe,
  HardDrive,
  Lock,
  LogOut,
  Monitor,
  Server,
  Settings,
  Users,
} from 'lucide-react';
import booksData from '../data/books.json';
import usersData from '../data/users.json';
import { authenticatePortal } from '../engine/auth';
import type { AchievementArchive } from '../engine/gameState';
import type { CatalogBookRecord } from '../engine/libraryEasterEggs';
import { getBasePath } from '../engine/routing';
import { ALL_ACHIEVEMENTS } from '../engine/story';
import { GameState } from '../engine/types';
import { ACHIEVEMENT_TITLE_COLOR } from './achievementPalette';
import { LibraryLogo } from './LibraryLogo';

type AdminTab =
  | 'library'
  | 'books'
  | 'users'
  | 'website'
  | 'backup'
  | 'status'
  | 'remote'
  | 'achievements';

interface AdminPortalProps {
  state: GameState;
  achievementArchive?: AchievementArchive;
  onLoginSuccess: (username: string) => void;
  onLogout: () => void;
  onReturnToLibrary: () => void;
  onOpenConsole: () => void;
  onToggleBookCheckout: (bookId: string) => void;
  onUpdateAnnouncement: (text: string) => void;
  onResetGame: () => void;
}

const adminBooks = booksData.books as Array<CatalogBookRecord>;

const ADMIN_TABS: Array<{ id: AdminTab; label: string; icon: React.ReactNode }> = [
  { id: 'library', label: 'Library Management', icon: <Settings className="h-3.5 w-3.5" /> },
  { id: 'books', label: 'Book Database', icon: <Database className="h-3.5 w-3.5" /> },
  { id: 'users', label: 'User Management', icon: <Users className="h-3.5 w-3.5" /> },
  { id: 'website', label: 'Website Configuration', icon: <Globe className="h-3.5 w-3.5" /> },
  { id: 'backup', label: 'Backup Management', icon: <HardDrive className="h-3.5 w-3.5" /> },
  { id: 'status', label: 'Server Status', icon: <Server className="h-3.5 w-3.5" /> },
  { id: 'remote', label: 'Remote Maintenance', icon: <Monitor className="h-3.5 w-3.5" /> },
];

export function AdminPortal({
  state,
  achievementArchive = {},
  onLoginSuccess,
  onLogout,
  onReturnToLibrary,
  onOpenConsole,
  onToggleBookCheckout,
  onUpdateAnnouncement,
  onResetGame,
}: AdminPortalProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('library');
  const [announcementDraft, setAnnouncementDraft] = useState(state.branchAnnouncement);
  const [savedNotice, setSavedNotice] = useState(false);

  React.useEffect(() => {
    setAnnouncementDraft(state.branchAnnouncement);
  }, [state.branchAnnouncement]);

  const archiveEntries = ALL_ACHIEVEMENTS.map((achievement) => ({
    endingKey: achievement.endingId ?? null,
    achievement,
    unlockedAt: achievementArchive[achievement.id] ?? null,
  }));
  const storyEntries = archiveEntries.filter((entry) => entry.endingKey !== null);
  const bonusEntries = archiveEntries.filter((entry) => entry.endingKey === null);
  const storyUnlockedCount = storyEntries.filter((entry) => Boolean(entry.unlockedAt)).length;
  const bonusUnlockedCount = bonusEntries.filter((entry) => Boolean(entry.unlockedAt)).length;
  const archivedCount = storyUnlockedCount + bonusUnlockedCount;
  const visibleTabs =
    archivedCount > 0
      ? [
          ...ADMIN_TABS,
          {
            id: 'achievements' as AdminTab,
            label: 'Achievements',
            icon: <Award className="h-3.5 w-3.5" />,
          },
        ]
      : ADMIN_TABS;

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = authenticatePortal(username, password);
    if (!res.ok) {
      setLoginError(res.error ?? 'Invalid credentials.');
      return;
    }
    setLoginError(null);
    onLoginSuccess(username.trim());
  };

  const handleSaveAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateAnnouncement(announcementDraft);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const portalCommentRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const el = portalCommentRef.current;
    if (!el) return;
    const msg =
      ' E-CORP PORTAL v2.4 NOTICE: Automated backup integrity daemon flags anomalous remote root activity when CS30 vault sync fails. ';
    const exists = Array.from(el.childNodes).some(
      (n) => n.nodeType === Node.COMMENT_NODE && n.textContent?.includes('CS30 vault sync')
    );
    if (!exists) {
      el.appendChild(document.createComment(msg));
    }
  }, []);

  return (
    <div ref={portalCommentRef} className="relative z-[1] min-h-screen px-2 py-5 sm:px-4 sm:py-7">
      <div
        data-snow-ledge="admin-portal-top"
        data-snow-ledge-max="8"
        className="wcpl-portal-shell mx-auto max-w-[920px]"
      >
        {/* Top Utility Bar */}
        <div className="wcpl-utility-bar flex flex-wrap items-center justify-between gap-2 px-4 py-1.5 text-[11px] text-[#284060]">
          <span>WCPL Staff Administration · Route: /admin/</span>
          <div className="flex items-center gap-3">
            <a
              href={getBasePath()}
              onClick={(e) => {
                e.preventDefault();
                onReturnToLibrary();
              }}
              className="inline-flex items-center gap-1 font-semibold text-[#133870] underline hover:text-[#0b234a]"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              Return to Library Website
            </a>
            {state.adminAuthenticated && (
              <>
                <span aria-hidden="true">|</span>
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center gap-1 font-semibold text-[#8a2e12] underline cursor-pointer"
                >
                  <LogOut className="h-3 w-3" aria-hidden="true" />
                  Log out ({state.adminUser})
                </button>
              </>
            )}
          </div>
        </div>

        {/* Classic Glossy Blue Gradient Header */}
        <header className="wcpl-header-gradient border-b-[3px] border-[#c8a951] px-4 py-3.5 text-white sm:px-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="rounded-full shadow-[0_2px_6px_rgba(0,0,0,0.45)] shrink-0">
                <LibraryLogo size={50} />
              </div>
              <div>
                <h1 className="font-editorial wcpl-header-title-shadow text-xl font-bold text-white">
                  Washington County Public Library — Administration
                </h1>
                <p className="text-[11.5px] text-[#cfe0f7] wcpl-header-title-shadow">
                  Internal Systems &amp; Catalog Management Console (LIB-WEB-01)
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Login View vs Authenticated Dashboard */}
        {!state.adminAuthenticated ? (
          <main className="p-6 sm:p-10 bg-[#f4f7fb]">
            <div
              data-snow-ledge="admin-login-box"
              data-snow-ledge-max="7"
              className="mx-auto max-w-md wcpl-panel-box"
            >
              <div className="wcpl-panel-header flex items-center gap-2 px-3.5 py-2 text-xs font-bold text-white">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Staff Portal Authentication
              </div>
              <form onSubmit={handleLoginSubmit} className="p-5 space-y-4">
                <p className="text-xs text-[#4b5e77]">
                  Authorized Washington County Public Library staff only. Contact branch IT support if your directory credentials have not been provisioned.
                </p>

                {loginError && (
                  <div
                    role="alert"
                    className="border border-[#dc2626] bg-[#fef2f2] px-3 py-2 text-xs text-[#991b1b]"
                  >
                    {loginError}
                  </div>
                )}

                <div>
                  <label
                    htmlFor="admin-username"
                    className="block text-xs font-bold text-[#152946] mb-1"
                  >
                    Username
                  </label>
                  <input
                    id="admin-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    autoComplete="username"
                    className="w-full border border-[#8da4c4] bg-white px-2.5 py-1.5 text-xs text-[#111827]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-bold text-[#152946] mb-1"
                  >
                    Password
                  </label>
                  <input
                    id="admin-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                    className="w-full border border-[#8da4c4] bg-white px-2.5 py-1.5 text-xs text-[#111827]"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="submit"
                    className="wcpl-button-primary px-5 py-1.5 text-xs font-bold cursor-pointer"
                  >
                    Login
                  </button>
                  <button
                    type="button"
                    onClick={onReturnToLibrary}
                    className="text-xs text-[#163d78] underline cursor-pointer"
                  >
                    Back to Public Site
                  </button>
                </div>
              </form>
            </div>
          </main>
        ) : (
          <div className="flex flex-col md:flex-row bg-white">
            {/* Admin Left Menu */}
            <aside className="w-full shrink-0 border-b border-[#a8bbd1] bg-[#eef3f8] p-3 md:w-60 md:border-b-0 md:border-r">
              <div
                data-snow-ledge="admin-sidebar-nav"
                data-snow-ledge-max="6"
                className="wcpl-panel-header px-2.5 py-1.5 text-xs font-bold text-white"
              >
                Administration Modules
              </div>
              <nav aria-label="Administration sections">
                <ul className="m-0 list-none border border-t-0 border-[#8ea4c0] bg-white p-0 shadow-[0_1px_2px_rgba(20,44,76,0.06)]">
                  {visibleTabs.map((tab) => {
                    const active = activeTab === tab.id;
                    return (
                      <li key={tab.id} className="border-b border-[#e2e8f0] last:border-b-0">
                        <button
                          type="button"
                          onClick={() => setActiveTab(tab.id)}
                          aria-current={active ? 'page' : undefined}
                          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-xs cursor-pointer ${
                            active
                              ? 'bg-[#dce7f5] font-bold text-[#0e2a57]'
                              : 'bg-white text-[#1e3a63] hover:bg-[#eef3f9]'
                          }`}
                        >
                          <span aria-hidden="true">{tab.icon}</span>
                          <span>{tab.label}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            </aside>

            {/* Admin Content Pane */}
            <main className="min-w-0 flex-1 bg-white p-4 sm:p-5">
              {activeTab === 'library' && (
                <section className="space-y-4">
                  <h2 className="font-editorial border-b border-[#b9c7d9] pb-1.5 text-lg font-bold text-[#0e2a57]">
                    Library Management
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs tabular-nums">
                    <div className="border border-[#b9c7d9] bg-[#f8fafc] p-3">
                      <div className="text-[#4b5e77]">Cataloged Volumes</div>
                      <div className="mt-1 text-lg font-bold text-[#0e2a57]">
                        {booksData.books.length} Featured / 48,214 Total
                      </div>
                    </div>
                    <div className="border border-[#b9c7d9] bg-[#f8fafc] p-3">
                      <div className="text-[#4b5e77]">Checked Out Today</div>
                      <div className="mt-1 text-lg font-bold text-[#0e2a57]">
                        {state.checkedOutBooks.length}
                      </div>
                    </div>
                    <div className="border border-[#b9c7d9] bg-[#f8fafc] p-3">
                      <div className="text-[#4b5e77]">Hosting Environment</div>
                      <div className="mt-1 text-lg font-bold text-[#0e2a57]">
                        LIB-WEB-01
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleSaveAnnouncement} className="border border-[#b9c7d9] p-3.5 space-y-2.5">
                    <label
                      htmlFor="branch-announcement-input"
                      className="block text-xs font-bold text-[#0e2a57]"
                    >
                      Public Portal Notice Banner
                    </label>
                    <textarea
                      id="branch-announcement-input"
                      rows={3}
                      value={announcementDraft}
                      onChange={(e) => setAnnouncementDraft(e.target.value)}
                      className="w-full border border-[#8da4c4] p-2 text-xs text-[#111827]"
                    />
                    <div className="flex items-center gap-3">
                      <button
                        type="submit"
                        className="wcpl-button-primary px-4 py-1.5 text-xs font-bold cursor-pointer"
                      >
                        Publish Notice
                      </button>
                      {savedNotice && (
                        <span className="text-xs font-semibold text-[#166534]">
                          Notice updated on public portal.
                        </span>
                      )}
                    </div>
                  </form>
                </section>
              )}

              {activeTab === 'books' && (
                <section className="space-y-4">
                  <h2 className="font-editorial border-b border-[#b9c7d9] pb-1.5 text-lg font-bold text-[#0e2a57]">
                    Book Database
                  </h2>
                  <div className="overflow-x-auto border border-[#b9c7d9]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="wcpl-nav-gradient border-b border-[#b9c7d9] text-[#102d5c]">
                          <th className="px-3 py-2 font-bold">Call No.</th>
                          <th className="px-3 py-2 font-bold">Title</th>
                          <th className="px-3 py-2 font-bold">Status</th>
                          <th className="px-3 py-2 font-bold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e2e8f0]">
                        {adminBooks.map((book) => {
                          const checkedOut = state.checkedOutBooks.includes(book.id);
                          return (
                            <tr key={book.id}>
                              <td className="px-3 py-2 font-terminal text-[11px]">
                                {book.callNumber}
                              </td>
                              <td className="px-3 py-2">
                                {book.url ? (
                                  <a
                                    href={book.url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-semibold text-[#0e2a57] underline hover:text-[#0033cc]"
                                  >
                                    {book.title}
                                  </a>
                                ) : (
                                  <span className="font-semibold text-[#0e2a57]">{book.title}</span>
                                )}
                                <span className="text-[#52657d]">
                                  {' · '}
                                  {book.authorUrl ? (
                                    <a
                                      href={book.authorUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="underline hover:text-[#0033cc]"
                                    >
                                      {book.author}
                                    </a>
                                  ) : (
                                    book.author
                                  )}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                <span
                                  className={
                                    checkedOut ? 'font-semibold text-[#9a3412]' : 'font-semibold text-[#166534]'
                                  }
                                >
                                  {checkedOut ? 'Checked Out' : 'Available'}
                                </span>
                              </td>
                              <td className="px-3 py-2">
                                <button
                                  type="button"
                                  onClick={() => onToggleBookCheckout(book.id)}
                                  className="wcpl-button px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap cursor-pointer"
                                >
                                  {checkedOut ? 'Mark Returned' : 'Check Out'}
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {activeTab === 'users' && (
                <section className="space-y-4">
                  <h2 className="font-editorial border-b border-[#b9c7d9] pb-1.5 text-lg font-bold text-[#0e2a57]">
                    User Management
                  </h2>
                  <div className="overflow-x-auto border border-[#b9c7d9]">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="wcpl-nav-gradient border-b border-[#b9c7d9] text-[#102d5c]">
                          <th className="px-3 py-2 font-bold">Username</th>
                          <th className="px-3 py-2 font-bold">Name</th>
                          <th className="px-3 py-2 font-bold">Department</th>
                          <th className="px-3 py-2 font-bold">Access</th>
                          <th className="px-3 py-2 font-bold">Last Login</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e2e8f0]">
                        {usersData.staffDirectory.map((u) => (
                          <tr key={u.username}>
                            <td className="px-3 py-2 font-terminal">{u.username}</td>
                            <td className="px-3 py-2 font-semibold">{u.fullName}</td>
                            <td className="px-3 py-2">{u.department}</td>
                            <td className="px-3 py-2">{u.access}</td>
                            <td className="px-3 py-2 font-terminal text-[11px] tabular-nums">
                              {u.lastLogin}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {activeTab === 'website' && (
                <section className="space-y-4 text-xs">
                  <h2 className="font-editorial border-b border-[#b9c7d9] pb-1.5 text-lg font-bold text-[#0e2a57]">
                    Website Configuration
                  </h2>
                  <dl className="border border-[#b9c7d9] divide-y divide-[#e2e8f0]">
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold text-[#152946]">Portal Title</dt>
                      <dd className="col-span-2">Washington County Public Library</dd>
                    </div>
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold text-[#152946]">Document Root</dt>
                      <dd className="col-span-2 font-terminal">/srv/www</dd>
                    </div>
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold text-[#152946]">Admin Endpoint</dt>
                      <dd className="col-span-2 font-terminal">/admin/</dd>
                    </div>
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold text-[#152946]">Hosting Provider</dt>
                      <dd className="col-span-2">E-CORP Enterprise Solutions (Municipal Tier)</dd>
                    </div>
                  </dl>
                </section>
              )}

              {activeTab === 'backup' && (
                <section className="space-y-4 text-xs">
                  <h2 className="font-editorial border-b border-[#b9c7d9] pb-1.5 text-lg font-bold text-[#0e2a57]">
                    Backup Management
                  </h2>
                  <div className="border border-[#b9c7d9] bg-[#f8fafc] p-3.5 space-y-2">
                    <p>
                      Automated nightly catalog sync runs via{' '}
                      <code className="font-terminal bg-white border border-[#cbd5e1] px-1">
                        wcpl-sync
                      </code>{' '}
                      against E-CORP regional storage infrastructure.
                    </p>
                    <dl className="border border-[#d0dbe8] bg-white divide-y divide-[#e2e8f0]">
                      <div className="grid grid-cols-3 p-2">
                        <dt className="font-bold">Last Completed Run</dt>
                        <dd className="col-span-2 font-terminal tabular-nums">Nov 17, 02:14:18 EST (Archived)</dd>
                      </div>
                      <div className="grid grid-cols-3 p-2">
                        <dt className="font-bold">Configuration File</dt>
                        <dd className="col-span-2 font-terminal">/opt/library/backup.conf</dd>
                      </div>
                      <div className="grid grid-cols-3 p-2">
                        <dt className="font-bold">Status Note</dt>
                        <dd className="col-span-2 text-[#9a3412] font-semibold">
                          Warning logged during remote vault sync. Inspect via Remote Maintenance console.
                        </dd>
                      </div>
                    </dl>
                  </div>
                </section>
              )}

              {activeTab === 'status' && (
                <section className="space-y-4 text-xs">
                  <h2 className="font-editorial border-b border-[#b9c7d9] pb-1.5 text-lg font-bold text-[#0e2a57]">
                    Server Status — LIB-WEB-01
                  </h2>
                  <dl className="border border-[#b9c7d9] divide-y divide-[#e2e8f0] tabular-nums">
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold">Hostname</dt>
                      <dd className="col-span-2 font-terminal">LIB-WEB-01</dd>
                    </div>
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold">Operating System</dt>
                      <dd className="col-span-2">Debian GNU/Linux 5.0 (lenny)</dd>
                    </div>
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold">Primary Interface</dt>
                      <dd className="col-span-2 font-terminal">eth0 (10.12.4.18/24)</dd>
                    </div>
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold">Maintenance Tunnel</dt>
                      <dd className="col-span-2 font-terminal">tun0 (UP)</dd>
                    </div>
                    <div className="grid grid-cols-3 p-2.5">
                      <dt className="font-bold">Last Maintenance</dt>
                      <dd className="col-span-2 font-terminal">
                        2009-11-17 base image / 2015-11-17 handoff (G. Moss, E-CORP — Overdue)
                      </dd>
                    </div>
                  </dl>
                </section>
              )}

              {activeTab === 'remote' && (
                <section className="space-y-4 text-xs">
                  <h2 className="font-editorial border-b border-[#b9c7d9] pb-1.5 text-lg font-bold text-[#0e2a57]">
                    Remote Maintenance
                  </h2>
                  <div className="border border-[#8da1ba] bg-[#f4f7fb] p-4 space-y-3">
                    {state.activeServer === 'BKUW300PS345672' ? (
                      <p className="leading-relaxed text-[#2d3b4e]">
                        Resume the active remote session on{' '}
                        <strong className="font-terminal">CS30 (BKUW300PS345672)</strong> to
                        continue inspecting files or disconnect back to{' '}
                        <strong className="font-terminal">LIB-WEB-01</strong>.
                      </p>
                    ) : (
                      <p className="leading-relaxed text-[#2d3b4e]">
                        Launch the virtual out-of-band console for{' '}
                        <strong className="font-terminal">LIB-WEB-01</strong> to inspect system logs,
                        network interfaces, and local backup configuration files.
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        onClick={onOpenConsole}
                        className="wcpl-button-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-bold cursor-pointer"
                      >
                        <Monitor className="h-4 w-4" aria-hidden="true" />
                        {state.activeServer === 'BKUW300PS345672'
                          ? 'Resume Console — CS30 (BKUW300PS345672)'
                          : 'Open VNC Console — LIB-WEB-01'}
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {activeTab === 'achievements' && (
                <section className="space-y-6 text-xs">
                  <div>
                    <h2 className="font-editorial border-b border-[#b9c7d9] pb-1.5 text-lg font-bold text-[#0e2a57]">
                      Achievements Archive
                    </h2>
                    <p className="mt-2 leading-relaxed text-[#2d3b4e]">
                      Achievements recorded in this browser:{' '}
                      <strong className="tabular-nums">
                        {archivedCount} / {archiveEntries.length}
                      </strong>
                      . This archive is kept even after Reset Progress.
                    </p>
                  </div>

                  {[
                    {
                      id: 'story',
                      heading: 'Story Endings',
                      entries: storyEntries,
                      unlocked: storyUnlockedCount,
                    },
                    {
                      id: 'bonus',
                      heading: 'Bonus & Secret',
                      entries: bonusEntries,
                      unlocked: bonusUnlockedCount,
                    },
                  ].map((group) => (
                    <div key={group.id} data-testid={`achievements-section-${group.id}`} className="space-y-3">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-dotted border-[#a9bad0] pb-1">
                        <h3 className="font-editorial text-sm font-bold text-[#0e2a57]">
                          {group.heading}
                        </h3>
                        <span className="font-terminal text-[11px] text-[#4b5e77] tabular-nums">
                          {group.unlocked} / {group.entries.length}
                        </span>
                      </div>
                      <div className="space-y-3">
                        {group.entries.map(({ endingKey, achievement, unlockedAt }) =>
                          unlockedAt ? (
                            <article
                              key={achievement.id}
                              className="border border-[#8da1ba] bg-[#f4f7fb] p-3.5"
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <h4
                                  className="font-mrrobot text-xl leading-none"
                                  style={{ color: ACHIEVEMENT_TITLE_COLOR }}
                                >
                                  {achievement.title}
                                </h4>
                                <span className="font-terminal text-[11px] text-[#4b5e77]">
                                  {endingKey ? `Ending ${endingKey}` : 'Bonus'}
                                </span>
                              </div>
                              <p className="mt-2 font-semibold text-[#166534]">
                                Unlocked · {achievement.subtitle}
                              </p>
                              <p className="mt-1 leading-relaxed text-[#2d3b4e]">
                                {achievement.lines.join(' ')}
                              </p>
                              <p className="mt-2 font-terminal text-[10.5px] text-[#4b5e77] tabular-nums">
                                Archived: {new Date(unlockedAt).toLocaleString()}
                              </p>
                            </article>
                          ) : (
                            <article
                              key={achievement.id}
                              className="border border-dashed border-[#b9c7d9] bg-white p-3.5"
                            >
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <h4 className="font-terminal text-sm font-bold text-[#4b5e77]">
                                  ???
                                </h4>
                                <span className="font-terminal text-[11px] text-[#4b5e77]">
                                  Locked
                                </span>
                              </div>
                              <p className="mt-1 text-[#52657d]">
                                Not yet discovered. This archive keeps the slot until its achievement
                                is unlocked.
                              </p>
                            </article>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              )}
            </main>
          </div>
        )}

        {/* Footer */}
        <footer className="wcpl-footer-gradient px-4 py-3 text-[11px] text-[#354a66] flex flex-wrap items-center justify-between gap-2">
          <span>
            &copy; Washington County Public Library · E-CORP Enterprise Solutions · Legacy Portal v2.4 (Unsupported)
          </span>
          <button
            type="button"
            onClick={onResetGame}
            className="text-[#4b5e77] hover:text-[#111827] underline cursor-pointer"
          >
            Reset Progress
          </button>
        </footer>
      </div>
    </div>
  );
}
