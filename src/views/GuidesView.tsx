import React, { useState } from 'react';
import { Bot, Bug, Droplets, Sprout } from 'lucide-react';
import { CROP_GUIDES } from '../data/guidesData';
import type { AppTab, Language } from '../types/farm';

interface GuidesViewProps {
  lang: Language;
  onNavigate: (tab: AppTab, options?: { prompt?: string }) => void;
}

export const GuidesView: React.FC<GuidesViewProps> = ({ lang, onNavigate }) => {
  const [selectedId, setSelectedId] = useState(CROP_GUIDES[0].id);
  const guide = CROP_GUIDES.find((g) => g.id === selectedId) ?? CROP_GUIDES[0];

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-[#233519] via-[#344A24] to-[#4A632E] p-5 text-white shadow-sm sm:p-6">
        <h1 className="font-display text-2xl font-bold text-white">
          {lang === 'sw' ? 'Miongozo ya Kilimo Bora & Mazao' : 'Agronomy & Crop Category Guides'}
        </h1>
        <p className="mt-1 text-xs text-white/80">
          {lang === 'sw'
            ? 'Viwango sahihi vya udongo, ratiba za mbolea, na udhibiti wa wadudu kwa mazao makuu.'
            : 'Target soil parameters, fertilizer schedules, and integrated pest management playbooks.'}
        </p>

        {/* Category Selector Tabs */}
        <div className="mt-4 flex flex-wrap gap-2">
          {CROP_GUIDES.map((g) => {
            const active = g.id === guide.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedId(g.id)}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                  active
                    ? 'bg-[#82C841] text-[#13200D]'
                    : 'border border-white/20 bg-white/10 text-white/85 hover:bg-white/20'
                }`}
              >
                {lang === 'sw' ? g.titleSw : g.titleEn}
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Guide Detail */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <div className="rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs sm:p-6">
            <h2 className="font-display text-xl font-bold text-[#182414]">
              {lang === 'sw' ? guide.titleSw : guide.titleEn}
            </h2>
            <p className="mt-1 text-sm text-[#586852]">
              {lang === 'sw' ? guide.subtitleSw : guide.subtitleEn}
            </p>

            {/* Target Soil Metrics */}
            <div className="mt-5 grid grid-cols-1 gap-3 border-t border-[#E4EAE0] pt-5 sm:grid-cols-3">
              <div>
                <p className="text-xs text-[#7C8C76]">{lang === 'sw' ? 'pH Lengwa' : 'Target pH'}</p>
                <p className="mt-1 font-mono-tabular text-lg font-bold text-[#3C6A22]">
                  {guide.optimalPh}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#7C8C76]">{lang === 'sw' ? 'Unyevu Bora' : 'Target Moisture'}</p>
                <p className="mt-1 font-mono-tabular text-lg font-bold text-[#182414]">
                  {guide.optimalMoisture}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#7C8C76]">{lang === 'sw' ? 'Kiwango cha EC' : 'Target EC'}</p>
                <p className="mt-1 font-mono-tabular text-lg font-bold text-[#182414]">
                  {guide.optimalEc}
                </p>
              </div>
            </div>

            <div className="mt-4 flex items-start gap-2.5 border-t border-[#E4EAE0] pt-4 text-xs text-[#586852]">
              <Sprout className="mt-0.5 h-4 w-4 shrink-0 text-[#5EA827]" />
              <span>
                <strong className="text-[#182414]">
                  {lang === 'sw' ? 'Nafasi ya Kupanda: ' : 'Spacing: '}
                </strong>
                {lang === 'sw' ? guide.spacingSw : guide.spacingEn}
              </span>
            </div>
          </div>

          {/* Fertilizer Regime Table */}
          <div className="rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs sm:p-6">
            <div className="flex items-center gap-2">
              <Droplets className="h-4.5 w-4.5 text-[#5EA827]" />
              <h3 className="font-display text-base font-bold text-[#182414]">
                {lang === 'sw' ? 'Ratiba ya Mbolea & Matunzo' : 'Fertilizer & Management Schedule'}
              </h3>
            </div>

            <div className="mt-4 divide-y divide-[#E4EAE0]">
              {guide.fertilizerSchedule.map((row, idx) => (
                <div key={idx} className="py-3.5 first:pt-1 last:pb-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-display text-sm font-semibold text-[#182414]">
                      {lang === 'sw' ? row.stageSw : row.stageEn}
                    </span>
                    <span className="text-xs font-semibold text-[#3C6A22]">
                      {lang === 'sw' ? row.timingSw : row.timingEn}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#586852]">
                    {lang === 'sw' ? row.inputSw : row.inputEn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Pests & Diseases + AI Action */}
        <div className="space-y-6 lg:col-span-5">
          <div className="rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs sm:p-6">
            <div className="flex items-center gap-2">
              <Bug className="h-4.5 w-4.5 text-[#D97706]" />
              <h3 className="font-display text-base font-bold text-[#182414]">
                {lang === 'sw' ? 'Wadudu & Magonjwa (IPM)' : 'Pest & Disease Control (IPM)'}
              </h3>
            </div>

            <div className="mt-4 divide-y divide-[#E4EAE0]">
              {guide.pestsAndDiseases.map((pest) => (
                <div key={pest.name} className="py-4 first:pt-1 last:pb-0">
                  <h4 className="font-display text-sm font-bold text-[#182414]">{pest.name}</h4>
                  <p className="mt-1.5 text-xs text-[#586852]">
                    <strong className="text-[#182414]">
                      {lang === 'sw' ? 'Dalili: ' : 'Symptoms: '}
                    </strong>
                    {lang === 'sw' ? pest.symptomSw : pest.symptomEn}
                  </p>
                  <p className="mt-1.5 text-xs text-[#586852]">
                    <strong className="text-[#3C6A22]">
                      {lang === 'sw' ? 'Udhibiti: ' : 'Control: '}
                    </strong>
                    {lang === 'sw' ? pest.controlSw : pest.controlEn}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-6 border-t border-[#E4EAE0] pt-5">
              <button
                type="button"
                onClick={() =>
                  onNavigate('advisor', {
                    prompt: lang === 'sw' ? guide.advisorPromptSw : guide.advisorPromptEn,
                  })
                }
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#82C841] py-3 text-sm font-bold text-[#13200D] transition-colors hover:bg-[#72B634] min-h-[44px]"
              >
                <Bot className="h-4 w-4" />
                <span>
                  {lang === 'sw' ? 'Uliza Daktari kuhusu Zao Hili' : 'Ask AI Agronomist About This Crop'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};
