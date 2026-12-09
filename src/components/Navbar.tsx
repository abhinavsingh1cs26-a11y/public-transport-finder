import type { PageKey } from '../types/transport.ts';

interface NavbarProps {
  activePage: PageKey;
  savedCount: number;
  onNavigate: (page: PageKey) => void;
}

export function Navbar({ activePage, savedCount, onNavigate }: NavbarProps) {
  const navItems: Array<{ key: PageKey; label: string }> = [
    { key: 'plan', label: 'Plan Journey' },
    { key: 'directory', label: 'Route Directory' },
    { key: 'saved', label: `Saved Routes (${savedCount})` },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate('plan')}
          className="cursor-pointer text-left text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700"
        >
          Public Transport Helper
        </button>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-7 text-sm font-medium"
        >
          {navItems.map((item) => {
            const isActive =
              activePage === item.key ||
              (activePage === 'details' && item.key === 'directory');
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onNavigate(item.key)}
                aria-current={isActive ? 'page' : undefined}
                className={`cursor-pointer py-1.5 transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 ${
                  isActive
                    ? 'border-blue-700 text-slate-900 font-semibold'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => onNavigate(activePage === 'plan' ? 'directory' : 'plan')}
            className="cursor-pointer rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            {activePage === 'plan' ? 'Browse Routes' : 'Plan a Trip'}
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="flex md:hidden border-t border-slate-100 bg-white px-2"
      >
        {navItems.map((item) => {
          const isActive =
            activePage === item.key ||
            (activePage === 'details' && item.key === 'directory');
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onNavigate(item.key)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex-1 min-h-[44px] cursor-pointer px-2 text-xs font-medium transition-colors whitespace-nowrap truncate border-b-2 ${
                isActive
                  ? 'border-blue-700 text-blue-800 font-semibold'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
