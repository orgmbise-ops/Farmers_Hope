import React, { useCallback, useEffect, useState } from 'react';
import { HeaderNav } from './components/HeaderNav';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PrivacyPolicyModal } from './components/PrivacyPolicyModal';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { sendPumpCommandOverBle } from './services/bleService';
import { getSupabaseBrowserClient } from './services/supabaseClient';
import { AdvisorView } from './views/AdvisorView';
import { GuidesView } from './views/GuidesView';
import { HomeView } from './views/HomeView';
import { LoginView } from './views/LoginView';
import { MarketView } from './views/MarketView';
import { MonitorView } from './views/MonitorView';
import { ProfileView } from './views/ProfileView';
import type {
  AppTab,
  AuthUser,
  FarmStateResponse,
  FarmerProfile,
  Language,
  MqttConfig,
  OfflineQueuedMutation,
  SyncStatus,
  WeatherData,
} from './types/farm';

const STORAGE_STATE_KEY = 'shamba_smart_cached_state_v2';
const STORAGE_QUEUE_KEY = 'shamba_smart_offline_queue_v1';
const STORAGE_LANG_KEY = 'shamba_smart_lang_v1';

const TAB_TO_PATH: Record<AppTab, string> = {
  home: '/nyumbani',
  monitor: '/monitor',
  market: '/soko',
  advisor: '/daktari-ai',
  guides: '/miongozo',
  profile: '/wasifu',
};

function pathToTab(pathname: string): AppTab {
  const clean = pathname.replace(/\/+$/, '').toLowerCase();
  if (clean === '/monitor') return 'monitor';
  if (clean === '/soko' || clean === '/market') return 'market';
  if (clean === '/daktari-ai' || clean === '/advisor') return 'advisor';
  if (clean === '/miongozo' || clean === '/guides') return 'guides';
  if (clean === '/wasifu' || clean === '/profile') return 'profile';
  return 'home';
}

const DEFAULT_MQTT: MqttConfig = {
  enabled: false,
  broker_url: 'mqtts://broker.hivemq.com:8883',
  telemetry_topic: '',
  command_topic: '',
  client_id: 'shambasmart-hub',
  username: '',
  connected: false,
  last_message_at: null,
  last_error: null,
};

const DEFAULT_SYNC: SyncStatus = {
  supabase_configured: false,
  supabase_connected: false,
  realtime_active: false,
  last_synced_at: null,
  last_error: null,
  has_service_role: false,
  active_transport: 'CLOUD',
  esp32_http_telemetry_path: '/api/esp32/telemetry',
  esp32_http_command_path: '/api/esp32/command',
};

const FALLBACK_STATE: FarmStateResponse = {
  device: {
    id: 0,
    serial_number: '',
    claim_code: '',
    device_name: 'No Device Paired',
    is_claimed: false,
    pump_req: 'STOP',
    water_pump_enabled: false,
    mode: 'AUTO',
    last_updated: new Date().toISOString(),
    active_session_started_at: null,
  },
  mqtt: DEFAULT_MQTT,
  sync: DEFAULT_SYNC,
  telemetryHistory: [],
  wateringEvents: [],
  marketPrices: [],
  agriProducts: [],
  farmDoctors: [],
  doctorRequests: [],
  news: [],
  profile: {
    name: 'Mgeni (Guest)',
    region: 'Dodoma',
    district: 'Dodoma Mjini',
    acreage: 4.5,
    primary_crop: 'Mahindi & Nyanya',
    soil_type: 'Sandy Loam',
    irrigation_type: 'Solar Drip Irrigation',
    email: 'guest@shambasmart.tz',
    phone: '+255 700 000 000',
    avatar_url: '',
  },
  weeklyReports: [],
};

