import React from 'react';
import { useAppStore, type ActiveRoute } from '../../stores/useAppStore';
import { PWAInstallButton } from './PWAInstallButton';

export const AppHeader: React.FC = () => {
  const { route, navigate, createAndOpenBoard } = useAppStore();

  const navItems: Array<{ id: ActiveRoute; label: string }> = [
    { id: 'dashboard', label: 'Dashboard' },
    { id: 'whiteboard', label: 'Whiteboard' },
    { id: 'notes', label: 'Notes' },
    { id: 'settings', label: 'Settings' },
  ];

  return (
    <header className="h-14 border-b border-slate-200 dark:border-slate-800 aesthetic:border-mustard/20 blush:border-blush-rose linen:border-linen-taupe/55 bg-white dark:bg-slate-900 aesthetic:bg-forest blush:bg-white linen:bg-linen-cream px-6 flex items-center justify-between gap-8 shrink-0">
      <button
        type="button"
        onClick={() => navigate('dashboard')}
        className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 aesthetic:text-eggnog blush:text-blush-ink linen:text-linen-ink whitespace-nowrap shrink-0 font-display hover:opacity-80 transition-opacity cursor-pointer"
      >
        Creative Space
      </button>

      <nav aria-label="Primary navigation" className="flex items-center gap-6">
        {navItems.map((item) => {
          const active = route === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-blue-600 text-slate-900 dark:text-white dark:border-blue-400 aesthetic:border-copper aesthetic:text-eggnog blush:border-blush-accent blush:text-blush-ink blush:font-semibold linen:border-linen-ink linen:text-linen-ink linen:font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 aesthetic:text-mustard blush:text-blush-muted linen:text-linen-slate hover:text-slate-900 dark:hover:text-slate-100 aesthetic:hover:text-eggnog blush:hover:text-blush-ink linen:hover:text-linen-ink'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-3 shrink-0">
        <PWAInstallButton variant="header" />
        <button
          type="button"
          onClick={() => void createAndOpenBoard('New Board')}
          className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 aesthetic:bg-copper aesthetic:text-forest-deep aesthetic:hover:bg-mustard aesthetic:font-semibold blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover blush:font-semibold linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate linen:font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          New Board
        </button>
      </div>
    </header>
  );
};
