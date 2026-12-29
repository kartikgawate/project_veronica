import {
  Database,
  FileSearch,
  FolderKanban,
  HelpCircle,
  Home,
} from 'lucide-react';
import type { AppPage } from '../router';

interface MobileBottomNavProps {
  activePage: AppPage;
  savedBriefsCount: number;
  onNavigate: (path: string) => void;
}

const MOBILE_TABS = [
  { page: 'home' as const, label: 'Home', path: '/', icon: Home },
  { page: 'workspace' as const, label: 'Verify', path: '/verify', icon: FileSearch },
  { page: 'briefs' as const, label: 'Briefs', path: '/briefs', icon: FolderKanban },
  { page: 'ledger' as const, label: 'Ledger', path: '/ledger', icon: Database },
  { page: 'guide' as const, label: 'Guide', path: '/guide', icon: HelpCircle },
] as const;

export function MobileBottomNav({
  activePage,
  savedBriefsCount,
  onNavigate,
}: MobileBottomNavProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="no-print pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-[#1E3A5F] bg-[#0F1D3D] shadow-[0_-2px_10px_rgba(15,23,42,0.06)] md:hidden"
    >
      <div className="grid grid-cols-5">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive =
            activePage === tab.page ||
            (tab.page === 'workspace' &&
              (activePage === 'simulator' || activePage === 'tripwire'));
          return (
            <button
              key={tab.path}
              type="button"
              onClick={() => onNavigate(tab.path)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                isActive ? 'text-[#38BDF8]' : 'text-[#94A3B8]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-3 top-0 h-[3px] rounded-b-full bg-[#1D4ED8]"
                />
              )}
              <span className="relative">
                <Icon className="h-5 w-5" aria-hidden="true" />
                {tab.page === 'briefs' && savedBriefsCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-[#1D4ED8] px-1 font-mono text-[9px] font-bold text-white tabular-nums">
                    {savedBriefsCount > 9 ? '9+' : savedBriefsCount}
                  </span>
                )}
              </span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
