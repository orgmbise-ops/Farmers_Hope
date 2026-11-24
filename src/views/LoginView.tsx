import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronsRight, CloudCheck, Loader2, Lock, Mail, MapPin, Phone, ShieldCheck, Sprout, User } from 'lucide-react';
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
  const authCardRef = useRef<HTMLDivElement | null>(null);
  const identifierInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void getSupabaseBrowserClient().then(({ configured }) => {
      setSupabaseReady(configured);
    });
  }, []);

  const handleGetStarted = () => {
    authCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => {
      identifierInputRef.current?.focus();
    }, 180);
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
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#182612] text-white">
      {/* Main Login Background: full-width uncropped framing across phone, tablet, and PC */}
      {!bgFailed && (
        <img
          src="/assets/aistudio/Gemini_Generated_Image_gjvoddgjvoddgjvo_2d6229e9.jpg"
          alt="DBTTC Shamba Smart Farmers Hope Agriculture Landscape"
          referrerPolicy="no-referrer"
          onError={() => setBgFailed(true)}
          className="fixed inset-x-0 top-0 h-auto max-h-screen w-full object-contain object-top opacity-95 [mask-image:linear-gradient(to_bottom,black_70%,transparent_100%)] pointer-events-none"
        />
      )}

      <div className="fixed inset-0 bg-gradient-to-t from-[#111C0D]/95 via-[#182612]/68 to-[#121D0E]/55 pointer-events-none" />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-5 py-6 sm:px-8">
        {/* Top Brand + Language Bar */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/assets/shamba-smart-logo.png"
              alt="Shamba Smart Farmers Hope"
              referrerPolicy="no-referrer"
              className="h-12 w-12 rounded-full border border-white/25 object-cover shadow-md"
            />
            <div>
              <p className="font-display text-lg font-bold tracking-tight text-white">
                Shamba Smart
              </p>
              <p className="text-xs text-white/80">Farmers Hope · DBTTC Dodoma</p>
            </div>
          </div>

          <div className="flex items-center rounded-full border border-white/20 bg-black/30 p-0.5 backdrop-blur-md">
            <button
              type="button"
              onClick={() => onToggleLang('sw')}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                lang === 'sw' ? 'bg-[#82C841] text-[#13200D]' : 'text-white/80 hover:text-white'
              }`}
            >
              SW
            </button>
            <button
              type="button"
              onClick={() => onToggleLang('en')}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                lang === 'en' ? 'bg-[#82C841] text-[#13200D]' : 'text-white/80 hover:text-white'
              }`}
            >
              EN
            </button>
          </div>
        </div>

        {/* Center / Bottom Hero + Auth Split */}
        <div className="my-6 grid grid-cols-1 items-end gap-8 md:grid-cols-12 md:items-center">
          {/* Left Hero Column */}
          <div className="space-y-5 md:col-span-6">
            <div className="space-y-3 pt-20 sm:pt-14 md:pt-0">
              <h1 className="font-display text-4xl font-extrabold uppercase leading-[1.06] tracking-tight text-white sm:text-5xl text-balance">
                {lang === 'sw' ? 'SHAMBA LAKO, KISASA ZAIDI.' : 'YOUR FARM, SMARTER.'}
              </h1>
              <p className="max-w-lg text-sm leading-relaxed text-white/85 sm:text-base">
                {lang === 'sw'
                  ? 'Fuatilia afya ya mazao na unyevu wa ESP32, ongoza pampu ya umwagiliaji, wasiliana na Daktari wa Shamba, na uza mazao yako.'
                  : 'Monitor crop health, optimize irrigation resources, consult Farm Doctors, and connect directly to buyers to increase yield.'}
              </p>
            </div>

            {/* Signature Lime-Green Pill CTA */}
            <div className="space-y-3 pt-1">
              <button
                type="button"
                onClick={handleGetStarted}
                disabled={loading}
                className="flex w-full max-w-sm items-center justify-between rounded-full bg-[#82C841] p-1.5 pr-5 text-sm font-bold text-[#13200D] shadow-lg transition-transform hover:bg-[#75BA36] active:scale-[0.99] min-h-[54px]"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1C2C15] text-white">
                  <ArrowRight className="h-4 w-4" />
                </span>
                <span>
                  {lang === 'sw' ? 'Anza Sasa · Ingia Shambani' : 'Get Started'}
                </span>
                <ChevronsRight className="h-4 w-4 text-[#1C2C15]/70" />
              </button>
            </div>
          </div>

          {/* Right Auth Card — Always shown consistently across all viewports */}
          <div
            ref={authCardRef}
            className="block rounded-3xl border border-white/18 bg-[#182613]/90 p-5 backdrop-blur-xl shadow-2xl sm:p-7 md:col-span-6"
          >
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

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 text-xs text-white/75">
          <span>
            © 2026 Robinson R Mbise · {lang === 'sw' ? 'Mchapishaji & Mwanzilishi Mwenza, Farmers Hope' : 'Publisher & Co-Founder of Farmers Hope'} · DBTTC Dodoma
          </span>
          <button
            type="button"
            onClick={() => setShowPrivacy(true)}
            className="inline-flex items-center gap-1.5 font-semibold text-[#A5E663] hover:text-white"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{lang === 'sw' ? 'Sera ya Faragha' : 'Privacy Policy'}</span>
          </button>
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
