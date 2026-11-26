import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronsRight, CloudCheck, Loader2, Lock, Mail, MapPin, Phone, ShieldCheck, Sprout, User, X } from 'lucide-react';
import { PrivacyPolicyModal } from '../components/PrivacyPolicyModal';
import { getAuthenticatedSupabaseClient, getSupabaseBrowserClient } from '../services/supabaseClient';
import type { AuthUser, Language } from '../types/farm';

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = 8000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, errorMessage: string): Promise<T> {
  let timer: number | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = window.setTimeout(() => reject(new Error(errorMessage)), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

async function safeReadJson<T extends Record<string, unknown>>(
  res: Response
): Promise<{ data: T | null; rawText: string }> {
  const rawText = await res.text();
  if (!rawText.trim()) {
    return { data: null, rawText: '' };
  }
  try {
    return { data: JSON.parse(rawText) as T, rawText };
  } catch {
    return { data: null, rawText };
  }
}

interface LoginViewProps {
  lang: Language;
  onToggleLang: (lang: Language) => void;
  onAuthSuccess: (token: string, user: AuthUser) => void;
}

export const LoginView: React.FC<LoginViewProps> = ({
  lang,
  onToggleLang,
  onAuthSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regRegion, setRegRegion] = useState('Dodoma');
  const [regDistrict, setRegDistrict] = useState('Dodoma Mjini');
  const [regAcreage, setRegAcreage] = useState('2.5');
  const [regPrimaryCrop, setRegPrimaryCrop] = useState('');
  const [regSoilType, setRegSoilType] = useState('Tifutifu ya Kichanga (Sandy Loam)');
  const [regIrrigationType, setRegIrrigationType] = useState('Solar Drip Irrigation (ESP32)');
  const [regPassword, setRegPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestSignUp, setSuggestSignUp] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [supabaseReady, setSupabaseReady] = useState(false);
  const [bgFailed, setBgFailed] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [showAuthPanel, setShowAuthPanel] = useState(false);
  const authCardRef = useRef<HTMLDivElement | null>(null);
  const identifierInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void getSupabaseBrowserClient().then(({ configured }) => {
      setSupabaseReady(configured);
    });
  }, []);

  useEffect(() => {
    if (!showAuthPanel) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showPrivacy && !loading) {
        setShowAuthPanel(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAuthPanel, showPrivacy, loading]);

  const handleGetStarted = () => {
    setShowAuthPanel(true);
    setTimeout(() => {
      identifierInputRef.current?.focus();
    }, 150);
  };

  type MandatoryFarmerProfilePayload = {
    name: string;
    email: string;
    phone: string;
    region: string;
    district: string;
    acreage: number;
    primary_crop: string;
    soil_type: string;
    irrigation_type: string;
  };

  const saveFarmerProfileToSupabase = async (
    accessToken: string,
    farmerDetails: MandatoryFarmerProfilePayload,
    fallbackUserId?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const authedClient = await getAuthenticatedSupabaseClient(accessToken);
    if (!authedClient) {
      return { ok: false, error: 'Supabase client unavailable' };
    }
    const { data: userCheck } = await authedClient.auth.getUser(accessToken);
    const authUid = userCheck.user?.id || fallbackUserId;
    if (!authUid) {
      return { ok: false, error: 'Authenticated auth.uid() unavailable' };
    }
    const row = {
      user_id: authUid,
      name: farmerDetails.name,
      email: farmerDetails.email,
      phone: farmerDetails.phone,
      region: farmerDetails.region,
      district: farmerDetails.district,
      acreage: farmerDetails.acreage,
      primary_crop: farmerDetails.primary_crop,
      soil_type: farmerDetails.soil_type,
      irrigation_type: farmerDetails.irrigation_type,
    };

    let { error } = await authedClient
      .from('farmers')
      .upsert(row, { onConflict: 'user_id' });

    if (error && /no unique|exclusion constraint|42P10/i.test(error.message || '')) {
      const { data: existing } = await authedClient
        .from('farmers')
        .select('user_id')
        .eq('user_id', authUid)
        .maybeSingle();
      if (existing) {
        ({ error } = await authedClient.from('farmers').update(row).eq('user_id', authUid));
      } else {
        ({ error } = await authedClient.from('farmers').insert(row));
      }
    }

    if (error) {
      return { ok: false, error: error.message };
    }
    return { ok: true };
  };

  const bridgeSupabaseSession = async (
    accessToken: string,
    profilePayload?: MandatoryFarmerProfilePayload
  ): Promise<{ ok: boolean; error?: string; farmerSaved?: boolean; farmerError?: string }> => {
    const res = await fetchWithTimeout(
      '/api/auth/supabase-session',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          access_token: accessToken,
          ...(profilePayload ? { profile: profilePayload } : {}),
        }),
      },
      12000
    );
    const { data } = await safeReadJson<{
      token?: string;
      user?: AuthUser;
      error?: string;
      farmerSaved?: boolean;
      farmerError?: string;
    }>(res);
    if (!res.ok || !data?.token || !data?.user) {
      return {
        ok: false,
        error:
          data?.error ||
          (lang === 'sw'
            ? `Seva ya uthibitisho ilirudisha hitilafu (HTTP ${res.status}).`
            : `Session verification failed (HTTP ${res.status}).`),
      };
    }
    onAuthSuccess(data.token, data.user);
    return { ok: true, farmerSaved: data.farmerSaved, farmerError: data.farmerError };
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setSuggestSignUp(false);
    setNotice(null);
    setLoading(true);
    try {
      const cleanIdentifier = identifier.trim();
      let supabaseAuthAttempted = false;
      let supabaseAuthErrorMsg = '';

      if (cleanIdentifier.includes('@')) {
        try {
          const { client } = await withTimeout(
            getSupabaseBrowserClient(),
            4000,
            'Auth config timeout'
          );
          if (client) {
            supabaseAuthAttempted = true;
            const { data: sbData, error: sbErr } = await withTimeout(
              client.auth.signInWithPassword({
                email: cleanIdentifier,
                password,
              }),
              8000,
              lang === 'sw' ? 'Muda wa kuingia umekwisha.' : 'Sign in timed out.'
            );
            if (!sbErr && sbData.session?.access_token) {
              const meta = (sbData.user?.user_metadata ?? {}) as Record<string, unknown>;
              const metaAcreage = Number(meta.acreage);
              if (
                typeof meta.name === 'string' &&
                meta.name.trim() &&
                typeof meta.primary_crop === 'string' &&
                meta.primary_crop.trim()
              ) {
                const authedClient = await getAuthenticatedSupabaseClient(sbData.session.access_token);
                const authUid = sbData.user?.id || sbData.session.user?.id;
                if (authedClient && authUid) {
                  const { data: existingFarmer } = await authedClient
                    .from('farmers')
                    .select('user_id')
                    .eq('user_id', authUid)
                    .maybeSingle();
                  if (!existingFarmer) {
                    await saveFarmerProfileToSupabase(
                      sbData.session.access_token,
                      {
                        name: meta.name.trim(),
                        email: (sbData.user?.email || cleanIdentifier).toLowerCase(),
                        phone: (typeof meta.phone === 'string' && meta.phone.trim()) || '',
                        region: (typeof meta.region === 'string' && meta.region.trim()) || 'Dodoma',
                        district:
                          (typeof meta.district === 'string' && meta.district.trim()) ||
                          `${(typeof meta.region === 'string' && meta.region.trim()) || 'Dodoma'} Mjini`,
                        acreage: Number.isFinite(metaAcreage) && metaAcreage > 0 ? metaAcreage : 2.5,
                        primary_crop: meta.primary_crop.trim(),
                        soil_type:
                          (typeof meta.soil_type === 'string' && meta.soil_type.trim()) ||
                          'Tifutifu ya Kichanga (Sandy Loam)',
                        irrigation_type:
                          (typeof meta.irrigation_type === 'string' && meta.irrigation_type.trim()) ||
                          'Solar Drip Irrigation (ESP32)',
                      },
                      authUid
                    );
                  }
                }
              }
              const bridged = await bridgeSupabaseSession(sbData.session.access_token);
              if (bridged.ok) return;
              setError(
                bridged.error ||
                  (lang === 'sw'
                    ? 'Imeshindikana kuanzisha kikao cha Shamba Smart kwenye seva.'
                    : 'Failed to establish farm session on the server.')
              );
              return;
            }
            if (sbErr) {
              supabaseAuthErrorMsg = sbErr.message || '';
              if (/email not confirmed/i.test(supabaseAuthErrorMsg)) {
                setError(
                  lang === 'sw'
                    ? 'Barua pepe bado haijathibitishwa. Tafadhali kagua kikasha chako na uthibitishe kabla ya kuingia.'
                    : 'Your email address has not been confirmed yet. Please confirm your email first before signing in.'
                );
                return;
              }
            }
          }
        } catch {
          // Allow checking local registered account fallback only
        }
      }

      const res = await fetchWithTimeout(
        '/api/auth/login',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: cleanIdentifier, password }),
        },
        8000
      );
      const { data } = await safeReadJson<{
        token?: string;
        user?: AuthUser;
        code?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.token || !data?.user) {
        const isNotFound = res.status === 404 && data?.code === 'ACCOUNT_NOT_FOUND';
        if (isNotFound) {
          setSuggestSignUp(true);
          setError(
            supabaseAuthAttempted && cleanIdentifier.includes('@')
              ? lang === 'sw'
                ? 'Barua pepe hii haijasajiliwa au nenosiri si sahihi. Ikiwa bado hujajisajili, tafadhali Fungua Akaunti (Sign Up) kwanza.'
                : 'No registered account matched this email and password. If you have not registered yet, please Sign Up / Create Account first.'
              : data?.error ||
                  (lang === 'sw'
                    ? 'Akaunti hii haijasajiliwa. Tafadhali Fungua Akaunti (Sign Up) kwanza.'
                    : 'Account not found. Please Sign Up / Register first.')
          );
        } else {
          setError(
            data?.error ||
              supabaseAuthErrorMsg ||
              (lang === 'sw'
                ? `Imeshindikana kuingia (HTTP ${res.status}).`
                : `Sign in failed (HTTP ${res.status}).`)
          );
        }
      } else {
        onAuthSuccess(data.token, data.user);
      }
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setError(
        isTimeout
          ? lang === 'sw'
            ? 'Muda wa kuunganisha umekwisha. Tafadhali jaribu tena.'
            : 'Connection timed out. Please try again.'
          : lang === 'sw'
            ? 'Hitilafu ya mtandao.'
            : 'Network connection error.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setSuggestSignUp(false);
    setNotice(null);

    const cleanName = regName.trim();
    const cleanPhone = regPhone.trim();
    const cleanEmail = regEmail.trim().toLowerCase();
    const cleanRegion = regRegion.trim();
    const cleanDistrict = regDistrict.trim();
    const parsedAcreage = Number(regAcreage);
    const cleanCrop = regPrimaryCrop.trim();
    const cleanSoilType = regSoilType.trim();
    const cleanIrrigationType = regIrrigationType.trim();

    if (
      !cleanName ||
      !cleanPhone ||
      !cleanEmail ||
      !cleanRegion ||
      !cleanDistrict ||
      !Number.isFinite(parsedAcreage) ||
      parsedAcreage <= 0 ||
      !cleanCrop ||
      !cleanSoilType ||
      !cleanIrrigationType
    ) {
      setError(
        lang === 'sw'
          ? 'Tafadhali jaza taarifa zote za lazima za mkulima (Jina, Simu, Barua Pepe, Mkoa, Wilaya, Ekari, Mazao, Udongo, na Umwagiliaji).'
          : 'Please complete all required farmer details (Name, Phone, Email, Region, District, Acreage, Primary Crops, Soil Type, and Irrigation Type).'
      );
      return;
    }
    if (regPassword.length < 6) {
      setError(
        lang === 'sw'
          ? 'Nenosiri lazima liwe na angalau herufi 6.'
          : 'Password must be at least 6 characters.'
      );
      return;
    }

    const mandatoryFarmerDetails = {
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      region: cleanRegion,
      district: cleanDistrict,
      acreage: Number(parsedAcreage.toFixed(2)),
      primary_crop: cleanCrop,
      soil_type: cleanSoilType,
      irrigation_type: cleanIrrigationType,
    };

    setLoading(true);
    try {
      let supabaseHandled = false;
      try {
        const { client } = await withTimeout(
          getSupabaseBrowserClient(),
          4000,
          'Auth config timeout'
        );
        if (client) {
          supabaseHandled = true;
          const { data: sbData, error: sbErr } = await withTimeout(
            client.auth.signUp({
              email: cleanEmail,
              password: regPassword,
              options: {
                data: mandatoryFarmerDetails,
              },
            }),
            8000,
            lang === 'sw' ? 'Muda wa usajili umekwisha.' : 'Registration timed out.'
          );
          if (sbErr) {
            const alreadyExists = /already registered|already exists/i.test(sbErr.message || '');
            setError(
              alreadyExists
                ? lang === 'sw'
                  ? 'Barua pepe hii tayari imesajiliwa. Tafadhali ingia (Sign In).'
                  : 'This email is already registered. Please switch to Sign In.'
                : sbErr.message || (lang === 'sw' ? 'Usajili umeshindikana.' : 'Registration failed.')
            );
            return;
          }
          if (sbData.session?.access_token) {
            const directSave = await saveFarmerProfileToSupabase(
              sbData.session.access_token,
              mandatoryFarmerDetails,
              sbData.session.user?.id || sbData.user?.id
            );

            const bridged = await bridgeSupabaseSession(
              sbData.session.access_token,
              mandatoryFarmerDetails
            );
            if (bridged.ok) return;
            if (!directSave.ok) {
              setError(
                lang === 'sw'
                  ? `Akaunti imeundwa lakini kuhifadhi wasifu wa Supabase kulishindwa: ${directSave.error}`
                  : `Account created, but saving profile to Supabase farmers failed: ${directSave.error}`
              );
              return;
            }
            setError(
              bridged.error ||
                (lang === 'sw'
                  ? 'Akaunti na wasifu zimeundwa, lakini kuanzisha kikao cha seva kulishindikana. Tafadhali ingia (Sign In).'
                  : 'Account created, but starting the server session failed. Please Sign In.')
            );
            return;
          } else if (sbData.user && !sbData.session) {
            setNotice(
              lang === 'sw'
                ? 'Akaunti imeundwa kwenye Supabase. Thibitisha barua pepe yako kisha ingia; taarifa zako zitahifadhiwa moja kwa moja.'
                : 'Account created! Please confirm your email address, then sign in to complete saving your farmer profile.'
            );
            setMode('login');
            setIdentifier(cleanEmail);
            return;
          }
        }
      } catch (sbCatchErr) {
        if (supabaseHandled) {
          setError(
            sbCatchErr instanceof Error
              ? sbCatchErr.message
              : lang === 'sw'
                ? 'Usajili wa wingu umeshindikana.'
                : 'Cloud registration failed.'
          );
          return;
        }
      }

      const res = await fetchWithTimeout(
        '/api/auth/register',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...mandatoryFarmerDetails,
            password: regPassword,
          }),
        },
        8000
      );
      const { data } = await safeReadJson<{
        token?: string;
        user?: AuthUser;
        error?: string;
      }>(res);
      if (!res.ok || !data?.token || !data?.user) {
        setError(
          data?.error ||
            (lang === 'sw'
              ? `Usajili umeshindikana (HTTP ${res.status}).`
              : `Registration failed (HTTP ${res.status}).`)
        );
      } else {
        onAuthSuccess(data.token, data.user);
      }
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setError(
        isTimeout
          ? lang === 'sw'
            ? 'Muda wa usajili umekwisha. Tafadhali jaribu tena.'
            : 'Registration timed out. Please try again.'
          : lang === 'sw'
            ? 'Hitilafu ya mtandao.'
            : 'Network connection error.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async () => {
    if (loading) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await fetchWithTimeout('/api/auth/demo', { method: 'POST' }, 8000);
      const { data } = await safeReadJson<{
        token?: string;
        user?: AuthUser;
        error?: string;
      }>(res);
      if (!res.ok || !data?.token || !data?.user) {
        setError(
          data?.error ||
            (lang === 'sw'
              ? `Imeshindikana kuingia kama mgeni (HTTP ${res.status}).`
              : `Guest login failed (HTTP ${res.status}).`)
        );
      } else {
        setIdentifier('');
        setPassword('');
        onAuthSuccess(data.token, data.user);
      }
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      setError(
        isTimeout
          ? lang === 'sw'
            ? 'Muda wa kuunganisha umekwisha. Tafadhali jaribu tena.'
            : 'Connection timed out. Please try again.'
          : lang === 'sw'
            ? 'Hitilafu ya mtandao.'
            : 'Network connection error.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#132010] text-white flex flex-col justify-between">
      {/* 1. Background Canvas: Full-screen photographic rural sunset farm & green tractor + top vignette + bottom dark gradient */}
      {!bgFailed && (
        <img
          src="/assets/login-sunset-tractor-bg.jpg"
          alt="Rural farm at sunset with green tractor"
          referrerPolicy="no-referrer"
          onError={() => setBgFailed(true)}
          className="fixed inset-0 h-full w-full object-cover object-[66%_54%] sm:object-[62%_60%] lg:object-[center_68%] pointer-events-none"
        />
      )}
      {/* Top vignette + soft left scrim for crisp hero typography + deep bottom botanical gradient */}
      <div className="fixed inset-0 bg-gradient-to-b from-black/45 via-transparent to-transparent pointer-events-none" />
      <div className="fixed inset-0 bg-gradient-to-r from-[#111C0E]/55 via-[#111C0E]/15 to-transparent pointer-events-none sm:from-[#111C0E]/45 sm:via-transparent" />
      <div className="fixed inset-0 bg-gradient-to-t from-[#111C0E] via-[#162412]/80 via-30% to-transparent pointer-events-none" />

      {/* Lower-Left Botanical Leaf "Side Flame" anchoring the hero & left flank */}
      <svg
        viewBox="0 0 420 340"
        aria-hidden="true"
        className="pointer-events-none fixed bottom-24 left-0 z-10 h-52 w-auto opacity-85 sm:bottom-20 sm:h-72 lg:h-80"
      >
        <path
          d="M0 15 C95 55 180 145 270 340 L0 340 Z"
          fill="#1D3318"
          opacity="0.92"
        />
        <path
          d="M0 65 C75 105 140 185 215 340 L0 340 Z"
          fill="#152712"
          opacity="0.95"
        />
        <g fill="#355528" opacity="0.9">
          <path d="M22 285 C48 212 98 164 156 142 C134 198 84 252 22 285 Z" />
          <path d="M52 242 C34 190 38 138 64 100 C86 140 84 194 52 242 Z" />
          <path d="M88 206 C118 168 164 152 212 160 C176 190 134 208 88 206 Z" />
          <path d="M70 268 C112 242 158 238 202 260 C162 278 112 282 70 268 Z" />
        </g>
      </svg>

      {/* 2. Top Navigation + Natural-Flowing Gold & Dark-Green Wave Pattern */}
      <header className="relative z-30 w-full shrink-0 pt-[env(safe-area-inset-top)]">
        <div className="relative mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 pt-4 pb-10 sm:px-8 sm:pt-5 sm:pb-12">
          {/* Dark-pill "Shamba Smart" Brand Capsule */}
          <div className="flex items-center gap-2.5 sm:gap-3 rounded-full border border-white/25 bg-[#1B2A18]/75 px-2.5 py-1.5 pr-4 backdrop-blur-md shadow-lg">
            <img
              src="/assets/shamba-smart-logo.png"
              alt="Shamba Smart Farmers Hope"
              referrerPolicy="no-referrer"
              className="h-9 w-9 sm:h-10 sm:w-10 rounded-full border border-white/30 object-cover shadow-md"
            />
            <div>
              <p className="font-display text-sm sm:text-base font-bold tracking-tight text-white leading-tight">
                Shamba Smart
              </p>
              <p className="text-[11px] sm:text-xs text-white/85">Farmers Hope · DBTTC Dodoma</p>
            </div>
          </div>

          {/* Dark-pill "SW / EN" Language Toggle */}
          <div className="flex items-center rounded-full border border-white/25 bg-[#1B2A18]/75 p-0.5 backdrop-blur-md shadow-lg">
            <button
              type="button"
              onClick={() => onToggleLang('sw')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                lang === 'sw' ? 'bg-[#82C841] text-[#13200D]' : 'text-white/90 hover:text-white'
              }`}
            >
              SW
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition-colors ${
                lang === 'en' ? 'bg-[#82C841] text-[#13200D]' : 'text-white/90 hover:text-white'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        {/* Natural-flowing gold and dark-green wave ribbon right below the header bar */}
        <svg
          viewBox="0 0 1440 150"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute top-[54px] sm:top-[62px] left-0 z-10 block h-16 w-full sm:h-24"
        >
          <defs>
            <linearGradient id="shambaGreenWaveTop" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#1B3618" stopOpacity="0.92" />
              <stop offset="50%" stopColor="#2F5B29" stopOpacity="0.88" />
              <stop offset="100%" stopColor="#23481F" stopOpacity="0.94" />
            </linearGradient>
            <linearGradient id="shambaGoldRibbon" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#A5822B" />
              <stop offset="35%" stopColor="#F8E28A" />
              <stop offset="70%" stopColor="#CEAA43" />
              <stop offset="100%" stopColor="#F5DC79" />
            </linearGradient>
          </defs>
          <path
            d="M0 10 C320 88 920 -16 1440 56 L1440 90 C940 18 330 114 0 40 Z"
            fill="#3D6B31"
            opacity="0.72"
          />
          <path
            d="M0 24 C340 104 940 -6 1440 66 L1440 118 C950 26 345 132 0 58 Z"
            fill="url(#shambaGreenWaveTop)"
          />
          <path
            d="M0 52 C345 128 950 22 1440 110 L1440 128 C948 36 342 142 0 68 Z"
            fill="url(#shambaGoldRibbon)"
          />
        </svg>
      </header>

      {/* Main Content Container */}
      <div className="relative z-20 mx-auto flex w-full max-w-6xl flex-1 flex-col justify-between gap-6 px-4 pt-4 pb-6 sm:px-8 sm:pt-6 sm:pb-8">
        {/* 3. Primary Branding Hero: Large Emblem on Left + White/Lime Headline & Golden Subtitles */}
        <section className="my-auto flex flex-row items-center gap-3.5 sm:gap-7 lg:gap-9 py-2 sm:py-4 max-w-3xl">
          <img
            src="/assets/shamba-smart-logo.png"
            alt="DBTTC Shamba Smart Farmers Hope Emblem"
            referrerPolicy="no-referrer"
            className="h-24 w-24 shrink-0 rounded-full object-contain drop-shadow-[0_12px_28px_rgba(0,0,0,0.55)] sm:h-36 sm:w-36 md:h-40 md:w-40"
          />

          <div className="min-w-0 space-y-2 sm:space-y-2.5">
            <h2 className="font-display text-[19px] font-extrabold uppercase leading-[1.06] tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)] sm:text-3xl md:text-4xl">
              BUILDING A
              <br />
              STRONGER FUTURE
              <br />
              IN <span className="italic text-[#82C841]">AGRICULTURE</span>
            </h2>

            <p className="font-display text-[11px] font-bold uppercase leading-snug tracking-wide text-[#F6DA75] drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)] sm:text-sm md:text-base">
              SUSTAINABLE TODAY,
              <br />
              GREENER TOMORROW.
            </p>

            <p className="text-[9px] font-semibold uppercase tracking-wider text-white/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] sm:text-xs">
              DON BOSCO TECHNICAL TRAINING COLLEGE · DODOMA
            </p>
          </div>
        </section>

        {/* 4. Primary Content Box (Lower-Third Glassmorphic Card) + 5. Call-To-Action + 6. Footer */}
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-5 lg:mx-0 lg:max-w-xl">
          <div className="w-full rounded-[28px] border border-white/15 bg-[#1B2917]/78 p-5 shadow-[0_24px_60px_rgba(0,0,0,0.5)] backdrop-blur-xl sm:p-7">
            <div className="space-y-2.5">
              <h1 className="font-display text-2xl font-extrabold uppercase leading-[1.06] tracking-tight text-white sm:text-4xl text-balance">
                {lang === 'sw' ? 'SHAMBA LAKO, KISASA ZAIDI.' : 'YOUR FARM, SMARTER.'}
              </h1>
              <p className="text-sm leading-relaxed text-white/85 sm:text-base">
                {lang === 'sw'
                  ? 'Fuatilia afya ya mazao na unyevu wa ESP32, ongoza pampu ya umwagiliaji, wasiliana na Daktari wa Shamba, na uza mazao yako.'
                  : 'Monitor crop health, optimize irrigation resources, consult Farm Doctors, and connect directly to buyers to increase yield.'}
              </p>
            </div>

            {/* 5. Call-To-Action: Vibrant Full-Width Lime Button with (→) left and (») right */}
            <div className="mt-5">
              <button
                type="button"
                onClick={handleGetStarted}
                disabled={loading}
                className="flex w-full items-center justify-between gap-3 rounded-full bg-[#82C841] p-1.5 pr-6 text-sm sm:text-base font-bold text-[#13200D] shadow-lg transition-transform hover:bg-[#75BA36] active:scale-[0.99] min-h-[54px]"
              >
                <span className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-full bg-[#24341C] text-white">
                  <ArrowRight className="h-4 w-4 sm:h-5 sm:w-5" />
                </span>
                <span className="text-center">
                  {lang === 'sw' ? 'Anza Sasa · Ingia Shambani' : 'Get Started · Enter Farm'}
                </span>
                <ChevronsRight className="h-4 w-4 sm:h-5 sm:w-5 shrink-0 text-[#13200D]/75" />
              </button>
            </div>
          </div>

        {/* Auth Option Modal Panel — Opens inside "Anza Sasa · Ingia Shambani" */}
        {showAuthPanel && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'sw' ? 'Ingia au Fungua Akaunti' : 'Sign In or Create Account'}
            onClick={(e) => {
              if (e.target === e.currentTarget && !loading) {
                setShowAuthPanel(false);
              }
            }}
            className="fixed inset-0 z-40 flex items-center justify-center bg-[#0C1409]/72 p-4 backdrop-blur-sm overflow-y-auto"
          >
            <div
              ref={authCardRef}
              className="relative my-auto w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl border border-white/20 bg-[#182613]/95 p-5 shadow-2xl backdrop-blur-xl sm:p-7"
            >
              <div className="mb-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <img
                    src="/assets/shamba-smart-logo.png"
                    alt="Shamba Smart"
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-full border border-white/25 object-cover"
                  />
                  <div>
                    <p className="font-display text-sm font-bold text-white">
                      {lang === 'sw' ? 'Ingia Shambani' : 'Welcome to Shamba Smart'}
                    </p>
                    <p className="text-[11px] text-white/70">
                      {lang === 'sw'
                        ? 'Chagua kuingia, kufungua akaunti, au kuendelea kama mgeni'
                        : 'Sign in, create your farmer account, or continue as guest'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!loading) setShowAuthPanel(false);
                  }}
                  disabled={loading}
                  aria-label={lang === 'sw' ? 'Funga dirisha la kuingia' : 'Close sign in panel'}
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white transition-colors hover:bg-white/20 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex rounded-full border border-white/15 bg-black/25 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setSuggestSignUp(false);
                }}
                className={`flex-1 rounded-full py-2.5 text-xs font-semibold transition-colors ${
                  mode === 'login' ? 'bg-[#82C841] text-[#13200D]' : 'text-white/80 hover:text-white'
                }`}
              >
                {lang === 'sw' ? 'Ingia (Sign In)' : 'Sign In'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError(null);
                  setSuggestSignUp(false);
                }}
                className={`flex-1 rounded-full py-2.5 text-xs font-semibold transition-colors ${
                  mode === 'register' ? 'bg-[#82C841] text-[#13200D]' : 'text-white/80 hover:text-white'
                }`}
              >
                {lang === 'sw' ? 'Fungua Akaunti' : 'Create Account'}
              </button>
            </div>

            {error && (
              <div className="mt-4 space-y-2 rounded-2xl border border-[#F87171]/50 bg-[#7F1D1D]/50 px-4 py-3 text-xs text-[#FEE2E2]">
                <p>{error}</p>
                {suggestSignUp && mode === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      const trimmedId = identifier.trim();
                      if (trimmedId.includes('@')) {
                        setRegEmail(trimmedId);
                      } else if (trimmedId) {
                        setRegPhone(trimmedId);
                      }
                      setMode('register');
                      setError(null);
                      setSuggestSignUp(false);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-[#82C841] px-3 py-1.5 text-[11px] font-bold text-[#13200D] hover:bg-[#74B935]"
                  >
                    <span>{lang === 'sw' ? 'Fungua Akaunti Kwanza →' : 'Sign Up / Register First →'}</span>
                  </button>
                )}
              </div>
            )}
            {notice && (
              <div className="mt-4 rounded-2xl border border-[#82C841]/50 bg-[#1F3A16]/70 px-4 py-3 text-xs text-[#DCFCE7]">
                {notice}
              </div>
            )}
            {supabaseReady && (
              <div className="mt-3 flex items-center gap-1.5 text-[11px] text-[#A5E663]">
                <CloudCheck className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {lang === 'sw'
                    ? 'Supabase User Auth imeunganishwa · Usawazishaji wa wingu uko tayari'
                    : 'Supabase User Auth connected · Cloud sync ready'}
                </span>
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <label className="block text-xs text-white/80">
                  {lang === 'sw' ? 'Barua Pepe au Namba ya Simu' : 'Email or Phone Number'}
                  <div className="relative mt-1.5">
                    <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                    <input
                      ref={identifierInputRef}
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="mbise@shambasmart.tz / +255 754 ***"
                      className="w-full rounded-2xl border border-white/15 bg-black/25 py-3 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                    />
                  </div>
                </label>

                <label className="block text-xs text-white/80">
                  {lang === 'sw' ? 'Nenosiri (Password)' : 'Password'}
                  <div className="relative mt-1.5">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                    <input
                      type="password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-2xl border border-white/15 bg-black/25 py-3 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#82C841] py-3 text-sm font-bold text-[#13200D] transition-colors hover:bg-[#74B935] disabled:opacity-60 min-h-[46px]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{lang === 'sw' ? 'Inaingia...' : 'Signing in...'}</span>
                    </>
                  ) : (
                    <>
                      <span>{lang === 'sw' ? 'Ingia Shambani' : 'Sign In to Farm'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs text-white/80">
                    {lang === 'sw' ? 'Jina Kamili *' : 'Full Name *'}
                    <div className="relative mt-1">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                      <input
                        type="text"
                        required
                        value={regName}
                        onChange={(e) => setRegName(e.target.value)}
                        placeholder="Mbise"
                        className="w-full rounded-2xl border border-white/15 bg-black/25 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                      />
                    </div>
                  </label>
                  <label className="block text-xs text-white/80">
                    {lang === 'sw' ? 'Namba ya Simu *' : 'Phone *'}
                    <div className="relative mt-1">
                      <Phone className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                      <input
                        type="text"
                        required
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="+255 754 ***"
                        className="w-full rounded-2xl border border-white/15 bg-black/25 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                      />
                    </div>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs text-white/80">
                    {lang === 'sw' ? 'Barua Pepe *' : 'Email *'}
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="mkulima@shamba.tz"
                        className="w-full rounded-2xl border border-white/15 bg-black/25 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                      />
                    </div>
                  </label>
                  <label className="block text-xs text-white/80">
                    {lang === 'sw' ? 'Mkoa *' : 'Region *'}
                    <div className="relative mt-1">
                      <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                      <input
                        type="text"
                        required
                        value={regRegion}
                        onChange={(e) => setRegRegion(e.target.value)}
                        placeholder="Dodoma"
                        className="w-full rounded-2xl border border-white/15 bg-black/25 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                      />
                    </div>
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs text-white/80">
                    {lang === 'sw' ? 'Wilaya *' : 'District *'}
                    <input
                      type="text"
                      required
                      value={regDistrict}
                      onChange={(e) => setRegDistrict(e.target.value)}
                      placeholder="Dodoma Mjini"
                      className="mt-1 w-full rounded-2xl border border-white/15 bg-black/25 px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                    />
                  </label>
                  <label className="block text-xs text-white/80">
                    {lang === 'sw' ? 'Ukubwa wa Shamba (Ekari) *' : 'Farm Size (Acres) *'}
                    <input
                      type="number"
                      step="0.1"
                      min="0.1"
                      required
                      value={regAcreage}
                      onChange={(e) => setRegAcreage(e.target.value)}
                      placeholder="2.5"
                      className="mt-1 w-full rounded-2xl border border-white/15 bg-black/25 px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block text-xs text-white/80">
                  {lang === 'sw' ? 'Mazao Makuu *' : 'Primary Crops *'}
                  <div className="relative mt-1">
                    <Sprout className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                    <input
                      type="text"
                      required
                      value={regPrimaryCrop}
                      onChange={(e) => setRegPrimaryCrop(e.target.value)}
                      placeholder={lang === 'sw' ? 'Mf. Mahindi, Nyanya, Vitunguu' : 'e.g. Maize, Tomatoes, Onions'}
                      className="w-full rounded-2xl border border-white/15 bg-black/25 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                    />
                  </div>
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs text-white/80">
                    {lang === 'sw' ? 'Aina ya Udongo *' : 'Soil Type *'}
                    <input
                      type="text"
                      required
                      value={regSoilType}
                      onChange={(e) => setRegSoilType(e.target.value)}
                      placeholder="Tifutifu ya Kichanga (Sandy Loam)"
                      className="mt-1 w-full rounded-2xl border border-white/15 bg-black/25 px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                    />
                  </label>
                  <label className="block text-xs text-white/80">
                    {lang === 'sw' ? 'Mfumo wa Umwagiliaji *' : 'Irrigation Type *'}
                    <input
                      type="text"
                      required
                      value={regIrrigationType}
                      onChange={(e) => setRegIrrigationType(e.target.value)}
                      placeholder="Solar Drip Irrigation (ESP32)"
                      className="mt-1 w-full rounded-2xl border border-white/15 bg-black/25 px-3.5 py-2.5 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                    />
                  </label>
                </div>

                <label className="block text-xs text-white/80">
                  {lang === 'sw' ? 'Nenosiri (angalau herufi 6) *' : 'Password (min 6 chars) *'}
                  <div className="relative mt-1">
                    <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/50" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full rounded-2xl border border-white/15 bg-black/25 py-2.5 pl-10 pr-3 text-sm text-white placeholder:text-white/40 focus:border-[#82C841] focus:outline-none"
                    />
                  </div>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="flex w-full items-center justify-center gap-2 rounded-full bg-[#82C841] py-3 text-sm font-bold text-[#13200D] transition-colors hover:bg-[#74B935] disabled:opacity-60 min-h-[46px]"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>{lang === 'sw' ? 'Inasajili...' : 'Registering...'}</span>
                    </>
                  ) : (
                    <>
                      <span>{lang === 'sw' ? 'Sajili na Ingia' : 'Register & Enter'}</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>
              </form>
            )}

            <div className="mt-5 space-y-3 border-t border-white/15 pt-4">
              <button
                type="button"
                onClick={handleQuickDemo}
                disabled={loading}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-white/25 bg-white/10 py-3 text-xs font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-60 min-h-[44px]"
              >
                <Sprout className="h-4 w-4 text-[#82C841]" />
                <span>
                  {lang === 'sw'
                    ? 'Ingia Kama Mgeni (Guest · Unit 01)'
                    : 'Continue as Guest (Unit 01)'}
                </span>
              </button>

              <p className="text-center text-[11px] leading-relaxed text-white/70">
                {lang === 'sw'
                  ? 'Kwa kuingia, taarifa za shamba zinaweza kutumika kuboresha Daktari AI na uzoefu wa mtumiaji. '
                  : 'By signing in, farm interactions may be used to improve AI and user experience. '}
                <button
                  type="button"
                  onClick={() => setShowPrivacy(true)}
                  className="font-semibold text-[#A5E663] underline hover:text-white"
                >
                  {lang === 'sw' ? 'Soma Sera ya Faragha & Hakimiliki' : 'Read Privacy Policy & Copyright'}
                </button>
              </p>
            </div>
            </div>
          </div>
        )}

          <div className="flex flex-col items-start gap-2.5 pt-1 text-xs sm:text-sm text-white/75">
            <span className="leading-relaxed">
              © 2026 Robinson R Mbise · {lang === 'sw' ? 'Mchapishaji & Mwanzilishi Mwenza, Farmers Hope' : 'Publisher & Co-Founder of Farmers Hope'} · DBTTC Dodoma
            </span>
            <button
              type="button"
              onClick={() => setShowPrivacy(true)}
              className="inline-flex items-center gap-1.5 font-semibold text-[#82C841] hover:text-white"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{lang === 'sw' ? 'Sera ya Faragha' : 'Privacy Policy'}</span>
            </button>
          </div>
        </div>
      </div>

      <PrivacyPolicyModal
        isOpen={showPrivacy}
        onClose={() => setShowPrivacy(false)}
        lang={lang}
      />
    </div>
  );
};
