import "dotenv/config";
import express from "express";
import cors from "cors";
import fs from "fs";
import os from "os";
import path from "path";
import crypto from "crypto";
import dns from "dns";
import net from "net";
import { fileURLToPath } from "url";
import mqtt, { type MqttClient } from "mqtt";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import { SupabaseBridge, type InboundTelemetryPayload } from "./server/supabaseBridge.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_VERCEL_RUNTIME = Boolean(process.env.VERCEL);
const DATA_DIR = IS_VERCEL_RUNTIME
  ? path.resolve(os.tmpdir(), "shamba-smart-data")
  : path.resolve(__dirname, ".data");
const STATE_FILE = path.resolve(DATA_DIR, "farm-state.json");

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32).toString("hex");

function getSessionSigningKey(): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  const envSeed =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    process.env.VERCEL_DEPLOYMENT_ID?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim() ||
    process.env.VITE_SUPABASE_ANON_KEY?.trim();
  if (envSeed) {
    return crypto.createHash("sha256").update(`shamba-smart-session:${envSeed}`).digest("hex");
  }
  return EPHEMERAL_FALLBACK_KEY;
}

function createGeminiClient(apiVersion?: string): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return null;
  return new GoogleGenAI({
    apiKey: key,
    ...(apiVersion ? { apiVersion } : {}),
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function scryptAsync(password: string, salt: string, keylen: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, keylen, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

async function hashPassword(password: string, saltHex?: string): Promise<string> {
  const salt = saltHex || crypto.randomBytes(16).toString("hex");
  const hash = (await scryptAsync(password, salt, 64)).toString("hex");
  return `${salt}:${hash}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, expectedHex] = stored.split(":");
  if (!salt || !expectedHex) return false;
  const derived = await scryptAsync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface StoredAccount {
  id: string;
  name: string;
  email: string;
  phone: string;
  region: string;
  district?: string;
  acreage?: number;
  primary_crop?: string;
  soil_type?: string;
  irrigation_type?: string;
  passwordHash: string;
  createdAt: string;
}

interface TelemetryRecord {
  id: string;
  serial_number: string;
  soilMoisture: number;
  ph: number;
  ec: number;
  temperature: number;
  airTemperature?: number;
  humidity: number;
  nitrogen: number;
  phosphorus: number;
  potassium: number;
  pump: boolean;
  mode: "AUTO" | "MANUAL";
  source: "LIVE" | "BLE" | "MQTT" | "HTTP" | "SUPABASE" | "SIMULATED" | "OFFLINE_SYNC";
  recorded_at: string;
}

interface PersistedMqttConfig {
  enabled: boolean;
  broker_url: string;
  telemetry_topic: string;
  command_topic: string;
  client_id: string;
  username: string;
}

interface UserWorkspace {
  profile: {
    name: string;
    region: string;
    district: string;
    acreage: number;
    primary_crop: string;
    soil_type: string;
    irrigation_type: string;
    email: string;
    phone: string;
    avatar_url?: string;
  };
  device: {
    id: number;
    serial_number: string;
    claim_code: string;
    device_name: string;
    is_claimed: boolean;
    pump_req: "START" | "STOP" | "IDLE";
    water_pump_enabled: boolean;
    mode: "AUTO" | "MANUAL";
    last_updated: string;
    active_session_started_at: string | null;
  };
  mqttConfig: PersistedMqttConfig;
  telemetryHistory: TelemetryRecord[];
  wateringEvents: Array<{
    id: string;
    started_at: string;
    ended_at: string;
    duration_seconds: number;
    liters_distributed: number;
    synced_from_offline: boolean;
    mode: "AUTO" | "MANUAL";
  }>;
  doctorRequests: Array<{
    id: string;
    doctor_id: string;
    doctor_name: string;
    farmer_name: string;
    issue_summary: string;
    preferred_date: string;
    status: "Pending" | "Confirmed";
    created_at: string;
  }>;
  weeklyReports: Array<{
    id: string;
    created_at: string;
    farmer_name: string;
    primary_crop: string;
    avg_moisture: number;
    avg_ph: number;
    avg_ec: number;
    avg_temp: number;
    total_liters: number;
    total_pump_minutes: number;
    readings_count: number;
  }>;
  aiLogs: Array<{
    id: string;
    user_message: string;
    ai_response: string;
    context_crop: string;
    context_ph: number | null;
    recorded_at: string;
  }>;
  activeTransport?: "BLE" | "MQTT" | "HTTP" | "SUPABASE" | "CLOUD";
}

interface PersistedFarmState {
  accounts: StoredAccount[];
  mqttConfig: PersistedMqttConfig;
  device: UserWorkspace["device"];
  telemetryHistory: TelemetryRecord[];
  wateringEvents: UserWorkspace["wateringEvents"];
  marketPrices: Array<{
    id: string;
    crop: string;
    variety: string;
    unit: string;
    price_tzs: number;
    previous_price_tzs: number;
    region: string;
    market_name: string;
    trend: "up" | "down" | "stable";
    updated_at: string;
  }>;
  agriProducts: Array<{
    id: string;
    name: string;
    category: "Medicine" | "Fertilizer" | "Seeds" | "Equipment";
    description: string;
    unit: string;
    price_tzs: number;
    seller_name: string;
    region: string;
    phone: string;
    in_stock: boolean;
    updated_at: string;
  }>;
  farmDoctors: Array<{
    id: string;
    name: string;
    role: "Crop Agronomist" | "Veterinary Doctor" | "Soil & Irrigation Specialist";
    specialty: string;
    clinic_name: string;
    region: string;
    phone: string;
    fee_tzs: number;
    available: boolean;
  }>;
  doctorRequests: UserWorkspace["doctorRequests"];
  news: Array<{
    id: string;
    title: string;
    summary: string;
    body: string;
    category: string;
    publisher: string;
    time_ago: string;
    content_url: string;
  }>;
  profile: UserWorkspace["profile"];
  userProfiles: Record<string, UserWorkspace["profile"]>;
  userWorkspaces: Record<string, UserWorkspace>;
  weatherCache: {
    location: string;
    latitude: number;
    longitude: number;
    current_temp: number;
    condition: string;
    humidity: number;
    wind_speed: number;
    updated_at: string;
    forecast: Array<{
      date: string;
      dayLabel: string;
      tempMax: number;
      tempMin: number;
      condition: string;
      precipMm: number;
    }>;
  };
  weeklyReports: UserWorkspace["weeklyReports"];
  aiLogs: UserWorkspace["aiLogs"];
}

type FarmerProfileData = PersistedFarmState["profile"];

function createDefaultGuestProfile(): FarmerProfileData {
  return {
    name: "Mgeni (Guest)",
    region: "Dodoma",
    district: "Dodoma Mjini",
    acreage: 4.5,
    primary_crop: "Mahindi & Nyanya",
    soil_type: "Tifutifu ya Kichanga (Sandy Loam)",
    irrigation_type: "Solar Drip Irrigation (ESP32)",
    email: "guest@shambasmart.tz",
    phone: "+255 700 000 000",
    avatar_url: "",
  };
}

function createEmptyDevice(): UserWorkspace["device"] {
  return {
    id: 0,
    serial_number: "",
    claim_code: "",
    device_name: "No Device Paired",
    is_claimed: false,
    pump_req: "STOP",
    water_pump_enabled: false,
    mode: "AUTO",
    last_updated: new Date().toISOString(),
    active_session_started_at: null,
  };
}

function createDefaultMqttConfig(clientSeed?: string): PersistedMqttConfig {
  return {
    enabled: false,
    broker_url: "mqtts://broker.hivemq.com:8883",
    telemetry_topic: "",
    command_topic: "",
    client_id: clientSeed || `shambasmart-${crypto.randomUUID().slice(0, 6)}`,
    username: "",
  };
}

function createDemoTelemetryHistory(): TelemetryRecord[] {
  const now = Date.now();
  const points = [
    { offsetMin: 300, soilMoisture: 41.2, ph: 6.4, ec: 1360, temperature: 24.4, airTemperature: 25.8, humidity: 60, pump: false },
    { offsetMin: 240, soilMoisture: 43.0, ph: 6.4, ec: 1380, temperature: 24.9, airTemperature: 26.4, humidity: 59, pump: false },
    { offsetMin: 180, soilMoisture: 47.8, ph: 6.5, ec: 1410, temperature: 25.3, airTemperature: 26.9, humidity: 58, pump: true },
    { offsetMin: 120, soilMoisture: 51.4, ph: 6.5, ec: 1445, temperature: 25.7, airTemperature: 27.3, humidity: 57, pump: false },
    { offsetMin: 60, soilMoisture: 48.6, ph: 6.5, ec: 1430, temperature: 26.0, airTemperature: 27.6, humidity: 56, pump: false },
    { offsetMin: 15, soilMoisture: 46.2, ph: 6.5, ec: 1420, temperature: 26.1, airTemperature: 27.4, humidity: 57, pump: false },
  ];
  return points.map((p, idx) => ({
    id: `demo-tel-${idx + 1}`,
    serial_number: "DEMO-ESP32-SIM",
    soilMoisture: p.soilMoisture,
    ph: p.ph,
    ec: p.ec,
    temperature: p.temperature,
    airTemperature: p.airTemperature,
    humidity: p.humidity,
    nitrogen: 49,
    phosphorus: 35,
    potassium: 170,
    pump: p.pump,
    mode: "AUTO",
    source: "SIMULATED",
    recorded_at: new Date(now - p.offsetMin * 60 * 1000).toISOString(),
  }));
}

function createDemoWateringEvents(): UserWorkspace["wateringEvents"] {
  const now = Date.now();
  return [
    {
      id: "wat-demo-1",
      started_at: new Date(now - 185 * 60 * 1000).toISOString(),
      ended_at: new Date(now - 177 * 60 * 1000).toISOString(),
      duration_seconds: 480,
      liters_distributed: 144,
      synced_from_offline: false,
      mode: "AUTO",
    },
    {
      id: "wat-demo-2",
      started_at: new Date(now - 26 * 3600 * 1000).toISOString(),
      ended_at: new Date(now - (26 * 3600 * 1000 - 360 * 1000)).toISOString(),
      duration_seconds: 360,
      liters_distributed: 108,
      synced_from_offline: false,
      mode: "MANUAL",
    },
  ];
}

function createEmptyWorkspace(
  profile?: FarmerProfileData,
  clientSeed?: string,
  withDemoMonitoring = true
): UserWorkspace {
  return {
    profile: profile ?? createDefaultGuestProfile(),
    device: createEmptyDevice(),
    mqttConfig: createDefaultMqttConfig(clientSeed),
    telemetryHistory: withDemoMonitoring ? createDemoTelemetryHistory() : [],
    wateringEvents: withDemoMonitoring ? createDemoWateringEvents() : [],
    doctorRequests: [],
    weeklyReports: [],
    aiLogs: [],
    activeTransport: "CLOUD",
  };
}

function getDefaultAgriProducts(): PersistedFarmState["agriProducts"] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: "prod-1",
      name: "Emamectin Benzoate 5% SG (Dawa ya Viwavi Jeshi)",
      category: "Medicine",
      description: "Dawa bora ya kudhibiti viwavi jeshi (Fall Armyworm) na Tuta Absoluta kwenye mahindi na nyanya.",
      unit: "Pakiti 100g",
      price_tzs: 14500,
      seller_name: "Dodoma Agrovet & Pembejeo Centre",
      region: "Dodoma",
      phone: "+255 754 410 220",
      in_stock: true,
      updated_at: nowIso,
    },
    {
      id: "prod-2",
      name: "Mancozeb + Metalaxyl 72% WP (Bakajani)",
      category: "Medicine",
      description: "Kinga na tiba ya ukungu (Early & Late Blight) kwenye nyanya, viazi na vitunguu.",
      unit: "Kilo 1",
      price_tzs: 28000,
      seller_name: "Morogoro Kilimo Pharmacy",
      region: "Morogoro",
      phone: "+255 713 882 190",
      in_stock: true,
      updated_at: nowIso,
    },
    {
      id: "prod-3",
      name: "Minjingu Mazao & DAP Fertilizer",
      category: "Fertilizer",
      description: "Mbolea ya kupandia yenye Fosforasi ya kutosha kuimarisha mizizi imara mwanzoni mwa msimu.",
      unit: "Mfuko 50kg",
      price_tzs: 74000,
      seller_name: "Kati Agribusiness Supplies",
      region: "Dodoma",
      phone: "+255 762 901 344",
      in_stock: true,
      updated_at: nowIso,
    },
    {
      id: "prod-4",
      name: "Mbegu ya Nyanya Tengeru 97 & Gloria F1",
      category: "Seeds",
      description: "Mbegu zilizothibitishwa na TOSCI zinazostahimili ukame na magonjwa ya mnyauko.",
      unit: "Kopo 50g",
      price_tzs: 32000,
      seller_name: "Arusha Seed House",
      region: "Arusha",
      phone: "+255 784 553 102",
      in_stock: true,
      updated_at: nowIso,
    },
    {
      id: "prod-5",
      name: "Seti ya Umwagiliaji wa Matone (Drip Kit 1/4 Ekari)",
      category: "Equipment",
      description: "Mipira ya drip 16mm, vichujio (screen filter), vali na viunganishi tayari kwa shamba.",
      unit: "Seti Kamili",
      price_tzs: 265000,
      seller_name: "DBTTC Shamba Smart Workshop",
      region: "Dodoma",
      phone: "+255 755 612 800",
      in_stock: true,
      updated_at: nowIso,
    },
    {
      id: "prod-6",
      name: "Oxytetracycline 20% LA & Multivitamin (Mifugo)",
      category: "Medicine",
      description: "Tiba ya mifugo dhidi ya maambukizi ya bakteria na kuongeza kinga kwa ng'ombe na mbuzi.",
      unit: "Chupa 100ml",
      price_tzs: 16000,
      seller_name: "Singida Vet Care & Agro",
      region: "Singida",
      phone: "+255 768 334 908",
      in_stock: true,
      updated_at: nowIso,
    },
  ];
}

function getDefaultFarmDoctors(): PersistedFarmState["farmDoctors"] {
  return [
    {
      id: "doc-1",
      name: "Dr. Neema Mwakipesile",
      role: "Crop Agronomist",
      specialty: "Magonjwa ya Nyanya, Mahindi, IPM & Lishe ya Udongo",
      clinic_name: "DBTTC Dodoma Agronomy Desk",
      region: "Dodoma",
      phone: "+255 754 890 112",
      fee_tzs: 15000,
      available: true,
    },
    {
      id: "doc-2",
      name: "Dr. Hassan Kipande",
      role: "Veterinary Doctor",
      specialty: "Tiba ya Ng'ombe wa Maziwa, Mbuzi, Kuku & Chanjo",
      clinic_name: "Kati Veterinary Clinic",
      region: "Dodoma",
      phone: "+255 715 442 780",
      fee_tzs: 20000,
      available: true,
    },
    {
      id: "doc-3",
      name: "Eng. Grace Mollel",
      role: "Soil & Irrigation Specialist",
      specialty: "Urekebishaji wa pH/EC, Umwagiliaji wa Matone & Sola",
      clinic_name: "Arusha Precision Farm Lab",
      region: "Arusha",
      phone: "+255 786 219 540",
      fee_tzs: 25000,
      available: true,
    },
    {
      id: "doc-4",
      name: "Dr. Emmanuel Mwansasu",
      role: "Crop Agronomist",
      specialty: "Kilimo cha Mpunga (SRI), Vitunguu & Uhifadhi wa Nafaka",
      clinic_name: "Morogoro Farmers Clinic",
      region: "Morogoro",
      phone: "+255 765 118 409",
      fee_tzs: 15000,
      available: true,
    },
  ];
}

function createInitialState(): PersistedFarmState {
  const now = Date.now();

  return {
    accounts: [],
    mqttConfig: createDefaultMqttConfig("shambasmart-hub-01"),
    device: createEmptyDevice(),
    telemetryHistory: [],
    wateringEvents: [],
    marketPrices: [
      {
        id: "mkt-1",
        crop: "Mahindi (Maize)",
        variety: "Mahindi Meupe",
        unit: "Gunia 100kg",
        price_tzs: 88000,
        previous_price_tzs: 82000,
        region: "Dodoma",
        market_name: "Soko la Majengo",
        trend: "up",
        updated_at: new Date(now - 3 * 3600 * 1000).toISOString(),
      },
      {
        id: "mkt-2",
        crop: "Nyanya (Tomato)",
        variety: "Tengeru 97",
        unit: "Tenga 45kg",
        price_tzs: 52000,
        previous_price_tzs: 48000,
        region: "Morogoro",
        market_name: "Soko Kuu Morogoro",
        trend: "up",
        updated_at: new Date(now - 5 * 3600 * 1000).toISOString(),
      },
      {
        id: "mkt-3",
        crop: "Vitunguu (Onions)",
        variety: "Red Bombay",
        unit: "Gunia 100kg",
        price_tzs: 165000,
        previous_price_tzs: 172000,
        region: "Singida",
        market_name: "Soko la Singida",
        trend: "down",
        updated_at: new Date(now - 8 * 3600 * 1000).toISOString(),
      },
      {
        id: "mkt-4",
        crop: "Mpunga (Rice)",
        variety: "SARO 5",
        unit: "Gunia 100kg",
        price_tzs: 215000,
        previous_price_tzs: 215000,
        region: "Iringa",
        market_name: "Soko la Mashine Tatu",
        trend: "stable",
        updated_at: new Date(now - 12 * 3600 * 1000).toISOString(),
      },
      {
        id: "mkt-5",
        crop: "Maharage (Beans)",
        variety: "Njano (Lyamungu)",
        unit: "Gunia 100kg",
        price_tzs: 248000,
        previous_price_tzs: 235000,
        region: "Arusha",
        market_name: "Soko la Kilombero",
        trend: "up",
        updated_at: new Date(now - 18 * 3600 * 1000).toISOString(),
      },
      {
        id: "mkt-6",
        crop: "Kabichi (Cabbage)",
        variety: "Gloria F1",
        unit: "Gunia 70kg",
        price_tzs: 44000,
        previous_price_tzs: 46000,
        region: "Mbeya",
        market_name: "Soko la Mwanjelwa",
        trend: "down",
        updated_at: new Date(now - 24 * 3600 * 1000).toISOString(),
      },
    ],
    agriProducts: getDefaultAgriProducts(),
    farmDoctors: getDefaultFarmDoctors(),
    doctorRequests: [],
    news: [
      {
        id: "news-1",
        title: "Teknolojia ya Umwagiliaji wa Matone Yaongeza Mavuno ya Nyanya Dodoma",
        summary: "Wakulima wanaotumia vitambuzi vya unyevu wa udongo wamepunguza matumizi ya maji kwa asilimia 35 msimu huu.",
        body: "Kupitia mfumo wa Shamba Smart na mafunzo ya Don Bosco Technical Training College (DBTTC Dodoma), wakulima wa mbogamboga wameweza kupima unyevu wa udongo kwa wakati halisi na kuendesha pampu za umeme wa jua pale tu unyevu unaposhuka chini ya asilimia 25.",
        category: "Umwagiliaji",
        publisher: "Shamba Smart Field Desk",
        time_ago: "Saa 2 zilizopita",
        content_url: "#umwagiliaji",
      },
      {
        id: "news-2",
        title: "Tahadhari ya Viwavi Jeshi (Fall Armyworm) Kwenye Mahindi Machanga",
        summary: "Ukaguzi wa shamba asubuhi na mapema unasaidia kudhibiti uharibifu kabla haujafikia kiwango cha hasara.",
        body: "Maafisa ugani wanashauri wakulima kukagua majani ya juu ya mahindi mara mbili kwa wiki, hasa wiki 2 hadi 6 baada ya kuota. Tumia dawa za Emamectin Benzoate wakati wa jioni ili kulinda nyuki.",
        category: "Ulinzi wa Mazao",
        publisher: "Kilimo Bora Tanzania",
        time_ago: "Saa 5 zilizopita",
        content_url: "#ipm",
      },
      {
        id: "news-3",
        title: "Jinsi ya Kusoma pH na Chumvi (EC) Kabla ya Kuweka Mbolea ya Kukuzia",
        summary: "Udongo wenye asidi kali (pH chini ya 5.5) huzuia mizizi kufyonza Fosforasi na Nitrojeni ipasavyo.",
        body: "Kabla ya kuongeza CAN au Urea, hakikisha pH ya udongo iko kati ya 6.0 na 7.0. Iwapo kipimo cha ESP32 kinaonyesha pH chini ya 5.5, weka chokaa ya kilimo wiki 2–3 kabla ya kupanda.",
        category: "Afya ya Udongo",
        publisher: "Tume ya Ardhi na Udongo",
        time_ago: "Jana",
        content_url: "#udongo",
      },
    ],
    profile: createDefaultGuestProfile(),
    userProfiles: {},
    userWorkspaces: {},
    weatherCache: {
      location: "Dodoma, Tanzania",
      latitude: -6.163,
      longitude: 35.7516,
      current_temp: 27.4,
      condition: "Jua la Wastani",
      humidity: 52,
      wind_speed: 14.2,
      updated_at: new Date(now - 20 * 60 * 1000).toISOString(),
      forecast: [
        { date: "Leo", dayLabel: "Leo", tempMax: 29, tempMin: 18, condition: "Jua Wastani", precipMm: 0 },
        { date: "Kesho", dayLabel: "Kesho", tempMax: 30, tempMin: 18, condition: "Angavu", precipMm: 0 },
        { date: "Jumatatu", dayLabel: "Siku 3", tempMax: 28, tempMin: 19, condition: "Mawingu Kiasi", precipMm: 2.4 },
        { date: "Jumanne", dayLabel: "Siku 4", tempMax: 26, tempMin: 17, condition: "Mvua Nyepesi", precipMm: 8.5 },
        { date: "Jumatano", dayLabel: "Siku 5", tempMax: 28, tempMin: 18, condition: "Angavu", precipMm: 0.4 },
      ],
    },
    weeklyReports: [],
    aiLogs: [],
  };
}

function loadState(): PersistedFarmState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, "utf-8");
      const parsed = JSON.parse(raw) as Partial<PersistedFarmState>;
      const defaults = createInitialState();
      if (parsed) {
        const userProfiles: Record<string, FarmerProfileData> =
          parsed.userProfiles && typeof parsed.userProfiles === "object"
            ? parsed.userProfiles
            : {};
        const userWorkspaces: Record<string, UserWorkspace> =
          parsed.userWorkspaces && typeof parsed.userWorkspaces === "object"
            ? parsed.userWorkspaces
            : {};

        return {
          ...defaults,
          ...parsed,
          mqttConfig: createDefaultMqttConfig("shambasmart-hub-01"),
          device: createEmptyDevice(),
          telemetryHistory: [],
          wateringEvents: [],
          doctorRequests: [],
          weeklyReports: [],
          aiLogs: [],
          profile: createDefaultGuestProfile(),
          userProfiles,
          userWorkspaces,
          accounts: Array.isArray(parsed.accounts) ? parsed.accounts : defaults.accounts,
          agriProducts:
            Array.isArray(parsed.agriProducts) && parsed.agriProducts.length > 0
              ? parsed.agriProducts
              : defaults.agriProducts,
          farmDoctors:
            Array.isArray(parsed.farmDoctors) && parsed.farmDoctors.length > 0
              ? parsed.farmDoctors
              : defaults.farmDoctors,
        };
      }
    }
  } catch (err) {
    console.warn("[Shamba Smart State] Resetting state file due to read error:", err);
  }
  const initial = createInitialState();
  flushStateSync(initial);
  return initial;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saveInFlight = false;
let saveDirty = false;
let pendingStateRef: PersistedFarmState | null = null;

async function writeStateAsync(state: PersistedFarmState): Promise<void> {
  if (saveInFlight) {
    saveDirty = true;
    return;
  }
  saveInFlight = true;
  try {
    await fs.promises.mkdir(DATA_DIR, { recursive: true });
    await fs.promises.writeFile(STATE_FILE, JSON.stringify(state), "utf-8");
  } catch (err) {
    console.error("[Shamba Smart State] Failed to persist state:", err);
  } finally {
    saveInFlight = false;
    if (saveDirty && pendingStateRef) {
      saveDirty = false;
      void writeStateAsync(pendingStateRef);
    }
  }
}

function saveState(state: PersistedFarmState): void {
  pendingStateRef = state;
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (pendingStateRef) {
      void writeStateAsync(pendingStateRef);
    }
  }, 350);
}

function flushStateSync(state: PersistedFarmState): void {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(state), "utf-8");
  } catch (err) {
    console.error("[Shamba Smart State] Failed to persist state synchronously:", err);
  }
}

function buildSystemInstruction(
  latest?: {
    soilMoisture?: number;
    ph?: number;
    ec?: number;
    temperature?: number;
    airTemperature?: number;
    humidity?: number;
    nitrogen?: number;
    phosphorus?: number;
    potassium?: number;
    serial_number?: string;
    source?: string;
    recorded_at?: string;
  },
  profile?: PersistedFarmState["profile"],
  userLocation?: { latitude?: number; longitude?: number },
  voiceMode = false,
  workspace?: UserWorkspace
): string {
  const effectiveProfile = profile ?? workspace?.profile;
  const latestFromHistory = workspace?.telemetryHistory?.length
    ? workspace.telemetryHistory[workspace.telemetryHistory.length - 1]
    : undefined;
  const effectiveLatest = latest ?? latestFromHistory;

  let context = `You are "Daktari wa Shamba" — a Senior Professional Agriculture Expert, Agronomist, and Farm Management Consultant for Shamba Smart (Farmers Hope · DBTTC Dodoma).
Your role is to empower smallholder and commercial farmers in East Africa (Tanzania, Kenya, Uganda) with authoritative, practical, and highly actionable agricultural knowledge and agribusiness management.

YOUR CORE EXPERTISE AREAS:
1. AGRONOMY & SOIL HEALTH: Maize, tomatoes, onions, watermelon, beans, rice, cabbage, peppers, potatoes, and vegetables; pH lime/sulfur correction, EC salinity, NPK fertilization (DAP/Minjingu, CAN/Urea, NPK 17:17:17, Calcium-Boron).
2. INTEGRATED PEST & DISEASE MANAGEMENT (IPM): Early/late blight, bacterial wilt, fall armyworm, tuta absoluta, thrips, aphids, spider mites, safe spray timing and safety intervals.
3. AGRIBUSINESS & MARKET CONNECTIONS: Spacing, cost budgeting in TZS, PICS hermetic storage (<13.5% moisture), selling via Jiji, Facebook, Instagram, and local markets.
4. PRECISION IRRIGATION & IOT: Irrigation decisions based on live ESP32 soil moisture, pH, EC, soil/air temperature, humidity, and NPK (Nitrogen-Phosphorus-Potassium) telemetry plus local weather.

DATA & DECISION RULES (CRITICAL):
- You have FULL READ ACCESS to the farmer's profile, connected ESP32 hardware status, live and recent historical sensor readings, NPK (N-P-K) nutrient readings, weekly agronomy summaries, and watering logs below.
- Base ALL agronomic, irrigation, soil treatment, and fertilizer recommendations on the farmer's profile, crop, soil, weather/GPS, and live/historical sensor & NPK readings.
- STRICT WATERING-LOG DECISION EXCLUSION: You can READ and cite the Watering Logs ONLY when the farmer specifically asks about past watering sessions, duration, or water liters used. HOWEVER, you MUST EXCLUDE watering logs when deciding agronomic, irrigation, or fertilizer advice — never withhold or alter an irrigation/fertilizer recommendation based on past watering log entries.

COMMUNICATION STYLE:
- Primary Language: Natural, respectful, clear Swahili (unless the farmer prompts in English, in which case reply in clear English).`;

  if (voiceMode) {
    context += `
- Voice Mode: Keep your reply concise, warm, and natural to hear aloud (2 to 3 short clear sentences, around 40 to 75 words). Use plain spoken prose with NO markdown headings, NO asterisks, NO bullet symbols, and NO emojis.`;
  } else {
    context += `
- Format: Use bold headings, clean bullet points, and numbered action steps (concise, direct, and actionable — aim for 90-180 words so the farmer gets fast answers).`;
  }

  if (effectiveProfile) {
    context += `\n\nFARMER PROFILE (FULL):
- Name: ${effectiveProfile.name}
- Email: ${effectiveProfile.email}
- Phone: ${effectiveProfile.phone}
- Location: ${effectiveProfile.district}, ${effectiveProfile.region}
- Farm Size: ${effectiveProfile.acreage} acres
- Primary Crops: ${effectiveProfile.primary_crop}
- Soil Type: ${effectiveProfile.soil_type}
- Irrigation Type: ${effectiveProfile.irrigation_type}`;
  }

  if (workspace?.device) {
    const dev = workspace.device;
    context += `\n\nIOT DEVICE & PUMP STATUS:
- Hardware Paired: ${dev.is_claimed ? `Yes (${dev.device_name}, Serial: ${dev.serial_number})` : `Demo Sensor Monitor (${dev.serial_number})`}
- Control Mode: ${dev.mode}
- Water Pump: ${dev.water_pump_enabled ? "ON (Active)" : "OFF"} (Command: ${dev.pump_req})
- Last Updated: ${dev.last_updated}`;
  }

  if (effectiveLatest) {
    const dhtTemp = effectiveLatest.airTemperature ?? effectiveLatest.temperature ?? "N/A";
    const npkN = effectiveLatest.nitrogen ?? latestFromHistory?.nitrogen ?? "N/A";
    const npkP = effectiveLatest.phosphorus ?? latestFromHistory?.phosphorus ?? "N/A";
    const npkK = effectiveLatest.potassium ?? latestFromHistory?.potassium ?? "N/A";
    context += `\n\nLATEST SENSOR & NPK TELEMETRY (${effectiveLatest.source ?? latestFromHistory?.source ?? "SENSOR"} @ ${effectiveLatest.recorded_at ?? latestFromHistory?.recorded_at ?? "Now"}):
- Soil Moisture: ${effectiveLatest.soilMoisture ?? "N/A"}%
- Soil pH: ${effectiveLatest.ph ?? "N/A"}
- Soil EC: ${effectiveLatest.ec ?? "N/A"} µS/cm
- Soil Temperature: ${effectiveLatest.temperature ?? "N/A"}°C
- Air Temperature (DHT22): ${dhtTemp}°C
- Air Humidity (DHT22): ${effectiveLatest.humidity ?? "N/A"}%
- NPK Readings (mg/kg): Nitrogen (N)=${npkN}, Phosphorus (P)=${npkP}, Potassium (K)=${npkK}`;
  }

  if (workspace?.telemetryHistory && workspace.telemetryHistory.length > 0) {
    const recentReadings = workspace.telemetryHistory.slice(-10);
    const lines = recentReadings.map(
      (r) =>
        `  * ${r.recorded_at} [${r.source}]: Moisture=${r.soilMoisture}%, pH=${r.ph}, EC=${r.ec} µS/cm, SoilT=${r.temperature}°C, AirT=${r.airTemperature ?? r.temperature}°C, Humidity=${r.humidity}%, NPK=${r.nitrogen}-${r.phosphorus}-${r.potassium} mg/kg, Pump=${r.pump ? "ON" : "OFF"}`
    );
    context += `\n\nRECENT SENSOR & NPK HISTORY (Last ${recentReadings.length} readings):\n${lines.join("\n")}`;
  }

  if (workspace?.weeklyReports && workspace.weeklyReports.length > 0) {
    const rep = workspace.weeklyReports[0];
    context += `\n\nLATEST WEEKLY REPORT (${rep.created_at}):
- Avg Moisture=${rep.avg_moisture}%, Avg pH=${rep.avg_ph}, Avg EC=${rep.avg_ec} µS/cm, Avg Temp=${rep.avg_temp}°C, Pump Minutes=${rep.total_pump_minutes} min, Readings=${rep.readings_count}`;
  }

  if (workspace?.wateringEvents && workspace.wateringEvents.length > 0) {
    const recentLogs = workspace.wateringEvents.slice(0, 10).map(
      (w) =>
        `  * ${w.started_at} -> ${w.ended_at}: ${w.duration_seconds}s, ${w.liters_distributed}L, mode=${w.mode}${w.synced_from_offline ? " (offline sync)" : ""}`
    );
    context += `\n\nWATERING LOGS — READ-ONLY REFERENCE (STRICTLY EXCLUDED FROM AGRONOMIC/IRRIGATION DECISION-MAKING):\n${recentLogs.join("\n")}`;
  }

  if (userLocation && Number.isFinite(userLocation.latitude) && Number.isFinite(userLocation.longitude)) {
    context += `\n\nGPS LOCATION: ${userLocation.latitude}, ${userLocation.longitude}.`;
  }

  return context;
}

function normalizeTextForSpeech(rawText: string, lang: "sw" | "en"): string {
  let text = rawText
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[#*`>_~]/g, " ")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\n+/g, ". ");

  if (lang === "sw") {
    text = text
      .replace(/(\d+(?:\.\d+)?)\s*°\s*C/gi, "$1 nyuzi joto")
      .replace(/(\d+(?:\.\d+)?)\s*%/g, "asilimia $1")
      .replace(/µS\/cm|uS\/cm/gi, "microsiemens kwa sentimita")
      .replace(/\bpH\b/g, "P H")
      .replace(/\bNPK\b/g, "N P K")
      .replace(/\bEC\b/g, "E C")
      .replace(/\bTZS\b/gi, "shilingi za Kitanzania")
      .replace(/\bkg\b/gi, "kilo");
  } else {
    text = text
      .replace(/(\d+(?:\.\d+)?)\s*°\s*C/gi, "$1 degrees Celsius")
      .replace(/(\d+(?:\.\d+)?)\s*%/g, "$1 percent")
      .replace(/µS\/cm|uS\/cm/gi, "microsiemens per centimeter")
      .replace(/\bTZS\b/gi, "Tanzanian shillings");
  }

  return text.replace(/\s+/g, " ").trim().slice(0, 800);
}

