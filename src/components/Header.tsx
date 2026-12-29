import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Database,
  FileSearch,
  FolderKanban,
  HardDrive,
  HelpCircle,
  Home,
  Search,
  X,
} from 'lucide-react';
import { NAV_ROUTES, type AppPage } from '../router';
import { SAMPLE_BRIEFS } from '../samples';
import type { SavedBriefMeta, StorageMode } from '../workspaceStore';

interface HeaderProps {
  savedBriefs?: SavedBriefMeta[];
  savedBriefsCount?: number;
  storageMode?: StorageMode;
  activePage?: AppPage;
  onNavigate?: (path: string) => void;
  onOpenSavedBrief?: (brief: SavedBriefMeta) => void;
  onSelectSample?: (sampleId: string) => void;
  onQuickVerifyText?: (text: string) => void;
}

const PAGE_ICONS = {
  home: Home,
  workspace: FileSearch,
  briefs: FolderKanban,
  ledger: Database,
  guide: HelpCircle,
} as const;

export function Header({
  savedBriefs = [],
  savedBriefsCount = 0,
  storageMode = 'firestore',
  activePage = 'home',
  onNavigate,
  onOpenSavedBrief,
  onSelectSample,
  onQuickVerifyText,
}: HeaderProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const searchResults = useMemo(() => {
    if (!normalizedQuery) {
      return {
        pages: NAV_ROUTES.slice(0, 5),
        samples: SAMPLE_BRIEFS.slice(0, 3),
        briefs: savedBriefs.slice(0, 3),
      };
    }
    return {
      pages: NAV_ROUTES.filter(
        (r) =>
          r.label.toLowerCase().includes(normalizedQuery) ||
          r.shortLabel.toLowerCase().includes(normalizedQuery) ||
          r.description.toLowerCase().includes(normalizedQuery)
      ),
      samples: SAMPLE_BRIEFS.filter(
        (s) =>
          s.label.toLowerCase().includes(normalizedQuery) ||
          s.hint.toLowerCase().includes(normalizedQuery) ||
          s.text.toLowerCase().includes(normalizedQuery)
      ),
      briefs: savedBriefs.filter(
        (b) =>
          b.title.toLowerCase().includes(normalizedQuery) ||
          b.projectType.toLowerCase().includes(normalizedQuery) ||
          b.currentSummary.toLowerCase().includes(normalizedQuery)
      ),
    };
  }, [normalizedQuery, savedBriefs]);

  const handleLinkClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string
  ) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    onNavigate?.(path);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = searchQuery.trim();
    if (!raw) return;

    if (searchResults.pages.length > 0 && raw.length < 24) {
      setSearchOpen(false);
      onNavigate?.(searchResults.pages[0].path);
      return;
    }
    if (searchResults.briefs.length > 0 && onOpenSavedBrief) {
      setSearchOpen(false);
      onOpenSavedBrief(searchResults.briefs[0]);
      return;
    }
    if (onQuickVerifyText) {
      setSearchOpen(false);
      setSearchQuery('');
      onQuickVerifyText(raw);
    }
  };

  return (
    <header className="sticky top-0 z-40 shadow-sm">
      {/* Primary Dark Blue App Bar */}
      <div className="border-b border-[#1E3A5F] bg-[#0F1D3D] text-[#F1F5F9]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap sm:gap-5 sm:px-6 lg:px-8">
          {/* Brand Logo */}
          <a
            href="/"
            onClick={(e) => handleLinkClick(e, '/')}
            className="flex min-w-0 shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
          >
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white p-0.5 shadow-sm sm:h-10 sm:w-10">
              <img
                src="/assets/aistudio/image_2d9117f6.png"
                alt="Veronica logo"
                className="h-full w-full rounded-md object-cover object-center scale-[1.18]"
              />
            </div>
            <div className="min-w-0 leading-tight">
              <span className="block text-lg font-bold tracking-tight text-[#F1F5F9] sm:text-xl">
                Veronica
              </span>
              <span className="block text-[11px] font-medium text-[#94A3B8] break-words">
                Simple Brief Checker
              </span>
            </div>
          </a>

          {/* Working Quick Search & Jump Bar */}
          <div
            ref={searchWrapRef}
            className="relative order-3 w-full min-w-0 sm:order-2 sm:flex-1 sm:max-w-2xl"
          >
            <form onSubmit={handleSearchSubmit} className="relative flex w-full min-w-0">
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search pages, saved briefs, templates — or paste a brief..."
                aria-label="Search Veronica pages, saved briefs, or templates"
                className="h-10 w-full min-w-0 rounded-l-lg border border-r-0 border-[#1E3A5F] bg-[#09142B] pl-3.5 pr-9 text-sm text-[#F1F5F9] placeholder:text-[#64748B] focus:border-[#38BDF8] focus:outline-none focus:ring-2 focus:ring-[#38BDF8]/40"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-12 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#94A3B8] hover:bg-[#1E3A5F] hover:text-[#F1F5F9] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Search"
                className="inline-flex h-10 w-11 shrink-0 items-center justify-center rounded-r-lg bg-[#2563EB] text-white transition-colors hover:bg-[#1D4ED8] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                <Search className="h-4.5 w-4.5" aria-hidden="true" />
              </button>
            </form>

            {searchOpen && (
              <div
                role="listbox"
                aria-label="Quick navigation results"
                className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-[#1E3A5F] bg-[#0F1D3D] p-2 text-[#F1F5F9] shadow-2xl"
              >
                {searchResults.pages.length > 0 && (
                  <div className="mb-1.5">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-[#94A3B8]">
                      Pages
                    </p>
                    {searchResults.pages.map((p) => {
                      const Icon = PAGE_ICONS[p.page];
                      return (
                        <button
                          key={p.path}
                          type="button"
                          onClick={() => {
                            setSearchOpen(false);
                            setSearchQuery('');
                            onNavigate?.(p.path);
                          }}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-[#1E3A5F]/60 cursor-pointer"
                        >
                          <Icon className="h-4 w-4 shrink-0 text-[#38BDF8]" aria-hidden="true" />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold text-[#F1F5F9]">{p.label}</span>
                            <span className="block truncate text-xs text-[#94A3B8]">{p.description}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {searchResults.briefs.length > 0 && (
                  <div className="mb-1.5 border-t border-[#1E3A5F] pt-1.5">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-[#94A3B8]">
                      Saved Briefs
                    </p>
                    {searchResults.briefs.map((b) => (
                      <button
                        key={b.briefId}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          if (onOpenSavedBrief) {
                            onOpenSavedBrief(b);
                          } else {
                            onNavigate?.('/briefs');
                          }
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-[#1E3A5F]/60 cursor-pointer"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium text-[#F1F5F9]">
                          {b.title}
                        </span>
                        <span className="shrink-0 font-mono text-xs text-[#CBD5E1] tabular-nums">
                          {b.readinessScore}/100
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {searchResults.samples.length > 0 && (
                  <div className="border-t border-[#1E3A5F] pt-1.5">
                    <p className="px-2.5 py-1 text-[11px] font-semibold text-[#94A3B8]">
                      Quick Sample Briefs
                    </p>
                    {searchResults.samples.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          setSearchOpen(false);
                          setSearchQuery('');
                          onSelectSample?.(s.id);
                        }}
                        className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-[#1E3A5F]/60 cursor-pointer"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium text-[#F1F5F9]">
                          {s.label}
                        </span>
                        <span className="shrink-0 text-xs text-[#94A3B8]">{s.hint}</span>
                      </button>
                    ))}
                  </div>
                )}

                {normalizedQuery && onQuickVerifyText && (
                  <div className="mt-1.5 border-t border-[#1E3A5F] pt-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const text = searchQuery.trim();
                        setSearchOpen(false);
                        setSearchQuery('');
                        onQuickVerifyText(text);
                      }}
                      className="flex w-full items-center justify-between gap-2 rounded-lg bg-[#78350F]/40 px-3 py-2 text-left text-xs font-semibold text-[#FCD34D] transition-colors hover:bg-[#78350F]/60 cursor-pointer"
                    >
                      <span className="truncate">
                        Verify &ldquo;{searchQuery.trim()}&rdquo; in Verifier
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Subtle Local Mode badge only — no duplicate nav buttons */}
          {storageMode === 'local' && (
            <div className="order-2 ml-auto shrink-0 sm:order-3 sm:ml-0">
              <span
                title="Saved in this browser session"
                className="inline-flex items-center gap-1 rounded-md border border-[#1E3A5F] bg-[#09142B] px-2 py-1 text-[11px] font-medium text-[#CBD5E1] whitespace-nowrap"
              >
                <HardDrive className="h-3 w-3 text-[#38BDF8]" aria-hidden="true" />
                Local Mode
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Dark Blue Desktop Category / Page Strip */}
      {onNavigate && (
        <div className="hidden border-b border-[#1E3A5F] bg-[#09142B] md:block">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 sm:px-6 lg:px-8">
            <nav
              aria-label="Primary navigation"
              className="flex min-w-0 flex-wrap items-center gap-1"
            >
              {NAV_ROUTES.map((item) => {
                const Icon = PAGE_ICONS[item.page];
                const isActive =
                  activePage === item.page ||
                  (item.page === 'workspace' &&
                    (activePage === 'simulator' || activePage === 'tripwire'));
                return (
                  <a
                    key={item.path}
                    href={item.path}
                    aria-current={isActive ? 'page' : undefined}
                    onClick={(e) => handleLinkClick(e, item.path)}
                    className={`relative inline-flex items-center gap-2 px-3 py-3 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#38BDF8] ${
                      isActive
                        ? 'text-[#38BDF8]'
                        : 'text-[#CBD5E1] hover:text-[#F1F5F9]'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${
                        isActive ? 'text-[#38BDF8]' : 'text-[#94A3B8]'
                      }`}
                      aria-hidden="true"
                    />
                    {item.shortLabel}
                    {item.page === 'briefs' && savedBriefsCount > 0 && (
                      <span className="font-mono text-xs text-[#94A3B8] tabular-nums">
                        ({savedBriefsCount})
                      </span>
                    )}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-2 bottom-0 h-[3px] rounded-t-full bg-[#38BDF8]"
                      />
                    )}
                  </a>
                );
              })}
            </nav>

            <p className="hidden shrink-0 text-xs font-medium text-[#94A3B8] lg:block">
              Zero login · Private &amp; Evidence-Locked · Team Six Spartans
            </p>
          </div>
        </div>
      )}
    </header>
  );
}
