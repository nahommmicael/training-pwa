import React from 'react';
import { BarChart3, Dumbbell, SlidersHorizontal, type LucideIcon } from 'lucide-react';

export type AppTab = 'training' | 'progress' | 'plan';

interface BottomTabBarProps {
  activeTab: AppTab;
  hasActiveWorkout: boolean;
  onChange: (tab: AppTab) => void;
}

export const BottomTabBar: React.FC<BottomTabBarProps> = ({
  activeTab,
  hasActiveWorkout,
  onChange,
}) => {
  const tabs: Array<{
    id: AppTab;
    label: string;
    icon: LucideIcon;
  }> = [
    { id: 'training', label: hasActiveWorkout ? 'Aktiv' : 'Training', icon: Dumbbell },
    { id: 'progress', label: 'Verlauf', icon: BarChart3 },
    { id: 'plan', label: 'Plan & Daten', icon: SlidersHorizontal },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-30 frosted-bar border-t border-white/[0.06] pb-safe">
      <div className="mx-auto grid max-w-md grid-cols-3 h-[56px]">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onChange(tab.id)}
              className={`relative flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${
                isActive ? 'text-white' : 'text-ink-secondary'
              }`}
            >
              <div className="relative">
                <Icon
                  className={`h-[21px] w-[21px] transition-colors ${
                    isActive ? 'text-accent-blue' : ''
                  }`}
                  strokeWidth={isActive ? 2.15 : 1.75}
                />
                {tab.id === 'training' && hasActiveWorkout && (
                  <span className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-accent-green shadow-[0_0_8px_#30D158]" />
                )}
              </div>
              <span
                className={`text-[11px] font-medium tracking-tight ${
                  isActive ? 'text-accent-blue' : ''
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