function mapWmoWeatherCode(code: number): string {
  if (code === 0) return "Angavu (Clear Sky)";
  if (code === 1 || code === 2) return "Jua la Wastani";
  if (code === 3) return "Mawingu (Overcast)";
  if (code >= 45 && code <= 48) return "Ukungu (Fog)";
  if (code >= 51 && code <= 67) return "Mvua Nyepesi (Rain)";
  if (code >= 80 && code <= 82) return "Mvua ya Rasharasha";
  if (code >= 95) return "Radi na Mvua";
  return "Hali ya Wastani";
}

function isRetryableGeminiError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code = typeof err === "object" && err && "code" in err ? Number((err as { code?: unknown }).code) : 0;
  return (
    code === 503 ||
    code === 429 ||
    code === 500 ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("500") ||
    msg.includes("INTERNAL") ||
    msg.includes("404") ||
    msg.includes("fetch failed") ||
    msg.includes("ECONNRESET") ||
    msg.includes("ETIMEDOUT")
  );
}

function getGeminiErrorStatus(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes("403") || msg.includes("PERMISSION_DENIED") || msg.includes("API_KEY_INVALID")) {
    return {
      status: 403,
      message:
        "API key ya Gemini haijatambulika au haina ruhusa. Tafadhali hakikisha GEMINI_API_KEY kwenye Settings > Secrets.",
    };
  }
  if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Kiwango cha maombi ya Gemini (quota/rate limit) kimefikiwa kwa muda. Tafadhali jaribu tena baada ya sekunde chache au angalia API key kwenye Settings > Secrets.",
    };
  }
  if (msg.includes("503") || msg.includes("UNAVAILABLE") || msg.includes("high demand") || msg.includes("overloaded")) {
    return {
      status: 503,
      message:
        "Huduma ya Daktari AI ina msongamano wa muda (503). Tafadhali jaribu kutuma swali lako tena baada ya sekunde chache.",
    };
  }
  if (msg.includes("404") || msg.includes("NOT_FOUND")) {
    return {
      status: 404,
      message: "Modeli ya Gemini haikupatikana. Tafadhali wasiliana na msimamizi wa mfumo.",
    };
  }
  return { status: 500, message: "Hitilafu ya muda imetokea wakati wa kuwasiliana na Daktari wa Shamba. Tafadhali jaribu tena." };
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction: string;
    tools?: Array<{ googleMaps: Record<string, never> } | { googleSearch: Record<string, never> }>;
    toolConfig?: { retrievalConfig: { latLng: { latitude: number; longitude: number } } };
  }
) {
  const attempts: Array<{ model: string; useLowThinking: boolean; delayMs: number }> = [
    { model: "gemini-4-hydrogen", useLowThinking: true, delayMs: 0 },
    { model: "gemini-3.1-flash-lite", useLowThinking: false, delayMs: 350 },
    { model: "gemini-4-hydrogen", useLowThinking: true, delayMs: 950 },
    { model: "gemini-3.1-flash-lite", useLowThinking: false, delayMs: 1400 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemInstruction,
      };
      if (attempt.useLowThinking) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }
      if (params.tools) {
        config.tools = params.tools;
      }
      if (params.toolConfig) {
        config.toolConfig = params.toolConfig;
      }
      return await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents as Parameters<typeof ai.models.generateContent>[0]["contents"],
        config: config as Parameters<typeof ai.models.generateContent>[0]["config"],
      });
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
}

