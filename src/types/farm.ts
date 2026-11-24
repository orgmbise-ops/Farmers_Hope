export type AppTab = 'home' | 'monitor' | 'market' | 'advisor' | 'guides' | 'profile';
export type Language = 'sw' | 'en';

export interface AuthUser {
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
  avatar_url?: string;
  isGuest?: boolean;
}

export interface SoilTelemetry {
  id: string;
  serial_number: string;
  soilMoisture: number; // %
  ph: number;
  ec: number; // µS/cm
  temperature: number; // °C (Soil or DHT22 fallback)
  airTemperature?: number; // °C (ESP32 DHT22 atmospheric temperature)
  humidity: number; // % (ESP32 DHT22 air humidity)
  nitrogen: number; // mg/kg
  phosphorus: number; // mg/kg
  potassium: number; // mg/kg
  pump: boolean;
  mode: 'AUTO' | 'MANUAL';
  source: 'LIVE' | 'BLE' | 'MQTT' | 'HTTP' | 'SUPABASE' | 'SIMULATED' | 'OFFLINE_SYNC';
  recorded_at: string;
}

export interface SyncStatus {
  supabase_configured: boolean;
  supabase_connected: boolean;
  realtime_active: boolean;
  last_synced_at: string | null;
  last_error: string | null;
  has_service_role: boolean;
  active_transport: 'BLE' | 'MQTT' | 'HTTP' | 'SUPABASE' | 'CLOUD';
  esp32_http_telemetry_path: string;
  esp32_http_command_path: string;
}

export interface MqttConfig {
  enabled: boolean;
  broker_url: string;
  telemetry_topic: string;
  command_topic: string;
  client_id: string;
  username?: string;
  connected: boolean;
  last_message_at: string | null;
  last_error?: string | null;
}

export interface DeviceState {
  id: number;
  serial_number: string;
  claim_code: string;
  device_name: string;
  is_claimed: boolean;
  pump_req: 'START' | 'STOP' | 'IDLE';
  water_pump_enabled: boolean;
  mode: 'AUTO' | 'MANUAL';
  last_updated: string;
  active_session_started_at: string | null;
}

export interface WateringEvent {
  id: string;
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  liters_distributed: number;
  synced_from_offline: boolean;
  mode: 'AUTO' | 'MANUAL';
}

export interface WeatherDay {
  date: string;
  dayLabel: string;
  tempMax: number;
  tempMin: number;
  condition: string;
  precipMm: number;
}

export interface WeatherData {
  location: string;
  latitude: number;
  longitude: number;
  current_temp: number;
  condition: string;
  humidity: number;
  wind_speed: number;
  updated_at: string;
  isCached?: boolean;
  forecast: WeatherDay[];
}

export interface MarketPrice {
  id: string;
  crop: string;
  variety: string;
  unit: string;
  price_tzs: number;
  previous_price_tzs: number;
  region: string;
  market_name: string;
  trend: 'up' | 'down' | 'stable';
  updated_at: string;
}

export interface AgriProduct {
  id: string;
  name: string;
  category: 'Medicine' | 'Fertilizer' | 'Seeds' | 'Equipment';
  description: string;
  unit: string;
  price_tzs: number;
  seller_name: string;
  region: string;
  phone: string;
  in_stock: boolean;
  updated_at: string;
}

export interface FarmDoctor {
  id: string;
  name: string;
  role: 'Crop Agronomist' | 'Veterinary Doctor' | 'Soil & Irrigation Specialist';
  specialty: string;
  clinic_name: string;
  region: string;
  phone: string;
  fee_tzs: number;
  available: boolean;
}

export interface DoctorVisitRequest {
  id: string;
  doctor_id: string;
  doctor_name: string;
  farmer_name: string;
  issue_summary: string;
  preferred_date: string;
  status: 'Pending' | 'Confirmed';
  created_at: string;
}

export interface FarmNewsItem {
  id: string;
  title: string;
  summary: string;
  body: string;
  category: string;
  publisher: string;
  time_ago: string;
  content_url: string;
}

export interface FarmerProfile {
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
}

export interface GroundingSource {
  uri: string;
  title: string;
  type: 'web' | 'maps';
  snippet?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  imagePreview?: string;
  sources?: GroundingSource[];
  timestamp: string;
  isError?: boolean;
}

export interface WeeklyReport {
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
}

export interface OfflineQueuedMutation {
  id: string;
  type: 'TELEMETRY' | 'PUMP' | 'MARKET';
  payload: Record<string, unknown>;
  recorded_at: string;
}

export interface FarmStateResponse {
  device: DeviceState;
  mqtt?: MqttConfig;
  sync?: SyncStatus;
  telemetryHistory: SoilTelemetry[];
  wateringEvents: WateringEvent[];
  marketPrices: MarketPrice[];
  agriProducts: AgriProduct[];
  farmDoctors: FarmDoctor[];
  doctorRequests: DoctorVisitRequest[];
  news: FarmNewsItem[];
  profile: FarmerProfile;
  weeklyReports: WeeklyReport[];
}
