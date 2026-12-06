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
    <header className="h-14 border-b border-slate-200 dark:border-slate-800 amethyst:border-amethyst-soft/25 tiramisu:border-tiramisu-border aurora:border-aurora-teal blush:border-blush-rose linen:border-linen-taupe/55 lavender:border-lavender-petal velvet:border-velvet-mustard/25 botanical:border-botanical-sage bg-white dark:bg-slate-900 amethyst:bg-amethyst-surface tiramisu:bg-tiramisu-cream aurora:bg-aurora-fjord blush:bg-white linen:bg-linen-cream lavender:bg-lavender-surface velvet:bg-velvet-surface botanical:bg-botanical-mist px-6 flex items-center justify-between gap-8 shrink-0">
      <button
        type="button"
        onClick={() => navigate('dashboard')}
        className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 amethyst:text-amethyst-ink tiramisu:text-tiramisu-cocoa aurora:text-aurora-ink blush:text-blush-ink linen:text-linen-ink lavender:text-lavender-ink velvet:text-velvet-eggnog botanical:text-botanical-evergreen whitespace-nowrap shrink-0 font-display hover:opacity-80 transition-opacity cursor-pointer"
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
                  ? 'border-blue-600 text-slate-900 dark:text-white dark:border-blue-400 amethyst:border-amethyst-bright amethyst:text-amethyst-ink tiramisu:border-tiramisu-coffee tiramisu:text-tiramisu-cocoa tiramisu:font-semibold aurora:border-aurora-glow aurora:text-aurora-ink aurora:font-semibold blush:border-blush-accent blush:text-blush-ink blush:font-semibold linen:border-linen-ink linen:text-linen-ink linen:font-semibold lavender:border-lavender-royal lavender:text-lavender-ink lavender:font-semibold velvet:border-velvet-copper velvet:text-velvet-eggnog velvet:font-semibold botanical:border-botanical-forest botanical:text-botanical-evergreen botanical:font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 amethyst:text-amethyst-muted tiramisu:text-tiramisu-muted aurora:text-aurora-muted blush:text-blush-muted linen:text-linen-slate lavender:text-lavender-muted velvet:text-velvet-mustard botanical:text-botanical-muted hover:text-slate-900 dark:hover:text-slate-100 amethyst:hover:text-amethyst-ink tiramisu:hover:text-tiramisu-cocoa aurora:hover:text-aurora-ink blush:hover:text-blush-ink linen:hover:text-linen-ink lavender:hover:text-lavender-ink velvet:hover:text-velvet-eggnog botanical:hover:text-botanical-evergreen'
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
          className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 amethyst:bg-amethyst-bright amethyst:text-white amethyst:hover:bg-amethyst-royal amethyst:font-semibold tiramisu:bg-tiramisu-coffee tiramisu:text-tiramisu-cream tiramisu:hover:bg-tiramisu-cocoa tiramisu:font-semibold aurora:bg-aurora-glow aurora:text-aurora-abyss aurora:hover:bg-aurora-lime aurora:font-semibold blush:bg-blush-accent blush:text-white blush:hover:bg-blush-accent-hover blush:font-semibold linen:bg-linen-ink linen:text-linen-cream linen:hover:bg-linen-slate linen:font-semibold lavender:bg-lavender-royal lavender:text-white lavender:hover:bg-lavender-plum lavender:font-semibold velvet:bg-velvet-copper velvet:text-velvet-deep velvet:hover:bg-velvet-mustard velvet:font-semibold botanical:bg-botanical-forest botanical:text-white botanical:hover:bg-botanical-evergreen botanical:font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          New Board
        </button>
      </div>
    </header>
  );
};
