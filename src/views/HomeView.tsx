import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Bot,
  Camera,
  ChevronDown,
  ChevronUp,
  CloudSun,
  Droplets,
  MapPin,
  Power,
  RefreshCw,
  Sprout,
  Thermometer,
  TrendingUp,
  Wind,
  X,
} from 'lucide-react';
import { PWAInstallButton } from '../components/PWAInstallButton';
import type {
  AppTab,
  DeviceState,
  FarmNewsItem,
  FarmerProfile,
  Language,
  SoilTelemetry,
  WeatherData,
} from '../types/farm';

interface HomeViewProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  profile: FarmerProfile;
  device: DeviceState;
  latestTelemetry: SoilTelemetry | null;
  weather: WeatherData | null;
  news: FarmNewsItem[];
  onNavigate: (tab: AppTab, options?: { openDiagnose?: boolean; prompt?: string }) => void;
  onTogglePump: () => void;
  onToggleMode: (mode: 'AUTO' | 'MANUAL') => void;
  onRefreshNews?: () => Promise<boolean>;
  isPumpBusy: boolean;
}

type FieldFilter = 'all' | 'sensors' | 'irrigation' | 'market' | 'guides';

export const HomeView: React.FC<HomeViewProps> = ({
  lang,
  onToggleLang,
  profile,
  device,
  latestTelemetry,
  weather,
  news,
  onNavigate,
  onTogglePump,
  onToggleMode,
  onRefreshNews,
  isPumpBusy,
}) => {
  const [weatherExpanded, setWeatherExpanded] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState<FarmNewsItem | null>(null);
  const [fieldFilter, setFieldFilter] = useState<FieldFilter>('all');
  const [refreshingNews, setRefreshingNews] = useState(false);

  const handleNewsRefresh = async () => {
    if (!onRefreshNews || refreshingNews) return;
    setRefreshingNews(true);
    try {
      await onRefreshNews();
    } finally {
      setRefreshingNews(false);
    }
  };

  const moisture = latestTelemetry ? latestTelemetry.soilMoisture : null;
  const ph = latestTelemetry ? latestTelemetry.ph : null;
  const ec = latestTelemetry ? latestTelemetry.ec : null;
  const airTemp = latestTelemetry ? (latestTelemetry.airTemperature ?? latestTelemetry.temperature) : null;
  const airHumidity = latestTelemetry ? latestTelemetry.humidity : null;
  const lowMoisture = moisture !== null && moisture < 25;
  const abnormalPh = ph !== null && (ph < 5.5 || ph > 7.5);

  const fieldCards = useMemo(
    () => [
      {
        id: 'card-tomato',
        category: 'irrigation' as const,
        image: '/src/assets/images/card_tomato_harvest_1795385818894.jpg',
        titleSw: 'Boresha Mavuno ya Nyanya',
        titleEn: 'Optimize Tomato Harvest',
        descSw: 'Fuatilia unyevu wa matone na pH kwenye vitalu vyako vya nyanya.',
        descEn: 'Implement drip irrigation schedules calibrated with live ESP32 soil readings.',
        action: () => onNavigate('monitor'),
      },
      {
        id: 'card-maize',
        category: 'sensors' as const,
        image: '/src/assets/images/card_maize_field_1795385819704.jpg',
        titleSw: 'Afya ya Mahindi & Udongo',
        titleEn: 'Healthy Maize Telemetry',
        descSw: 'Vipimo vya NPK, joto na unyevu wa shamba kwa wakati halisi.',
        descEn: 'Real-time NPK, EC salinity, and root-zone moisture diagnostics.',
        action: () => onNavigate('monitor'),
      },
      {
        id: 'card-hub',
        category: 'guides' as const,
        image: '/assets/aistudio/1781632170308_812cc8ee_812cc8ee.png',
        titleSw: 'Kituo cha Sola & Daktari AI',
        titleEn: 'Solar Hub & AI Crop Doctor',
        descSw: 'Piga picha ya jani au uliza mtaalamu wetu kuhusu wadudu na mbolea.',
        descEn: 'Scan crop leaves for instant diagnosis and automated agronomy care.',
        action: () => onNavigate('advisor', { openDiagnose: true }),
      },
      {
        id: 'card-market',
        category: 'market' as const,
        image: '/src/assets/images/aerial_farm_field_1795385818939.jpg',
        titleSw: 'Soko, Dawa & Madaktari',
        titleEn: 'Market, Agrovets & Doctors',
        descSw: 'Bei za mikoani, wauzaji wa dawa, madaktari shamba, na Jiji/Facebook.',
        descEn: 'Regional crop prices, certified agrovet medicines, and farm doctors.',
        action: () => onNavigate('market'),
      },
    ],
    [onNavigate]
  );

  const visibleCards = useMemo(() => {
    if (fieldFilter === 'all') return fieldCards;
    return fieldCards.filter((c) => c.category === fieldFilter);
  }, [fieldCards, fieldFilter]);

  const filterChips: Array<{ id: FieldFilter; sw: string; en: string }> = [
    { id: 'all', sw: 'Zote', en: 'All' },
    { id: 'sensors', sw: 'Vihisi', en: 'Sensors' },
    { id: 'irrigation', sw: 'Umwagiliaji', en: 'Irrigation' },
    { id: 'market', sw: 'Soko & Dawa', en: 'Market' },
    { id: 'guides', sw: 'Miongozo', en: 'Guides' },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Screen 2 Top Dark-Olive Forest Hero + Frosted Glass Weather Card */}
      <section className="rounded-3xl bg-gradient-to-br from-[#233519] via-[#344A24] to-[#4A632E] p-5 text-white shadow-sm sm:p-7">
        {/* Top Greeting & Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="shrink-0 rounded-full border border-white/25 p-0.5 transition-transform hover:scale-105"
              aria-label="Open Profile"
            >
              <img
                src={profile.avatar_url || '/assets/shamba-smart-logo.png'}
                alt={profile.name}
                referrerPolicy="no-referrer"
                className="h-11 w-11 rounded-full object-cover"
              />
            </button>
            <div>
              <p className="text-xs text-white/75">
                {lang === 'sw' ? `Habari, ${profile.name}` : `Hi, ${profile.name}`}
              </p>
              <h1 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
                {lang === 'sw' ? 'Karibu Tena Shambani!' : 'Welcome back!'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex items-center rounded-full border border-white/20 bg-white/10 p-0.5 backdrop-blur-md">
              <button
                type="button"
                onClick={() => onToggleLang('sw')}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                  lang === 'sw' ? 'bg-[#82C841] text-[#13200D]' : 'text-white/80 hover:text-white'
                }`}
              >
                SW
              </button>
              <button
                type="button"
                onClick={() => onToggleLang('en')}
                className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                  lang === 'en' ? 'bg-[#82C841] text-[#13200D]' : 'text-white/80 hover:text-white'
                }`}
              >
                EN
              </button>
            </div>
            <PWAInstallButton lang={lang} variant="hero" />
          </div>
        </div>

        {/* Frosted Glass Weather Card inside Dark Green Hero — exact Screen 2 geometry */}
        <div className="mt-5 rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-white/90">
              <MapPin className="h-3.5 w-3.5 text-[#82C841]" />
              <span>{weather?.location ?? `${profile.district}, ${profile.region}`}</span>
            </div>
            <CloudSun className="h-7 w-7 text-[#FDE047]" />
          </div>

          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-display text-4xl font-bold tracking-tight tabular-nums text-white sm:text-5xl">
                {weather?.current_temp ?? 27.4}°C
              </p>
              <p className="mt-1 text-xs text-white/75">
                {profile.primary_crop} · <span className="font-mono-tabular">{profile.acreage} {lang === 'sw' ? 'Ekari' : 'Acres'}</span>
              </p>
            </div>

            <div className="text-right">
              <p className="text-sm font-semibold text-white">
                {weather?.condition ?? 'Jua la Wastani'}
              </p>
              <button
                type="button"
                onClick={() => setWeatherExpanded((prev) => !prev)}
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#A5E663] hover:underline"
              >
                <span>{lang === 'sw' ? 'Utabiri wa Siku 5' : '5-Day Forecast'}</span>
                {weatherExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3 border-t border-white/15 pt-3.5 text-xs">
            <div>
              <p className="text-white/65">{lang === 'sw' ? 'Hewa (DHT22)' : 'Air RH (DHT22)'}</p>
              <p className="mt-0.5 font-mono-tabular text-sm font-bold text-white">
                {airHumidity !== null ? `${airHumidity}%` : '--'}
              </p>
            </div>
            <div>
              <p className="text-white/65">{lang === 'sw' ? 'Unyevu Udongo' : 'Soil Moisture'}</p>
              <p className="mt-0.5 font-mono-tabular text-sm font-bold text-[#A5E663]">
                {moisture !== null ? `${moisture}%` : '--'}
              </p>
            </div>
            <div>
              <p className="text-white/65">{lang === 'sw' ? 'Upepo' : 'Wind Speed'}</p>
              <p className="mt-0.5 inline-flex items-center gap-1 font-mono-tabular text-sm font-bold text-white">
                <Wind className="h-3.5 w-3.5 text-white/75" />
                {weather?.wind_speed ?? 14.2} km/h
              </p>
            </div>
          </div>

          {weatherExpanded && weather?.forecast && (
            <div className="mt-4 grid grid-cols-2 gap-2.5 border-t border-white/15 pt-4 sm:grid-cols-5">
              {weather.forecast.map((day) => (
                <div
                  key={day.date}
                  className="rounded-xl border border-white/15 bg-black/20 p-3 text-xs"
                >
                  <p className="font-semibold text-white">{day.dayLabel}</p>
                  <p className="mt-0.5 text-white/75">{day.condition}</p>
                  <p className="mt-2 font-mono-tabular text-sm font-bold text-[#A5E663]">
                    {day.tempMax}° / {day.tempMin}°C
                  </p>
                  <p className="mt-0.5 font-mono-tabular text-[11px] text-white/65">
                    {lang === 'sw' ? 'Mvua:' : 'Rain:'} {day.precipMm} mm
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Critical Soil Alert Banner if triggered */}
      {(lowMoisture || abnormalPh) && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 text-[#991B1B]">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
            <div>
              <p className="font-display text-sm font-bold text-[#991B1B]">
                {lang === 'sw' ? 'Tahadhari ya Vipimo vya Udongo' : 'Soil Threshold Alert'}
              </p>
              <p className="mt-0.5 text-xs text-[#7F1D1D]">
                {lowMoisture &&
                  (lang === 'sw'
                    ? `Unyevu umeshuka hadi ${moisture}% (chini ya 25%). `
                    : `Soil moisture dropped to ${moisture}% (below 25%). `)}
                {abnormalPh &&
                  (lang === 'sw'
                    ? `pH ya udongo ni ${ph} (nje ya 5.5–7.5).`
                    : `Soil pH is ${ph} (outside optimal 5.5–7.5 range).`)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {lowMoisture && !device.water_pump_enabled && (
              <button
                type="button"
                onClick={onTogglePump}
                disabled={isPumpBusy}
                className="rounded-full bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C]"
              >
                {lang === 'sw' ? 'Washa Pampu' : 'Start Pump'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onNavigate('advisor')}
              className="rounded-full border border-[#FCA5A5] bg-white px-4 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
            >
              {lang === 'sw' ? 'Uliza Daktari AI' : 'Ask AI'}
            </button>
          </div>
        </section>
      )}

      {/* Screen 2 Light Botanical Section: "My Fields" Filter Strip + Photo-Top Cards */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-xl font-bold text-[#182414]">
            {lang === 'sw' ? 'Mashamba & Huduma' : 'My Fields & Hub'}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate('monitor')}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#3C6A22] hover:underline whitespace-nowrap shrink-0"
          >
            <span>{lang === 'sw' ? 'Tazama Zote' : 'See All'}</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Category Filter Strip matching Screen 2 */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {filterChips.map((chip) => {
            const active = fieldFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => setFieldFilter(chip.id)}
                className={`rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[38px] ${
                  active
                    ? 'bg-[#82C841] text-[#13200D]'
                    : 'border border-[#E0E7DB] bg-white text-[#495943] hover:border-[#82C841]'
                }`}
              >
                {lang === 'sw' ? chip.sw : chip.en}
              </button>
            );
          })}
        </div>

        {/* Photo-Top Field Cards matching Screen 2 */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {visibleCards.map((card) => (
            <button
              key={card.id}
              type="button"
              onClick={card.action}
              className="group flex flex-col overflow-hidden rounded-3xl border border-[#E4EAE0] bg-white text-left shadow-xs transition-all hover:border-[#82C841] hover:shadow-md"
            >
              <div className="relative h-36 w-full overflow-hidden bg-[#E9EFE4]">
                <img
                  src={card.image}
                  alt={lang === 'sw' ? card.titleSw : card.titleEn}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="flex flex-1 flex-col justify-between p-4">
                <div>
                  <h3 className="font-display text-base font-bold text-[#182414] group-hover:text-[#3C6A22] transition-colors">
                    {lang === 'sw' ? card.titleSw : card.titleEn}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#586852]">
                    {lang === 'sw' ? card.descSw : card.descEn}
                  </p>
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Live Soil Telemetry Strip + ESP32 Pump Manager */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: ESP32 Smart Pump Controller & Sensor KPIs */}
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#182414]">
                  {lang === 'sw' ? 'Kidhibiti cha Pampu (ESP32 Hub)' : 'ESP32 Smart Irrigation Manager'}
                </h2>
                <p className="mt-1 text-xs text-[#586852]">
                  {device.is_claimed ? (
                    <>
                      {device.device_name} · <span className="font-mono-tabular">{device.serial_number}</span> ·{' '}
                      {lang === 'sw' ? 'Ilisasishwa' : 'Updated'}{' '}
                      <span className="font-mono-tabular">
                        {new Date(device.last_updated).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </>
                  ) : (
                    <span className="inline-flex flex-wrap items-center gap-2">
                      <span>
                        {lang === 'sw'
                          ? 'Hakuna Kifaa Kilichounganishwa'
                          : 'No ESP32 Device Paired'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('profile')}
                        className="font-semibold text-[#3C6A22] underline hover:text-[#24371B]"
                      >
                        {lang === 'sw' ? 'Unganisha Kifaa →' : 'Pair Device →'}
                      </button>
                    </span>
                  )}
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-full border border-[#E4EAE0] bg-[#F5F7F3] p-1">
                {(['AUTO', 'MANUAL'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onToggleMode(m)}
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                      device.mode === m
                        ? 'bg-[#24371B] text-white'
                        : 'text-[#586852] hover:text-[#182414]'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Live Soil & ESP32 DHT22 KPIs */}
            <div className="mt-5 grid grid-cols-3 gap-3">
              <div className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5">
                <div className="flex items-center justify-between text-[11px] text-[#586852]">
                  <span>{lang === 'sw' ? 'Unyevu' : 'Moisture'}</span>
                  <Droplets className="h-3.5 w-3.5 text-[#5EA827]" />
                </div>
                <p className="mt-1.5 font-mono-tabular text-xl font-bold text-[#182414] sm:text-2xl">
                  {moisture !== null ? `${moisture}%` : '--'}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5">
                <div className="flex items-center justify-between text-[11px] text-[#586852]">
                  <span>pH</span>
                  <Sprout className="h-3.5 w-3.5 text-[#0284C7]" />
                </div>
                <p className="mt-1.5 font-mono-tabular text-xl font-bold text-[#182414] sm:text-2xl">
                  {ph !== null ? ph : '--'}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5">
                <div className="flex items-center justify-between text-[11px] text-[#586852]">
                  <span>EC</span>
                  <Activity className="h-3.5 w-3.5 text-[#D97706]" />
                </div>
                <p className="mt-1.5 font-mono-tabular text-xl font-bold text-[#182414] sm:text-2xl">
                  {ec !== null ? ec : '--'}
                </p>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5">
                <div className="flex items-center justify-between text-[11px] text-[#586852]">
                  <span>{lang === 'sw' ? 'Joto Anga (DHT22)' : 'Air Temp (DHT22)'}</span>
                  <Thermometer className="h-3.5 w-3.5 text-[#E11D48]" />
                </div>
                <p className="mt-1.5 font-mono-tabular text-lg font-bold text-[#182414] sm:text-xl">
                  {airTemp !== null ? `${airTemp}°C` : '--'}
                </p>
              </div>
              <div className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5">
                <div className="flex items-center justify-between text-[11px] text-[#586852]">
                  <span>{lang === 'sw' ? 'Unyevu Hewa (DHT22)' : 'Air Humidity (DHT22)'}</span>
                  <Wind className="h-3.5 w-3.5 text-[#0284C7]" />
                </div>
                <p className="mt-1.5 font-mono-tabular text-lg font-bold text-[#182414] sm:text-xl">
                  {airHumidity !== null ? `${airHumidity}%` : '--'}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-[#E4EAE0] pt-4">
              <div className="text-sm">
                <p className="font-semibold text-[#182414]">
                  {device.water_pump_enabled
                    ? lang === 'sw'
                      ? 'Pampu ya Maji Imewashwa (Inamwagilia)'
                      : 'Water Pump Running (Irrigating)'
                    : lang === 'sw'
                      ? 'Pampu ya Maji Imezimwa'
                      : 'Water Pump Idle (Standby)'}
                </p>
                <p className="mt-0.5 text-xs text-[#586852]">
                  {device.mode === 'AUTO'
                    ? lang === 'sw'
                      ? 'AUTO huwasha pampu unyevu ukishuka <25% na kuzima ≥55%.'
                      : 'AUTO activates pump below 25% moisture and stops at ≥55%.'
                    : lang === 'sw'
                      ? 'MANUAL inategemea amri yako ya moja kwa moja.'
                      : 'MANUAL awaits direct farmer switch control.'}
                </p>
              </div>

              <button
                type="button"
                onClick={onTogglePump}
                disabled={isPumpBusy}
                className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition-colors min-h-[44px] whitespace-nowrap shrink-0 ${
                  device.water_pump_enabled
                    ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
                    : 'bg-[#82C841] text-[#13200D] hover:bg-[#72B634]'
                }`}
              >
                <Power className="h-4 w-4" />
                <span>
                  {device.water_pump_enabled
                    ? lang === 'sw'
                      ? 'Zima Pampu'
                      : 'Turn Off'
                    : lang === 'sw'
                      ? 'Washa Pampu'
                      : 'Turn On'}
                </span>
              </button>
            </div>
          </div>

          {/* Fast Shortcuts Bar */}
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('advisor', { openDiagnose: true })}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#E4EAE0] bg-white p-3.5 text-center shadow-xs hover:border-[#82C841] min-h-[78px]"
            >
              <Camera className="h-5 w-5 text-[#3C6A22]" />
              <span className="text-xs font-semibold text-[#182414]">
                {lang === 'sw' ? 'Pima Zao' : 'Scan Leaf'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('advisor')}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#E4EAE0] bg-white p-3.5 text-center shadow-xs hover:border-[#82C841] min-h-[78px]"
            >
              <Bot className="h-5 w-5 text-[#3C6A22]" />
              <span className="text-xs font-semibold text-[#182414]">
                {lang === 'sw' ? 'Daktari AI' : 'AI Doctor'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('market')}
              className="flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-[#E4EAE0] bg-white p-3.5 text-center shadow-xs hover:border-[#82C841] min-h-[78px]"
            >
              <TrendingUp className="h-5 w-5 text-[#3C6A22]" />
              <span className="text-xs font-semibold text-[#182414]">
                {lang === 'sw' ? 'Masoko' : 'Markets'}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Habari za Kilimo */}
        <div className="rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs sm:p-6 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E4EAE0] pb-4">
            <h2 className="font-display text-lg font-bold text-[#182414]">
              {lang === 'sw' ? 'Habari za Kilimo' : 'Agricultural Bulletins'}
            </h2>
            <div className="flex items-center gap-2.5 shrink-0">
              {onRefreshNews && (
                <button
                  type="button"
                  onClick={handleNewsRefresh}
                  disabled={refreshingNews}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-1.5 text-xs font-semibold text-[#182414] transition-colors hover:border-[#82C841] disabled:opacity-60 whitespace-nowrap shrink-0"
                  aria-label={lang === 'sw' ? 'Sasisha Habari' : 'Refresh Bulletins'}
                >
                  <RefreshCw className={`h-3.5 w-3.5 text-[#3C6A22] ${refreshingNews ? 'animate-spin' : ''}`} />
                  <span>
                    {refreshingNews
                      ? lang === 'sw'
                        ? 'Inasasisha...'
                        : 'Refreshing...'
                      : lang === 'sw'
                        ? 'Sasisha'
                        : 'Refresh'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('guides')}
                className="text-xs font-semibold text-[#3C6A22] hover:underline whitespace-nowrap shrink-0"
              >
                {lang === 'sw' ? 'Miongozo Yote' : 'All Guides'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-[#E4EAE0]">
            {news.map((item) => (
              <article key={item.id} className="py-4 first:pt-3 last:pb-0">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#7C8C76]">
                  <span className="font-semibold text-[#3C6A22]">{item.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.publisher}</span>
                  <span aria-hidden="true">·</span>
                  <span>{item.time_ago}</span>
                </div>
                <h3 className="mt-1.5 font-display text-sm font-bold leading-snug text-[#182414]">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-[#586852]">{item.summary}</p>
                <button
                  type="button"
                  onClick={() => setSelectedArticle(item)}
                  className="mt-2.5 text-xs font-semibold text-[#3C6A22] hover:underline"
                >
                  {lang === 'sw' ? 'Soma Maelezo Kamili →' : 'Read Full Brief →'}
                </button>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Article Reader Modal */}
      {selectedArticle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-3xl border border-[#E4EAE0] bg-white p-6 text-[#182414] shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#586852]">
                <span className="font-semibold text-[#3C6A22]">{selectedArticle.category}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedArticle.publisher}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedArticle.time_ago}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                className="p-1.5 text-[#586852] hover:text-[#182414]"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h3 className="mt-3 font-display text-xl font-bold text-[#182414]">
              {selectedArticle.title}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[#586852]">{selectedArticle.body}</p>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#E4EAE0] pt-4">
              <button
                type="button"
                onClick={() => {
                  const title = selectedArticle.title;
                  setSelectedArticle(null);
                  onNavigate('advisor', {
                    prompt:
                      lang === 'sw'
                        ? `Nielezee zaidi kuhusu: ${title}`
                        : `Tell me more practical steps regarding: ${title}`,
                  });
                }}
                className="rounded-full bg-[#82C841] px-4 py-2 text-xs font-bold text-[#13200D] hover:bg-[#72B634]"
              >
                {lang === 'sw' ? 'Uliza Daktari wa Shamba' : 'Ask AI Advisor'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedArticle(null)}
                className="rounded-full border border-[#E4EAE0] px-4 py-2 text-xs font-semibold text-[#182414] hover:bg-[#F5F7F3]"
              >
                {lang === 'sw' ? 'Funga' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
