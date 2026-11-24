import React from 'react';
import {
  Home,
  Activity,
  TrendingUp,
  Bot,
  BookOpen,
  User,
} from 'lucide-react';
import type { AppTab, Language } from '../types/farm';

interface HeaderNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  lang: Language;
  farmerName: string;
  avatarUrl?: string;
}

export const HeaderNav: React.FC<HeaderNavProps> = ({
  activeTab,
  onSelectTab,
  lang,
  farmerName,
  avatarUrl,
}) => {
  const navItems: Array<{ id: AppTab; labelSw: string; labelEn: string }> = [
    { id: 'home', labelSw: 'Nyumbani', labelEn: 'Home' },
    { id: 'monitor', labelSw: 'Monitor', labelEn: 'Monitor' },
    { id: 'market', labelSw: 'Soko', labelEn: 'Market' },
    { id: 'advisor', labelSw: 'Daktari AI', labelEn: 'AI Advisor' },
    { id: 'guides', labelSw: 'Miongozo', labelEn: 'Guides' },
  ];

  const mobileItems: Array<{
    id: AppTab;
    labelSw: string;
    labelEn: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'home', labelSw: 'Nyumbani', labelEn: 'Home', icon: Home },
    { id: 'monitor', labelSw: 'Monitor', labelEn: 'Monitor', icon: Activity },
    { id: 'market', labelSw: 'Soko', labelEn: 'Market', icon: TrendingUp },
    { id: 'advisor', labelSw: 'Daktari AI', labelEn: 'AI', icon: Bot },
    { id: 'guides', labelSw: 'Miongozo', labelEn: 'Guides', icon: BookOpen },
  ];

  return (
    <>
      {/* Desktop & Mobile Top Header — Strict 3-Zone Contract */}
      <header className="sticky top-0 z-40 border-b border-[#E4EAE0] bg-[#FFFFFF]/95 backdrop-blur-md">
        <div className="mx-auto flex h-13 md:h-16 max-w-7xl items-center justify-between gap-4 md:gap-8 px-4 sm:px-6 lg:px-8">
          {/* Zone 1: Single Brand Title with New Logo */}
          <button
            type="button"
            onClick={() => onSelectTab('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#82C841] rounded-md"
          >
            <img
              src="/assets/shamba-smart-logo.png"
              alt="Shamba Smart"
              referrerPolicy="no-referrer"
              className="h-8 w-8 md:h-9 md:w-9 rounded-full object-cover border border-[#DCE4D7]"
            />
            <span className="font-display text-base md:text-lg font-bold tracking-tight text-[#182414] whitespace-nowrap shrink-0">
              Shamba Smart
            </span>
          </button>

          {/* Zone 2: 5 Clean Single-Line Nav Links */}
          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`relative py-2 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#82C841] ${
                    active
                      ? 'text-[#24371B] font-bold'
                      : 'text-[#586852] hover:text-[#182414]'
                  }`}
                >
                  {lang === 'sw' ? item.labelSw : item.labelEn}
                  {active && (
                    <span className="absolute bottom-0 left-0 right-0 h-0.5 rounded-full bg-[#82C841]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action (Farmer Biography / Profile) */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 md:px-4 md:py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] md:min-h-[40px] ${
                activeTab === 'profile'
                  ? 'bg-[#82C841] text-[#13200D]'
                  : 'bg-[#24371B] text-white hover:bg-[#324B26]'
              }`}
            >
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={farmerName}
                  className="h-5 w-5 rounded-full object-cover border border-white/30"
                />
              ) : (
                <User className="h-3.5 w-3.5" />
              )}
              <span className="max-w-[100px] truncate">{farmerName.split(' ')[0]}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Floating Dark-Forest Capsule Bottom Dock — matches UI mockup silhouette */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-3 left-3 right-3 z-40 mx-auto grid h-15 max-w-md grid-cols-5 items-center rounded-full border border-white/15 bg-[#1F2F17]/95 px-2 shadow-xl backdrop-blur-lg md:hidden"
      >
        {mobileItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className="flex min-h-[44px] flex-col items-center justify-center gap-0.5 transition-colors"
            >
              <span
                className={`flex h-7 w-9 items-center justify-center rounded-full transition-colors ${
                  active ? 'bg-[#82C841] text-[#13200D]' : 'text-white/75 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
              <span
                className={`text-[10px] font-medium tracking-tight whitespace-nowrap ${
                  active ? 'text-[#82C841] font-semibold' : 'text-white/75'
                }`}
              >
                {lang === 'sw' ? item.labelSw : item.labelEn}
              </span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