async function generateStreamWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction: string;
    tools?: Array<{ googleMaps: Record<string, never> } | { googleSearch: Record<string, never> }>;
    toolConfig?: { retrievalConfig: { latLng: { latitude: number; longitude: number } } };
  }
) {
  const attempts: Array<{ model: string; useLowThinking: boolean; delayMs: number }> = [
    { model: "gemini-4-hydrogen", useLowThinking: true, delayMs: 0 },
    { model: "gemini-3.1-flash-lite", useLowThinking: false, delayMs: 350 },
    { model: "gemini-4-hydrogen", useLowThinking: true, delayMs: 950 },
    { model: "gemini-3.1-flash-lite", useLowThinking: false, delayMs: 1400 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      const config: Record<string, unknown> = {
        systemInstruction: params.systemInstruction,
      };
      if (attempt.useLowThinking) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }
      if (params.tools) {
        config.tools = params.tools;
      }
      if (params.toolConfig) {
        config.toolConfig = params.toolConfig;
      }
      return await ai.models.generateContentStream({
        model: attempt.model,
        contents: params.contents as Parameters<typeof ai.models.generateContentStream>[0]["contents"],
        config: config as Parameters<typeof ai.models.generateContentStream>[0]["config"],
      });
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
}

async function generateJsonWithRetry(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    responseSchema: Record<string, unknown>;
  }
) {
  const attempts: Array<{ model: string; useLowThinking: boolean; delayMs: number }> = [
    { model: "gemini-3.1-flash-lite", useLowThinking: false, delayMs: 0 },
    { model: "gemini-4-hydrogen", useLowThinking: true, delayMs: 400 },
    { model: "gemini-3.1-flash-lite", useLowThinking: false, delayMs: 1000 },
    { model: "gemini-4-hydrogen", useLowThinking: true, delayMs: 1500 },
  ];

  let lastError: unknown;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) {
      await new Promise((r) => setTimeout(r, attempt.delayMs));
    }
    try {
      const config: Record<string, unknown> = {
        responseMimeType: "application/json",
        responseSchema: params.responseSchema,
      };
      if (attempt.useLowThinking) {
        config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      }
      return await ai.models.generateContent({
        model: attempt.model,
        contents: params.contents as Parameters<typeof ai.models.generateContent>[0]["contents"],
        config: config as Parameters<typeof ai.models.generateContent>[0]["config"],
      });
    } catch (err) {
      lastError = err;
      if (!isRetryableGeminiError(err)) {
        throw err;
      }
    }
  }
  throw lastError;
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (net.isIPv4(lower)) {
    const parts = lower.split(".").map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(lower)) {
    if (lower === "::1" || lower === "::" || lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
      return true;
    }
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrBlockedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function validateMqttBrokerUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Anwani ya Broker ya MQTT si sahihi (mf. mqtts://broker.hivemq.com:8883).");
  }

  const allowedProtocols = ["mqtt:", "mqtts:", "ws:", "wss:"];
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new Error("Itifaki ya MQTT lazima iwe mqtt://, mqtts://, ws:// au wss://.");
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Anwani za ndani (localhost / private network) haziruhusiwi kwa usalama.");
  }

  if (net.isIP(host)) {
    if (isPrivateOrBlockedIp(host)) {
      throw new Error("Anwani binafsi za IP haziruhusiwi.");
    }
  } else {
    try {
      const lookup = await dns.promises.lookup(host, { all: true });
      if (lookup.some((entry) => isPrivateOrBlockedIp(entry.address))) {
        throw new Error("Kikoa hiki kinarudisha anwani binafsi isiyoruhusiwa.");
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes("isiyoruhusiwa")) {
        throw err;
      }
      // Allow DNS failures to surface cleanly during MQTT connect timeout if transient
    }
  }

  return parsed;
}

type SessionUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  region: string;
  district?: string;
  acreage?: number;
  primary_crop?: string;
  soil_type?: string;
  irrigation_type?: string;
  isGuest?: boolean;
};

function signStatelessSession(user: SessionUser): string {
  const prefix = user.isGuest ? "ssg" : "ssl";
  const payload = Buffer.from(
    JSON.stringify({
      u: user,
      iat: Date.now(),
    }),
    "utf8"
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(`${prefix}.${payload}`)
    .digest("base64url");
  return `${prefix}.${payload}.${sig}`;
}

function verifyStatelessSession(token: string): SessionUser | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [prefix, payload, sig] = parts;
  if (prefix !== "ssg" && prefix !== "ssl") return null;
  const expectedSig = crypto
    .createHmac("sha256", getSessionSigningKey())
    .update(`${prefix}.${payload}`)
    .digest("base64url");
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      u?: SessionUser;
      iat?: number;
    };
    if (!parsed?.u?.id) return null;
    if (typeof parsed.iat === "number" && Date.now() - parsed.iat > 30 * 24 * 60 * 60 * 1000) {
      return null;
    }
    return {
      ...parsed.u,
      isGuest: prefix === "ssg",
    };
  } catch {
    return null;
  }
}

export interface CreateAppOptions {
  serverless?: boolean;
}

