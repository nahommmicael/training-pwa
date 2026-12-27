import { SlidingSegmentedControl } from '../ui/SlidingSegmentedControl';
import React from 'react';
import { BarChart3, Dumbbell, SlidersHorizontal, type LucideIcon } from 'lucide-react';
import { useI18n } from '../../i18n';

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
  const { m, language } = useI18n();
  const label = language === 'en' ? 'Main navigation' : 'Hauptbereiche';
  const tabs: Array<{
    id: AppTab;
    label: string;
    icon: LucideIcon;
  }> = [
    {
      id: 'training',
      label: hasActiveWorkout ? m.tabs.active : m.tabs.training,
      icon: Dumbbell,
    },
    { id: 'progress', label: m.tabs.progress === 'Verlauf' ? 'Fortschritt' : m.tabs.progress, icon: BarChart3 },
    { id: 'plan', label: m.tabs.plan, icon: SlidersHorizontal },
  ];

  const activeIndex = Math.max(
    0,
    tabs.findIndex((t) => t.id === activeTab),
  );

  return (
    <nav
      aria-label={label}
      className="fixed left-0 right-0 bottom-[max(12px,var(--safe-bottom))] z-30 flex justify-center px-3 pointer-events-none"
      style={{ touchAction: 'manipulation' }}
    >
      <SlidingSegmentedControl
        allowDrag={false}
        index={activeIndex}
        count={3}
        label={label}
        role="tablist"
        className="relative pointer-events-auto grid w-full max-w-[356px] grid-cols-3 rounded-full border border-white/[0.10] bg-[rgba(18,20,26,0.84)] p-1 backdrop-blur-[22px] shadow-[0_12px_32px_rgba(0,0,0,0.52),inset_0_1px_0_rgba(255,255,255,0.08)]"
        pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full"
        pillStyle={{
                backgroundColor: 'rgba(var(--app-action-rgb, 10, 132, 255), 0.18)',
            boxShadow:
              'inset 0 1px 0 rgba(var(--app-action-rgb, 10, 132, 255), 0.30)',
          }}>
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                onChange(tab.id);
              }}
              className={`relative z-10 flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-2.5 max-[360px]:px-1 max-[360px]:gap-1 transition-colors active:scale-[0.96] ${
                isActive ? 'text-white' : 'text-ink-secondary hover:text-white/85'
              }`}
            >
              <div className="relative flex items-center">
                <Icon
                  className="h-[17px] w-[17px] max-[360px]:h-[15px] max-[360px]:w-[15px] transition-colors"
                  style={isActive ? { color: 'var(--app-action, #0A84FF)' } : undefined}
                  strokeWidth={isActive ? 2.15 : 1.75}
                />
                {tab.id === 'training' && hasActiveWorkout && (
                  <span className="absolute -top-0.5 -right-1.5 h-2 w-2 rounded-full bg-accent-green shadow-[0_0_8px_#30D158]" />
                )}
              </div>
              <span
                className={`text-[12.5px] max-[360px]:text-[11.5px] tracking-tight truncate ${
                  isActive ? 'font-semibold text-white' : 'font-medium'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </SlidingSegmentedControl>
    </nav>
  );
};
