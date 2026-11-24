import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Calendar,
  Check,
  Copy,
  ExternalLink,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Stethoscope,
} from 'lucide-react';
import type {
  AgriProduct,
  AppTab,
  DoctorVisitRequest,
  FarmDoctor,
  Language,
  MarketPrice,
} from '../types/farm';

interface MarketViewProps {
  lang: Language;
  marketPrices: MarketPrice[];
  agriProducts: AgriProduct[];
  farmDoctors: FarmDoctor[];
  doctorRequests: DoctorVisitRequest[];
  onRefreshMarket?: () => Promise<boolean>;
  onSubmitProduct: (entry: {
    name: string;
    category: 'Medicine' | 'Fertilizer' | 'Seeds' | 'Equipment';
    description: string;
    unit: string;
    price_tzs: number;
    seller_name: string;
    region: string;
    phone: string;
  }) => Promise<void>;
  onBookDoctor: (payload: {
    doctor_id: string;
    issue_summary: string;
    preferred_date: string;
  }) => Promise<void>;
  onNavigate: (tab: AppTab, options?: { prompt?: string }) => void;
}

type MarketSubTab = 'prices' | 'products' | 'doctors' | 'external';

export const MarketView: React.FC<MarketViewProps> = ({
  lang,
  marketPrices,
  agriProducts,
  farmDoctors,
  doctorRequests,
  onRefreshMarket,
  onSubmitProduct,
  onBookDoctor,
  onNavigate,
}) => {
  const [subTab, setSubTab] = useState<MarketSubTab>('prices');
  const [search, setSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('All');
  const [prodCatFilter, setProdCatFilter] = useState<'All' | AgriProduct['category']>('All');
  const [refreshingMarket, setRefreshingMarket] = useState(false);

  // Product / Medicine seller form state
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodCat, setProdCat] = useState<AgriProduct['category']>('Medicine');
  const [prodDesc, setProdDesc] = useState('');
  const [prodUnit, setProdUnit] = useState('Pakiti 100g');
  const [prodPrice, setProdPrice] = useState('');
  const [prodSeller, setProdSeller] = useState('');
  const [prodRegion, setProdRegion] = useState('Dodoma');
  const [prodPhone, setProdPhone] = useState('');

  // Farm doctor booking state
  const [bookingDoctor, setBookingDoctor] = useState<FarmDoctor | null>(null);
  const [issueSummary, setIssueSummary] = useState('');
  const [preferredDate, setPreferredDate] = useState(new Date().toISOString().slice(0, 10));
  const [bookingDone, setBookingDone] = useState<string | null>(null);

  // External market query & social post builder
  const [extQuery, setExtQuery] = useState('kilimo');
  const [extLocation, setExtLocation] = useState('Tanzania, Dodoma');
  const [extPrice, setExtPrice] = useState('88000');
  const [extPhone, setExtPhone] = useState('+255 754 ***');
  const [copiedPlatform, setCopiedPlatform] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);

  const regions = useMemo(() => {
    const unique = Array.from(new Set(marketPrices.map((p) => p.region)));
    return ['All', ...unique];
  }, [marketPrices]);

  const filteredPrices = useMemo(() => {
    return marketPrices.filter((item) => {
      const matchesRegion = regionFilter === 'All' || item.region === regionFilter;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        item.crop.toLowerCase().includes(q) ||
        item.variety.toLowerCase().includes(q) ||
        item.region.toLowerCase().includes(q) ||
        item.market_name.toLowerCase().includes(q);
      return matchesRegion && matchesSearch;
    });
  }, [marketPrices, regionFilter, search]);

  const filteredProducts = useMemo(() => {
    return agriProducts.filter((p) => {
      const matchesCat = prodCatFilter === 'All' || p.category === prodCatFilter;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.seller_name.toLowerCase().includes(q) ||
        p.region.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [agriProducts, prodCatFilter, search]);

  const filteredDoctors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return farmDoctors;
    return farmDoctors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.specialty.toLowerCase().includes(q) ||
        d.region.toLowerCase().includes(q) ||
        d.clinic_name.toLowerCase().includes(q)
    );
  }, [farmDoctors, search]);

  const handleRefreshPrices = async () => {
    if (!onRefreshMarket || refreshingMarket) return;
    setRefreshingMarket(true);
    try {
      await onRefreshMarket();
    } finally {
      setRefreshingMarket(false);
    }
  };

  const handleProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numPrice = Number(prodPrice);
    if (!prodName.trim() || !Number.isFinite(numPrice) || numPrice <= 0) return;
    setSubmitting(true);
    await onSubmitProduct({
      name: prodName.trim(),
      category: prodCat,
      description: prodDesc.trim() || 'Bidhaa bora ya kilimo.',
      unit: prodUnit.trim() || 'Kipimo 1',
      price_tzs: numPrice,
      seller_name: prodSeller.trim() || 'Muuzaji wa Shamba Smart',
      region: prodRegion.trim() || 'Dodoma',
      phone: prodPhone.trim() || '+255 754 ***',
    });
    setProdName('');
    setProdDesc('');
    setProdPrice('');
    setProdSeller('');
    setProdPhone('');
    setSubmitting(false);
    setShowAddProduct(false);
  };

  const handleDoctorBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingDoctor || !issueSummary.trim()) return;
    setSubmitting(true);
    await onBookDoctor({
      doctor_id: bookingDoctor.id,
      issue_summary: issueSummary.trim(),
      preferred_date: preferredDate,
    });
    setBookingDone(
      lang === 'sw'
        ? `Miadi na ${bookingDoctor.name} imethibitishwa kwa tarehe ${preferredDate}.`
        : `Appointment with ${bookingDoctor.name} confirmed for ${preferredDate}.`
    );
    setBookingDoctor(null);
    setIssueSummary('');
    setSubmitting(false);
  };

  const copyListingForPlatform = async (platform: string) => {
    const cleanTag = extQuery.replace(/[\s,]+/g, '').toLowerCase() || 'kilimo';
    const caption =
      lang === 'sw'
        ? `SHAMBA SMART SOKO\nBidhaa: ${extQuery || 'kilimo'}\nEneo: ${extLocation}\nBei: TZS ${Number(extPrice || 0).toLocaleString()}\nMawasiliano: ${extPhone}\n#${cleanTag} #ShambaSmart #Dodoma #Tanzania`
        : `SHAMBA SMART MARKET\nItem: ${extQuery || 'kilimo'}\nLocation: ${extLocation}\nPrice: TZS ${Number(extPrice || 0).toLocaleString()}\nContact: ${extPhone}\n#${cleanTag} #ShambaSmart #Dodoma #Tanzania`;
    try {
      await navigator.clipboard.writeText(caption);
      setCopiedPlatform(platform);
      setTimeout(() => setCopiedPlatform(null), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const cleanKeyword = extQuery.trim() || 'kilimo';
  const fbAndGoogleKeyword =
    cleanKeyword.toLowerCase() === 'kilimo' ? 'agricultural products' : cleanKeyword;
  const locLower = extLocation.trim().toLowerCase();

  // Map Tanzanian locations to explicit Facebook Marketplace city slugs
  // so Marketplace stays anchored in Tanzania rather than the server IP region.
  const fbCitySlug = locLower.includes('dar')
    ? 'dar-es-salaam'
    : locLower.includes('arusha')
      ? 'arusha'
      : locLower.includes('mwanza')
        ? 'mwanza'
        : locLower.includes('mbeya')
          ? 'mbeya'
          : locLower.includes('morogoro')
            ? 'morogoro'
            : locLower.includes('tanga')
              ? 'tanga'
              : locLower.includes('iringa')
                ? 'iringa'
                : locLower.includes('moshi') || locLower.includes('kilimanjaro')
                  ? 'moshi'
                  : locLower.includes('zanzibar')
                    ? 'zanzibar'
                    : 'dodoma';

  // Jiji.co.tz uses /search?query=... across Tanzania (region+query slugs without category return 404).
  const jijiBrowseUrl = `https://jiji.co.tz/search?query=${encodeURIComponent(cleanKeyword)}`;

  const googleLocation = locLower.includes('tanzania')
    ? extLocation.trim()
    : [extLocation.trim(), 'Tanzania'].filter(Boolean).join(', ');
  const googleSearchQuery = [fbAndGoogleKeyword, googleLocation].filter(Boolean).join(' ');

  const externalChannels = [
    {
      id: 'jiji',
      name: 'Jiji Tanzania',
      descSw: `Tafuta wanunuzi na wauzaji wa "${cleanKeyword}" Tanzania (${extLocation}) kwenye Jiji.co.tz.`,
      descEn: `Browse and post "${cleanKeyword}" listings in Tanzania (${extLocation}) on Jiji.co.tz.`,
      browseUrl: jijiBrowseUrl,
      postUrl: 'https://jiji.co.tz/add-advert.html',
    },
    {
      id: 'facebook',
      name: 'Facebook Marketplace',
      descSw: `Fungua soko la Tanzania (${fbCitySlug.replace(/-/g, ' ')}) kwa neno "${fbAndGoogleKeyword}" moja kwa moja kwenye Facebook Marketplace.`,
      descEn: `Search Tanzania (${fbCitySlug.replace(/-/g, ' ')}) listings for "${fbAndGoogleKeyword}" directly on Facebook Marketplace.`,
      browseUrl: `https://www.facebook.com/marketplace/${fbCitySlug}/search/?query=${encodeURIComponent(fbAndGoogleKeyword)}`,
      postUrl: 'https://www.facebook.com/marketplace/create/item',
    },
    {
      id: 'instagram',
      name: 'Instagram Kilimo',
      descSw: 'Tangaza kilimo, pembejeo, mavuno na bidhaa za dawa kwa wateja wa Tanzania kwenye Instagram.',
      descEn: 'Showcase farming products, harvests, and agro-inputs on Instagram Tanzania.',
      browseUrl: `https://www.instagram.com/explore/tags/${encodeURIComponent(
        cleanKeyword.replace(/[\s,]+/g, '').toLowerCase() || 'kilimo'
      )}/`,
      postUrl: 'https://www.instagram.com/',
    },
    {
      id: 'google',
      name: 'Google Market & Search',
      descSw: `Linganisha bei za "${fbAndGoogleKeyword}" na wauzaji wa Tanzania (${googleLocation}) kwenye Google.`,
      descEn: `Search live prices for "${fbAndGoogleKeyword}" and sellers in ${googleLocation} on Google.`,
      browseUrl: `https://www.google.com/search?gl=tz&cr=countryTZ&tbm=shop&q=${encodeURIComponent(googleSearchQuery)}`,
      postUrl: `https://www.google.com/search?gl=tz&cr=countryTZ&q=${encodeURIComponent(googleSearchQuery)}`,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Dark Forest Hero Header with 4 Sub-Tabs */}
      <section className="rounded-3xl bg-gradient-to-br from-[#233519] via-[#344A24] to-[#4A632E] p-5 text-white shadow-sm sm:p-6">
        <h1 className="font-display text-2xl font-bold text-white">
          {lang === 'sw' ? 'Soko la Kilimo & Huduma' : 'Agricultural Marketplace & Hub'}
        </h1>
        <p className="mt-1 text-xs text-white/80">
          {lang === 'sw'
            ? 'Bei za mazao, wauzaji wa dawa na pembejeo, madaktari wa shamba, na masoko ya nje.'
            : 'Crop prices, agrovet medicine sellers, certified farm doctors, and external market links.'}
        </p>

        {/* Sub-Tabs */}
        <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-2xl border border-white/15 bg-black/20 p-1 sm:inline-flex sm:flex-wrap sm:rounded-full">
          {(
            [
              { id: 'prices', sw: 'Bei za Mazao', en: 'Crop Prices' },
              { id: 'products', sw: 'Dawa & Bidhaa', en: 'Products & Meds' },
              { id: 'doctors', sw: 'Madaktari Shamba', en: 'Farm Doctors' },
              { id: 'external', sw: 'Masoko ya Nje', en: 'External Markets' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`rounded-xl sm:rounded-full px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap min-h-[40px] ${
                subTab === t.id
                  ? 'bg-[#82C841] text-[#13200D]'
                  : 'text-white/80 hover:text-white'
              }`}
            >
              {lang === 'sw' ? t.sw : t.en}
            </button>
          ))}
        </div>
      </section>

      {/* Shared Search + Contextual Action Bar */}
      {subTab !== 'external' && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C8C76]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                subTab === 'prices'
                  ? lang === 'sw'
                    ? 'Tafuta zao, soko au mkoa...'
                    : 'Search crop, market, or region...'
                  : subTab === 'products'
                    ? lang === 'sw'
                      ? 'Tafuta dawa, mbolea, mbegu...'
                      : 'Search medicine, fertilizer, seeds...'
                    : lang === 'sw'
                      ? 'Tafuta daktari au utaalamu...'
                      : 'Search doctor or specialty...'
              }
              className="w-full rounded-full border border-[#DCE4D7] bg-white py-2.5 pl-10 pr-4 text-sm text-[#182414] placeholder:text-[#7C8C76] shadow-xs focus:border-[#82C841] focus:outline-none"
            />
          </div>

          {subTab === 'prices' && onRefreshMarket && (
            <button
              type="button"
              onClick={handleRefreshPrices}
              disabled={refreshingMarket}
              className="inline-flex items-center justify-center gap-2 rounded-full border border-[#DCE4D7] bg-white px-5 py-2.5 text-xs font-bold text-[#182414] shadow-xs transition-colors hover:border-[#82C841] disabled:opacity-60 min-h-[44px] whitespace-nowrap"
            >
              <RefreshCw className={`h-4 w-4 text-[#3C6A22] ${refreshingMarket ? 'animate-spin' : ''}`} />
              <span>
                {refreshingMarket
                  ? lang === 'sw'
                    ? 'Inasasisha Bei...'
                    : 'Refreshing...'
                  : lang === 'sw'
                    ? 'Sasisha Bei'
                    : 'Refresh Prices'}
              </span>
            </button>
          )}

          {subTab === 'products' && (
            <button
              type="button"
              onClick={() => setShowAddProduct((prev) => !prev)}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-[#82C841] px-5 py-2.5 text-xs font-bold text-[#13200D] shadow-xs hover:bg-[#72B634] min-h-[44px] whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>{lang === 'sw' ? 'Uza Bidhaa / Dawa' : 'List Agri-Product'}</span>
            </button>
          )}
        </div>
      )}

      {/* TAB 1: CROP PRICES */}
      {subTab === 'prices' && (
        <div className="space-y-4">

          {/* Region Chips */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {regions.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRegionFilter(r)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  regionFilter === r
                    ? 'bg-[#24371B] text-white'
                    : 'border border-[#E0E7DB] bg-white text-[#495943] hover:border-[#82C841]'
                }`}
              >
                {r === 'All' ? (lang === 'sw' ? 'Mikoa Yote' : 'All Regions') : r}
              </button>
            ))}
          </div>

          {/* Mobile Stacked Cards */}
          <div className="space-y-3 md:hidden">
            {filteredPrices.map((item) => (
              <div key={item.id} className="rounded-2xl border border-[#E4EAE0] bg-white p-4 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-bold text-[#182414]">{item.crop}</p>
                    <p className="mt-0.5 text-xs text-[#586852]">
                      {item.variety} · {item.unit}
                    </p>
                  </div>
                  <p className="font-mono-tabular text-base font-bold text-[#2E7D32]">
                    TZS {item.price_tzs.toLocaleString()}
                  </p>
                </div>
                <div className="mt-3 flex items-center justify-between border-t border-[#E4EAE0] pt-2.5 text-xs text-[#586852]">
                  <span>
                    {item.region} · {item.market_name}
                  </span>
                  <span
                    className={`font-semibold ${
                      item.trend === 'up'
                        ? 'text-[#2E7D32]'
                        : item.trend === 'down'
                          ? 'text-[#B45309]'
                          : 'text-[#586852]'
                    }`}
                  >
                    {item.trend === 'up'
                      ? lang === 'sw'
                        ? 'Inapanda'
                        : 'Rising'
                      : item.trend === 'down'
                        ? lang === 'sw'
                          ? 'Inashuka'
                          : 'Falling'
                        : lang === 'sw'
                          ? 'Imara'
                          : 'Stable'}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden rounded-3xl border border-[#E4EAE0] bg-white shadow-xs md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E4EAE0] text-xs text-[#7C8C76]">
                  <th className="py-3.5 px-5 font-medium">{lang === 'sw' ? 'Zao & Aina' : 'Crop & Variety'}</th>
                  <th className="py-3.5 px-4 font-medium">{lang === 'sw' ? 'Mkoa / Soko' : 'Region / Market'}</th>
                  <th className="py-3.5 px-4 font-medium">{lang === 'sw' ? 'Kipimo' : 'Unit'}</th>
                  <th className="py-3.5 px-4 text-right font-medium">{lang === 'sw' ? 'Bei (TZS)' : 'Price (TZS)'}</th>
                  <th className="py-3.5 px-5 text-right font-medium">{lang === 'sw' ? 'Mwenendo' : 'Trend'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4EAE0]">
                {filteredPrices.map((item) => {
                  const diffPct =
                    item.previous_price_tzs > 0
                      ? Math.round(
                          ((item.price_tzs - item.previous_price_tzs) / item.previous_price_tzs) * 100
                        )
                      : 0;
                  return (
                    <tr key={item.id} className="hover:bg-[#F8FAF6]">
                      <td className="py-3.5 px-5">
                        <p className="font-display font-semibold text-[#182414]">{item.crop}</p>
                        <p className="text-xs text-[#586852]">{item.variety}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="text-[#182414]">{item.region}</p>
                        <p className="text-xs text-[#7C8C76]">{item.market_name}</p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#586852]">{item.unit}</td>
                      <td className="py-3.5 px-4 text-right font-mono-tabular font-bold text-[#182414]">
                        {item.price_tzs.toLocaleString()}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {item.trend === 'up' ? (
                          <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-semibold text-[#2E7D32]">
                            <ArrowUpRight className="h-3.5 w-3.5" />
                            {lang === 'sw' ? 'Inapanda' : 'Up'} +{Math.abs(diffPct)}%
                          </span>
                        ) : item.trend === 'down' ? (
                          <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-semibold text-[#B45309]">
                            <ArrowDownRight className="h-3.5 w-3.5" />
                            {lang === 'sw' ? 'Inashuka' : 'Down'} -{Math.abs(diffPct)}%
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 font-mono-tabular text-xs font-medium text-[#586852]">
                            <Minus className="h-3.5 w-3.5" />
                            {lang === 'sw' ? 'Imara' : 'Stable'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: AGRICULTURE PRODUCTS & MEDICINE SELLERS */}
      {subTab === 'products' && (
        <div className="space-y-5">
          {showAddProduct && (
            <form
              onSubmit={handleProductSubmit}
              className="rounded-3xl border border-[#E4EAE0] bg-white p-5 space-y-4 shadow-xs"
            >
              <h2 className="font-display text-base font-bold text-[#182414]">
                {lang === 'sw' ? 'Tangaza Dawa, Mbolea au Vifaa vya Kilimo' : 'List Agri-Product or Medicine'}
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  placeholder={lang === 'sw' ? 'Jina la Bidhaa / Dawa *' : 'Product / Medicine Name *'}
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  className="rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
                <select
                  value={prodCat}
                  onChange={(e) => setProdCat(e.target.value as AgriProduct['category'])}
                  className="rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                >
                  <option value="Medicine">{lang === 'sw' ? 'Dawa (Mimea & Mifugo)' : 'Medicine'}</option>
                  <option value="Fertilizer">{lang === 'sw' ? 'Mbolea' : 'Fertilizer'}</option>
                  <option value="Seeds">{lang === 'sw' ? 'Mbegu Bora' : 'Seeds'}</option>
                  <option value="Equipment">{lang === 'sw' ? 'Vifaa & Umwagiliaji' : 'Equipment'}</option>
                </select>
                <input
                  type="text"
                  placeholder={lang === 'sw' ? 'Kipimo (mf. Chupa 100ml)' : 'Unit (e.g. 100ml)'}
                  value={prodUnit}
                  onChange={(e) => setProdUnit(e.target.value)}
                  className="rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
                <input
                  type="number"
                  required
                  min="500"
                  placeholder={lang === 'sw' ? 'Bei (TZS) *' : 'Price (TZS) *'}
                  value={prodPrice}
                  onChange={(e) => setProdPrice(e.target.value)}
                  className="rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={lang === 'sw' ? 'Jina la Duka / Muuzaji' : 'Agrovet / Seller Name'}
                  value={prodSeller}
                  onChange={(e) => setProdSeller(e.target.value)}
                  className="rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
                <input
                  type="text"
                  placeholder={lang === 'sw' ? 'Simu ya Muuzaji' : 'Seller Phone'}
                  value={prodPhone}
                  onChange={(e) => setProdPhone(e.target.value)}
                  className="rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
              </div>
              <input
                type="text"
                placeholder={lang === 'sw' ? 'Maelezo mafupi ya matumizi' : 'Short usage description'}
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                className="w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowAddProduct(false)}
                  className="rounded-full border border-[#DCE4D7] px-4 py-2 text-xs font-semibold text-[#586852]"
                >
                  {lang === 'sw' ? 'Ghairi' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#82C841] px-5 py-2 text-xs font-bold text-[#13200D]"
                >
                  {lang === 'sw' ? 'Hifadhi Bidhaa' : 'Publish Product'}
                </button>
              </div>
            </form>
          )}

          {/* Category Filter */}
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {(
              [
                { id: 'All', sw: 'Zote', en: 'All' },
                { id: 'Medicine', sw: 'Dawa (Agrovet)', en: 'Medicines' },
                { id: 'Fertilizer', sw: 'Mbolea', en: 'Fertilizers' },
                { id: 'Seeds', sw: 'Mbegu', en: 'Seeds' },
                { id: 'Equipment', sw: 'Vifaa', en: 'Equipment' },
              ] as const
            ).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setProdCatFilter(c.id)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  prodCatFilter === c.id
                    ? 'bg-[#24371B] text-white'
                    : 'border border-[#E0E7DB] bg-white text-[#495943] hover:border-[#82C841]'
                }`}
              >
                {lang === 'sw' ? c.sw : c.en}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {filteredProducts.map((p) => (
              <article
                key={p.id}
                className="flex flex-col justify-between rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#7C8C76]">
                    <span className="font-semibold text-[#3C6A22]">{p.category}</span>
                    <span>{p.region}</span>
                  </div>
                  <h3 className="mt-2 font-display text-base font-bold text-[#182414]">{p.name}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#586852]">{p.description}</p>
                </div>

                <div className="mt-4 border-t border-[#E4EAE0] pt-3.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-xs text-[#586852]">{p.unit}</span>
                    <span className="font-mono-tabular text-lg font-bold text-[#182414]">
                      TZS {p.price_tzs.toLocaleString()}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-medium text-[#586852]">{p.seller_name}</p>
                  <div className="mt-3 flex gap-2">
                    <a
                      href={`tel:${p.phone.replace(/\s+/g, '')}`}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#82C841] py-2.5 text-xs font-bold text-[#13200D] hover:bg-[#72B634] min-h-[42px]"
                    >
                      <Phone className="h-3.5 w-3.5" />
                      <span>{lang === 'sw' ? 'Piga Simu' : 'Call Seller'}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate('advisor', {
                          prompt:
                            lang === 'sw'
                              ? `Nielekeze kipimo na usalama wa kutumia ${p.name} shambani.`
                              : `Explain dosage and safety guidelines for ${p.name}.`,
                        })
                      }
                      className="flex items-center justify-center gap-1.5 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-3.5 py-2.5 text-xs font-semibold text-[#182414] hover:border-[#82C841] min-h-[42px]"
                    >
                      <Bot className="h-3.5 w-3.5 text-[#3C6A22]" />
                      <span>{lang === 'sw' ? 'Matumizi' : 'Usage'}</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: FARM DOCTORS (AGRONOMISTS & VETERINARY) */}
      {subTab === 'doctors' && (
        <div className="space-y-5">
          {bookingDone && (
            <div className="rounded-2xl border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-xs font-semibold text-[#166534]">
              {bookingDone}
            </div>
          )}

          {bookingDoctor && (
            <form
              onSubmit={handleDoctorBooking}
              className="rounded-3xl border border-[#82C841] bg-white p-5 space-y-4 shadow-sm"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-[#182414]">
                  {lang === 'sw'
                    ? `Omba Ushauri / Ziara: ${bookingDoctor.name}`
                    : `Book Consultation: ${bookingDoctor.name}`}
                </h2>
                <button
                  type="button"
                  onClick={() => setBookingDoctor(null)}
                  className="text-xs font-semibold text-[#586852] hover:text-[#182414]"
                >
                  {lang === 'sw' ? 'Funga' : 'Close'}
                </button>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="block text-xs text-[#586852] sm:col-span-2">
                  {lang === 'sw' ? 'Eleza Tatizo la Zao au Mifugo *' : 'Describe Crop or Livestock Issue *'}
                  <input
                    type="text"
                    required
                    value={issueSummary}
                    onChange={(e) => setIssueSummary(e.target.value)}
                    placeholder={
                      lang === 'sw'
                        ? 'Mfano: Majani ya nyanya yanakauka pembeni...'
                        : 'e.g. Tomato leaves curling and yellowing...'
                    }
                    className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                  />
                </label>
                <label className="block text-xs text-[#586852]">
                  {lang === 'sw' ? 'Tarehe Pendekezwa' : 'Preferred Date'}
                  <input
                    type="date"
                    value={preferredDate}
                    onChange={(e) => setPreferredDate(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                  />
                </label>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-full bg-[#82C841] px-5 py-2.5 text-xs font-bold text-[#13200D]"
                >
                  {lang === 'sw' ? 'Thibitisha Miadi' : 'Confirm Appointment'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filteredDoctors.map((doc) => (
              <article
                key={doc.id}
                className="flex flex-col justify-between rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-[#7C8C76]">
                    <span className="font-semibold text-[#3C6A22]">{doc.role}</span>
                    <span>{doc.region}</span>
                  </div>
                  <h3 className="mt-2 font-display text-lg font-bold text-[#182414]">{doc.name}</h3>
                  <p className="mt-1 text-xs font-medium text-[#586852]">{doc.clinic_name}</p>
                  <p className="mt-2 text-xs leading-relaxed text-[#3B4B36]">{doc.specialty}</p>
                </div>

                <div className="mt-4 border-t border-[#E4EAE0] pt-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[#586852]">{lang === 'sw' ? 'Ada ya Ushauri' : 'Consult Fee'}</span>
                    <span className="font-mono-tabular font-bold text-[#182414]">
                      TZS {doc.fee_tzs.toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBookingDoctor(doc);
                        setBookingDone(null);
                      }}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#82C841] py-2.5 px-3 text-xs font-bold text-[#13200D] hover:bg-[#72B634] min-h-[42px]"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>{lang === 'sw' ? 'Omba Ziara' : 'Book Visit'}</span>
                    </button>
                    <a
                      href={`tel:${doc.phone.replace(/\s+/g, '')}`}
                      className="flex items-center justify-center gap-1.5 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-4 py-2.5 text-xs font-semibold text-[#182414] hover:border-[#82C841] min-h-[42px]"
                    >
                      <Phone className="h-3.5 w-3.5 text-[#3C6A22]" />
                      <span>{lang === 'sw' ? 'Piga Simu' : 'Call'}</span>
                    </a>
                  </div>
                </div>
              </article>
            ))}
          </div>

          {doctorRequests.length > 0 && (
            <div className="rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs">
              <div className="flex items-center gap-2 text-sm font-bold text-[#182414]">
                <Stethoscope className="h-4 w-4 text-[#3C6A22]" />
                <span>{lang === 'sw' ? 'Miadi Yako ya Madaktari' : 'Your Scheduled Consultations'}</span>
              </div>
              <div className="mt-3 divide-y divide-[#E4EAE0]">
                {doctorRequests.map((req) => (
                  <div key={req.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                    <div>
                      <p className="font-semibold text-[#182414]">{req.doctor_name}</p>
                      <p className="text-[#586852]">{req.issue_summary}</p>
                    </div>
                    <div className="font-mono-tabular font-semibold text-[#2E7D32]">
                      {req.preferred_date} · {req.status}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: EXTERNAL MARKET CONNECTIONS (JIJI, FACEBOOK, INSTAGRAM, GOOGLE MARKET) */}
      {subTab === 'external' && (
        <div className="space-y-6">
          <div className="rounded-3xl border border-[#E4EAE0] bg-white p-5 space-y-4 shadow-xs">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-4.5 w-4.5 text-[#3C6A22]" />
              <h2 className="font-display text-base font-bold text-[#182414]">
                {lang === 'sw'
                  ? 'Andaa Tangazo & Tafuta Kwenye Masoko ya Nje'
                  : 'External Marketplace Listing & Search Connector'}
              </h2>
            </div>
            <p className="text-xs text-[#586852]">
              {lang === 'sw'
                ? 'Chuja kwa maneno muhimu (chaguo-msingi: kilimo) na eneo (Tanzania, Dodoma) kutafuta wauzaji/wanunuzi au kunakili tangazo.'
                : 'Filter by keyword (default: kilimo) and location (Tanzania, Dodoma) to search buyers/suppliers or copy a ready listing.'}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-xs text-[#586852]">
                {lang === 'sw' ? 'Neno la Kichujio (Filter Word)' : 'Filter Keyword'}
                <input
                  type="text"
                  value={extQuery}
                  onChange={(e) => setExtQuery(e.target.value)}
                  placeholder="kilimo"
                  className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
              </label>
              <label className="text-xs text-[#586852]">
                {lang === 'sw' ? 'Eneo (Location)' : 'Location'}
                <input
                  type="text"
                  value={extLocation}
                  onChange={(e) => setExtLocation(e.target.value)}
                  placeholder="Tanzania, Dodoma"
                  className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
              </label>
              <label className="text-xs text-[#586852]">
                {lang === 'sw' ? 'Bei Pendekezwa (TZS)' : 'Asking Price (TZS)'}
                <input
                  type="number"
                  value={extPrice}
                  onChange={(e) => setExtPrice(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
              </label>
              <label className="text-xs text-[#586852]">
                {lang === 'sw' ? 'Simu ya Mawasiliano' : 'Seller Phone'}
                <input
                  type="text"
                  value={extPhone}
                  onChange={(e) => setExtPhone(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] font-semibold text-[#586852]">
                {lang === 'sw' ? 'Vichujio vya Haraka:' : 'Quick Filters:'}
              </span>
              {[
                'kilimo',
                'agricultural products',
                'pembejeo za kilimo',
                'mbolea na mbegu',
                'dawa za mimea',
                'umwagiliaji wa matone',
                'mahindi na nyanya',
              ].map((kw) => {
                const isActive = extQuery.trim().toLowerCase() === kw.toLowerCase();
                return (
                  <button
                    key={kw}
                    type="button"
                    onClick={() => setExtQuery(kw)}
                    className={`rounded-full px-3 py-1 text-[11px] font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#24371B] text-white'
                        : 'border border-[#DCE4D7] bg-[#F8FAF6] text-[#495943] hover:border-[#82C841]'
                    }`}
                  >
                    {kw}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {externalChannels.map((ch) => (
              <div
                key={ch.id}
                className="flex flex-col justify-between rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs"
              >
                <div>
                  <h3 className="font-display text-lg font-bold text-[#182414]">{ch.name}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#586852]">
                    {lang === 'sw' ? ch.descSw : ch.descEn}
                  </p>
                </div>

                <div className="mt-5 flex flex-wrap gap-2 border-t border-[#E4EAE0] pt-4">
                  <a
                    href={ch.browseUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#82C841] px-3.5 py-2.5 text-xs font-bold text-[#13200D] hover:bg-[#72B634] min-h-[42px] whitespace-nowrap"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{lang === 'sw' ? 'Fungua Soko' : 'Browse Live'}</span>
                  </a>

                  <a
                    href={ch.postUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-4 py-2.5 text-xs font-semibold text-[#182414] hover:border-[#82C841] min-h-[42px] whitespace-nowrap"
                  >
                    <span>{lang === 'sw' ? 'Weka Tangazo' : 'Post Ad'}</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => copyListingForPlatform(ch.id)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#DCE4D7] bg-white px-3.5 py-2.5 text-xs font-semibold text-[#586852] hover:text-[#182414] min-h-[42px]"
                  >
                    {copiedPlatform === ch.id ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[#2E7D32]" />
                        <span className="text-[#2E7D32]">{lang === 'sw' ? 'Imenakiliwa' : 'Copied'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>{lang === 'sw' ? 'Nakili' : 'Copy'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Video ya Mfumo wa Shamba Smart (Moved from Profile to Soko Page) */}
      <section className="grid grid-cols-1 gap-6 rounded-3xl border border-[#E4EAE0] bg-white p-5 shadow-xs sm:p-6 lg:grid-cols-12 lg:items-center">
        <div className="space-y-2.5 lg:col-span-5">
          <p className="text-xs font-semibold text-[#3C6A22]">
            DBTTC Dodoma · Farmers Hope
          </p>
          <h2 className="font-display text-lg font-bold text-[#182414] sm:text-xl">
            {lang === 'sw' ? 'Video ya Mfumo wa Shamba Smart' : 'Field Hub & Drip Irrigation Demo'}
          </h2>
          <p className="text-xs leading-relaxed text-[#586852] sm:text-sm">
            {lang === 'sw'
              ? 'Tazama jinsi mfumo wa ESP32, umeme wa jua, na umwagiliaji wa matone unavyofanya kazi shambani pamoja na vifaa vinavyouzwa hapa Sokoni.'
              : 'Watch the solar-powered ESP32 relay hub and automated precision drip irrigation lines featured in our Soko equipment catalog.'}
          </p>
        </div>
        <div className="lg:col-span-7">
          <video
            controls
            playsInline
            preload="metadata"
            className="w-full rounded-2xl border border-[#E4EAE0] bg-[#182414]"
          >
            <source
              src="/assets/aistudio/gemini_generated_video_fc8e74e1_ba9c5b34_ba9c5b34.mp4"
              type="video/mp4"
            />
          </video>
        </div>
      </section>
    </div>
  );
};