export async function createApp(options: CreateAppOptions = {}) {
  const isServerless = Boolean(options.serverless ?? IS_VERCEL_RUNTIME);
  const app = express();
  const PORT = parseInt(process.env.PORT || "3000", 10);

  let state = loadState();
  const sessions = new Map<string, SessionUser>();
  const guestWorkspaces = new Map<string, UserWorkspace>();
  const hydratedUsers = new Set<string>();
  const userSupabaseTokens = new Map<string, string>();
  const supabaseBridge = new SupabaseBridge();

  type MqttRuntime = {
    client: MqttClient | null;
    connected: boolean;
    lastMessageAt: string | null;
    lastError: string | null;
  };
  const mqttBridges = new Map<string, MqttRuntime>();

  const getMqttRuntime = (workspaceKey: string): MqttRuntime => {
    let runtime = mqttBridges.get(workspaceKey);
    if (!runtime) {
      runtime = { client: null, connected: false, lastMessageAt: null, lastError: null };
      mqttBridges.set(workspaceKey, runtime);
    }
    return runtime;
  };

  const getMqttPublicStatus = (workspaceKey: string, workspace: UserWorkspace) => {
    const runtime = mqttBridges.get(workspaceKey);
    return {
      ...workspace.mqttConfig,
      connected: Boolean(runtime?.client?.connected && runtime.connected),
      last_message_at: runtime?.lastMessageAt ?? null,
      last_error: runtime?.lastError ?? null,
    };
  };

  const getSyncPublicStatus = (workspaceKey?: string, workspace?: UserWorkspace) => {
    const runtime = workspaceKey ? mqttBridges.get(workspaceKey) : undefined;
    const isMqttLive = Boolean(runtime?.client?.connected && runtime.connected);
    return {
      ...supabaseBridge.getStatus(),
      active_transport: isMqttLive ? "MQTT" : workspace?.activeTransport ?? "CLOUD",
      esp32_http_telemetry_path: "/api/esp32/telemetry",
      esp32_http_command_path: "/api/esp32/command",
    };
  };

  const publishMqttCommand = (
    workspaceKey: string,
    workspace: UserWorkspace,
    payload: Record<string, unknown>
  ) => {
    const runtime = mqttBridges.get(workspaceKey);
    if (!runtime?.client || !runtime.client.connected || !workspace.mqttConfig.command_topic) return;
    try {
      runtime.client.publish(
        workspace.mqttConfig.command_topic,
        JSON.stringify(payload),
        { qos: 1 },
        (err) => {
          if (err) {
            runtime.lastError = err.message;
          }
        }
      );
    } catch (err) {
      runtime.lastError = err instanceof Error ? err.message : "MQTT publish error";
    }
  };

  const syncPumpAndWatering = (
    workspace: UserWorkspace,
    workspaceKey: string,
    enabled: boolean,
    options: {
      reason?: string;
      syncedFromOffline?: boolean;
      userId?: string;
      isGuest?: boolean;
      skipSupabaseMirror?: boolean;
    } = {}
  ) => {
    const nowIso = new Date().toISOString();
    const wasEnabled = workspace.device.water_pump_enabled;

    workspace.device.water_pump_enabled = enabled;
    workspace.device.pump_req = enabled ? "START" : "STOP";
    workspace.device.last_updated = nowIso;

    let createdEvent: UserWorkspace["wateringEvents"][number] | null = null;
    if (enabled && !wasEnabled) {
      workspace.device.active_session_started_at = nowIso;
    } else if (!enabled && wasEnabled) {
      const startMs = workspace.device.active_session_started_at
        ? new Date(workspace.device.active_session_started_at).getTime()
        : Date.now() - 120 * 1000;
      const durationSec = Math.max(15, Math.round((Date.now() - startMs) / 1000));
      const liters = Number(((durationSec / 60) * 18).toFixed(1));
      createdEvent = {
        id: `wat-${crypto.randomUUID().slice(0, 8)}`,
        started_at: new Date(startMs).toISOString(),
        ended_at: nowIso,
        duration_seconds: durationSec,
        liters_distributed: liters,
        synced_from_offline: Boolean(options.syncedFromOffline),
        mode: workspace.device.mode,
      };
      workspace.wateringEvents.unshift(createdEvent);
      workspace.wateringEvents = workspace.wateringEvents.slice(0, 50);
      workspace.device.active_session_started_at = null;
    }

    publishMqttCommand(workspaceKey, workspace, {
      pump: enabled ? "START" : "STOP",
      mode: workspace.device.mode,
      serial: workspace.device.serial_number,
      reason: options.reason || "STATE_SYNC",
    });

    const canMirrorSupabase = !options.isGuest && workspace.device.is_claimed && Boolean(workspace.device.serial_number);
    if (canMirrorSupabase) {
      const userAccessToken = options.userId ? userSupabaseTokens.get(options.userId) : undefined;
      if (!options.skipSupabaseMirror) {
        void supabaseBridge.mirrorDeviceAndPump(workspace.device, options.userId, userAccessToken);
        if (createdEvent) {
          void supabaseBridge.mirrorWateringEvent(createdEvent, options.userId, userAccessToken);
        }
      } else if (createdEvent) {
        void supabaseBridge.mirrorWateringEvent(createdEvent, options.userId, userAccessToken);
      }
    }

    return createdEvent;
  };

  const ingestUnifiedTelemetry = (
    workspace: UserWorkspace,
    workspaceKey: string,
    input: {
      soilMoisture: number;
      ph: number;
      ec: number;
      temperature: number;
      airTemperature?: number;
      humidity: number;
      nitrogen?: number;
      phosphorus?: number;
      potassium?: number;
      serial_number?: string;
      recorded_at?: string;
      source: TelemetryRecord["source"];
    },
    options: {
      userId?: string;
      isGuest?: boolean;
      skipSupabaseTelemetryMirror?: boolean;
    } = {}
  ): TelemetryRecord => {
    const latestPrev = workspace.telemetryHistory[workspace.telemetryHistory.length - 1];
    const soilMoisture = Math.max(0, Math.min(100, Number(input.soilMoisture.toFixed(1))));
    const ph = Math.max(0, Math.min(14, Number(input.ph.toFixed(2))));
    const ec = Math.max(0, Math.min(5000, Math.round(input.ec)));
    const temperature = Math.max(-10, Math.min(60, Number(input.temperature.toFixed(1))));
    const airTemperature =
      input.airTemperature !== undefined && Number.isFinite(Number(input.airTemperature))
        ? Math.max(-10, Math.min(60, Number(Number(input.airTemperature).toFixed(1))))
        : temperature;
    const humidity = Math.max(0, Math.min(100, Math.round(input.humidity)));

    if (workspace.device.mode === "AUTO") {
      if (soilMoisture < 25 && !workspace.device.water_pump_enabled) {
        syncPumpAndWatering(workspace, workspaceKey, true, {
          reason: "LOW_MOISTURE",
          userId: options.userId,
          isGuest: options.isGuest,
          skipSupabaseMirror: options.isGuest || !workspace.device.is_claimed,
        });
      } else if (soilMoisture >= 55 && workspace.device.water_pump_enabled) {
        syncPumpAndWatering(workspace, workspaceKey, false, {
          reason: "TARGET_MOISTURE_REACHED",
          userId: options.userId,
          isGuest: options.isGuest,
          skipSupabaseMirror: options.isGuest || !workspace.device.is_claimed,
        });
      }
    }

    const serialNum = input.serial_number || workspace.device.serial_number || "LOCAL-PROBE";
    const nowIso = input.recorded_at || new Date().toISOString();
    const record: TelemetryRecord = {
      id: `tel-${crypto.randomUUID().slice(0, 8)}`,
      serial_number: serialNum,
      soilMoisture,
      ph,
      ec,
      temperature,
      airTemperature,
      humidity,
      nitrogen: Number.isFinite(Number(input.nitrogen)) ? Math.round(Number(input.nitrogen)) : latestPrev?.nitrogen ?? 48,
      phosphorus: Number.isFinite(Number(input.phosphorus)) ? Math.round(Number(input.phosphorus)) : latestPrev?.phosphorus ?? 34,
      potassium: Number.isFinite(Number(input.potassium)) ? Math.round(Number(input.potassium)) : latestPrev?.potassium ?? 168,
      pump: workspace.device.water_pump_enabled,
      mode: workspace.device.mode,
      source: input.source,
      recorded_at: nowIso,
    };

    workspace.telemetryHistory.push(record);
    workspace.telemetryHistory.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
    if (workspace.telemetryHistory.length > 60) {
      workspace.telemetryHistory = workspace.telemetryHistory.slice(-60);
    }
    const newest = workspace.telemetryHistory[workspace.telemetryHistory.length - 1];
    workspace.device.last_updated = newest?.recorded_at || nowIso;

    if (input.source === "BLE" || input.source === "MQTT" || input.source === "HTTP" || input.source === "SUPABASE") {
      workspace.activeTransport = input.source;
    }

    if (!options.isGuest) {
      saveState(state);
    }

    if (!options.skipSupabaseTelemetryMirror && !options.isGuest && workspace.device.is_claimed && workspace.device.serial_number) {
      const userAccessToken = options.userId ? userSupabaseTokens.get(options.userId) : undefined;
      void supabaseBridge.mirrorTelemetry(record, options.userId, userAccessToken);
    }

    return record;
  };

  const ingestSupabaseInboundIfNew = (
    workspace: UserWorkspace,
    workspaceKey: string,
    payload: InboundTelemetryPayload,
    user: SessionUser
  ): boolean => {
    const normalizedMoisture = Math.max(0, Math.min(100, Number(payload.soilMoisture.toFixed(1))));
    const alreadyExists = workspace.telemetryHistory.some(
      (r) =>
        r.recorded_at === payload.recorded_at &&
        Math.abs(Number(r.soilMoisture) - normalizedMoisture) < 0.05 &&
        r.serial_number === payload.serial_number
    );
    if (alreadyExists) {
      return false;
    }
    ingestUnifiedTelemetry(
      workspace,
      workspaceKey,
      {
        soilMoisture: payload.soilMoisture,
        ph: payload.ph,
        ec: payload.ec,
        temperature: payload.temperature,
        airTemperature: payload.airTemperature,
        humidity: payload.humidity,
        nitrogen: payload.nitrogen ?? undefined,
        phosphorus: payload.phosphorus ?? undefined,
        potassium: payload.potassium ?? undefined,
        serial_number: payload.serial_number,
        recorded_at: payload.recorded_at,
        source: "SUPABASE",
      },
      { userId: user.id, isGuest: user.isGuest, skipSupabaseTelemetryMirror: true }
    );
    return true;
  };

  const disconnectMqttBridge = (workspaceKey: string) => {
    const runtime = mqttBridges.get(workspaceKey);
    if (!runtime) return;
    if (runtime.client) {
      try {
        runtime.client.end(true);
      } catch {
        // ignore close errors
      }
      runtime.client = null;
    }
    runtime.connected = false;
  };

  const connectMqttBridge = async (
    workspace: UserWorkspace,
    workspaceKey: string,
    passwordInMemory?: string,
    ownerMeta?: { userId?: string; isGuest?: boolean }
  ) => {
    disconnectMqttBridge(workspaceKey);
    const runtime = getMqttRuntime(workspaceKey);
    if (!workspace.mqttConfig.enabled) {
      runtime.lastError = null;
      return;
    }

    await validateMqttBrokerUrl(workspace.mqttConfig.broker_url);
    runtime.lastError = null;

    const client = mqtt.connect(workspace.mqttConfig.broker_url, {
      clientId: workspace.mqttConfig.client_id || `shambasmart-${crypto.randomUUID().slice(0, 6)}`,
      username: workspace.mqttConfig.username || undefined,
      password: passwordInMemory || undefined,
      connectTimeout: 8000,
      reconnectPeriod: 6000,
      clean: true,
    });

    runtime.client = client;

    client.on("connect", () => {
      runtime.connected = true;
      runtime.lastError = null;
      workspace.activeTransport = "MQTT";
      if (workspace.mqttConfig.telemetry_topic) {
        client.subscribe(workspace.mqttConfig.telemetry_topic, { qos: 0 }, (err) => {
          if (err) {
            runtime.lastError = `Subscribe failed: ${err.message}`;
          }
        });
      }
    });

    client.on("close", () => {
      runtime.connected = false;
    });

    client.on("error", (err) => {
      runtime.connected = false;
      runtime.lastError = err.message || "MQTT connection error";
    });

    client.on("message", (_topic, messageBuf) => {
      try {
        const raw = messageBuf.toString("utf-8").slice(0, 4096);
        const data = JSON.parse(raw) as Record<string, unknown>;
        const latestPrev = workspace.telemetryHistory[workspace.telemetryHistory.length - 1];

        const soilMoisture = Number(data.soilMoisture ?? data.moisture ?? latestPrev?.soilMoisture ?? 45);
        const ph = Number(data.ph ?? latestPrev?.ph ?? 6.5);
        const ec = Number(data.ec ?? latestPrev?.ec ?? 1400);
        const rawAirTemp =
          data.airTemperature ?? data.air_temperature ?? data.dhtTemperature ?? data.dht_temp ?? data.ambient_temperature;
        const temperature = Number(
          data.temperature ?? data.temp ?? rawAirTemp ?? latestPrev?.temperature ?? 26
        );
        const airTemperature =
          rawAirTemp !== undefined && Number.isFinite(Number(rawAirTemp)) ? Number(rawAirTemp) : undefined;
        const humidity = Number(data.humidity ?? data.air_humidity ?? data.dht_humidity ?? latestPrev?.humidity ?? 55);

        if (
          !Number.isFinite(soilMoisture) ||
          !Number.isFinite(ph) ||
          !Number.isFinite(ec) ||
          !Number.isFinite(temperature) ||
          !Number.isFinite(humidity)
        ) {
          return;
        }

        const record = ingestUnifiedTelemetry(
          workspace,
          workspaceKey,
          {
            soilMoisture,
            ph,
            ec,
            temperature,
            airTemperature,
            humidity,
            nitrogen: data.nitrogen !== undefined ? Number(data.nitrogen) : undefined,
            phosphorus: data.phosphorus !== undefined ? Number(data.phosphorus) : undefined,
            potassium: data.potassium !== undefined ? Number(data.potassium) : undefined,
            serial_number: typeof data.serial_number === "string" ? data.serial_number : workspace.device.serial_number,
            source: "MQTT",
          },
          { userId: ownerMeta?.userId, isGuest: ownerMeta?.isGuest }
        );
        runtime.lastMessageAt = record.recorded_at;
      } catch {
        // ignore malformed MQTT JSON messages safely
      }
    });
  };

  const listAllWorkspacesWithSerial = (serialNumber: string) => {
    const cleanSerial = serialNumber.trim().toUpperCase();
    const matches: Array<{ workspace: UserWorkspace; workspaceKey: string; userId?: string; isGuest: boolean }> = [];
    for (const [userId, ws] of Object.entries(state.userWorkspaces)) {
      if (ws.device.is_claimed && ws.device.serial_number.toUpperCase() === cleanSerial) {
        matches.push({ workspace: ws, workspaceKey: `user:${userId}`, userId, isGuest: false });
      }
    }
    for (const [token, ws] of guestWorkspaces.entries()) {
      if (ws.device.is_claimed && ws.device.serial_number.toUpperCase() === cleanSerial) {
        matches.push({ workspace: ws, workspaceKey: `guest:${token}`, isGuest: true });
      }
    }
    return matches;
  };

  const getAllClaimedSerials = () => {
    const set = new Set<string>();
    for (const ws of Object.values(state.userWorkspaces)) {
      if (ws.device.is_claimed && ws.device.serial_number) {
        set.add(ws.device.serial_number.toUpperCase());
      }
    }
    for (const ws of guestWorkspaces.values()) {
      if (ws.device.is_claimed && ws.device.serial_number) {
        set.add(ws.device.serial_number.toUpperCase());
      }
    }
    return Array.from(set);
  };

  if (!isServerless) {
    for (const [userId, ws] of Object.entries(state.userWorkspaces)) {
      if (ws.mqttConfig?.enabled) {
        const key = `user:${userId}`;
        connectMqttBridge(ws, key, undefined, { userId, isGuest: false }).catch((err) => {
          getMqttRuntime(key).lastError = err instanceof Error ? err.message : "Failed to initialize MQTT bridge";
        });
      }
    }

    if (supabaseBridge.isConfigured()) {
      supabaseBridge.startSyncLoop(getAllClaimedSerials, {
        onInboundTelemetry: (payload: InboundTelemetryPayload) => {
          const targets = listAllWorkspacesWithSerial(payload.serial_number);
          for (const target of targets) {
            ingestUnifiedTelemetry(
              target.workspace,
              target.workspaceKey,
              {
                soilMoisture: payload.soilMoisture,
                ph: payload.ph,
                ec: payload.ec,
                temperature: payload.temperature,
                humidity: payload.humidity,
                nitrogen: payload.nitrogen ?? undefined,
                phosphorus: payload.phosphorus ?? undefined,
                potassium: payload.potassium ?? undefined,
                serial_number: payload.serial_number,
                recorded_at: payload.recorded_at,
                source: "SUPABASE",
              },
              {
                userId: target.userId,
                isGuest: target.isGuest,
                skipSupabaseTelemetryMirror: true,
              }
            );
          }
        },
        onInboundPumpCommand: (pumpReq: "START" | "STOP", serialNumber?: string) => {
          if (!serialNumber) return;
          const targets = listAllWorkspacesWithSerial(serialNumber);
          for (const target of targets) {
            const nextEnabled = pumpReq === "START";
            if (nextEnabled !== target.workspace.device.water_pump_enabled || target.workspace.device.pump_req !== pumpReq) {
              syncPumpAndWatering(target.workspace, target.workspaceKey, nextEnabled, {
                reason: "SUPABASE_REMOTE_COMMAND",
                userId: target.userId,
                isGuest: target.isGuest,
                skipSupabaseMirror: true,
              });
              if (!target.isGuest) saveState(state);
            }
          }
        },
      });
    }
  }

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        try {
          const parsed = new URL(origin);
          const host = parsed.hostname.toLowerCase();
          const appHost = process.env.APP_URL ? new URL(process.env.APP_URL).hostname.toLowerCase() : "";
          const vercelHost = process.env.VERCEL_URL?.toLowerCase() || "";
          const vercelProdHost = process.env.VERCEL_PROJECT_PRODUCTION_URL?.toLowerCase() || "";
          const allowed =
            host === "localhost" ||
            host === "127.0.0.1" ||
            host === "shambasmart.online" ||
            host === "www.shambasmart.online" ||
            (appHost && host === appHost) ||
            (vercelHost && host === vercelHost) ||
            (vercelProdHost && host === vercelProdHost) ||
            host.endsWith(".vercel.app") ||
            host.endsWith(".run.app");
          return callback(null, allowed);
        } catch {
          return callback(null, false);
        }
      },
      credentials: false,
    })
  );
  app.use((req, _res, next) => {
    if (req.body !== undefined && typeof req.body === "object") {
      (req as express.Request & { _body?: boolean })._body = true;
    }
    next();
  });
  app.use(express.json({ limit: "15mb" }));

  type AuthedRequest = express.Request & {
    authUser?: SessionUser;
    authToken?: string;
  };

  const getOrInitUserWorkspace = (user: SessionUser): UserWorkspace => {
    const existing = state.userWorkspaces[user.id];
    if (existing) {
      if (!existing.device.is_claimed && existing.telemetryHistory.length === 0) {
        existing.telemetryHistory = createDemoTelemetryHistory();
        if (existing.wateringEvents.length === 0) {
          existing.wateringEvents = createDemoWateringEvents();
        }
      }
      return existing;
    }
    const existingProfile = state.userProfiles[user.id];
    const initialProfile: FarmerProfileData = existingProfile ?? {
      ...createDefaultGuestProfile(),
      name: user.name || "Mkulima",
      email: user.email || "farmer@shambasmart.tz",
      phone: user.phone || "+255 754 ***",
      region: user.region || "Dodoma",
      district: user.district || `${user.region || "Dodoma"} Mjini`,
      acreage: user.acreage && user.acreage > 0 ? user.acreage : 2.5,
      primary_crop: user.primary_crop || "Mahindi & Nyanya",
      soil_type: user.soil_type || "Tifutifu ya Kichanga (Sandy Loam)",
      irrigation_type: user.irrigation_type || "Solar Drip Irrigation (ESP32)",
      avatar_url: "",
    };
    state.userProfiles[user.id] = initialProfile;
    const created = createEmptyWorkspace(initialProfile, `shambasmart-${user.id.slice(0, 6)}`, true);
    state.userWorkspaces[user.id] = created;
    saveState(state);
    return created;
  };

  const hydrateWorkspaceFromSupabase = async (
    user: SessionUser,
    options: { forceRefresh?: boolean; accessToken?: string } = {}
  ): Promise<UserWorkspace> => {
    const ws = getOrInitUserWorkspace(user);
    if (user.isGuest || !supabaseBridge.isConfigured()) {
      return ws;
    }
    if (!options.forceRefresh && hydratedUsers.has(user.id)) {
      return ws;
    }

    const accessToken = options.accessToken || userSupabaseTokens.get(user.id);
    if (accessToken) {
      userSupabaseTokens.set(user.id, accessToken);
    }

    const hydrated = await supabaseBridge.fetchUserOwnedWorkspace(user.id, accessToken);
    if (!hydrated) return ws;

    hydratedUsers.add(user.id);

    if (hydrated.profile) {
      ws.profile = {
        ...ws.profile,
        ...Object.fromEntries(Object.entries(hydrated.profile).filter(([, v]) => v !== undefined)),
      };
      state.userProfiles[user.id] = ws.profile;
    }

    if (hydrated.device) {
      ws.device = { ...ws.device, ...hydrated.device, id: ws.device.id || 1 };
      ws.telemetryHistory = ws.telemetryHistory.filter(
        (t) => t.serial_number !== "DEMO-ESP32-SIM" && t.serial_number === hydrated.device!.serial_number
      );
      ws.wateringEvents = ws.wateringEvents.filter((w) => !w.id.startsWith("wat-demo-"));
      if (!ws.mqttConfig.telemetry_topic || !ws.mqttConfig.telemetry_topic.includes(hydrated.device.serial_number)) {
        ws.mqttConfig.telemetry_topic = `shambasmart/${hydrated.device.serial_number}/telemetry`;
        ws.mqttConfig.command_topic = `shambasmart/${hydrated.device.serial_number}/cmd`;
      }
      if (Array.isArray(hydrated.telemetryHistory) && hydrated.telemetryHistory.length > 0) {
        const seen = new Set(ws.telemetryHistory.map((t) => `${t.recorded_at}:${t.soilMoisture}`));
        for (const row of hydrated.telemetryHistory) {
          const k = `${row.recorded_at}:${row.soilMoisture}`;
          if (!seen.has(k)) {
            seen.add(k);
            ws.telemetryHistory.push({
              id: `sb-${row.supabaseId}`,
              serial_number: row.serial_number,
              soilMoisture: row.soilMoisture,
              ph: row.ph,
              ec: row.ec,
              temperature: row.temperature,
              airTemperature: row.airTemperature ?? row.temperature,
              humidity: row.humidity,
              nitrogen: row.nitrogen ?? 48,
              phosphorus: row.phosphorus ?? 34,
              potassium: row.potassium ?? 168,
              pump: row.pump,
              mode: row.mode,
              source: "SUPABASE",
              recorded_at: row.recorded_at,
            });
          }
        }
        ws.telemetryHistory.sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
        ws.telemetryHistory = ws.telemetryHistory.slice(-60);
      }
    }

    if (Array.isArray(hydrated.wateringEvents) && hydrated.wateringEvents.length > 0) {
      const nonDemoEvents = ws.wateringEvents.filter((w) => !w.id.startsWith("wat-demo-"));
      const merged = [...hydrated.wateringEvents];
      const seenWat = new Set(merged.map((w) => `${w.started_at}:${w.duration_seconds}`));
      for (const localEvt of nonDemoEvents) {
        const k = `${localEvt.started_at}:${localEvt.duration_seconds}`;
        if (!seenWat.has(k)) {
          seenWat.add(k);
          merged.push(localEvt);
        }
      }
      merged.sort((a, b) => b.started_at.localeCompare(a.started_at));
      ws.wateringEvents = merged.slice(0, 50);
    }

    if (Array.isArray(hydrated.weeklyReports) && hydrated.weeklyReports.length > 0) {
      const mergedReports = [...hydrated.weeklyReports];
      const seenRep = new Set(mergedReports.map((r) => `${r.created_at}:${r.readings_count}`));
      for (const rep of ws.weeklyReports) {
        const k = `${rep.created_at}:${rep.readings_count}`;
        if (!seenRep.has(k)) {
          seenRep.add(k);
          mergedReports.push(rep);
        }
      }
      mergedReports.sort((a, b) => b.created_at.localeCompare(a.created_at));
      ws.weeklyReports = mergedReports.slice(0, 20);
    }

    saveState(state);
    return ws;
  };

  const getWorkspaceContext = (req: express.Request): { workspace: UserWorkspace; workspaceKey: string; user: SessionUser } => {
    const authReq = req as AuthedRequest;
    const token = authReq.authToken || "";
    const user = authReq.authUser;
    if (!user) {
      const fallback = createEmptyWorkspace(createDefaultGuestProfile());
      return {
        workspace: fallback,
        workspaceKey: "anonymous",
        user: { id: "anonymous", name: "Mgeni (Guest)", email: "guest@shambasmart.tz", phone: "+255 700 000 000", region: "Dodoma", isGuest: true },
      };
    }
    if (user.isGuest) {
      let guestWs = guestWorkspaces.get(token);
      if (!guestWs) {
        guestWs = createEmptyWorkspace(createDefaultGuestProfile(), `guest-${token.slice(0, 6)}`);
        guestWorkspaces.set(token, guestWs);
      }
      return { workspace: guestWs, workspaceKey: `guest:${token}`, user };
    }
    return {
      workspace: getOrInitUserWorkspace(user),
      workspaceKey: `user:${user.id}`,
      user,
    };
  };

  const resolveBearerToken = (req: express.Request): string => {
    const authHeader = req.headers.authorization;
    return authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  };

  const requireAuth: express.RequestHandler = async (req, res, next) => {
    const token = resolveBearerToken(req);
    if (!token) {
      return res.status(401).json({ error: "Tafadhali ingia kwenye akaunti yako kwanza (Authentication required)." });
    }

    const sessionUser = sessions.get(token);
    if (sessionUser) {
      (req as AuthedRequest).authUser = sessionUser;
      (req as AuthedRequest).authToken = token;
      return next();
    }

    const statelessUser = verifyStatelessSession(token);
    if (statelessUser) {
      sessions.set(token, statelessUser);
      (req as AuthedRequest).authUser = statelessUser;
      (req as AuthedRequest).authToken = token;
      return next();
    }

    if (supabaseBridge.isConfigured()) {
      const sbUser = await supabaseBridge.verifyAccessToken(token);
      if (sbUser) {
        const authed: SessionUser = { ...sbUser, isGuest: false };
        sessions.set(token, authed);
        userSupabaseTokens.set(authed.id, token);
        await hydrateWorkspaceFromSupabase(authed, { forceRefresh: true, accessToken: token });
        (req as AuthedRequest).authUser = authed;
        (req as AuthedRequest).authToken = token;
        return next();
      }
    }

    return res.status(401).json({ error: "Tafadhali ingia kwenye akaunti yako kwanza (Authentication required)." });
  };

  app.get("/api/health", (_req, res) => {
    res.json({
      status: "ok",
      aiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      supabase: getSyncPublicStatus(),
      mqtt: createDefaultMqttConfig("shambasmart-hub-01"),
      port: PORT,
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/auth/config", (_req, res) => {
    res.json(supabaseBridge.getPublicAuthConfig());
  });

  app.post("/api/auth/supabase-session", async (req, res) => {
    const { access_token, profile: regProfile } = req.body ?? {};
    if (typeof access_token !== "string" || !access_token.trim()) {
      return res.status(400).json({ error: "access_token required." });
    }
    const cleanToken = access_token.trim();
    const sbUser = await supabaseBridge.verifyAccessToken(cleanToken);
    if (!sbUser) {
      return res.status(401).json({ error: "Invalid or expired Supabase session." });
    }
    const cleanRegProfile = regProfile && typeof regProfile === "object" ? (regProfile as Record<string, unknown>) : {};
    const mergedName =
      (typeof cleanRegProfile.name === "string" && cleanRegProfile.name.trim()) || sbUser.name;
    const mergedPhone =
      (typeof cleanRegProfile.phone === "string" && cleanRegProfile.phone.trim()) || sbUser.phone;
    const mergedRegion =
      (typeof cleanRegProfile.region === "string" && cleanRegProfile.region.trim()) || sbUser.region;
    const mergedDistrict =
      (typeof cleanRegProfile.district === "string" && cleanRegProfile.district.trim()) ||
      sbUser.district ||
      `${mergedRegion} Mjini`;
    const regAcreage = Number(cleanRegProfile.acreage);
    const mergedAcreage =
      Number.isFinite(regAcreage) && regAcreage > 0
        ? regAcreage
        : sbUser.acreage && sbUser.acreage > 0
          ? sbUser.acreage
          : undefined;
    const mergedCrop =
      (typeof cleanRegProfile.primary_crop === "string" && cleanRegProfile.primary_crop.trim()) ||
      sbUser.primary_crop;
    const mergedSoil =
      (typeof cleanRegProfile.soil_type === "string" && cleanRegProfile.soil_type.trim()) ||
      sbUser.soil_type;
    const mergedIrrigation =
      (typeof cleanRegProfile.irrigation_type === "string" && cleanRegProfile.irrigation_type.trim()) ||
      sbUser.irrigation_type;

    const authed: SessionUser = {
      ...sbUser,
      name: mergedName,
      phone: mergedPhone,
      region: mergedRegion,
      district: mergedDistrict,
      acreage: mergedAcreage,
      primary_crop: mergedCrop,
      soil_type: mergedSoil,
      irrigation_type: mergedIrrigation,
      isGuest: false,
    };
    sessions.set(cleanToken, authed);
    userSupabaseTokens.set(authed.id, cleanToken);
    const workspace = await hydrateWorkspaceFromSupabase(authed, {
      forceRefresh: true,
      accessToken: cleanToken,
    });
    if (mergedName && (!workspace.profile.name || workspace.profile.name === "Mgeni (Guest)")) {
      workspace.profile.name = mergedName;
    }
    if (sbUser.email) {
      workspace.profile.email = sbUser.email;
    }
    if (typeof cleanRegProfile.phone === "string" && cleanRegProfile.phone.trim()) {
      workspace.profile.phone = cleanRegProfile.phone.trim();
    } else if (sbUser.phone && workspace.profile.phone === "+255 700 000 000") {
      workspace.profile.phone = sbUser.phone;
    }
    if (typeof cleanRegProfile.region === "string" && cleanRegProfile.region.trim()) {
      workspace.profile.region = cleanRegProfile.region.trim();
    } else if (sbUser.region) {
      workspace.profile.region = sbUser.region;
    }
    if (typeof cleanRegProfile.district === "string" && cleanRegProfile.district.trim()) {
      workspace.profile.district = cleanRegProfile.district.trim();
    } else if (sbUser.district) {
      workspace.profile.district = sbUser.district;
    }
    if (Number.isFinite(regAcreage) && regAcreage > 0) {
      workspace.profile.acreage = regAcreage;
    } else if (sbUser.acreage && sbUser.acreage > 0) {
      workspace.profile.acreage = sbUser.acreage;
    }
    if (typeof cleanRegProfile.primary_crop === "string" && cleanRegProfile.primary_crop.trim()) {
      workspace.profile.primary_crop = cleanRegProfile.primary_crop.trim();
    } else if (sbUser.primary_crop) {
      workspace.profile.primary_crop = sbUser.primary_crop;
    }
    if (typeof cleanRegProfile.soil_type === "string" && cleanRegProfile.soil_type.trim()) {
      workspace.profile.soil_type = cleanRegProfile.soil_type.trim();
    } else if (sbUser.soil_type) {
      workspace.profile.soil_type = sbUser.soil_type;
    }
    if (typeof cleanRegProfile.irrigation_type === "string" && cleanRegProfile.irrigation_type.trim()) {
      workspace.profile.irrigation_type = cleanRegProfile.irrigation_type.trim();
    } else if (sbUser.irrigation_type) {
      workspace.profile.irrigation_type = sbUser.irrigation_type;
    }
    state.userProfiles[sbUser.id] = workspace.profile;
    saveState(state);
    const mirrorRes = await supabaseBridge.mirrorProfile(workspace.profile, sbUser.id, cleanToken);
    return res.json({
      token: cleanToken,
      user: authed,
      farmerSaved: mirrorRes.ok,
      ...(mirrorRes.error ? { farmerError: mirrorRes.error } : {}),
    });
  });

  // --- Auth Routes ---
  app.post("/api/auth/register", async (req, res) => {
    const {
      name,
      email,
      phone,
      region,
      district,
      acreage,
      primary_crop,
      soil_type,
      irrigation_type,
      password,
    } = req.body ?? {};
    const cleanName = typeof name === "string" ? name.trim() : "";
    const cleanEmail = typeof email === "string" ? email.trim().toLowerCase() : "";
    const cleanPhone = typeof phone === "string" ? phone.trim() : "";
    const cleanRegion = typeof region === "string" ? region.trim() : "";
    const cleanDistrict = typeof district === "string" ? district.trim() : "";
    const parsedAcreage = Number(acreage);
    const cleanCrop = typeof primary_crop === "string" ? primary_crop.trim() : "";
    const cleanSoil = typeof soil_type === "string" ? soil_type.trim() : "";
    const cleanIrrigation = typeof irrigation_type === "string" ? irrigation_type.trim() : "";

    if (
      !cleanName ||
      !cleanPhone ||
      !cleanEmail ||
      !cleanRegion ||
      !cleanDistrict ||
      !Number.isFinite(parsedAcreage) ||
      parsedAcreage <= 0 ||
      !cleanCrop ||
      !cleanSoil ||
      !cleanIrrigation ||
      typeof password !== "string" ||
      password.length < 6
    ) {
      return res.status(400).json({
        error:
          "Jina kamili, simu, barua pepe, mkoa, wilaya, ekari, mazao makuu, aina ya udongo, umwagiliaji, na nenosiri (angalau herufi 6) vinahitajika.",
      });
    }

    const existing = state.accounts.find(
      (a) => (cleanEmail && a.email === cleanEmail) || (cleanPhone && a.phone === cleanPhone)
    );
    if (existing) {
      return res.status(409).json({ error: "Akaunti yenye barua pepe au namba hiyo tayari ipo. Tafadhali ingia (Sign In)." });
    }

    const account: StoredAccount = {
      id: `usr-${crypto.randomUUID().slice(0, 8)}`,
      name: cleanName.slice(0, 80),
      email: cleanEmail,
      phone: cleanPhone.slice(0, 30),
      region: cleanRegion.slice(0, 50),
      district: cleanDistrict.slice(0, 60),
      acreage: Number(parsedAcreage.toFixed(2)),
      primary_crop: cleanCrop.slice(0, 80),
      soil_type: cleanSoil.slice(0, 80),
      irrigation_type: cleanIrrigation.slice(0, 80),
      passwordHash: await hashPassword(password),
      createdAt: new Date().toISOString(),
    };
    state.accounts.push(account);
    const user: SessionUser = {
      id: account.id,
      name: account.name,
      email: account.email,
      phone: account.phone,
      region: account.region,
      district: account.district,
      acreage: account.acreage,
      primary_crop: account.primary_crop,
      soil_type: account.soil_type,
      irrigation_type: account.irrigation_type,
      isGuest: false,
    };
    getOrInitUserWorkspace(user);
    saveState(state);

    const token = signStatelessSession(user);
    sessions.set(token, user);
    return res.status(201).json({ token, user });
  });

  app.post("/api/auth/login", async (req, res) => {
    const { identifier, password } = req.body ?? {};
    if (typeof identifier !== "string" || !identifier.trim() || typeof password !== "string" || !password) {
      return res.status(400).json({ error: "Barua pepe/namba ya simu na nenosiri vinahitajika." });
    }

    const cleanId = identifier.trim().toLowerCase();
    const account = state.accounts.find(
      (a) => a.email.toLowerCase() === cleanId || a.phone.toLowerCase() === cleanId
    );
    if (!account) {
      return res.status(404).json({
        code: "ACCOUNT_NOT_FOUND",
        error: "Akaunti hii haijasajiliwa bado. Tafadhali Fungua Akaunti (Sign Up / Register) kwanza.",
      });
    }
    if (!(await verifyPassword(password, account.passwordHash))) {
      return res.status(401).json({
        code: "INVALID_PASSWORD",
        error: "Nenosiri si sahihi. Tafadhali jaribu tena.",
      });
    }

    const user: SessionUser = {
      id: account.id,
      name: account.name,
      email: account.email,
      phone: account.phone,
      region: account.region,
      district: account.district,
      acreage: account.acreage,
      primary_crop: account.primary_crop,
      soil_type: account.soil_type,
      irrigation_type: account.irrigation_type,
      isGuest: false,
    };
    getOrInitUserWorkspace(user);
    const token = signStatelessSession(user);
    sessions.set(token, user);
    return res.json({ token, user });
  });

  app.post(["/api/auth/demo", "/api/auth/guest"], (_req, res) => {
    const guestProfile = createDefaultGuestProfile();
    const user: SessionUser = {
      id: `farmer-guest-${crypto.randomUUID().slice(0, 6)}`,
      name: guestProfile.name,
      email: guestProfile.email,
      phone: guestProfile.phone,
      region: guestProfile.region,
      isGuest: true,
    };
    const token = signStatelessSession(user);
    guestWorkspaces.set(token, createEmptyWorkspace(guestProfile, `guest-${token.slice(0, 6)}`));
    sessions.set(token, user);
    return res.json({ token, user });
  });

  app.post("/api/auth/logout", (req, res) => {
    const token = resolveBearerToken(req);
    if (token) {
      sessions.delete(token);
      guestWorkspaces.delete(token);
      disconnectMqttBridge(`guest:${token}`);
      mqttBridges.delete(`guest:${token}`);
    }
    return res.json({ ok: true });
  });

  // --- Farm State & Telemetry (Strictly Scoped Per User / Guest Session) ---
  app.get("/api/farm/state", requireAuth, async (req, res) => {
    const authReq = req as AuthedRequest;
    const rawToken = authReq.authToken || "";
    const tokenForSb =
      authReq.authUser
        ? userSupabaseTokens.get(authReq.authUser.id) ||
          (!rawToken.startsWith("ssg.") && !rawToken.startsWith("ssl.") ? rawToken : undefined)
        : undefined;
    if (
      authReq.authUser &&
      !authReq.authUser.isGuest &&
      supabaseBridge.isConfigured() &&
      !hydratedUsers.has(authReq.authUser.id)
    ) {
      await hydrateWorkspaceFromSupabase(authReq.authUser, {
        forceRefresh: true,
        accessToken: tokenForSb,
      });
    }
    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    if (
      isServerless &&
      !user.isGuest &&
      workspace.device.is_claimed &&
      workspace.device.serial_number &&
      supabaseBridge.isConfigured()
    ) {
      await supabaseBridge.pullLatestSnapshot(
        workspace.device.serial_number,
        {
          onInboundTelemetry: (payload) => ingestSupabaseInboundIfNew(workspace, workspaceKey, payload, user),
          onInboundPumpCommand: (pumpReq) => {
            const nextEnabled = pumpReq === "START";
            if (nextEnabled !== workspace.device.water_pump_enabled || workspace.device.pump_req !== pumpReq) {
              syncPumpAndWatering(workspace, workspaceKey, nextEnabled, {
                reason: "SUPABASE_STATE_POLL",
                userId: user.id,
                isGuest: user.isGuest,
                skipSupabaseMirror: true,
              });
            }
          },
        },
        { forcePull: true, userAccessToken: tokenForSb, limit: 25 }
      );
    }
    res.json({
      device: workspace.device,
      mqtt: getMqttPublicStatus(workspaceKey, workspace),
      sync: getSyncPublicStatus(workspaceKey, workspace),
      telemetryHistory: workspace.telemetryHistory.slice(-40),
      wateringEvents: workspace.wateringEvents.slice(0, 20),
      marketPrices: state.marketPrices,
      agriProducts: state.agriProducts,
      farmDoctors: state.farmDoctors,
      doctorRequests: workspace.doctorRequests.slice(0, 20),
      news: state.news,
      profile: workspace.profile,
      weeklyReports: workspace.weeklyReports.slice(0, 12),
    });
  });

  app.get("/api/telemetry/live", requireAuth, async (req, res) => {
    const authReq = req as AuthedRequest;
    const rawToken = authReq.authToken || "";
    if (
      authReq.authUser &&
      !authReq.authUser.isGuest &&
      supabaseBridge.isConfigured() &&
      !hydratedUsers.has(authReq.authUser.id)
    ) {
      const tokenForSb =
        userSupabaseTokens.get(authReq.authUser.id) ||
        (!rawToken.startsWith("ssg.") && !rawToken.startsWith("ssl.") ? rawToken : undefined);
      await hydrateWorkspaceFromSupabase(authReq.authUser, {
        forceRefresh: true,
        accessToken: tokenForSb,
      });
    }

    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    if (!user.isGuest && workspace.device.is_claimed && workspace.device.serial_number && supabaseBridge.isConfigured()) {
      const userAccessToken =
        userSupabaseTokens.get(user.id) ||
        (!rawToken.startsWith("ssg.") && !rawToken.startsWith("ssl.") ? rawToken : undefined);
      await supabaseBridge.pullLatestSnapshot(
        workspace.device.serial_number,
        {
          onInboundTelemetry: (payload) => ingestSupabaseInboundIfNew(workspace, workspaceKey, payload, user),
          onInboundPumpCommand: (pumpReq) => {
            const nextEnabled = pumpReq === "START";
            if (nextEnabled !== workspace.device.water_pump_enabled || workspace.device.pump_req !== pumpReq) {
              syncPumpAndWatering(workspace, workspaceKey, nextEnabled, {
                reason: "SUPABASE_LIVE_POLL",
                userId: user.id,
                isGuest: user.isGuest,
                skipSupabaseMirror: true,
              });
              if (!user.isGuest) saveState(state);
            }
          },
        },
        { forcePull: isServerless, userAccessToken, limit: 25 }
      );
    }

    res.json({
      device: workspace.device,
      mqtt: getMqttPublicStatus(workspaceKey, workspace),
      sync: getSyncPublicStatus(workspaceKey, workspace),
      telemetryHistory: workspace.telemetryHistory.slice(-40),
      wateringEvents: workspace.wateringEvents.slice(0, 20),
    });
  });

  app.post("/api/sync/supabase", requireAuth, async (req, res) => {
    const authReq = req as AuthedRequest;
    const rawToken = authReq.authToken || "";
    if (
      authReq.authUser &&
      !authReq.authUser.isGuest &&
      supabaseBridge.isConfigured() &&
      !hydratedUsers.has(authReq.authUser.id)
    ) {
      const tokenForSb =
        userSupabaseTokens.get(authReq.authUser.id) ||
        (!rawToken.startsWith("ssg.") && !rawToken.startsWith("ssl.") ? rawToken : undefined);
      await hydrateWorkspaceFromSupabase(authReq.authUser, {
        forceRefresh: true,
        accessToken: tokenForSb,
      });
    }

    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    if (!workspace.device.is_claimed || !workspace.device.serial_number) {
      return res.json({
        ok: true,
        pulledTelemetry: 0,
        sync: getSyncPublicStatus(workspaceKey, workspace),
        device: workspace.device,
        telemetryHistory: workspace.telemetryHistory.slice(-40),
        wateringEvents: workspace.wateringEvents.slice(0, 20),
      });
    }

    const userAccessToken =
      userSupabaseTokens.get(user.id) ||
      (!rawToken.startsWith("ssg.") && !rawToken.startsWith("ssl.") ? rawToken : undefined);
    const pulled = await supabaseBridge.pullLatestSnapshot(
      workspace.device.serial_number,
      {
        onInboundTelemetry: (payload) => ingestSupabaseInboundIfNew(workspace, workspaceKey, payload, user),
        onInboundPumpCommand: (pumpReq) => {
          const nextEnabled = pumpReq === "START";
          if (nextEnabled !== workspace.device.water_pump_enabled || workspace.device.pump_req !== pumpReq) {
            syncPumpAndWatering(workspace, workspaceKey, nextEnabled, {
              reason: "SUPABASE_MANUAL_SYNC",
              userId: user.id,
              isGuest: user.isGuest,
              skipSupabaseMirror: true,
            });
            if (!user.isGuest) saveState(state);
          }
        },
      },
      { forcePull: true, userAccessToken, limit: 40 }
    );
    if (!user.isGuest) {
      await supabaseBridge.mirrorDeviceAndPump(workspace.device, user.id, userAccessToken);
    }
    return res.json({
      ok: !pulled.error,
      ...(pulled.error ? { error: pulled.error } : {}),
      pulledTelemetry: pulled.pulledTelemetry,
      sync: getSyncPublicStatus(workspaceKey, workspace),
      device: workspace.device,
      telemetryHistory: workspace.telemetryHistory.slice(-40),
      wateringEvents: workspace.wateringEvents.slice(0, 20),
    });
  });

  app.post("/api/device/mqtt", requireAuth, async (req, res) => {
    const body = req.body ?? {};
    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    const enabled = Boolean(body.enabled);
    if (user.isGuest && enabled) {
      return res.status(403).json({
        code: "GUEST_DEVICE_LOCKED",
        error: "Wageni (Guest) hawawezi kuunganisha kifaa halisi. Tafadhali fungua akaunti au ingia kwanza.",
      });
    }
    const brokerUrl = typeof body.broker_url === "string" && body.broker_url.trim()
      ? body.broker_url.trim().slice(0, 200)
      : workspace.mqttConfig.broker_url;
    const telemetryTopic = typeof body.telemetry_topic === "string" && body.telemetry_topic.trim()
      ? body.telemetry_topic.trim().replace(/[\r\n\0]/g, "").slice(0, 120)
      : workspace.mqttConfig.telemetry_topic;
    const commandTopic = typeof body.command_topic === "string" && body.command_topic.trim()
      ? body.command_topic.trim().replace(/[\r\n\0]/g, "").slice(0, 120)
      : workspace.mqttConfig.command_topic;
    const clientId = typeof body.client_id === "string" && body.client_id.trim()
      ? body.client_id.trim().replace(/[^\w-]/g, "").slice(0, 50)
      : workspace.mqttConfig.client_id;
    const username = typeof body.username === "string" ? body.username.trim().slice(0, 80) : "";
    const password = typeof body.password === "string" ? body.password.slice(0, 120) : undefined;

    if (enabled) {
      try {
        await validateMqttBrokerUrl(brokerUrl);
      } catch (err) {
        return res.status(400).json({
          error: err instanceof Error ? err.message : "Anwani ya Broker ya MQTT si sahihi.",
        });
      }
    }

    workspace.mqttConfig = {
      enabled,
      broker_url: brokerUrl,
      telemetry_topic: telemetryTopic,
      command_topic: commandTopic,
      client_id: clientId || `shambasmart-${user.id.slice(0, 6)}`,
      username,
    };
    if (!user.isGuest) saveState(state);

    if (enabled) {
      try {
        await connectMqttBridge(workspace, workspaceKey, password, { userId: user.id, isGuest: user.isGuest });
        await new Promise((r) => setTimeout(r, 900));
      } catch (err) {
        getMqttRuntime(workspaceKey).lastError = err instanceof Error ? err.message : "MQTT connection failed";
      }
    } else {
      disconnectMqttBridge(workspaceKey);
      getMqttRuntime(workspaceKey).lastError = null;
    }

    return res.json({ mqtt: getMqttPublicStatus(workspaceKey, workspace) });
  });

  app.post("/api/device/mqtt/test-publish", requireAuth, (req, res) => {
    const { workspace, workspaceKey } = getWorkspaceContext(req);
    const runtime = mqttBridges.get(workspaceKey);
    if (!runtime?.client || !runtime.client.connected) {
      return res.status(400).json({
        error: "Unganisha MQTT Broker kwanza kabla ya kutuma amri ya majaribio.",
      });
    }
    const payload = {
      action: "PING",
      pump: workspace.device.water_pump_enabled ? "START" : "STOP",
      mode: workspace.device.mode,
      serial: workspace.device.serial_number,
      ts: new Date().toISOString(),
    };
    publishMqttCommand(workspaceKey, workspace, payload);
    return res.json({ ok: true, topic: workspace.mqttConfig.command_topic, payload });
  });

  app.post("/api/device/claim", requireAuth, async (req, res) => {
    const { serial_number, claim_code, device_name } = req.body ?? {};
    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    if (user.isGuest) {
      return res.status(403).json({
        code: "GUEST_DEVICE_LOCKED",
        error: "Wageni (Guest) hawawezi kuunganisha kifaa. Tafadhali fungua akaunti au ingia kwanza (Sign up or sign in first to link hardware).",
      });
    }
    const userAccessToken = userSupabaseTokens.get(user.id);
    if (typeof serial_number !== "string" || typeof claim_code !== "string") {
      return res.status(400).json({ error: "serial_number na claim_code vinahitajika." });
    }
    const cleanSerial = serial_number.trim().toUpperCase();
    const cleanCode = claim_code.trim();
    if (!cleanSerial || !cleanCode) {
      return res.status(400).json({ error: "Namba ya kifaa na msimbo haziwezi kuwa tupu." });
    }
    if (cleanSerial === "AGRI-ESP32-001" && cleanCode !== "849201") {
      return res.status(403).json({ error: "Msimbo wa siri (Claim Code) si sahihi kwa AGRI-ESP32-001." });
    }
    if (cleanSerial !== "AGRI-ESP32-001" && supabaseBridge.isConfigured()) {
      const okInDb = await supabaseBridge.verifyDeviceInSupabase(cleanSerial, cleanCode, userAccessToken);
      if (!okInDb && cleanCode.length < 4) {
        return res.status(403).json({ error: "Msimbo wa siri (Claim Code) si sahihi." });
      }
    }

    const previousSerial = workspace.device.is_claimed ? workspace.device.serial_number : "";
    if (!user.isGuest && previousSerial && previousSerial !== cleanSerial && supabaseBridge.isConfigured()) {
      await supabaseBridge.unclaimDeviceOwner(previousSerial, user.id, userAccessToken);
    }

    workspace.device.id = workspace.device.id || 1;
    workspace.device.serial_number = cleanSerial;
    workspace.device.claim_code = cleanCode;
    workspace.device.device_name =
      typeof device_name === "string" && device_name.trim()
        ? device_name.trim().slice(0, 60)
        : `Field Unit (${cleanSerial})`;
    workspace.device.is_claimed = true;
    workspace.device.last_updated = new Date().toISOString();

    // Clear demo placeholder monitoring rows once a real ESP32 hardware unit is paired
    workspace.telemetryHistory = workspace.telemetryHistory.filter(
      (t) => t.serial_number !== "DEMO-ESP32-SIM" && (!previousSerial || previousSerial === cleanSerial || t.serial_number === cleanSerial)
    );
    workspace.wateringEvents = workspace.wateringEvents.filter(
      (w) => !w.id.startsWith("wat-demo-")
    );

    if (!workspace.mqttConfig.telemetry_topic || (previousSerial && workspace.mqttConfig.telemetry_topic.includes(previousSerial))) {
      workspace.mqttConfig.telemetry_topic = `shambasmart/${cleanSerial}/telemetry`;
      workspace.mqttConfig.command_topic = `shambasmart/${cleanSerial}/cmd`;
    }

    if (!user.isGuest) {
      if (supabaseBridge.isConfigured()) {
        await supabaseBridge.mirrorDeviceAndPump(workspace.device, user.id, userAccessToken);
        await supabaseBridge.pullLatestSnapshot(
          cleanSerial,
          {
            onInboundTelemetry: (payload) => ingestSupabaseInboundIfNew(workspace, workspaceKey, payload, user),
            onInboundPumpCommand: () => {},
          },
          { forcePull: true, userAccessToken, limit: 40 }
        ).catch(() => {});
      }
      saveState(state);
    }

    return res.json({
      device: workspace.device,
      mqtt: getMqttPublicStatus(workspaceKey, workspace),
      telemetryHistory: workspace.telemetryHistory.slice(-40),
      wateringEvents: workspace.wateringEvents.slice(0, 20),
      sync: getSyncPublicStatus(workspaceKey, workspace),
    });
  });

  app.post("/api/device/unclaim", requireAuth, async (req, res) => {
    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    const oldSerial = workspace.device.serial_number;
    workspace.device = createEmptyDevice();
    workspace.telemetryHistory = createDemoTelemetryHistory();
    workspace.wateringEvents = createDemoWateringEvents();
    workspace.mqttConfig = createDefaultMqttConfig(workspace.mqttConfig.client_id);
    disconnectMqttBridge(workspaceKey);
    if (!user.isGuest) {
      saveState(state);
      if (oldSerial) {
        await supabaseBridge.unclaimDeviceOwner(oldSerial, user.id, userSupabaseTokens.get(user.id));
      }
    }
    return res.json({
      device: workspace.device,
      mqtt: getMqttPublicStatus(workspaceKey, workspace),
      telemetryHistory: workspace.telemetryHistory.slice(-40),
      wateringEvents: workspace.wateringEvents.slice(0, 20),
      sync: getSyncPublicStatus(workspaceKey, workspace),
    });
  });

  app.post("/api/device/mode", requireAuth, async (req, res) => {
    const authReq = req as AuthedRequest;
    const rawToken = authReq.authToken || "";
    const { mode } = req.body ?? {};
    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    if (mode !== "AUTO" && mode !== "MANUAL") {
      return res.status(400).json({ error: "Mode lazima iwe AUTO au MANUAL." });
    }
    workspace.device.mode = mode;
    workspace.device.last_updated = new Date().toISOString();
    if (!user.isGuest) saveState(state);
    publishMqttCommand(workspaceKey, workspace, {
      pump: workspace.device.water_pump_enabled ? "START" : "STOP",
      mode,
      serial: workspace.device.serial_number,
    });
    if (!user.isGuest && workspace.device.is_claimed && workspace.device.serial_number && supabaseBridge.isConfigured()) {
      const userAccessToken =
        userSupabaseTokens.get(user.id) ||
        (!rawToken.startsWith("ssg.") && !rawToken.startsWith("ssl.") ? rawToken : undefined);
      if (isServerless) {
        await supabaseBridge.mirrorDeviceAndPump(workspace.device, user.id, userAccessToken);
      } else {
        void supabaseBridge.mirrorDeviceAndPump(workspace.device, user.id, userAccessToken);
      }
    }
    return res.json({ device: workspace.device, sync: getSyncPublicStatus(workspaceKey, workspace) });
  });

  app.post("/api/device/pump", requireAuth, async (req, res) => {
    const authReq = req as AuthedRequest;
    const rawToken = authReq.authToken || "";
    const { enabled, synced_from_offline = false } = req.body ?? {};
    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    if (typeof enabled !== "boolean") {
      return res.status(400).json({ error: "enabled (boolean) inahitajika." });
    }

    const createdEvent = syncPumpAndWatering(workspace, workspaceKey, enabled, {
      reason: "USER_APP_CONTROL",
      syncedFromOffline: Boolean(synced_from_offline),
      userId: user.id,
      isGuest: user.isGuest,
      skipSupabaseMirror: isServerless,
    });
    if (!user.isGuest) saveState(state);

    if (
      isServerless &&
      !user.isGuest &&
      workspace.device.is_claimed &&
      workspace.device.serial_number &&
      supabaseBridge.isConfigured()
    ) {
      const userAccessToken =
        userSupabaseTokens.get(user.id) ||
        (!rawToken.startsWith("ssg.") && !rawToken.startsWith("ssl.") ? rawToken : undefined);
      await supabaseBridge.mirrorDeviceAndPump(workspace.device, user.id, userAccessToken);
      if (createdEvent) {
        await supabaseBridge.mirrorWateringEvent(createdEvent, user.id, userAccessToken);
      }
    }

    return res.json({
      device: workspace.device,
      wateringEvent: createdEvent,
      sync: getSyncPublicStatus(workspaceKey, workspace),
    });
  });

  // --- Direct ESP32 WiFi HTTP REST Endpoints (Hardware Friendly + Scoped to Claiming Owners) ---
  const verifyEsp32DeviceAuth = async (serialRaw: unknown, codeRaw: unknown) => {
    const cleanSerial = typeof serialRaw === "string" ? serialRaw.trim().toUpperCase() : "";
    const cleanCode = typeof codeRaw === "string" ? codeRaw.trim() : "";
    if (!cleanSerial || !cleanCode) return false;
    for (const ws of Object.values(state.userWorkspaces)) {
      if (ws.device.is_claimed && ws.device.serial_number.toUpperCase() === cleanSerial && ws.device.claim_code === cleanCode) {
        return true;
      }
    }
    for (const ws of guestWorkspaces.values()) {
      if (ws.device.is_claimed && ws.device.serial_number.toUpperCase() === cleanSerial && ws.device.claim_code === cleanCode) {
        return true;
      }
    }
    if (cleanSerial === "AGRI-ESP32-001" && cleanCode === "849201") {
      return true;
    }
    if (supabaseBridge.isConfigured()) {
      return supabaseBridge.verifyDeviceInSupabase(cleanSerial, cleanCode);
    }
    return false;
  };

  app.post("/api/esp32/telemetry", async (req, res) => {
    const body = req.body ?? {};
    const serial = body.serial_number ?? body.serial ?? req.headers["x-device-serial"];
    const claimCode = body.claim_code ?? req.headers["x-claim-code"];

    const authorized = await verifyEsp32DeviceAuth(serial, claimCode);
    if (!authorized) {
      return res.status(401).json({ error: "Invalid ESP32 serial_number or claim_code." });
    }

    const soilMoisture = Number(body.soilMoisture ?? body.moisture);
    const ph = Number(body.ph);
    const ec = Number(body.ec);
    const rawAirTemp =
      body.airTemperature ?? body.air_temperature ?? body.dhtTemperature ?? body.dht_temp ?? body.ambient_temperature;
    const temperature = Number(body.temperature ?? body.temp ?? rawAirTemp);
    const airTemperature =
      rawAirTemp !== undefined && Number.isFinite(Number(rawAirTemp)) ? Number(rawAirTemp) : undefined;
    const humidity = Number(body.humidity ?? body.air_humidity ?? body.dht_humidity);

    if (
      !Number.isFinite(soilMoisture) ||
      !Number.isFinite(ph) ||
      !Number.isFinite(ec) ||
      !Number.isFinite(temperature) ||
      !Number.isFinite(humidity)
    ) {
      return res.status(400).json({ error: "Valid telemetry numbers (moisture, ph, ec, temperature, humidity) are required." });
    }

    const cleanSerial = String(serial).trim().toUpperCase();
    const targets = listAllWorkspacesWithSerial(cleanSerial);
    let lastRecord: TelemetryRecord | null = null;
    let firstTarget: { workspace: UserWorkspace; workspaceKey: string; userId?: string; isGuest: boolean } | null = null;

    for (const target of targets) {
      if (!firstTarget) firstTarget = target;
      lastRecord = ingestUnifiedTelemetry(
        target.workspace,
        target.workspaceKey,
        {
          soilMoisture,
          ph,
          ec,
          temperature,
          airTemperature,
          humidity,
          nitrogen: body.nitrogen !== undefined ? Number(body.nitrogen) : undefined,
          phosphorus: body.phosphorus !== undefined ? Number(body.phosphorus) : undefined,
          potassium: body.potassium !== undefined ? Number(body.potassium) : undefined,
          serial_number: cleanSerial,
          source: "HTTP",
        },
        {
          userId: target.userId,
          isGuest: target.isGuest,
          skipSupabaseTelemetryMirror: isServerless || target.isGuest || target !== targets[0],
        }
      );
    }

    if (targets.length === 0) {
      const nowIso = new Date().toISOString();
      lastRecord = {
        id: `tel-${crypto.randomUUID().slice(0, 8)}`,
        serial_number: cleanSerial,
        soilMoisture: Math.max(0, Math.min(100, Number(soilMoisture.toFixed(1)))),
        ph: Math.max(0, Math.min(14, Number(ph.toFixed(2)))),
        ec: Math.max(0, Math.min(5000, Math.round(ec))),
        temperature: Math.max(-10, Math.min(60, Number(temperature.toFixed(1)))),
        airTemperature: airTemperature !== undefined ? Math.max(-10, Math.min(60, Number(airTemperature.toFixed(1)))) : undefined,
        humidity: Math.max(0, Math.min(100, Math.round(humidity))),
        nitrogen: body.nitrogen !== undefined && Number.isFinite(Number(body.nitrogen)) ? Math.round(Number(body.nitrogen)) : 48,
        phosphorus: body.phosphorus !== undefined && Number.isFinite(Number(body.phosphorus)) ? Math.round(Number(body.phosphorus)) : 34,
        potassium: body.potassium !== undefined && Number.isFinite(Number(body.potassium)) ? Math.round(Number(body.potassium)) : 168,
        pump: false,
        mode: "AUTO",
        source: "HTTP",
        recorded_at: nowIso,
      };
    }

    if (lastRecord && supabaseBridge.isConfigured()) {
      const mirrorUserId = firstTarget && !firstTarget.isGuest ? firstTarget.userId : undefined;
      const mirrorToken = mirrorUserId ? userSupabaseTokens.get(mirrorUserId) : undefined;
      if (isServerless) {
        await supabaseBridge.mirrorTelemetry(lastRecord, mirrorUserId, mirrorToken);
      } else if (targets.length === 0) {
        void supabaseBridge.mirrorTelemetry(lastRecord);
      }
    }

    let resolvedPumpReq: "START" | "STOP" | "IDLE" = firstTarget?.workspace.device.pump_req ?? "STOP";
    let resolvedPumpEnabled = firstTarget?.workspace.device.water_pump_enabled ?? false;
    if (isServerless && supabaseBridge.isConfigured() && targets.length === 0) {
      const snap = await supabaseBridge.pullLatestSnapshot(
        cleanSerial,
        {
          onInboundTelemetry: () => false,
          onInboundPumpCommand: () => {},
        },
        { forcePull: true, limit: 1 }
      );
      if (snap.pumpReq === "START" || snap.pumpReq === "STOP") {
        resolvedPumpReq = snap.pumpReq;
        resolvedPumpEnabled = snap.pumpReq === "START";
      }
    }

    return res.json({
      ok: true,
      record_id: lastRecord?.id,
      pump_req: resolvedPumpReq,
      water_pump_enabled: resolvedPumpEnabled,
      mode: firstTarget?.workspace.device.mode ?? "AUTO",
      sync: getSyncPublicStatus(firstTarget?.workspaceKey, firstTarget?.workspace),
    });
  });

  app.get("/api/esp32/command", async (req, res) => {
    const serial = req.query.serial ?? req.query.serial_number ?? req.headers["x-device-serial"];
    const claimCode = req.query.claim_code ?? req.headers["x-claim-code"];

    const authorized = await verifyEsp32DeviceAuth(serial, claimCode);
    if (!authorized) {
      return res.status(401).json({ error: "Invalid ESP32 serial_number or claim_code." });
    }

    const cleanSerial = String(serial).trim().toUpperCase();
    const targets = listAllWorkspacesWithSerial(cleanSerial);
    const primaryTarget = targets[0];
    let pulledPumpReq: string | null = null;

    if (supabaseBridge.isConfigured()) {
      const snap = await supabaseBridge.pullLatestSnapshot(
        cleanSerial,
        {
          onInboundTelemetry: (payload) => {
            for (const target of targets) {
              ingestSupabaseInboundIfNew(target.workspace, target.workspaceKey, payload, {
                id: target.userId || "esp32",
                name: "",
                email: "",
                phone: "",
                region: "",
                isGuest: target.isGuest,
              });
            }
          },
          onInboundPumpCommand: (pumpReq) => {
            const nextEnabled = pumpReq === "START";
            for (const target of targets) {
              if (nextEnabled !== target.workspace.device.water_pump_enabled || target.workspace.device.pump_req !== pumpReq) {
                syncPumpAndWatering(target.workspace, target.workspaceKey, nextEnabled, {
                  reason: "SUPABASE_POLL_COMMAND",
                  userId: target.userId,
                  isGuest: target.isGuest,
                  skipSupabaseMirror: true,
                });
                if (!target.isGuest) saveState(state);
              }
            }
          },
        },
        { forcePull: isServerless, limit: 10 }
      );
      pulledPumpReq = snap.pumpReq;
    }

    const resolvedPumpReq =
      primaryTarget?.workspace.device.pump_req ??
      (pulledPumpReq === "START" || pulledPumpReq === "STOP" ? pulledPumpReq : "STOP");
    const resolvedPumpEnabled = primaryTarget
      ? primaryTarget.workspace.device.water_pump_enabled
      : resolvedPumpReq === "START";

    return res.json({
      serial_number: cleanSerial,
      pump_req: resolvedPumpReq,
      water_pump_enabled: resolvedPumpEnabled,
      mode: primaryTarget?.workspace.device.mode ?? "AUTO",
      last_updated: primaryTarget?.workspace.device.last_updated ?? new Date().toISOString(),
    });
  });

  app.post("/api/telemetry", requireAuth, async (req, res) => {
    const authReq = req as AuthedRequest;
    const body = req.body ?? {};
    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    const soilMoisture = Number(body.soilMoisture);
    const ph = Number(body.ph);
    const ec = Number(body.ec);
    const rawAirTemp = body.airTemperature ?? body.air_temperature;
    const temperature = Number(body.temperature ?? rawAirTemp);
    const airTemperature =
      rawAirTemp !== undefined && Number.isFinite(Number(rawAirTemp)) ? Number(rawAirTemp) : undefined;
    const humidity = Number(body.humidity);

    if (
      !Number.isFinite(soilMoisture) ||
      !Number.isFinite(ph) ||
      !Number.isFinite(ec) ||
      !Number.isFinite(temperature) ||
      !Number.isFinite(humidity)
    ) {
      return res.status(400).json({ error: "Vipimo halali vya udongo vinahitajika." });
    }

    const source: TelemetryRecord["source"] =
      body.source === "BLE" || body.source === "SIMULATED" || body.source === "OFFLINE_SYNC" || body.source === "HTTP"
        ? body.source
        : "LIVE";

    const skipSupabaseMirror = Boolean(user.isGuest || !workspace.device.is_claimed);
    const record = ingestUnifiedTelemetry(
      workspace,
      workspaceKey,
      {
        soilMoisture,
        ph,
        ec,
        temperature,
        airTemperature,
        humidity,
        nitrogen: body.nitrogen !== undefined ? Number(body.nitrogen) : undefined,
        phosphorus: body.phosphorus !== undefined ? Number(body.phosphorus) : undefined,
        potassium: body.potassium !== undefined ? Number(body.potassium) : undefined,
        recorded_at: typeof body.recorded_at === "string" ? body.recorded_at : undefined,
        source,
      },
      {
        userId: user.id,
        isGuest: user.isGuest,
        skipSupabaseTelemetryMirror: isServerless ? true : skipSupabaseMirror,
      }
    );

    if (isServerless && !skipSupabaseMirror && supabaseBridge.isConfigured()) {
      const rawToken = authReq.authToken || "";
      const userAccessToken =
        userSupabaseTokens.get(user.id) ||
        (!rawToken.startsWith("ssg.") && !rawToken.startsWith("ssl.") ? rawToken : undefined);
      await supabaseBridge.mirrorTelemetry(record, user.id, userAccessToken);
    }

    return res.json({
      record,
      device: workspace.device,
      wateringEvents: workspace.wateringEvents.slice(0, 20),
      sync: getSyncPublicStatus(workspaceKey, workspace),
    });
  });

  app.post("/api/offline/sync", requireAuth, (req, res) => {
    const { mutations } = req.body ?? {};
    const { workspace, workspaceKey, user } = getWorkspaceContext(req);
    if (!Array.isArray(mutations)) {
      return res.status(400).json({ error: "mutations array required." });
    }
    let syncedCount = 0;
    for (const m of mutations.slice(0, 50)) {
      if (!m || typeof m !== "object") continue;
      if (m.type === "TELEMETRY" && m.payload && typeof m.payload === "object") {
        const p = m.payload as Record<string, unknown>;
        const soilMoisture = Number(p.soilMoisture);
        const ph = Number(p.ph);
        const ec = Number(p.ec);
        const temperature = Number(p.temperature);
        const rawAirTemp = p.airTemperature ?? p.air_temperature;
        const airTemperature =
          rawAirTemp !== undefined && Number.isFinite(Number(rawAirTemp)) ? Number(rawAirTemp) : undefined;
        const humidity = Number(p.humidity);
        if (
          Number.isFinite(soilMoisture) &&
          Number.isFinite(ph) &&
          Number.isFinite(ec) &&
          Number.isFinite(temperature) &&
          Number.isFinite(humidity)
        ) {
          const recordedAt = typeof m.recorded_at === "string" ? m.recorded_at : new Date().toISOString();
          ingestUnifiedTelemetry(
            workspace,
            workspaceKey,
            {
              soilMoisture,
              ph,
              ec,
              temperature,
              airTemperature,
              humidity,
              recorded_at: recordedAt,
              source: "OFFLINE_SYNC",
            },
            {
              userId: user.id,
              isGuest: user.isGuest,
              skipSupabaseTelemetryMirror: Boolean(user.isGuest || !workspace.device.is_claimed),
            }
          );
          if (!user.isGuest) {
            void supabaseBridge.mirrorOfflineLog(
              { type: "TELEMETRY", payload: p, recorded_at: recordedAt },
              user.id,
              userSupabaseTokens.get(user.id)
            );
          }
          syncedCount++;
        }
      } else if (m.type === "MARKET" && m.payload && typeof m.payload === "object") {
        const p = m.payload as Record<string, unknown>;
        const crop = typeof p.crop === "string" ? p.crop.trim() : "";
        const region = typeof p.region === "string" ? p.region.trim() : "";
        const priceTzs = Number(p.price_tzs);
        if (crop && region && Number.isFinite(priceTzs) && priceTzs > 0) {
          const recordedAt = typeof m.recorded_at === "string" ? m.recorded_at : new Date().toISOString();
          state.marketPrices.unshift({
            id: `mkt-${crypto.randomUUID().slice(0, 8)}`,
            crop: crop.slice(0, 60),
            variety: typeof p.variety === "string" ? p.variety.trim().slice(0, 50) : "Kawaida",
            unit: typeof p.unit === "string" ? p.unit.trim().slice(0, 30) : "Gunia 100kg",
            price_tzs: Math.round(priceTzs),
            previous_price_tzs: Math.round(priceTzs),
            region: region.slice(0, 40),
            market_name: typeof p.market_name === "string" ? p.market_name.trim().slice(0, 60) : `Soko la ${region}`,
            trend: "stable",
            updated_at: recordedAt,
          });
          if (!user.isGuest) {
            void supabaseBridge.mirrorOfflineLog(
              { type: "MARKET", payload: p, recorded_at: recordedAt },
              user.id,
              userSupabaseTokens.get(user.id)
            );
          }
          syncedCount++;
        }
      }
    }
    workspace.telemetryHistory = workspace.telemetryHistory.slice(-60);
    if (!user.isGuest) saveState(state);
    return res.json({ syncedCount });
  });

  app.post("/api/news/refresh", requireAuth, async (req, res) => {
    const lang: "sw" | "en" = req.body?.lang === "en" ? "en" : "sw";
    const { workspace } = getWorkspaceContext(req);
    const activeProfile = workspace.profile;
    const refreshedAt = new Date().toISOString();
    const ai = createGeminiClient();

    if (ai) {
      try {
        const response = await generateJsonWithRetry(ai, {
          contents: [
            {
              role: "user",
              parts: [
                {
                  text:
                    lang === "sw"
                      ? `Andaa taarifa 4 fupi za habari za kilimo na ushauri wa msimu kwa wakulima wa Tanzania (Dodoma, Morogoro, Arusha, Mbeya, Iringa) kwa Kiswahili fasaha. Jikite katika mazao makuu (${activeProfile.primary_crop}), umwagiliaji, udhibiti wa wadudu, na hali ya hewa ya sasa (${state.weatherCache.condition}, ${state.weatherCache.current_temp}°C).`
                      : `Prepare 4 timely, practical agricultural bulletin updates for Tanzanian farmers (Dodoma, Morogoro, Arusha, Mbeya, Iringa) in clear English covering ${activeProfile.primary_crop}, smart drip irrigation, pest management, and current weather (${state.weatherCache.condition}, ${state.weatherCache.current_temp}°C).`,
                },
              ],
            },
          ],
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                summary: { type: Type.STRING },
                body: { type: Type.STRING },
                category: { type: Type.STRING },
                publisher: { type: Type.STRING },
              },
              required: ["title", "summary", "body", "category", "publisher"],
            },
          },
        });

        const parsed = JSON.parse(response.text || "[]") as Array<{
          title?: string;
          summary?: string;
          body?: string;
          category?: string;
          publisher?: string;
        }>;

        if (Array.isArray(parsed) && parsed.length > 0) {
          state.news = parsed.slice(0, 5).map((item, idx) => ({
            id: `news-${crypto.randomUUID().slice(0, 8)}`,
            title: String(item.title || "Taarifa ya Kilimo").slice(0, 140),
            summary: String(item.summary || "").slice(0, 260),
            body: String(item.body || item.summary || "").slice(0, 1000),
            category: String(item.category || "Kilimo").slice(0, 40),
            publisher: String(item.publisher || "Shamba Smart · Dodoma").slice(0, 60),
            time_ago: idx === 0 ? (lang === "sw" ? "Sasa hivi" : "Just now") : `${idx * 15}m`,
            content_url: "#",
          }));
          saveState(state);
          return res.json({ news: state.news, refreshedAt, source: "ai" });
        }
      } catch (err) {
        const mapped = getGeminiErrorStatus(err);
        console.info(`[API /api/news/refresh]: Using local feed refresh fallback (status ${mapped.status})`);
      }
    }

    const rotated = [...state.news];
    if (rotated.length > 1) {
      const first = rotated.shift()!;
      rotated.push(first);
    }
    state.news = rotated.map((item, idx) => ({
      ...item,
      time_ago:
        idx === 0
          ? lang === "sw"
            ? "Imesasishwa sasa"
            : "Updated just now"
          : lang === "sw"
            ? `Dakika ${idx * 20} zilizopita`
            : `${idx * 20}m ago`,
    }));
    saveState(state);
    return res.json({ news: state.news, refreshedAt, source: "feed" });
  });

  app.post("/api/market/refresh", requireAuth, async (req, res) => {
    const lang: "sw" | "en" = req.body?.lang === "en" ? "en" : "sw";
    const refreshedAt = new Date().toISOString();
    const ai = createGeminiClient();

    if (ai) {
      try {
        const snapshot = state.marketPrices
          .slice(0, 10)
          .map((p) => `${p.crop} (${p.variety}, ${p.unit}, ${p.region} - ${p.market_name}): ${p.price_tzs} TZS`)
          .join("; ");

        const response = await generateJsonWithRetry(ai, {
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: `Update these Tanzanian wholesale crop market prices realistically for current market conditions across Tanzania regions (${snapshot}). Return 8 to 10 crop price entries keeping the same regions/units and realistic TZS prices.`,
                },
              ],
            },
          ],
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                crop: { type: Type.STRING },
                variety: { type: Type.STRING },
                unit: { type: Type.STRING },
                price_tzs: { type: Type.NUMBER },
                region: { type: Type.STRING },
                market_name: { type: Type.STRING },
              },
              required: ["crop", "variety", "unit", "price_tzs", "region", "market_name"],
            },
          },
        });

        const parsed = JSON.parse(response.text || "[]") as Array<{
          crop?: string;
          variety?: string;
          unit?: string;
          price_tzs?: number;
          region?: string;
          market_name?: string;
        }>;

        if (Array.isArray(parsed) && parsed.length > 0) {
          const previousMap = new Map(
            state.marketPrices.map((p) => [`${p.crop.toLowerCase()}::${p.region.toLowerCase()}`, p.price_tzs])
          );
          state.marketPrices = parsed
            .filter((item) => item.crop && item.region && Number(item.price_tzs) > 0)
            .slice(0, 14)
            .map((item) => {
              const cropName = String(item.crop).trim().slice(0, 60);
              const regionName = String(item.region).trim().slice(0, 40);
              const nextPrice = Math.round(Number(item.price_tzs));
              const prevPrice =
                previousMap.get(`${cropName.toLowerCase()}::${regionName.toLowerCase()}`) ?? nextPrice;
              const trend: "up" | "down" | "stable" =
                nextPrice > prevPrice ? "up" : nextPrice < prevPrice ? "down" : "stable";
              return {
                id: `mkt-${crypto.randomUUID().slice(0, 8)}`,
                crop: cropName,
                variety: String(item.variety || "Kawaida").slice(0, 50),
                unit: String(item.unit || "Gunia 100kg").slice(0, 30),
                price_tzs: nextPrice,
                previous_price_tzs: prevPrice,
                region: regionName,
                market_name: String(item.market_name || `Soko la ${regionName}`).slice(0, 60),
                trend,
                updated_at: refreshedAt,
              };
            });
          saveState(state);
          return res.json({ marketPrices: state.marketPrices, refreshedAt, lang, source: "ai" });
        }
      } catch (err) {
        const mapped = getGeminiErrorStatus(err);
        console.info(`[API /api/market/refresh]: Using regional index fallback (status ${mapped.status})`);
      }
    }

    // Reliable regional index refresh fallback
    state.marketPrices = state.marketPrices.map((item, idx) => {
      const deltaFactor = idx % 3 === 0 ? 1.015 : idx % 3 === 1 ? 0.988 : 1.0;
      const nextPrice = Math.max(500, Math.round((item.price_tzs * deltaFactor) / 500) * 500);
      const trend: "up" | "down" | "stable" =
        nextPrice > item.price_tzs ? "up" : nextPrice < item.price_tzs ? "down" : "stable";
      return {
        ...item,
        previous_price_tzs: item.price_tzs,
        price_tzs: nextPrice,
        trend,
        updated_at: refreshedAt,
      };
    });
    saveState(state);
    return res.json({ marketPrices: state.marketPrices, refreshedAt, lang, source: "feed" });
  });

  app.post("/api/market", requireAuth, (req, res) => {
    const { crop, variety, unit, price_tzs, region, market_name } = req.body ?? {};
    const parsedPrice = Number(price_tzs);
    if (
      typeof crop !== "string" ||
      !crop.trim() ||
      typeof region !== "string" ||
      !region.trim() ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0
    ) {
      return res.status(400).json({ error: "Zao, Mkoa, na Bei halali vinahitajika." });
    }
    const existing = state.marketPrices.find(
      (item) => item.crop.toLowerCase() === crop.trim().toLowerCase() && item.region.toLowerCase() === region.trim().toLowerCase()
    );
    const prevPrice = existing ? existing.price_tzs : Math.round(parsedPrice);
    const trend: "up" | "down" | "stable" =
      parsedPrice > prevPrice ? "up" : parsedPrice < prevPrice ? "down" : "stable";

    const entry = {
      id: `mkt-${crypto.randomUUID().slice(0, 8)}`,
      crop: crop.trim().slice(0, 60),
      variety: typeof variety === "string" && variety.trim() ? variety.trim().slice(0, 50) : "Kawaida",
      unit: typeof unit === "string" && unit.trim() ? unit.trim().slice(0, 30) : "Gunia 100kg",
      price_tzs: Math.round(parsedPrice),
      previous_price_tzs: prevPrice,
      region: region.trim().slice(0, 40),
      market_name:
        typeof market_name === "string" && market_name.trim()
          ? market_name.trim().slice(0, 60)
          : `Soko la ${region.trim()}`,
      trend,
      updated_at: new Date().toISOString(),
    };
    state.marketPrices.unshift(entry);
    saveState(state);
    return res.status(201).json({ entry, marketPrices: state.marketPrices });
  });

  app.post("/api/market/products", requireAuth, (req, res) => {
    const { name, category, description, unit, price_tzs, seller_name, region, phone } = req.body ?? {};
    const { workspace } = getWorkspaceContext(req);
    const activeProfile = workspace.profile;
    const parsedPrice = Number(price_tzs);
    const allowedCats = ["Medicine", "Fertilizer", "Seeds", "Equipment"];
    if (
      typeof name !== "string" ||
      !name.trim() ||
      !allowedCats.includes(category) ||
      !Number.isFinite(parsedPrice) ||
      parsedPrice <= 0
    ) {
      return res.status(400).json({ error: "Jina la bidhaa, kategoria, na bei halali vinahitajika." });
    }

    const product = {
      id: `prod-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim().slice(0, 80),
      category: category as "Medicine" | "Fertilizer" | "Seeds" | "Equipment",
      description:
        typeof description === "string" && description.trim()
          ? description.trim().slice(0, 220)
          : "Bidhaa bora ya kilimo.",
      unit: typeof unit === "string" && unit.trim() ? unit.trim().slice(0, 30) : "Kipimo 1",
      price_tzs: Math.round(parsedPrice),
      seller_name:
        typeof seller_name === "string" && seller_name.trim()
          ? seller_name.trim().slice(0, 60)
          : activeProfile.name,
      region: typeof region === "string" && region.trim() ? region.trim().slice(0, 40) : activeProfile.region,
      phone: typeof phone === "string" && phone.trim() ? phone.trim().slice(0, 24) : activeProfile.phone,
      in_stock: true,
      updated_at: new Date().toISOString(),
    };
    state.agriProducts.unshift(product);
    saveState(state);
    return res.status(201).json({ product, agriProducts: state.agriProducts });
  });

  app.post("/api/market/doctors/request", requireAuth, (req, res) => {
    const { doctor_id, issue_summary, preferred_date } = req.body ?? {};
    const { workspace, user } = getWorkspaceContext(req);
    const activeProfile = workspace.profile;
    const doc = state.farmDoctors.find((d) => d.id === doctor_id);
    if (!doc || typeof issue_summary !== "string" || !issue_summary.trim()) {
      return res.status(400).json({ error: "Chagua daktari na eleza tatizo la shamba au mifugo." });
    }
    const request = {
      id: `docreq-${crypto.randomUUID().slice(0, 8)}`,
      doctor_id: doc.id,
      doctor_name: doc.name,
      farmer_name: activeProfile.name,
      issue_summary: issue_summary.trim().slice(0, 300),
      preferred_date:
        typeof preferred_date === "string" && preferred_date.trim()
          ? preferred_date.trim().slice(0, 20)
          : new Date().toISOString().slice(0, 10),
      status: "Confirmed" as const,
      created_at: new Date().toISOString(),
    };
    workspace.doctorRequests.unshift(request);
    workspace.doctorRequests = workspace.doctorRequests.slice(0, 20);
    if (!user.isGuest) saveState(state);
    return res.status(201).json({ request, doctorRequests: workspace.doctorRequests });
  });

  app.put("/api/profile", requireAuth, (req, res) => {
    const body = req.body ?? {};
    const authReq = req as AuthedRequest;
    const { workspace, user } = getWorkspaceContext(req);
    const currentProfile = workspace.profile;
    const acreage = Number(body.acreage);

    let nextAvatar = currentProfile.avatar_url || "";
    if (typeof body.avatar_url === "string") {
      const trimmedAvatar = body.avatar_url.trim();
      if (trimmedAvatar === "") {
        nextAvatar = "";
      } else if (
        trimmedAvatar.length <= 600000 &&
        /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmedAvatar)
      ) {
        nextAvatar = trimmedAvatar;
      }
    }

    const updatedProfile: FarmerProfileData = {
      name: typeof body.name === "string" && body.name.trim() ? body.name.trim().slice(0, 80) : currentProfile.name,
      region: typeof body.region === "string" && body.region.trim() ? body.region.trim().slice(0, 50) : currentProfile.region,
      district: typeof body.district === "string" && body.district.trim() ? body.district.trim().slice(0, 60) : currentProfile.district,
      acreage: Number.isFinite(acreage) && acreage > 0 && acreage <= 50000 ? Number(acreage.toFixed(1)) : currentProfile.acreage,
      primary_crop:
        typeof body.primary_crop === "string" && body.primary_crop.trim()
          ? body.primary_crop.trim().slice(0, 80)
          : currentProfile.primary_crop,
      soil_type:
        typeof body.soil_type === "string" && body.soil_type.trim()
          ? body.soil_type.trim().slice(0, 80)
          : currentProfile.soil_type,
      irrigation_type:
        typeof body.irrigation_type === "string" && body.irrigation_type.trim()
          ? body.irrigation_type.trim().slice(0, 80)
          : currentProfile.irrigation_type,
      email: typeof body.email === "string" && body.email.trim() ? body.email.trim().slice(0, 100) : currentProfile.email,
      phone: typeof body.phone === "string" && body.phone.trim() ? body.phone.trim().slice(0, 30) : currentProfile.phone,
      avatar_url: nextAvatar,
    };

    workspace.profile = updatedProfile;
    if (user.isGuest) {
      return res.json({ profile: updatedProfile });
    }

    state.userProfiles[user.id] = updatedProfile;
    if (authReq.authToken) {
      sessions.set(authReq.authToken, {
        ...user,
        name: updatedProfile.name,
        email: updatedProfile.email,
        phone: updatedProfile.phone,
        region: updatedProfile.region,
      });
    }
    saveState(state);
    void supabaseBridge.mirrorProfile(updatedProfile, user.id, userSupabaseTokens.get(user.id));
    return res.json({ profile: updatedProfile });
  });

  app.post("/api/reports/weekly", requireAuth, (req, res) => {
    const { workspace, user } = getWorkspaceContext(req);
    const activeProfile = workspace.profile;
    const logs = workspace.telemetryHistory;
    const count = logs.length || 1;
    const avgMoisture = logs.length ? Number((logs.reduce((acc, r) => acc + r.soilMoisture, 0) / count).toFixed(1)) : 0;
    const avgPh = logs.length ? Number((logs.reduce((acc, r) => acc + r.ph, 0) / count).toFixed(2)) : 0;
    const avgEc = logs.length ? Math.round(logs.reduce((acc, r) => acc + r.ec, 0) / count) : 0;
    const avgTemp = logs.length ? Number((logs.reduce((acc, r) => acc + r.temperature, 0) / count).toFixed(1)) : 0;
    const totalLiters = Number(
      workspace.wateringEvents.reduce((acc, w) => acc + w.liters_distributed, 0).toFixed(1)
    );
    const totalPumpMinutes = Number(
      (workspace.wateringEvents.reduce((acc, w) => acc + w.duration_seconds, 0) / 60).toFixed(1)
    );

    const report = {
      id: `rep-${crypto.randomUUID().slice(0, 8)}`,
      created_at: new Date().toISOString(),
      farmer_name: activeProfile.name,
      primary_crop: activeProfile.primary_crop,
      avg_moisture: avgMoisture,
      avg_ph: avgPh,
      avg_ec: avgEc,
      avg_temp: avgTemp,
      total_liters: totalLiters,
      total_pump_minutes: totalPumpMinutes,
      readings_count: logs.length,
    };
    workspace.weeklyReports.unshift(report);
    workspace.weeklyReports = workspace.weeklyReports.slice(0, 20);
    if (!user.isGuest) {
      saveState(state);
      void supabaseBridge.mirrorWeeklyReport(report, user.id, userSupabaseTokens.get(user.id));
    }
    return res.status(201).json({ report, weeklyReports: workspace.weeklyReports });
  });

  app.get("/api/weather", async (req, res) => {
    const latParam = Number(req.query.lat);
    const lonParam = Number(req.query.lon);
    const lat = Number.isFinite(latParam) && latParam >= -90 && latParam <= 90 ? latParam : -6.163;
    const lon = Number.isFinite(lonParam) && lonParam >= -180 && lonParam <= 180 ? lonParam : 35.7516;
    const locationLabel =
      typeof req.query.location === "string" && req.query.location.trim()
        ? req.query.location.trim().slice(0, 60)
        : "Dodoma, Tanzania";

    const forceRefresh = req.query.force === "1";
    const cacheAgeMs = Date.now() - new Date(state.weatherCache.updated_at).getTime();
    const sameLocation =
      state.weatherCache.location.toLowerCase() === locationLabel.toLowerCase() &&
      Math.abs(state.weatherCache.latitude - lat) < 0.05 &&
      Math.abs(state.weatherCache.longitude - lon) < 0.05;

    if (!forceRefresh && sameLocation && Number.isFinite(cacheAgeMs) && cacheAgeMs < 15 * 60 * 1000) {
      return res.json({ ...state.weatherCache, isCached: false });
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2500);
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        lat
      )}&longitude=${encodeURIComponent(
        lon
      )}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto&forecast_days=5`;

      const upstream = await fetch(url, { signal: controller.signal });
      clearTimeout(timeout);
      if (!upstream.ok) {
        throw new Error(`Open-Meteo HTTP ${upstream.status}`);
      }
      const data = (await upstream.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          wind_speed_10m?: number;
          weather_code?: number;
        };
        daily?: {
          time?: string[];
          weather_code?: number[];
          temperature_2m_max?: number[];
          temperature_2m_min?: number[];
          precipitation_sum?: number[];
        };
      };

      const dayLabels = ["Leo", "Kesho", "Siku 3", "Siku 4", "Siku 5"];
      const forecast = (data.daily?.time ?? []).slice(0, 5).map((dateStr, idx) => ({
        date: dateStr,
        dayLabel: dayLabels[idx] ?? dateStr,
        tempMax: Math.round(data.daily?.temperature_2m_max?.[idx] ?? 29),
        tempMin: Math.round(data.daily?.temperature_2m_min?.[idx] ?? 18),
        condition: mapWmoWeatherCode(data.daily?.weather_code?.[idx] ?? 1),
        precipMm: Number((data.daily?.precipitation_sum?.[idx] ?? 0).toFixed(1)),
      }));

      state.weatherCache = {
        location: locationLabel,
        latitude: lat,
        longitude: lon,
        current_temp: Number((data.current?.temperature_2m ?? 27.0).toFixed(1)),
        condition: mapWmoWeatherCode(data.current?.weather_code ?? 1),
        humidity: Math.round(data.current?.relative_humidity_2m ?? 55),
        wind_speed: Number((data.current?.wind_speed_10m ?? 12.0).toFixed(1)),
        updated_at: new Date().toISOString(),
        forecast: forecast.length > 0 ? forecast : state.weatherCache.forecast,
      };
      saveState(state);
      return res.json({ ...state.weatherCache, isCached: false });
    } catch {
      return res.json({ ...state.weatherCache, isCached: true });
    }
  });

  app.post("/api/chat", requireAuth, async (req, res) => {
    try {
      const { prompt, latestSoilLog, history = [], userLocation, voiceMode } = req.body ?? {};
      if (typeof prompt !== "string" || !prompt.trim()) {
        return res.status(400).json({ error: "Swali linahitajika (prompt required)." });
      }
      if (prompt.length > 4000) {
        return res.status(400).json({ error: "Swali ni refu sana (kiwango cha juu herufi 4000)." });
      }

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            "GEMINI_API_KEY haijawekwa kwenye seva. Tafadhali iweke kupitia Settings > Secrets ili kumwasha Daktari wa Shamba.",
        });
      }

      const { workspace } = getWorkspaceContext(req);
      const activeProfile = workspace.profile;
      const effectiveLatest = latestSoilLog ?? workspace.telemetryHistory[workspace.telemetryHistory.length - 1];
      const systemInstruction = buildSystemInstruction(
        effectiveLatest,
        activeProfile,
        userLocation,
        Boolean(voiceMode),
        workspace
      );
      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (h): h is { role: string; text: string } =>
                Boolean(h && typeof h.text === "string" && h.text.trim())
            )
            .slice(-6)
            .map((h) => ({
              role: h.role === "user" ? ("user" as const) : ("model" as const),
              parts: [{ text: h.text.slice(0, 1600) }],
            }))
        : [];

      const contents = [
        ...safeHistory,
        {
          role: "user" as const,
          parts: [{ text: prompt.trim() }],
        },
      ];

      const qLower = prompt.toLowerCase();
      const needsMaps =
        qLower.includes("wapi") ||
        qLower.includes("duka") ||
        qLower.includes("agrovet") ||
        qLower.includes("pembejeo") ||
        qLower.includes("karibu") ||
        qLower.includes("near me") ||
        qLower.includes("nearby");
      const needsSearch =
        !needsMaps &&
        (qLower.includes("bei ya") ||
          qLower.includes("bei za") ||
          qLower.includes("habari za") ||
          qLower.includes("utabiri") ||
          qLower.includes("tma") ||
          qLower.includes("market price") ||
          qLower.includes("weather forecast") ||
          qLower.includes("forecast"));

      let tools: Array<{ googleMaps: Record<string, never> } | { googleSearch: Record<string, never> }> | undefined;
      let toolConfig: { retrievalConfig: { latLng: { latitude: number; longitude: number } } } | undefined;

      if (needsMaps) {
        tools = [{ googleMaps: {} }];
        const lat = Number(userLocation?.latitude);
        const lng = Number(userLocation?.longitude);
        toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude: Number.isFinite(lat) ? lat : state.weatherCache.latitude,
              longitude: Number.isFinite(lng) ? lng : state.weatherCache.longitude,
            },
          },
        };
      } else if (needsSearch) {
        tools = [{ googleSearch: {} }];
      }

      let response;
      try {
        response = await generateWithRetry(ai, {
          contents,
          systemInstruction,
          tools,
          toolConfig,
        });
      } catch (groundedErr) {
        if (tools) {
          response = await generateWithRetry(ai, {
            contents,
            systemInstruction,
          });
        } else {
          throw groundedErr;
        }
      }

      const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks as
        | Array<{
            web?: { uri?: string; title?: string };
            maps?: {
              uri?: string;
              title?: string;
              placeAnswerSources?: { reviewSnippets?: Array<{ content?: string }> };
            };
          }>
        | undefined;

      const sources: Array<{ uri: string; title: string; type: "web" | "maps"; snippet?: string }> = [];
      if (Array.isArray(chunks)) {
        for (const chunk of chunks) {
          if (chunk.web?.uri) {
            sources.push({
              uri: chunk.web.uri,
              title: chunk.web.title || "Chanzo cha Kilimo",
              type: "web",
            });
          }
          if (chunk.maps?.uri) {
            sources.push({
              uri: chunk.maps.uri,
              title: chunk.maps.title || "Eneo Kwenye Ramani",
              type: "maps",
              snippet: chunk.maps.placeAnswerSources?.reviewSnippets?.[0]?.content,
            });
          }
        }
      }

      const text = response.text?.trim();
      if (!text) {
        return res.status(502).json({ error: "Daktari wa Shamba hakurudisha jibu. Tafadhali jaribu tena." });
      }

      const aiLogEntry = {
        id: `ai-${crypto.randomUUID().slice(0, 8)}`,
        user_message: prompt.trim().slice(0, 300),
        ai_response: text.slice(0, 500),
        context_crop: activeProfile.primary_crop,
        context_ph: typeof latestSoilLog?.ph === "number" ? latestSoilLog.ph : null,
        recorded_at: new Date().toISOString(),
      };
      const { workspace: aiWorkspace, user: aiUser } = getWorkspaceContext(req);
      aiWorkspace.aiLogs.unshift(aiLogEntry);
      aiWorkspace.aiLogs = aiWorkspace.aiLogs.slice(0, 30);
      if (!aiUser.isGuest) {
        saveState(state);
        void supabaseBridge.mirrorAiLog(aiLogEntry, aiUser.id, userSupabaseTokens.get(aiUser.id));
      }

      return res.json({ text, sources });
    } catch (err) {
      const mapped = getGeminiErrorStatus(err);
      console.warn(`[API /api/chat] status=${mapped.status}: ${mapped.message}`);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post("/api/chat/stream", requireAuth, async (req, res) => {
    const { prompt, latestSoilLog, history = [], userLocation, voiceMode } = req.body ?? {};
    if (typeof prompt !== "string" || !prompt.trim()) {
      return res.status(400).json({ error: "Swali linahitajika (prompt required)." });
    }
    if (prompt.length > 4000) {
      return res.status(400).json({ error: "Swali ni refu sana (kiwango cha juu herufi 4000)." });
    }

    const ai = createGeminiClient();
    if (!ai) {
      return res.status(503).json({
        error:
          "GEMINI_API_KEY haijawekwa kwenye seva. Tafadhali iweke kupitia Settings > Secrets ili kumwasha Daktari wa Shamba.",
      });
    }

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    if (typeof res.flushHeaders === "function") {
      res.flushHeaders();
    }

    try {
      const { workspace } = getWorkspaceContext(req);
      const activeProfile = workspace.profile;
      const effectiveLatest = latestSoilLog ?? workspace.telemetryHistory[workspace.telemetryHistory.length - 1];
      const systemInstruction = buildSystemInstruction(
        effectiveLatest,
        activeProfile,
        userLocation,
        Boolean(voiceMode),
        workspace
      );
      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (h): h is { role: string; text: string } =>
                Boolean(h && typeof h.text === "string" && h.text.trim())
            )
            .slice(-6)
            .map((h) => ({
              role: h.role === "user" ? ("user" as const) : ("model" as const),
              parts: [{ text: h.text.slice(0, 1600) }],
            }))
        : [];

      const contents = [
        ...safeHistory,
        {
          role: "user" as const,
          parts: [{ text: prompt.trim() }],
        },
      ];

      const qLower = prompt.toLowerCase();
      const needsMaps =
        qLower.includes("wapi") ||
        qLower.includes("duka") ||
        qLower.includes("agrovet") ||
        qLower.includes("pembejeo") ||
        qLower.includes("karibu") ||
        qLower.includes("near me") ||
        qLower.includes("nearby");
      const needsSearch =
        !needsMaps &&
        (qLower.includes("bei ya") ||
          qLower.includes("bei za") ||
          qLower.includes("habari za") ||
          qLower.includes("utabiri") ||
          qLower.includes("tma") ||
          qLower.includes("market price") ||
          qLower.includes("weather forecast") ||
          qLower.includes("forecast"));

      let tools: Array<{ googleMaps: Record<string, never> } | { googleSearch: Record<string, never> }> | undefined;
      let toolConfig: { retrievalConfig: { latLng: { latitude: number; longitude: number } } } | undefined;

      if (needsMaps) {
        tools = [{ googleMaps: {} }];
        const lat = Number(userLocation?.latitude);
        const lng = Number(userLocation?.longitude);
        toolConfig = {
          retrievalConfig: {
            latLng: {
              latitude: Number.isFinite(lat) ? lat : state.weatherCache.latitude,
              longitude: Number.isFinite(lng) ? lng : state.weatherCache.longitude,
            },
          },
        };
      } else if (needsSearch) {
        tools = [{ googleSearch: {} }];
      }

      let fullText = "";
      const sourcesMap = new Map<string, { uri: string; title: string; type: "web" | "maps"; snippet?: string }>();

      const collectGrounding = (
        gChunks:
          | Array<{
              web?: { uri?: string; title?: string };
              maps?: {
                uri?: string;
                title?: string;
                placeAnswerSources?: { reviewSnippets?: Array<{ content?: string }> };
              };
            }>
          | undefined
      ) => {
        if (!Array.isArray(gChunks)) return;
        for (const g of gChunks) {
          if (g.web?.uri && !sourcesMap.has(g.web.uri)) {
            sourcesMap.set(g.web.uri, {
              uri: g.web.uri,
              title: g.web.title || "Chanzo cha Kilimo",
              type: "web",
            });
          }
          if (g.maps?.uri && !sourcesMap.has(g.maps.uri)) {
            sourcesMap.set(g.maps.uri, {
              uri: g.maps.uri,
              title: g.maps.title || "Eneo Kwenye Ramani",
              type: "maps",
              snippet: g.maps.placeAnswerSources?.reviewSnippets?.[0]?.content,
            });
          }
        }
      };

      const consumeStream = async (s: AsyncIterable<{ text?: string; candidates?: Array<{ groundingMetadata?: { groundingChunks?: unknown[] } }> }>) => {
        for await (const chunk of s) {
          const delta = chunk.text || "";
          if (delta) {
            fullText += delta;
            res.write(`data: ${JSON.stringify({ delta })}\n\n`);
          }
          collectGrounding(
            chunk.candidates?.[0]?.groundingMetadata?.groundingChunks as Parameters<typeof collectGrounding>[0]
          );
        }
      };

      try {
        let stream;
        try {
          stream = await generateStreamWithRetry(ai, {
            contents,
            systemInstruction,
            tools,
            toolConfig,
          });
        } catch (groundedErr) {
          if (tools) {
            stream = await generateStreamWithRetry(ai, {
              contents,
              systemInstruction,
            });
          } else {
            throw groundedErr;
          }
        }
        await consumeStream(stream as AsyncIterable<{ text?: string; candidates?: Array<{ groundingMetadata?: { groundingChunks?: unknown[] } }> }>);
      } catch (streamErr) {
        // If stream failed (e.g. 503 UNAVAILABLE mid-handshake or before first chunk), try non-streaming fallback
        if (!fullText.trim() && isRetryableGeminiError(streamErr)) {
          let fallbackResp;
          try {
            fallbackResp = await generateWithRetry(ai, {
              contents,
              systemInstruction,
              tools,
              toolConfig,
            });
          } catch (toolFallbackErr) {
            if (tools) {
              fallbackResp = await generateWithRetry(ai, {
                contents,
                systemInstruction,
              });
            } else {
              throw toolFallbackErr;
            }
          }
          const fallbackText = fallbackResp.text?.trim() || "";
          if (fallbackText) {
            fullText = fallbackText;
            res.write(`data: ${JSON.stringify({ delta: fallbackText })}\n\n`);
            collectGrounding(
              fallbackResp.candidates?.[0]?.groundingMetadata?.groundingChunks as Parameters<typeof collectGrounding>[0]
            );
          }
        } else {
          throw streamErr;
        }
      }

      const trimmed = fullText.trim();
      if (!trimmed) {
        res.write(
          `data: ${JSON.stringify({ error: "Daktari wa Shamba hakurudisha jibu. Tafadhali jaribu tena." })}\n\n`
        );
        return res.end();
      }

      const aiLogEntry = {
        id: `ai-${crypto.randomUUID().slice(0, 8)}`,
        user_message: prompt.trim().slice(0, 300),
        ai_response: trimmed.slice(0, 500),
        context_crop: activeProfile.primary_crop,
        context_ph: typeof latestSoilLog?.ph === "number" ? latestSoilLog.ph : null,
        recorded_at: new Date().toISOString(),
      };
      const { workspace: aiWorkspace, user: aiUser } = getWorkspaceContext(req);
      aiWorkspace.aiLogs.unshift(aiLogEntry);
      aiWorkspace.aiLogs = aiWorkspace.aiLogs.slice(0, 30);
      if (!aiUser.isGuest) {
        saveState(state);
        void supabaseBridge.mirrorAiLog(aiLogEntry, aiUser.id, userSupabaseTokens.get(aiUser.id));
      }

      res.write(`data: ${JSON.stringify({ done: true, sources: Array.from(sourcesMap.values()) })}\n\n`);
      return res.end();
    } catch (err) {
      const mapped = getGeminiErrorStatus(err);
      console.warn(`[API /api/chat/stream] status=${mapped.status}: ${mapped.message}`);
      res.write(`data: ${JSON.stringify({ error: mapped.message })}\n\n`);
      return res.end();
    }
  });

  app.post("/api/tts", requireAuth, async (req, res) => {
    try {
      const { text, lang = "sw" } = req.body ?? {};
      if (typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Maandishi ya kusoma yanahitajika." });
      }

      const ai = createGeminiClient("v1beta");
      if (!ai) {
        return res.status(503).json({
          error: "GEMINI_API_KEY haijawekwa kwenye seva kwa ajili ya sauti ya Kiswahili.",
        });
      }

      const spokenLang: "sw" | "en" = lang === "en" ? "en" : "sw";
      const normalized = normalizeTextForSpeech(text, spokenLang);
      if (!normalized) {
        return res.status(400).json({ error: "Hakuna maandishi halali ya kusoma." });
      }

      let ttsResponse;
      let lastTtsErr: unknown;
      for (const delayMs of [0, 450, 1100]) {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        try {
          ttsResponse = await ai.models.generateContent({
            model: "gemini-3.8-flash-lite-tts",
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: normalized,
                    speechMetadata: {
                      style:
                        spokenLang === "sw"
                          ? "Warm, clear, natural East African Swahili agronomy advisor speaking smoothly at an easy listening pace"
                          : "Warm, clear, supportive agricultural advisor speaking smoothly",
                    },
                  } as unknown as { text: string },
                ],
              },
            ],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: "Kore" },
                },
              },
            },
          });
          lastTtsErr = null;
          break;
        } catch (err) {
          lastTtsErr = err;
          if (!isRetryableGeminiError(err)) throw err;
        }
      }
      if (lastTtsErr || !ttsResponse) {
        throw lastTtsErr ?? new Error("TTS failed");
      }

      const inlinePart = ttsResponse.candidates?.[0]?.content?.parts?.[0]?.inlineData;
      const base64Audio = inlinePart?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: "Huduma ya sauti haikutoa sauti. Jaribu tena." });
      }

      let rawBuf = Buffer.from(base64Audio, "base64");
      const hasRiff = rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString("ascii") === "RIFF";
      if (!hasRiff) {
        // Wrap raw 24kHz mono 16-bit PCM into a standard RIFF WAV container for browser <audio>
        const sampleRate = 24000;
        const header = Buffer.alloc(44);
        header.write("RIFF", 0);
        header.writeUInt32LE(36 + rawBuf.length, 4);
        header.write("WAVE", 8);
        header.write("fmt ", 12);
        header.writeUInt32LE(16, 16);
        header.writeUInt16LE(1, 20);
        header.writeUInt16LE(1, 22);
        header.writeUInt32LE(sampleRate, 24);
        header.writeUInt32LE(sampleRate * 2, 28);
        header.writeUInt16LE(2, 32);
        header.writeUInt16LE(16, 34);
        header.write("data", 36);
        header.writeUInt32LE(rawBuf.length, 40);
        rawBuf = Buffer.concat([header, rawBuf]);
      }

      return res.json({
        audioBase64: rawBuf.toString("base64"),
        mimeType: "audio/wav",
      });
    } catch (err) {
      const mapped = getGeminiErrorStatus(err);
      console.error("[API /api/tts error]:", err instanceof Error ? err.message : err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post("/api/transcribe", requireAuth, async (req, res) => {
    try {
      const { audioBase64, mimeType = "audio/webm", lang = "sw" } = req.body ?? {};
      if (typeof audioBase64 !== "string" || !audioBase64.trim()) {
        return res.status(400).json({ error: "Sauti ya kutafsiri inahitajika." });
      }
      if (audioBase64.length > 10 * 1024 * 1024) {
        return res.status(400).json({ error: "Klipu ya sauti ni kubwa mno." });
      }

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error: "GEMINI_API_KEY haijawekwa kwenye seva kwa ajili ya kutambua sauti.",
        });
      }

      const cleanBase64 = audioBase64.includes(",") ? audioBase64.split(",")[1] || "" : audioBase64.trim();
      const safeMime =
        typeof mimeType === "string" && /^audio\/(webm|mp4|mpeg|mp3|wav|ogg)/i.test(mimeType)
          ? mimeType.split(";")[0]
          : "audio/webm";

      const transcribePrompt =
        lang === "en"
          ? "Transcribe this spoken farming question accurately into plain text only."
          : "Sikiliza sauti hii ya mkulima na uandike maneno yake kwa usahihi (Kiswahili au Kiingereza) bila maelezo ya ziada.";

      let response;
      let lastTranscribeErr: unknown;
      for (const delayMs of [0, 450, 1100]) {
        if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
        try {
          response = await ai.models.generateContent({
            model: "gemini-3.5-transcribe",
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: safeMime,
                    data: cleanBase64,
                  },
                },
                { text: transcribePrompt },
              ],
            },
          });
          lastTranscribeErr = null;
          break;
        } catch (err) {
          lastTranscribeErr = err;
          if (!isRetryableGeminiError(err)) throw err;
        }
      }
      if (lastTranscribeErr || !response) {
        throw lastTranscribeErr ?? new Error("Transcribe failed");
      }

      const transcript = response.text?.trim() || "";
      if (!transcript) {
        return res.status(422).json({
          error: lang === "sw" ? "Hakuna maneno yaliyosikika. Tafadhali jaribu tena." : "No speech detected. Please try again.",
        });
      }
      return res.json({ transcript });
    } catch (err) {
      const mapped = getGeminiErrorStatus(err);
      console.warn(`[API /api/transcribe] status=${mapped.status}: ${mapped.message}`);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post("/api/diagnose", requireAuth, async (req, res) => {
    try {
      const { image, prompt, latestSoilLog } = req.body ?? {};
      if (typeof image !== "string" || !image.trim()) {
        return res.status(400).json({ error: "Picha ya zao au jani inahitajika." });
      }

      const ai = createGeminiClient();
      if (!ai) {
        return res.status(503).json({
          error:
            "GEMINI_API_KEY haijawekwa kwenye seva. Tafadhali iweke kupitia Settings > Secrets ili kuchunguza picha ya zao.",
        });
      }

      const match = image.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
      const mimeType = match ? (match[1] === "image/jpg" ? "image/jpeg" : match[1]) : "image/jpeg";
      const base64Data = match ? match[2] : image.split(",")[1] || image;

      if (!base64Data || base64Data.length < 32) {
        return res.status(400).json({ error: "Muundo wa picha si sahihi." });
      }

      const userPrompt =
        typeof prompt === "string" && prompt.trim()
          ? prompt.trim().slice(0, 1500)
          : "Angalia picha hii ya zao au jani kwa makini. Tambua dalili za ugonjwa, wadudu, au upungufu wa virutubisho, kisha toa hatua za haraka na za muda mrefu za matibabu kwa lugha rahisi.";

      const { workspace } = getWorkspaceContext(req);
      const activeProfile = workspace.profile;
      const effectiveLatest = latestSoilLog ?? workspace.telemetryHistory[workspace.telemetryHistory.length - 1];
      const systemInstruction = buildSystemInstruction(
        effectiveLatest,
        activeProfile,
        undefined,
        false,
        workspace
      );

      const response = await generateWithRetry(ai, {
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Data,
              },
            },
            { text: userPrompt },
          ],
        },
        systemInstruction,
      });

      const text = response.text?.trim();
      if (!text) {
        return res.status(502).json({ error: "Uchunguzi wa picha haukurudisha majibu." });
      }

      return res.json({ text });
    } catch (err) {
      const mapped = getGeminiErrorStatus(err);
      console.error("[API /api/diagnose error]:", err instanceof Error ? err.message : err);
      return res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found." });
  });

  app.use(
    (
      err: unknown,
      req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (req.path.startsWith("/api")) {
        const msg = err instanceof Error ? err.message : "Internal server error.";
        return res.status(500).json({ error: msg });
      }
      return next(err);
    }
  );

  if (!isServerless) {
    const distPath = path.resolve(__dirname, "dist");
    const isProduction = process.env.NODE_ENV === "production";
    const hasDist = fs.existsSync(distPath);

    if (isProduction && hasDist) {
      app.use(express.static(distPath));
      app.use((req, res, next) => {
        if (req.method === "GET" && !req.path.startsWith("/api")) {
          return res.sendFile(path.resolve(distPath, "index.html"));
        }
        next();
      });
    } else {
      const vitePkg = "vite";
      const { createServer: createViteServer } = (await import(
        /* @vite-ignore */ vitePkg
      )) as typeof import("vite");
      const vite = await createViteServer({
        server: { middlewareMode: true, hmr: false, ws: false },
        appType: "spa",
      });

      app.get("/@vite/client", async (_req, res, next) => {
        try {
          const result = await vite.transformRequest("/@vite/client");
          if (result?.code) {
            let patched = result.code;
            const startMarker = "const transport = normalizeModuleRunnerTransport(";
            const endMarker = "let willUnload = false;";
            const startIdx = patched.indexOf(startMarker);
            const endIdx = patched.indexOf(endMarker, startIdx);
            if (startIdx !== -1 && endIdx !== -1) {
              patched =
                patched.slice(0, startIdx) +
                "const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });\n" +
                patched.slice(endIdx);
            }
            res.setHeader("Content-Type", "application/javascript");
            res.setHeader("Cache-Control", "no-store");
            return res.send(patched);
          }
        } catch {
          // fallback to vite.middlewares
        }
        next();
      });

      app.use(vite.middlewares);
    }
  }

  return {
    app,
    PORT,
    cleanup: () => {
      flushStateSync(state);
      for (const key of mqttBridges.keys()) {
        disconnectMqttBridge(key);
      }
      supabaseBridge.stop();
    },
  };
}

async function startServer() {
  const { app, PORT, cleanup } = await createApp({ serverless: false });
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Shamba Smart Server] Listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    cleanup();
    server.close(() => {
      process.exit(0);
    });
  };

  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

const entryArg = process.argv[1] ? path.resolve(process.argv[1]) : "";
const isDirectServerEntry =
  entryArg === path.resolve(__filename) ||
  entryArg.endsWith(`${path.sep}server.ts`) ||
  entryArg.endsWith(`${path.sep}server.js`);

if (!IS_VERCEL_RUNTIME && process.env.SHAMBA_NO_LISTEN !== "1" && isDirectServerEntry) {
  startServer().catch((err) => {
    console.error("[Shamba Smart Server Failed]:", err);
    process.exit(1);
  });
}