export default function App() {
  const isOnline = useOnlineStatus();

  // Security: Auth token held strictly in memory (React state), never localStorage
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);

  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    return saved === 'en' ? 'en' : 'sw';
  });

  const [activeTab, setActiveTab] = useState<AppTab>(() =>
    pathToTab(window.location.pathname)
  );

  const [farmState, setFarmState] = useState<FarmStateResponse>(FALLBACK_STATE);

  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineQueuedMutation[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isPumpBusy, setIsPumpBusy] = useState(false);
  const [advisorPrompt, setAdvisorPrompt] = useState<string | null>(null);
  const [diagnoseSignal, setDiagnoseSignal] = useState(0);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);

  const persistStateLocally = useCallback(
    (next: FarmStateResponse, userOverride?: AuthUser | null) => {
      setFarmState(next);
      const targetUser = userOverride !== undefined ? userOverride : authUser;
      if (!targetUser || targetUser.isGuest) {
        return;
      }
      try {
        localStorage.setItem(`${STORAGE_STATE_KEY}_${targetUser.id}`, JSON.stringify(next));
      } catch {
        // ignore quota
      }
    },
    [authUser]
  );

  const persistQueueLocally = useCallback(
    (next: OfflineQueuedMutation[], userOverride?: AuthUser | null) => {
      setOfflineQueue(next);
      const targetUser = userOverride !== undefined ? userOverride : authUser;
      if (!targetUser || targetUser.isGuest) {
        return;
      }
      try {
        localStorage.setItem(`${STORAGE_QUEUE_KEY}_${targetUser.id}`, JSON.stringify(next));
      } catch {
        // ignore quota
      }
    },
    [authUser]
  );

  const handleToggleLang = (nextLang: Language) => {
    setLang(nextLang);
    localStorage.setItem(STORAGE_LANG_KEY, nextLang);
  };

  const handleSessionExpired = useCallback(() => {
    setAuthToken(null);
    setAuthUser(null);
    setFarmState(FALLBACK_STATE);
    setWeather(null);
    setAdvisorPrompt(null);
    setOfflineQueue([]);
  }, []);

  const fetchServerState = useCallback(
    async (explicitToken?: string | null, explicitUser?: AuthUser | null) => {
      const tokenToUse = explicitToken !== undefined ? explicitToken : authToken;
      if (!tokenToUse) return;
      const userToUse = explicitUser !== undefined ? explicitUser : authUser;
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 10000);
      try {
        const res = await fetch('/api/farm/state', {
          headers: { Authorization: `Bearer ${tokenToUse}` },
          signal: controller.signal,
        });
        if (res.status === 401) {
          handleSessionExpired();
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as FarmStateResponse;
          persistStateLocally(data, userToUse);
        }
      } catch {
        // Offline fallback already loaded
      } finally {
        window.clearTimeout(timeoutId);
      }
    },
    [authToken, authUser, handleSessionExpired, persistStateLocally]
  );

  const fetchLiveTelemetry = useCallback(async () => {
    if (!authToken) return;
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch('/api/telemetry/live', {
        headers: { Authorization: `Bearer ${authToken}` },
        signal: controller.signal,
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const live = (await res.json()) as Pick<
          FarmStateResponse,
          'device' | 'mqtt' | 'sync' | 'telemetryHistory' | 'wateringEvents'
        >;
        setFarmState((prev) => {
          const nextDevice = live.device ?? prev.device;
          const incomingHistory = live.telemetryHistory ?? [];
          let mergedHistory = prev.telemetryHistory;

          if (incomingHistory.length > 0) {
            if (nextDevice.is_claimed) {
              mergedHistory = incomingHistory;
            } else {
              const seen = new Set<string>();
              const combined = [...prev.telemetryHistory, ...incomingHistory].filter((item) => {
                const key = `${item.recorded_at}:${item.soilMoisture}:${item.source}`;
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
              });
              combined.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
              mergedHistory = combined.slice(-40);
            }
          }

          return {
            ...prev,
            device: nextDevice,
            mqtt: live.mqtt ?? prev.mqtt,
            sync: live.sync ?? prev.sync,
            telemetryHistory: mergedHistory,
            wateringEvents: live.wateringEvents ?? prev.wateringEvents,
          };
        });
      }
    } catch {
      // ignore transient poll errors
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, [authToken, handleSessionExpired]);

  const fetchWeather = useCallback(async (regionName: string) => {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 4500);
    try {
      const res = await fetch(
        `/api/weather?location=${encodeURIComponent(`${regionName}, Tanzania`)}`,
        { signal: controller.signal }
      );
      if (res.ok) {
        const data = (await res.json()) as WeatherData;
        setWeather(data);
      }
    } catch {
      // ignore offline weather failure
    } finally {
      window.clearTimeout(timeoutId);
    }
  }, []);

  useEffect(() => {
    if (!authToken) return;
    fetchWeather(farmState.profile.region);
  }, [authToken, fetchWeather, farmState.profile.region]);

  useEffect(() => {
    if (!authToken) return;
    const isLiveHome =
      activeTab === 'home' &&
      Boolean(farmState.mqtt?.enabled || farmState.sync?.supabase_connected);
    if (activeTab !== 'monitor' && !isLiveHome) {
      return;
    }
    if (activeTab === 'monitor') {
      void fetchLiveTelemetry();
    }
    const intervalMs = activeTab === 'monitor' ? 10000 : 25000;
    const timer = window.setInterval(() => {
      void fetchLiveTelemetry();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [
    authToken,
    activeTab,
    farmState.mqtt?.enabled,
    farmState.sync?.supabase_connected,
    fetchLiveTelemetry,
  ]);

  // Keep separate URL pages synced with browser Back/Forward buttons
  useEffect(() => {
    const onPopState = () => {
      setActiveTab(pathToTab(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const authHeaders = useCallback(
    (includeJson = true): Record<string, string> => {
      const headers: Record<string, string> = {};
      if (includeJson) headers['Content-Type'] = 'application/json';
      if (authToken) headers['Authorization'] = `Bearer ${authToken}`;
      return headers;
    },
    [authToken]
  );

  const syncOfflineQueue = useCallback(async () => {
    if (!isOnline || offlineQueue.length === 0 || isSyncing || !authToken) return;
    setIsSyncing(true);
    try {
      const res = await fetch('/api/offline/sync', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ mutations: offlineQueue }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        persistQueueLocally([]);
        await fetchServerState();
      }
    } catch {
      // keep queue for next retry
    } finally {
      setIsSyncing(false);
    }
  }, [isOnline, offlineQueue, isSyncing, authToken, authHeaders, handleSessionExpired, persistQueueLocally, fetchServerState]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0 && authToken) {
      syncOfflineQueue();
    }
  }, [isOnline, offlineQueue.length, authToken, syncOfflineQueue]);

  const handleNavigate = (
    tab: AppTab,
    options?: { openDiagnose?: boolean; prompt?: string }
  ) => {
    setActiveTab(tab);
    const targetPath = TAB_TO_PATH[tab];
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ tab }, '', targetPath);
    }
    if (options?.prompt) {
      setAdvisorPrompt(options.prompt);
    }
    if (options?.openDiagnose) {
      setDiagnoseSignal((s) => s + 1);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAuthSuccess = (token: string, user: AuthUser) => {
    try {
      localStorage.removeItem(STORAGE_STATE_KEY);
      localStorage.removeItem(STORAGE_QUEUE_KEY);
    } catch {
      // ignore storage errors
    }

    const optimisticProfile: FarmerProfile = user.isGuest
      ? FALLBACK_STATE.profile
      : {
          ...FALLBACK_STATE.profile,
          name: user.name || FALLBACK_STATE.profile.name,
          email: user.email || FALLBACK_STATE.profile.email,
          phone: user.phone || FALLBACK_STATE.profile.phone,
          region: user.region || FALLBACK_STATE.profile.region,
          district: `${user.region || 'Dodoma'} Mjini`,
          avatar_url: user.avatar_url || '',
        };

    let initialState: FarmStateResponse = {
      ...FALLBACK_STATE,
      profile: optimisticProfile,
    };
    let initialQueue: OfflineQueuedMutation[] = [];

    if (!user.isGuest) {
      try {
        const cachedState = localStorage.getItem(`${STORAGE_STATE_KEY}_${user.id}`);
        if (cachedState) {
          const parsed = JSON.parse(cachedState) as Partial<FarmStateResponse>;
          initialState = {
            ...FALLBACK_STATE,
            ...parsed,
            profile: parsed.profile ?? optimisticProfile,
            device: parsed.device ?? FALLBACK_STATE.device,
            telemetryHistory: parsed.telemetryHistory ?? [],
            wateringEvents: parsed.wateringEvents ?? [],
            agriProducts: parsed.agriProducts ?? [],
            farmDoctors: parsed.farmDoctors ?? [],
            doctorRequests: parsed.doctorRequests ?? [],
          };
        }
        const cachedQueue = localStorage.getItem(`${STORAGE_QUEUE_KEY}_${user.id}`);
        if (cachedQueue) {
          initialQueue = JSON.parse(cachedQueue) as OfflineQueuedMutation[];
        }
      } catch {
        // ignore malformed cache
      }
    }

    setFarmState(initialState);
    setOfflineQueue(initialQueue);
    setWeather(null);
    setAdvisorPrompt(null);
    setAuthToken(token);
    setAuthUser(user);

    const initialTab = pathToTab(window.location.pathname);
    setActiveTab(initialTab);
    if (window.location.pathname === '/' || window.location.pathname === '') {
      window.history.replaceState({ tab: 'home' }, '', TAB_TO_PATH.home);
    }

    void fetchServerState(token, user);
  };

  const handleLogout = () => {
    const tokenToRevoke = authToken;
    // Clear UI session and cached profile synchronously so logout is instantaneous
    setAuthToken(null);
    setAuthUser(null);
    setFarmState(FALLBACK_STATE);
    setWeather(null);
    setAdvisorPrompt(null);
    setOfflineQueue([]);
    try {
      localStorage.removeItem(STORAGE_STATE_KEY);
      localStorage.removeItem(STORAGE_QUEUE_KEY);
    } catch {
      // ignore storage errors
    }

    if (tokenToRevoke) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${tokenToRevoke}` },
        keepalive: true,
      }).catch(() => {});
    }
    void getSupabaseBrowserClient()
      .then(({ client }) => client?.auth.signOut({ scope: 'local' }))
      .catch(() => {});
  };

  const handleTogglePump = async () => {
    if (isPumpBusy) return;
    setIsPumpBusy(true);
    const nextEnabled = !farmState.device.water_pump_enabled;

    void sendPumpCommandOverBle({
      pump: nextEnabled ? 'START' : 'STOP',
      mode: farmState.device.mode,
    });

    try {
      const res = await fetch('/api/device/pump', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        const nextState: FarmStateResponse = {
          ...farmState,
          device: data.device,
          sync: data.sync ?? farmState.sync,
          wateringEvents: data.wateringEvent
            ? [data.wateringEvent, ...farmState.wateringEvents]
            : farmState.wateringEvents,
        };
        persistStateLocally(nextState);
      }
    } catch {
      persistStateLocally({
        ...farmState,
        device: {
          ...farmState.device,
          water_pump_enabled: nextEnabled,
          pump_req: nextEnabled ? 'START' : 'STOP',
          last_updated: new Date().toISOString(),
        },
      });
    } finally {
      setIsPumpBusy(false);
    }
  };

  const handleToggleMode = async (mode: 'AUTO' | 'MANUAL') => {
    void sendPumpCommandOverBle({
      pump: farmState.device.water_pump_enabled ? 'START' : 'STOP',
      mode,
    });

    try {
      const res = await fetch('/api/device/mode', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ mode }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        persistStateLocally({
          ...farmState,
          device: data.device,
          sync: data.sync ?? farmState.sync,
        });
      }
    } catch {
      persistStateLocally({
        ...farmState,
        device: { ...farmState.device, mode },
      });
    }
  };

  const handleRecordTelemetry = async (payload: {
    soilMoisture: number;
    ph: number;
    ec: number;
    temperature: number;
    airTemperature?: number;
    humidity: number;
    nitrogen?: number;
    phosphorus?: number;
    potassium?: number;
    source: 'LIVE' | 'BLE' | 'HTTP' | 'SIMULATED';
  }) => {
    try {
      const res = await fetch('/api/telemetry', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        setFarmState((prev) => {
          const next: FarmStateResponse = {
            ...prev,
            device: data.device ?? prev.device,
            sync: data.sync ?? prev.sync,
            telemetryHistory: [...prev.telemetryHistory, data.record].slice(-60),
            wateringEvents: data.wateringEvents ?? prev.wateringEvents,
          };
          if (authUser && !authUser.isGuest) {
            try {
              localStorage.setItem(`${STORAGE_STATE_KEY}_${authUser.id}`, JSON.stringify(next));
            } catch {
              // ignore quota
            }
          }
          return next;
        });
        return;
      }
    } catch {
      const recordedAt = new Date().toISOString();
      const queued: OfflineQueuedMutation = {
        id: `q-${Date.now()}`,
        type: 'TELEMETRY',
        payload: { ...payload, pump: farmState.device.water_pump_enabled },
        recorded_at: recordedAt,
      };
      persistQueueLocally([...offlineQueue, queued]);
      persistStateLocally({
        ...farmState,
        telemetryHistory: [
          ...farmState.telemetryHistory,
          {
            id: `local-${Date.now()}`,
            serial_number: farmState.device.serial_number,
            soilMoisture: payload.soilMoisture,
            ph: payload.ph,
            ec: payload.ec,
            temperature: payload.temperature,
            airTemperature: payload.airTemperature ?? payload.temperature,
            humidity: payload.humidity,
            nitrogen: 48,
            phosphorus: 34,
            potassium: 168,
            pump: farmState.device.water_pump_enabled,
            mode: farmState.device.mode,
            source: 'OFFLINE_SYNC' as const,
            recorded_at: recordedAt,
          },
        ].slice(-60),
      });
    }
  };

  const handleRefreshNews = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/news/refresh', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ lang }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return false;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.news)) {
          persistStateLocally({ ...farmState, news: data.news });
          return true;
        }
      }
    } catch {
      // ignore offline news refresh error
    }
    return false;
  };

  const handleRefreshMarket = async (): Promise<boolean> => {
    try {
      const res = await fetch('/api/market/refresh', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify({ lang }),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return false;
      }
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.marketPrices)) {
          persistStateLocally({ ...farmState, marketPrices: data.marketPrices });
          return true;
        }
      }
    } catch {
      // ignore offline market refresh error
    }
    return false;
  };

  const handleSubmitAgriProduct = async (entry: {
    name: string;
    category: 'Medicine' | 'Fertilizer' | 'Seeds' | 'Equipment';
    description: string;
    unit: string;
    price_tzs: number;
    seller_name: string;
    region: string;
    phone: string;
  }) => {
    try {
      const res = await fetch('/api/market/products', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(entry),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        persistStateLocally({ ...farmState, agriProducts: data.agriProducts });
      }
    } catch {
      // ignore offline product failure
    }
  };

  const handleBookDoctor = async (payload: {
    doctor_id: string;
    issue_summary: string;
    preferred_date: string;
  }) => {
    try {
      const res = await fetch('/api/market/doctors/request', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        persistStateLocally({ ...farmState, doctorRequests: data.doctorRequests });
      }
    } catch {
      // ignore offline booking failure
    }
  };

  const handleSaveProfile = async (updated: FarmerProfile) => {
    try {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: authHeaders(true),
        body: JSON.stringify(updated),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        persistStateLocally({ ...farmState, profile: data.profile });
      }
    } catch {
      persistStateLocally({ ...farmState, profile: updated });
    }
  };

  const handleClaimDevice = async (payload: {
    serial_number: string;
    claim_code: string;
    device_name: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/device/claim', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error };
      }
      persistStateLocally({
        ...farmState,
        device: data.device,
        mqtt: data.mqtt ?? farmState.mqtt,
        telemetryHistory: data.telemetryHistory ?? farmState.telemetryHistory,
        wateringEvents: data.wateringEvents ?? farmState.wateringEvents,
        sync: data.sync ?? farmState.sync,
      });
      void fetchServerState();
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: lang === 'sw' ? 'Hitilafu ya mtandao.' : 'Network connection error.',
      };
    }
  };

  const handleUnclaimDevice = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/device/unclaim', {
        method: 'POST',
        headers: authHeaders(false),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'Failed to unpair device.' };
      }
      persistStateLocally({
        ...farmState,
        device: data.device,
        mqtt: data.mqtt ?? DEFAULT_MQTT,
        telemetryHistory: data.telemetryHistory ?? [],
        wateringEvents: data.wateringEvents ?? [],
        sync: data.sync ?? farmState.sync,
      });
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: lang === 'sw' ? 'Hitilafu ya mtandao.' : 'Network connection error.',
      };
    }
  };

  const handleConfigureMqtt = async (payload: {
    enabled: boolean;
    broker_url: string;
    telemetry_topic: string;
    command_topic: string;
    client_id: string;
    username?: string;
    password?: string;
  }): Promise<{ ok: boolean; mqtt?: MqttConfig; error?: string }> => {
    try {
      const res = await fetch('/api/device/mqtt', {
        method: 'POST',
        headers: authHeaders(true),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error };
      }
      persistStateLocally({ ...farmState, mqtt: data.mqtt });
      return { ok: true, mqtt: data.mqtt };
    } catch {
      return {
        ok: false,
        error: lang === 'sw' ? 'Hitilafu ya mtandao.' : 'Network connection error.',
      };
    }
  };

  const handleTestMqttPublish = async (): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/device/mqtt/test-publish', {
        method: 'POST',
        headers: authHeaders(false),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error };
      }
      return { ok: true };
    } catch {
      return {
        ok: false,
        error: lang === 'sw' ? 'Hitilafu ya mtandao.' : 'Network connection error.',
      };
    }
  };

  const handleSyncSupabase = async (): Promise<{ ok: boolean; pulled?: number; error?: string }> => {
    try {
      const res = await fetch('/api/sync/supabase', {
        method: 'POST',
        headers: authHeaders(false),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return { ok: false, error: 'Session expired. Please sign in again.' };
      }
      const raw = await res.text();
      const data = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {};
      if (!res.ok || data.ok === false) {
        return {
          ok: false,
          error:
            (typeof data.error === 'string' && data.error) ||
            `Supabase sync failed (HTTP ${res.status}).`,
        };
      }
      setFarmState((prev) => {
        const next: FarmStateResponse = {
          ...prev,
          device: (data.device as FarmStateResponse['device']) ?? prev.device,
          sync: (data.sync as FarmStateResponse['sync']) ?? prev.sync,
          telemetryHistory:
            (data.telemetryHistory as FarmStateResponse['telemetryHistory']) ?? prev.telemetryHistory,
          wateringEvents:
            (data.wateringEvents as FarmStateResponse['wateringEvents']) ?? prev.wateringEvents,
        };
        if (authUser && !authUser.isGuest) {
          try {
            localStorage.setItem(`${STORAGE_STATE_KEY}_${authUser.id}`, JSON.stringify(next));
          } catch {
            // ignore quota
          }
        }
        return next;
      });
      return { ok: true, pulled: Number(data.pulledTelemetry ?? 0) };
    } catch {
      return {
        ok: false,
        error: lang === 'sw' ? 'Hitilafu ya mtandao.' : 'Network connection error.',
      };
    }
  };

  const handleTestEsp32Http = async (): Promise<{ ok: boolean; pumpReq?: string; error?: string }> => {
    try {
      const latest = farmState.telemetryHistory[farmState.telemetryHistory.length - 1];
      const res = await fetch('/api/esp32/telemetry', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-device-serial': farmState.device.serial_number,
          'x-claim-code': farmState.device.claim_code,
        },
        body: JSON.stringify({
          serial_number: farmState.device.serial_number,
          claim_code: farmState.device.claim_code,
          moisture: Number(Math.max(15, Math.min(85, (latest?.soilMoisture ?? 45) + (Math.random() * 2 - 1))).toFixed(1)),
          ph: latest?.ph ?? 6.5,
          ec: latest?.ec ?? 1420,
          temperature: latest?.temperature ?? 26.1,
          airTemperature: Number(((latest?.airTemperature ?? latest?.temperature ?? 26.1) + (Math.random() * 0.4 - 0.2)).toFixed(1)),
          humidity: latest?.humidity ?? 56,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || 'ESP32 HTTP test failed.' };
      }
      await fetchServerState();
      return { ok: true, pumpReq: data.pump_req };
    } catch {
      return {
        ok: false,
        error: lang === 'sw' ? 'Hitilafu ya mtandao.' : 'Network connection error.',
      };
    }
  };

  const handleGenerateWeeklyReport = async () => {
    try {
      const res = await fetch('/api/reports/weekly', {
        method: 'POST',
        headers: authHeaders(false),
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      if (res.ok) {
        const data = await res.json();
        persistStateLocally({ ...farmState, weeklyReports: data.weeklyReports });
      }
    } catch {
      // ignore offline report save
    }
  };

  if (!authToken) {
    return (
      <LoginView
        lang={lang}
        onToggleLang={handleToggleLang}
        onAuthSuccess={handleAuthSuccess}
      />
    );
  }

  const latestTelemetry =
    farmState.telemetryHistory[farmState.telemetryHistory.length - 1] ?? null;

  return (
    <div className="min-h-screen bg-[#F5F7F3] text-[#182414] pb-24 md:pb-12">
      <HeaderNav
        activeTab={activeTab}
        onSelectTab={(tab) => handleNavigate(tab)}
        lang={lang}
        farmerName={farmState.profile.name}
        avatarUrl={farmState.profile.avatar_url}
      />

      <OfflineIndicator
        pendingCount={offlineQueue.length}
        lang={lang}
        onSyncNow={syncOfflineQueue}
        isSyncing={isSyncing}
      />

      <main className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
        {activeTab === 'home' && (
          <HomeView
            lang={lang}
            onToggleLang={handleToggleLang}
            profile={farmState.profile}
            device={farmState.device}
            latestTelemetry={latestTelemetry}
            weather={weather}
            news={farmState.news}
            onNavigate={handleNavigate}
            onTogglePump={handleTogglePump}
            onToggleMode={handleToggleMode}
            onRefreshNews={handleRefreshNews}
            isPumpBusy={isPumpBusy}
          />
        )}

        {activeTab === 'monitor' && (
          <MonitorView
            lang={lang}
            device={farmState.device}
            mqtt={farmState.mqtt ?? DEFAULT_MQTT}
            sync={farmState.sync ?? DEFAULT_SYNC}
            telemetryHistory={farmState.telemetryHistory}
            wateringEvents={farmState.wateringEvents}
            onTogglePump={handleTogglePump}
            onToggleMode={handleToggleMode}
            onRecordTelemetry={handleRecordTelemetry}
            onConfigureMqtt={handleConfigureMqtt}
            onTestMqttPublish={handleTestMqttPublish}
            onSyncSupabase={handleSyncSupabase}
            onTestEsp32Http={handleTestEsp32Http}
            onGenerateWeeklyReport={handleGenerateWeeklyReport}
            onNavigate={handleNavigate}
            isPumpBusy={isPumpBusy}
          />
        )}

        {activeTab === 'market' && (
          <MarketView
            lang={lang}
            marketPrices={farmState.marketPrices}
            agriProducts={farmState.agriProducts}
            farmDoctors={farmState.farmDoctors}
            doctorRequests={farmState.doctorRequests}
            onRefreshMarket={handleRefreshMarket}
            onSubmitProduct={handleSubmitAgriProduct}
            onBookDoctor={handleBookDoctor}
            onNavigate={handleNavigate}
          />
        )}

        {activeTab === 'advisor' && (
          <AdvisorView
            lang={lang}
            authToken={authToken}
            farmerName={farmState.profile.name}
            latestTelemetry={latestTelemetry}
            initialPrompt={advisorPrompt}
            openDiagnoseSignal={diagnoseSignal}
            onConsumeInitialPrompt={() => setAdvisorPrompt(null)}
            onAuthExpired={handleSessionExpired}
            onBack={() => handleNavigate('home')}
          />
        )}

        {activeTab === 'guides' && (
          <GuidesView lang={lang} onNavigate={handleNavigate} />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            lang={lang}
            isGuest={Boolean(authUser?.isGuest)}
            profile={farmState.profile}
            device={farmState.device}
            mqtt={farmState.mqtt ?? DEFAULT_MQTT}
            sync={farmState.sync ?? DEFAULT_SYNC}
            weeklyReports={farmState.weeklyReports}
            onSaveProfile={handleSaveProfile}
            onClaimDevice={handleClaimDevice}
            onUnclaimDevice={handleUnclaimDevice}
            onConfigureMqtt={handleConfigureMqtt}
            onSyncSupabase={handleSyncSupabase}
            onNavigate={handleNavigate}
            onLogout={handleLogout}
          />
        )}
      </main>

      <footer className="mx-auto max-w-7xl border-t border-[#E4EAE0] px-4 py-6 text-xs text-[#7C8C76] sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span>
            © 2026 Robinson R Mbise · Publisher & Co-Founder of Farmers Hope · DBTTC Dodoma
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => setShowPrivacyModal(true)}
              className="font-semibold text-[#3C6A22] hover:underline"
            >
              {lang === 'sw' ? 'Sera ya Faragha' : 'Privacy Policy'}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('guides')}
              className="hover:text-[#182414]"
            >
              {lang === 'sw' ? 'Miongozo' : 'Guides'}
            </button>
            <button
              type="button"
              onClick={() => handleNavigate('profile')}
              className="hover:text-[#182414]"
            >
              {lang === 'sw' ? 'Wasifu & Vifaa' : 'Profile & Hardware'}
            </button>
          </div>
        </div>
      </footer>

      <PrivacyPolicyModal
        isOpen={showPrivacyModal}
        onClose={() => setShowPrivacyModal(false)}
        lang={lang}
      />
    </div>
  );
}
