import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Bluetooth,
  Bot,
  Check,
  Cloud,
  Copy,
  Database,
  Download,
  Droplets,
  FileSpreadsheet,
  Globe,
  Plus,
  Power,
  Radio,
  RefreshCw,
  Send,
  Sprout,
  Thermometer,
  Wifi,
} from 'lucide-react';
import { SensorGauge } from '../components/SensorGauge';
import { TelemetryChart } from '../components/TelemetryChart';
import { isWebBluetoothSupported, scanAndReadEsp32Ble } from '../services/bleService';
import type {
  AppTab,
  DeviceState,
  Language,
  MqttConfig,
  SoilTelemetry,
  SyncStatus,
  WateringEvent,
} from '../types/farm';

interface MonitorViewProps {
  lang: Language;
  device: DeviceState;
  mqtt: MqttConfig;
  sync: SyncStatus;
  telemetryHistory: SoilTelemetry[];
  wateringEvents: WateringEvent[];
  onTogglePump: () => void;
  onToggleMode: (mode: 'AUTO' | 'MANUAL') => void;
  onRecordTelemetry: (payload: {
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
  }) => Promise<void>;
  onConfigureMqtt: (payload: {
    enabled: boolean;
    broker_url: string;
    telemetry_topic: string;
    command_topic: string;
    client_id: string;
    username?: string;
    password?: string;
  }) => Promise<{ ok: boolean; mqtt?: MqttConfig; error?: string }>;
  onTestMqttPublish: () => Promise<{ ok: boolean; error?: string }>;
  onSyncSupabase: () => Promise<{ ok: boolean; pulled?: number; error?: string }>;
  onTestEsp32Http: () => Promise<{ ok: boolean; pumpReq?: string; error?: string }>;
  onGenerateWeeklyReport: () => Promise<void>;
  onNavigate: (tab: AppTab, options?: { prompt?: string }) => void;
  isPumpBusy: boolean;
}

export const MonitorView: React.FC<MonitorViewProps> = ({
  lang,
  device,
  mqtt,
  sync,
  telemetryHistory,
  wateringEvents,
  onTogglePump,
  onToggleMode,
  onRecordTelemetry,
  onConfigureMqtt,
  onTestMqttPublish,
  onSyncSupabase,
  onTestEsp32Http,
  onGenerateWeeklyReport,
  onNavigate,
  isPumpBusy,
}) => {
  const latest: SoilTelemetry | null =
    telemetryHistory.length > 0 ? telemetryHistory[telemetryHistory.length - 1] : null;

  const [bleStatus, setBleStatus] = useState<string | null>(null);
  const [bleScanning, setBleScanning] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);
  const [showMqttPanel, setShowMqttPanel] = useState(false);
  const [showHttpSupabasePanel, setShowHttpSupabasePanel] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [httpTestBusy, setHttpTestBusy] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pollNotice, setPollNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedHttpUrl, setCopiedHttpUrl] = useState(false);
  const [mqttBrokerUrl, setMqttBrokerUrl] = useState(mqtt.broker_url);
  const [mqttTelemetryTopic, setMqttTelemetryTopic] = useState(mqtt.telemetry_topic);
  const [mqttCommandTopic, setMqttCommandTopic] = useState(mqtt.command_topic);
  const [mqttClientId, setMqttClientId] = useState(mqtt.client_id);
  const [mqttUsername, setMqttUsername] = useState(mqtt.username || '');
  const [mqttPassword, setMqttPassword] = useState('');
  const [mqttBusy, setMqttBusy] = useState(false);
  const [mqttNotice, setMqttNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedEspSnippet, setCopiedEspSnippet] = useState(false);
  const [moistureInput, setMoistureInput] = useState(String(latest?.soilMoisture ?? 45));
  const [phInput, setPhInput] = useState(String(latest?.ph ?? 6.5));
  const [ecInput, setEcInput] = useState(String(latest?.ec ?? 1400));
  const [tempInput, setTempInput] = useState(String(latest?.temperature ?? 26));
  const [airTempInput, setAirTempInput] = useState(String(latest?.airTemperature ?? latest?.temperature ?? 27));
  const [humInput, setHumInput] = useState(String(latest?.humidity ?? 56));
  const [submitting, setSubmitting] = useState(false);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  const originBase = typeof window !== 'undefined' ? window.location.origin : '';
  const espTelemetryUrl = `${originBase}${sync.esp32_http_telemetry_path || '/api/esp32/telemetry'}`;
  const espCommandUrl = `${originBase}${sync.esp32_http_command_path || '/api/esp32/command'}?serial=${encodeURIComponent(device.serial_number)}&claim_code=${encodeURIComponent(device.claim_code)}`;

  const handleTriggerSupabaseSync = async () => {
    setSyncBusy(true);
    setSyncNotice(null);
    const res = await onSyncSupabase();
    setSyncBusy(false);
    if (!res.ok) {
      setSyncNotice({
        ok: false,
        text: res.error || (lang === 'sw' ? 'Imeshindikana kusawazisha na Supabase.' : 'Supabase sync failed.'),
      });
      return;
    }
    setSyncNotice({
      ok: true,
      text:
        lang === 'sw'
          ? `Imesawazishwa na Supabase (${res.pulled ?? 0} vipimo vipya vimevutwa).`
          : `Synced with Supabase (${res.pulled ?? 0} new readings pulled).`,
    });
  };

  const handleRunEsp32HttpTest = async () => {
    setHttpTestBusy(true);
    setSyncNotice(null);
    const res = await onTestEsp32Http();
    setHttpTestBusy(false);
    if (!res.ok) {
      setSyncNotice({
        ok: false,
        text: res.error || (lang === 'sw' ? 'Jaribio la ESP32 HTTP limeshindikana.' : 'ESP32 HTTP test failed.'),
      });
      return;
    }
    setSyncNotice({
      ok: true,
      text:
        lang === 'sw'
          ? `ESP32 HTTP imefanikiwa! Jibu la pampu: ${res.pumpReq}`
          : `ESP32 HTTP ingest succeeded! Pump command returned: ${res.pumpReq}`,
    });
  };

  const handleCopyHttpEndpoint = async () => {
    try {
      await navigator.clipboard.writeText(espTelemetryUrl);
      setCopiedHttpUrl(true);
      setTimeout(() => setCopiedHttpUrl(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleMqttSubmit = async (connectEnabled: boolean) => {
    setMqttBusy(true);
    setMqttNotice(null);
    const res = await onConfigureMqtt({
      enabled: connectEnabled,
      broker_url: mqttBrokerUrl,
      telemetry_topic: mqttTelemetryTopic,
      command_topic: mqttCommandTopic,
      client_id: mqttClientId,
      username: mqttUsername,
      password: mqttPassword || undefined,
    });
    setMqttBusy(false);
    if (!res.ok) {
      setMqttNotice({
        ok: false,
        text: res.error || (lang === 'sw' ? 'Imeshindikana kuunganisha MQTT.' : 'Failed to configure MQTT.'),
      });
      return;
    }
    if (!connectEnabled) {
      setMqttNotice({
        ok: true,
        text: lang === 'sw' ? 'Muunganisho wa MQTT umesitishwa.' : 'MQTT bridge disconnected.',
      });
    } else if (res.mqtt?.connected) {
      setMqttNotice({
        ok: true,
        text:
          lang === 'sw'
            ? `Imeunganishwa na Broker (${res.mqtt.broker_url}) · Inasikiliza ${res.mqtt.telemetry_topic}`
            : `Connected to ${res.mqtt.broker_url} · Subscribed to ${res.mqtt.telemetry_topic}`,
      });
    } else {
      setMqttNotice({
        ok: false,
        text:
          res.mqtt?.last_error ||
          (lang === 'sw'
            ? 'Mipangilio imehifadhiwa; inasubiri Broker itikie...'
            : 'Settings saved; waiting for broker handshake...'),
      });
    }
  };

  const handleMqttPing = async () => {
    setMqttBusy(true);
    setMqttNotice(null);
    const res = await onTestMqttPublish();
    setMqttBusy(false);
    setMqttNotice(
      res.ok
        ? {
            ok: true,
            text:
              lang === 'sw'
                ? `Amri ya majaribio (PING) imetumwa kwenda ${mqttCommandTopic}`
                : `Test PING published to ${mqttCommandTopic}`,
          }
        : {
            ok: false,
            text: res.error || (lang === 'sw' ? 'Tuma amri imeshindikana.' : 'Test publish failed.'),
          }
    );
  };

  const handleCopyEspJson = async () => {
    const sample = JSON.stringify({
      soilMoisture: 44.5,
      ph: 6.5,
      ec: 1420,
      temperature: 26.1,
      airTemperature: 27.4,
      humidity: 57,
      nitrogen: 49,
      phosphorus: 35,
      potassium: 170,
    });
    try {
      await navigator.clipboard.writeText(sample);
      setCopiedEspSnippet(true);
      setTimeout(() => setCopiedEspSnippet(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const lowMoisture = Boolean(latest && latest.soilMoisture < 25);
  const highMoisture = Boolean(latest && latest.soilMoisture > 80);
  const abnormalPh = Boolean(latest && (latest.ph < 5.5 || latest.ph > 7.5));
  const highEc = Boolean(latest && latest.ec > 2500);
  const atmosphericTemp = latest ? (latest.airTemperature ?? latest.temperature) : null;

  const handleBleScan = async () => {
    setBleScanning(true);
    setBleStatus(null);
    const result = await scanAndReadEsp32Ble();
    if (result.connected && result.reading) {
      await onRecordTelemetry({
        ...result.reading,
        source: 'BLE',
      });
      setBleStatus(
        lang === 'sw'
          ? `Imeunganishwa na ${result.deviceName} kupitia Bluetooth BLE.`
          : `Connected to ${result.deviceName} via Bluetooth BLE.`
      );
    } else if (device.is_claimed) {
      const syncRes = await onSyncSupabase();
      setBleStatus(
        result.fallbackReason ||
          (syncRes.ok
            ? lang === 'sw'
              ? 'Bluetooth haipatikani; imevuta kipimo cha hivi karibuni kutoka Cloud/Supabase.'
              : 'BLE unavailable; synced latest reading from Cloud/Supabase.'
            : syncRes.error || 'BLE unavailable.')
      );
    } else {
      const baseMoisture = latest?.soilMoisture ?? 45;
      const basePh = latest?.ph ?? 6.5;
      const baseEc = latest?.ec ?? 1400;
      const baseTemp = latest?.temperature ?? 26.0;
      const baseAirTemp = latest?.airTemperature ?? baseTemp;
      const baseHumidity = latest?.humidity ?? 56;
      await onRecordTelemetry({
        soilMoisture: Number((baseMoisture + (Math.random() * 4 - 2)).toFixed(1)),
        ph: Number((basePh + (Math.random() * 0.2 - 0.1)).toFixed(2)),
        ec: Math.round(baseEc + (Math.random() * 60 - 30)),
        temperature: Number((baseTemp + (Math.random() * 0.8 - 0.4)).toFixed(1)),
        airTemperature: Number((baseAirTemp + (Math.random() * 0.8 - 0.4)).toFixed(1)),
        humidity: Math.round(baseHumidity + (Math.random() * 4 - 2)),
        source: 'SIMULATED',
      });
      setBleStatus(result.fallbackReason || 'Demo telemetry updated.');
    }
    setBleScanning(false);
  };

  const handleSimulatedReading = async (preset?: 'dry' | 'optimal') => {
    setSubmitting(true);
    setPollNotice(null);
    try {
      if (!preset && device.is_claimed) {
        const res = await onSyncSupabase();
        if (!res.ok) {
          setPollNotice({
            ok: false,
            text:
              res.error ||
              (lang === 'sw'
                ? 'Imeshindikana kuvuta kipimo kipya kutoka Supabase/ESP32.'
                : 'Failed to fetch latest reading from Supabase/ESP32.'),
          });
        } else {
          const pulledCount = res.pulled ?? 0;
          setPollNotice({
            ok: true,
            text:
              pulledCount > 0
                ? lang === 'sw'
                  ? `Vipimo vipya ${pulledCount} vimevutwa kutoka ${device.serial_number} (${new Date().toLocaleTimeString()}).`
                  : `Fetched ${pulledCount} new reading(s) from ${device.serial_number} at ${new Date().toLocaleTimeString()}.`
                : lang === 'sw'
                  ? `Kifaa ${device.serial_number} kimeangaliwa (${new Date().toLocaleTimeString()}): vipimo viko sawa na vya hivi karibuni.`
                  : `Checked ${device.serial_number} (${new Date().toLocaleTimeString()}): readings are already up to date.`,
          });
        }
        return;
      }

      if (preset === 'dry') {
        await onRecordTelemetry({
          soilMoisture: 19.5,
          ph: 5.3,
          ec: 1120,
          temperature: 31.2,
          airTemperature: 33.4,
          humidity: 41,
          source: 'SIMULATED',
        });
        setPollNotice({
          ok: true,
          text:
            lang === 'sw'
              ? 'Kipimo cha majaribio ya ukame (19.5%) kimeongezwa.'
              : 'Dry-soil simulation reading (19.5%) recorded.',
        });
      } else if (preset === 'optimal') {
        await onRecordTelemetry({
          soilMoisture: 56.0,
          ph: 6.5,
          ec: 1480,
          temperature: 25.6,
          airTemperature: 26.8,
          humidity: 58,
          source: 'SIMULATED',
        });
        setPollNotice({
          ok: true,
          text:
            lang === 'sw'
              ? 'Kipimo cha majaribio ya unyevu bora (56%) kimeongezwa.'
              : 'Optimal-moisture simulation reading (56%) recorded.',
        });
      } else {
        const baseMoisture = latest?.soilMoisture ?? 45;
        const basePh = latest?.ph ?? 6.5;
        const baseEc = latest?.ec ?? 1400;
        const baseTemp = latest?.temperature ?? 26.0;
        const baseAirTemp = latest?.airTemperature ?? baseTemp;
        const baseHumidity = latest?.humidity ?? 56;
        const nextMoisture = Number(Math.max(12, Math.min(85, baseMoisture + (Math.random() * 6 - 3))).toFixed(1));
        const nextPh = Number(Math.max(4.8, Math.min(8.0, basePh + (Math.random() * 0.2 - 0.1))).toFixed(2));
        const nextEc = Math.round(Math.max(600, Math.min(2800, baseEc + (Math.random() * 80 - 40))));
        const nextTemp = Number((baseTemp + (Math.random() * 1 - 0.5)).toFixed(1));
        const nextAirTemp = Number((baseAirTemp + (Math.random() * 1 - 0.5)).toFixed(1));
        const nextHumidity = Math.round(Math.max(30, Math.min(90, baseHumidity + (Math.random() * 4 - 2))));
        await onRecordTelemetry({
          soilMoisture: nextMoisture,
          ph: nextPh,
          ec: nextEc,
          temperature: nextTemp,
          airTemperature: nextAirTemp,
          humidity: nextHumidity,
          source: 'SIMULATED',
        });
        setPollNotice({
          ok: true,
          text:
            lang === 'sw'
              ? `Kipimo kipya cha Demo kimevutwa (${nextMoisture}% · pH ${nextPh} · ${new Date().toLocaleTimeString()}). Unganisha ESP32 kwenye Wasifu kupata vipimo halisi.`
              : `Demo reading fetched (${nextMoisture}% · pH ${nextPh} at ${new Date().toLocaleTimeString()}). Pair an ESP32 in Profile for live hardware telemetry.`,
        });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const parsedSoilTemp = Number(tempInput) || 26;
    await onRecordTelemetry({
      soilMoisture: Number(moistureInput) || 45,
      ph: Number(phInput) || 6.5,
      ec: Number(ecInput) || 1400,
      temperature: parsedSoilTemp,
      airTemperature: Number(airTempInput) || parsedSoilTemp,
      humidity: Number(humInput) || 55,
      source: 'LIVE',
    });
    setSubmitting(false);
    setShowManualForm(false);
  };

  const handleExportCsv = () => {
    const headers = ['Timestamp', 'Serial', 'Moisture(%)', 'pH', 'EC(uS/cm)', 'SoilTemp(C)', 'AirTemp(C)', 'Humidity(%)', 'Pump', 'Source'];
    const rows = telemetryHistory.map((r) => [
      r.recorded_at,
      r.serial_number,
      r.soilMoisture,
      r.ph,
      r.ec,
      r.temperature,
      r.airTemperature ?? r.temperature,
      r.humidity,
      r.pump ? 'ON' : 'OFF',
      r.source,
    ]);
    const csv = [headers.join(','), ...rows.map((row) => row.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shamba-smart-telemetry-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleWeeklyReport = async () => {
    await onGenerateWeeklyReport();
    setReportNotice(
      lang === 'sw'
        ? 'Ripoti ya wiki imehifadhiwa kwenye Wasifu wako.'
        : 'Weekly soil & irrigation report saved to your Profile.'
    );
  };

  return (
    <div className="space-y-5 sm:space-y-7">
      {/* Screen 3 Aerial Field Backdrop Hero with Frosted Olive Glass Telemetry Overlay */}
      <section className="relative overflow-hidden rounded-3xl border border-[#DCE4D7] bg-[#1F2F17] text-white shadow-sm">
        <img
          src="/src/assets/images/aerial_farm_field_1795385818939.jpg"
          alt="Aerial irrigated farm plots"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#172511]/65 via-[#1C2C15]/45 to-[#14200E]/92" />

        <div className="relative z-10 space-y-5 p-5 sm:p-7">
          {/* Top Navigation Strip matching Screen 3 */}
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-[#1B2B15]/60 text-white backdrop-blur-md hover:bg-[#1B2B15]/80"
              aria-label="Back to Home"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <div className="text-center">
              <h1 className="font-display text-lg font-bold tracking-tight text-white sm:text-xl">
                {device.is_claimed
                  ? device.device_name
                  : lang === 'sw'
                    ? 'Hali ya Majaribio (Demo Monitor)'
                    : 'Demo Sensor Monitor'}
              </h1>
              <p className="font-mono-tabular text-[11px] text-white/80">
                {device.is_claimed
                  ? `${device.serial_number} · ${sync.active_transport} · ${
                      sync.supabase_connected
                        ? 'Supabase Sync'
                        : mqtt.connected
                          ? 'MQTT Live'
                          : isWebBluetoothSupported()
                            ? 'BLE · MQTT · HTTP · Supabase'
                            : 'MQTT · HTTP · Supabase'
                    }`
                  : lang === 'sw'
                    ? 'Data ya majaribio · Nenda Wasifu kuunganisha kifaa chako halisi cha ESP32'
                    : 'Demo telemetry active · Pair your own ESP32 device in Profile'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleBleScan}
              disabled={bleScanning}
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/25 bg-[#1B2B15]/60 text-white backdrop-blur-md hover:bg-[#1B2B15]/80"
              aria-label="Scan Bluetooth BLE"
            >
              <Bluetooth className={`h-4 w-4 text-[#82C841] ${bleScanning ? 'animate-pulse' : ''}`} />
            </button>
          </div>

          {/* Translucent Frosted Olive Glass Summary Card — Screen 3 */}
          <div className="rounded-2xl border border-white/20 bg-[#1B2B15]/72 p-4 backdrop-blur-md">
            <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
              <div>
                <p className="text-white/70">{lang === 'sw' ? 'Hali ya Pampu' : 'Pump State'}</p>
                <p className="mt-1 font-semibold text-[#A5E663]">
                  {device.water_pump_enabled
                    ? lang === 'sw'
                      ? 'Inamwagilia'
                      : 'Running'
                    : lang === 'sw'
                      ? 'Imesimama'
                      : 'Standby'}
                </p>
              </div>
              <div>
                <p className="text-white/70">{lang === 'sw' ? 'Uendeshaji' : 'Control Mode'}</p>
                <p className="mt-1 font-mono-tabular font-semibold text-white">{device.mode}</p>
              </div>
              <div>
                <p className="text-white/70">{lang === 'sw' ? 'Mtiririko' : 'Flow Rate'}</p>
                <p className="mt-1 font-mono-tabular font-semibold text-white">
                  {device.water_pump_enabled ? '18 L/min' : latest ? '0 L/min' : '--'}
                </p>
              </div>
              <div>
                <p className="text-white/70">{lang === 'sw' ? 'Joto la Anga (DHT22)' : 'Atmospheric Temp (DHT22)'}</p>
                <p className="mt-1 font-mono-tabular font-semibold text-[#A5E663]">
                  {latest && atmosphericTemp !== null ? `${atmosphericTemp}°C · ${latest.humidity}% RH` : '--'}
                </p>
              </div>
            </div>
          </div>

          {/* Screen 3 Bottom 2x2 Frosted Telemetry Metric Grid */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-white/18 bg-[#192813]/80 p-3.5 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs text-white/75">
                <span>{lang === 'sw' ? 'Unyevu Udongo' : 'Water Depth'}</span>
                <Droplets className="h-4 w-4 text-[#82C841]" />
              </div>
              <p className="mt-2 font-mono-tabular text-2xl font-bold text-white">
                {latest ? `${latest.soilMoisture}%` : '--'}
              </p>
            </div>

            <div className="rounded-2xl border border-white/18 bg-[#192813]/80 p-3.5 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs text-white/75">
                <span>{lang === 'sw' ? 'pH ya Udongo' : 'Soil pH'}</span>
                <Sprout className="h-4 w-4 text-[#82C841]" />
              </div>
              <p className="mt-2 font-mono-tabular text-2xl font-bold text-white">
                {latest ? latest.ph : '--'}
              </p>
            </div>

            <div className="rounded-2xl border border-white/18 bg-[#192813]/80 p-3.5 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs text-white/75">
                <span>{lang === 'sw' ? 'Mbolea (EC)' : 'Nutrients EC'}</span>
                <Activity className="h-4 w-4 text-[#82C841]" />
              </div>
              <p className="mt-2 font-mono-tabular text-2xl font-bold text-white">
                {latest ? (
                  <>
                    {latest.ec} <span className="text-xs font-normal text-white/70">µS</span>
                  </>
                ) : (
                  '--'
                )}
              </p>
            </div>

            <div className="rounded-2xl border border-white/18 bg-[#192813]/80 p-3.5 backdrop-blur-md">
              <div className="flex items-center justify-between text-xs text-white/75">
                <span>{lang === 'sw' ? 'Joto la Udongo' : 'Soil Temp'}</span>
                <Thermometer className="h-4 w-4 text-[#82C841]" />
              </div>
              <p className="mt-2 font-mono-tabular text-2xl font-bold text-white">
                {latest ? `${latest.temperature}°C` : '--'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Monitor Action Controls */}
      <section className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleBleScan}
          disabled={bleScanning}
          className="inline-flex items-center gap-2 rounded-full border border-[#DCE4D7] bg-white px-4 py-2.5 text-xs font-semibold text-[#182414] shadow-xs transition-colors hover:border-[#82C841] min-h-[42px] whitespace-nowrap"
        >
          <Bluetooth className={`h-4 w-4 text-[#0284C7] ${bleScanning ? 'animate-pulse' : ''}`} />
          <span>{lang === 'sw' ? 'Unganisha BLE' : 'Scan BLE'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowMqttPanel((prev) => !prev)}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold shadow-xs transition-colors min-h-[42px] whitespace-nowrap ${
            mqtt.connected
              ? 'border-[#82C841] bg-[#EEF7E4] text-[#24371B]'
              : showMqttPanel
                ? 'border-[#24371B] bg-[#24371B] text-white'
                : 'border-[#DCE4D7] bg-white text-[#182414] hover:border-[#82C841]'
          }`}
        >
          <Wifi className={`h-4 w-4 ${mqtt.connected ? 'text-[#2E7D32]' : showMqttPanel ? 'text-[#82C841]' : 'text-[#3C6A22]'}`} />
          <span>
            {mqtt.connected
              ? lang === 'sw'
                ? 'MQTT Imeunganishwa'
                : 'MQTT Connected'
              : lang === 'sw'
                ? 'Unganisha MQTT'
                : 'Connect MQTT'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowHttpSupabasePanel((prev) => !prev)}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-semibold shadow-xs transition-colors min-h-[42px] whitespace-nowrap ${
            sync.supabase_connected
              ? 'border-[#82C841] bg-[#EEF7E4] text-[#24371B]'
              : showHttpSupabasePanel
                ? 'border-[#24371B] bg-[#24371B] text-white'
                : 'border-[#DCE4D7] bg-white text-[#182414] hover:border-[#82C841]'
          }`}
        >
          <Database className={`h-4 w-4 ${sync.supabase_connected ? 'text-[#2E7D32]' : showHttpSupabasePanel ? 'text-[#82C841]' : 'text-[#3C6A22]'}`} />
          <span>
            {lang === 'sw' ? 'HTTP API & Supabase' : 'HTTP API & Supabase'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => handleSimulatedReading()}
          disabled={submitting}
          className="inline-flex items-center gap-2 rounded-full border border-[#DCE4D7] bg-white px-4 py-2.5 text-xs font-semibold text-[#182414] shadow-xs transition-colors hover:border-[#82C841] min-h-[42px] whitespace-nowrap"
        >
          <RefreshCw className={`h-4 w-4 text-[#3C6A22] ${submitting ? 'animate-spin' : ''}`} />
          <span>{lang === 'sw' ? 'Vuta Kipimo Kipya' : 'Fetch Reading'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowManualForm((prev) => !prev)}
          className="inline-flex items-center gap-2 rounded-full bg-[#82C841] px-4 py-2.5 text-xs font-bold text-[#13200D] shadow-xs transition-colors hover:bg-[#72B634] min-h-[42px] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>{lang === 'sw' ? 'Rekodi Kipimo' : 'Log Reading'}</span>
        </button>
      </section>

      {pollNotice && (
        <div
          className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-medium shadow-xs ${
            pollNotice.ok
              ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
              : 'border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
          }`}
        >
          <RefreshCw className="h-4 w-4 shrink-0" />
          <span>{pollNotice.text}</span>
        </div>
      )}

      {/* ESP32 Direct HTTP REST & Supabase Real-Time Sync Panel */}
      {showHttpSupabasePanel && (
        <section className="rounded-3xl border border-[#DCE4D7] bg-white p-5 sm:p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4EAE0] pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#182414]">
                {lang === 'sw'
                  ? 'ESP32 Direct HTTP API & Supabase Real-Time Sync'
                  : 'ESP32 Direct HTTP REST & Supabase Real-Time Sync'}
              </h2>
              <p className="mt-0.5 text-xs text-[#586852]">
                {lang === 'sw'
                  ? 'Njia zote 4 (BLE, MQTT, Direct HTTP, Supabase) zinasawazisha vipimo na amri za pampu moja kwa moja.'
                  : 'All 4 transports (BLE, MQTT, Direct HTTP, Supabase) mirror telemetry and pump commands in real time.'}
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                sync.supabase_connected
                  ? 'bg-[#EEF7E4] text-[#2E7D32]'
                  : sync.supabase_configured
                    ? 'bg-[#FEF3C7] text-[#B45309]'
                    : 'bg-[#F5F7F3] text-[#586852]'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              {sync.supabase_connected
                ? sync.realtime_active
                  ? lang === 'sw'
                    ? 'Supabase Realtime Live'
                    : 'Supabase Realtime Live'
                  : lang === 'sw'
                    ? 'Supabase Imeunganishwa'
                    : 'Supabase Connected'
                : sync.supabase_configured
                  ? lang === 'sw'
                    ? 'Inasawazisha Supabase...'
                    : 'Syncing Supabase...'
                  : lang === 'sw'
                    ? 'Hifadhi ya Seva (Weka Supabase Env)'
                    : 'Local Bridge (Add Supabase Secrets)'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* Direct HTTP REST for ESP32 */}
            <div className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#182414]">
                  <Globe className="h-4 w-4 text-[#3C6A22]" />
                  {lang === 'sw' ? '1. Anwani ya Direct ESP32 HTTP' : '1. Direct ESP32 WiFi HTTP Endpoints'}
                </span>
                <button
                  type="button"
                  onClick={handleCopyHttpEndpoint}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DCE4D7] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#182414] hover:border-[#82C841]"
                >
                  {copiedHttpUrl ? <Check className="h-3 w-3 text-[#2E7D32]" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedHttpUrl ? (lang === 'sw' ? 'Imenakiliwa' : 'Copied') : 'POST URL'}</span>
                </button>
              </div>

              <div className="space-y-1.5 font-mono-tabular text-[11px]">
                <p className="truncate rounded-xl bg-white px-3 py-2 border border-[#E4EAE0] text-[#24371B]">
                  POST {espTelemetryUrl}
                </p>
                <p className="truncate rounded-xl bg-white px-3 py-2 border border-[#E4EAE0] text-[#586852]">
                  GET {espCommandUrl}
                </p>
              </div>

              <p className="text-[11px] text-[#586852]">
                {lang === 'sw'
                  ? `Tuma vichwa au JSON: serial_number="${device.serial_number}", claim_code="${device.claim_code}".`
                  : `Pass headers or JSON body: serial_number="${device.serial_number}", claim_code="${device.claim_code}".`}
              </p>

              {!device.is_claimed ? (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
                  {lang === 'sw'
                    ? 'Unganisha kifaa chako cha ESP32 kwenye Wasifu kwanza ili kutuma vipimo vya HTTP.'
                    : 'Pair your ESP32 device in Profile first to test direct HTTP ingest.'}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={handleRunEsp32HttpTest}
                  disabled={httpTestBusy}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#24371B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#334B26] min-h-[38px]"
                >
                  <Send className="h-3.5 w-3.5 text-[#82C841]" />
                  <span>
                    {httpTestBusy
                      ? lang === 'sw'
                        ? 'Inatuma...'
                        : 'Posting...'
                      : lang === 'sw'
                        ? 'Jaribu Tuma Kipimo cha HTTP'
                        : 'Test ESP32 HTTP Ingest'}
                  </span>
                </button>
              )}
            </div>

            {/* Supabase Bidirectional Sync Status */}
            <div className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#182414]">
                  <Database className="h-4 w-4 text-[#3C6A22]" />
                  {lang === 'sw' ? '2. Usawazishaji wa Supabase' : '2. Supabase Bidirectional Sync'}
                </span>
                <span className="font-mono-tabular text-[11px] font-semibold text-[#3C6A22]">
                  {sync.last_synced_at
                    ? new Date(sync.last_synced_at).toLocaleTimeString()
                    : lang === 'sw'
                      ? 'Inasubiri'
                      : 'Standby'}
                </span>
              </div>

              <p className="text-xs leading-relaxed text-[#586852]">
                {lang === 'sw'
                  ? 'Vipimo kutoka BLE, MQTT, au HTTP vinatumwa kwenda farm_telemetry, na amri za pampu (START/STOP) zinasawazishwa na device_inventory na app_control.'
                  : 'Telemetry from BLE, MQTT, or HTTP mirrors to farm_telemetry, while START/STOP pump commands sync cleanly across device_inventory and app_control.'}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {!device.is_claimed ? (
                  <button
                    type="button"
                    onClick={() => onNavigate('profile')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-white px-4 py-2 text-xs font-semibold text-[#182414] hover:border-[#82C841] min-h-[38px]"
                  >
                    <span>{lang === 'sw' ? 'Unganisha ESP32 Kwenye Wasifu' : 'Pair ESP32 in Profile'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleTriggerSupabaseSync}
                    disabled={syncBusy}
                    className="inline-flex items-center gap-1.5 rounded-full bg-[#82C841] px-4 py-2 text-xs font-bold text-[#13200D] hover:bg-[#72B634] min-h-[38px]"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${syncBusy ? 'animate-spin' : ''}`} />
                    <span>
                      {syncBusy
                        ? lang === 'sw'
                          ? 'Inasawazisha...'
                          : 'Syncing...'
                        : lang === 'sw'
                          ? 'Sawazisha Supabase Sasa'
                          : 'Sync Supabase Now'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {(syncNotice || sync.last_error) && (
            <div
              className={`rounded-2xl px-4 py-2.5 text-xs font-medium ${
                syncNotice?.ok
                  ? 'border border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                  : 'border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
              }`}
            >
              {syncNotice?.text || sync.last_error}
            </div>
          )}
        </section>
      )}

      {/* ESP32 MQTT Bridge Configuration Panel */}
      {showMqttPanel && (
        <section className="rounded-3xl border border-[#DCE4D7] bg-white p-5 sm:p-6 space-y-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4EAE0] pb-4">
            <div>
              <h2 className="font-display text-base font-bold text-[#182414]">
                {lang === 'sw' ? 'Muunganisho wa ESP32 Kupitia MQTT' : 'ESP32 MQTT Broker Bridge'}
              </h2>
              <p className="mt-0.5 text-xs text-[#586852]">
                {lang === 'sw'
                  ? 'Unganisha ESP32 yako na MQTT Broker kupokea vipimo moja kwa moja na kutuma amri za pampu.'
                  : 'Connect your ESP32 over MQTT to stream soil readings live and publish START/STOP pump commands.'}
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                mqtt.connected
                  ? 'bg-[#EEF7E4] text-[#2E7D32]'
                  : mqtt.enabled
                    ? 'bg-[#FEF3C7] text-[#B45309]'
                    : 'bg-[#F5F7F3] text-[#586852]'
              }`}
            >
              {mqtt.connected
                ? lang === 'sw'
                  ? 'Imeunganishwa'
                  : 'Connected'
                : mqtt.enabled
                  ? lang === 'sw'
                    ? 'Inajaribu Kuunganisha'
                    : 'Connecting'
                  : lang === 'sw'
                    ? 'Haijawashwa'
                    : 'Disconnected'}
            </span>
          </div>

          {/* Public Broker Presets */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[#586852]">
              {lang === 'sw' ? 'Chaguo za Haraka:' : 'Presets:'}
            </span>
            {[
              { label: 'HiveMQ TLS', url: 'mqtts://broker.hivemq.com:8883' },
              { label: 'EMQX TLS', url: 'mqtts://broker.emqx.io:8883' },
              { label: 'Mosquitto', url: 'mqtt://test.mosquitto.org:1883' },
            ].map((preset) => (
              <button
                key={preset.url}
                type="button"
                onClick={() => setMqttBrokerUrl(preset.url)}
                className="rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-1 text-xs font-semibold text-[#24371B] hover:border-[#82C841]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="text-xs text-[#586852] sm:col-span-2 lg:col-span-1">
              {lang === 'sw' ? 'MQTT Broker URL *' : 'MQTT Broker URL *'}
              <input
                type="text"
                value={mqttBrokerUrl}
                onChange={(e) => setMqttBrokerUrl(e.target.value)}
                placeholder="mqtts://broker.hivemq.com:8883"
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-xs text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Topic ya Vipimo (Subscribe)' : 'Telemetry Topic (Subscribe)'}
              <input
                type="text"
                value={mqttTelemetryTopic}
                onChange={(e) => setMqttTelemetryTopic(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-xs text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Topic ya Pampu (Publish)' : 'Command Topic (Publish)'}
              <input
                type="text"
                value={mqttCommandTopic}
                onChange={(e) => setMqttCommandTopic(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-xs text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Client ID' : 'Client ID'}
              <input
                type="text"
                value={mqttClientId}
                onChange={(e) => setMqttClientId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-xs text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Username (Hiari)' : 'Username (Optional)'}
              <input
                type="text"
                value={mqttUsername}
                onChange={(e) => setMqttUsername(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 text-xs text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Password (Hiari · Hifadhi ya Muda)' : 'Password (Optional · In-Memory)'}
              <input
                type="password"
                value={mqttPassword}
                onChange={(e) => setMqttPassword(e.target.value)}
                placeholder="••••••"
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 text-xs text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
          </div>

          {(mqttNotice || mqtt.last_error) && (
            <div
              className={`rounded-2xl px-4 py-2.5 text-xs font-medium ${
                mqttNotice?.ok
                  ? 'border border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                  : 'border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
              }`}
            >
              {mqttNotice?.text || mqtt.last_error}
            </div>
          )}

          {/* ESP32 JSON Format Tip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5 text-xs">
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-[#182414]">
                {lang === 'sw' ? 'Muundo wa JSON kutoka ESP32:' : 'Expected ESP32 JSON Telemetry Payload:'}
              </p>
              <code className="mt-1 block truncate font-mono-tabular text-[11px] text-[#3C6A22]">
                {'{"soilMoisture":44.5,"ph":6.5,"ec":1420,"temperature":26.1,"airTemperature":27.4,"humidity":57}'}
              </code>
            </div>
            <button
              type="button"
              onClick={handleCopyEspJson}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-white px-3 py-1.5 text-xs font-semibold text-[#182414] hover:border-[#82C841]"
            >
              {copiedEspSnippet ? <Check className="h-3.5 w-3.5 text-[#2E7D32]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copiedEspSnippet ? (lang === 'sw' ? 'Imenakiliwa' : 'Copied') : (lang === 'sw' ? 'Nakili JSON' : 'Copy JSON')}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#586852]">
              {mqtt.last_message_at
                ? `${lang === 'sw' ? 'Ujumbe wa mwisho:' : 'Last MQTT message:'} ${new Date(mqtt.last_message_at).toLocaleTimeString()}`
                : lang === 'sw'
                  ? 'Bado haijapokea ujumbe wa MQTT.'
                  : 'No MQTT telemetry received yet.'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {mqtt.enabled && (
                <button
                  type="button"
                  onClick={() => handleMqttSubmit(false)}
                  disabled={mqttBusy}
                  className="rounded-full border border-[#DCE4D7] bg-white px-4 py-2 text-xs font-semibold text-[#DC2626] hover:bg-[#FEF2F2] min-h-[40px]"
                >
                  {lang === 'sw' ? 'Kata MQTT' : 'Disconnect'}
                </button>
              )}
              {mqtt.connected && (
                <button
                  type="button"
                  onClick={handleMqttPing}
                  disabled={mqttBusy}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-4 py-2 text-xs font-semibold text-[#182414] hover:border-[#82C841] min-h-[40px]"
                >
                  <Send className="h-3.5 w-3.5 text-[#3C6A22]" />
                  <span>{lang === 'sw' ? 'Tuma Ping ya Majaribio' : 'Test Publish'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => handleMqttSubmit(true)}
                disabled={mqttBusy}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#82C841] px-5 py-2 text-xs font-bold text-[#13200D] hover:bg-[#72B634] min-h-[40px]"
              >
                <Wifi className="h-3.5 w-3.5" />
                <span>
                  {mqttBusy
                    ? lang === 'sw'
                      ? 'Inaunganisha...'
                      : 'Connecting...'
                    : mqtt.connected
                      ? lang === 'sw'
                        ? 'Unganisha Upya'
                        : 'Reconnect MQTT'
                      : lang === 'sw'
                        ? 'Unganisha MQTT'
                        : 'Connect MQTT'}
                </span>
              </button>
            </div>
          </div>
        </section>
      )}

      {bleStatus && (
        <div className="flex items-center gap-2.5 rounded-2xl border border-[#DCE4D7] bg-white px-4 py-3 text-xs text-[#182414] shadow-xs">
          <Radio className="h-4 w-4 shrink-0 text-[#5EA827]" />
          <span>{bleStatus}</span>
        </div>
      )}

      {/* Threshold Alerts */}
      {latest && (lowMoisture || abnormalPh || highEc) && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#FECACA] bg-[#FEF2F2] p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#DC2626]" />
            <div>
              <h2 className="font-display text-sm font-bold text-[#991B1B]">
                {lang === 'sw' ? 'Tahadhari ya Vipimo vya Udongo' : 'Critical Soil Threshold Triggered'}
              </h2>
              <p className="mt-1 text-xs text-[#7F1D1D]">
                {lowMoisture &&
                  (lang === 'sw'
                    ? `Unyevu ni ${latest.soilMoisture}% (chini ya 25%). `
                    : `Moisture at ${latest.soilMoisture}% (below 25%). `)}
                {abnormalPh &&
                  (lang === 'sw'
                    ? `pH ni ${latest.ph} (nje ya 5.5–7.5). `
                    : `pH at ${latest.ph} (outside 5.5–7.5). `)}
                {highEc &&
                  (lang === 'sw'
                    ? `Chumvi/EC ni ${latest.ec} µS/cm (juu ya 2500).`
                    : `EC salinity at ${latest.ec} µS/cm (above 2500).`)}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {lowMoisture && !device.water_pump_enabled && (
              <button
                type="button"
                onClick={onTogglePump}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#DC2626] px-4 py-2 text-xs font-semibold text-white hover:bg-[#B91C1C]"
              >
                <Power className="h-3.5 w-3.5" />
                <span>{lang === 'sw' ? 'Washa Pampu' : 'Start Pump'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onNavigate('advisor', {
                  prompt:
                    lang === 'sw'
                      ? `Vipimo vyangu vya sasa vinaonyesha unyevu ${latest.soilMoisture}%, pH ${latest.ph}, na EC ${latest.ec} µS/cm. Nichukue hatua gani za haraka?`
                      : `My current soil sensors read ${latest.soilMoisture}% moisture, pH ${latest.ph}, and EC ${latest.ec} µS/cm. What immediate corrective steps should I take?`,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[#FCA5A5] bg-white px-4 py-2 text-xs font-semibold text-[#991B1B] hover:bg-[#FEE2E2]"
            >
              <Bot className="h-3.5 w-3.5" />
              <span>{lang === 'sw' ? 'Uliza Daktari AI' : 'Ask AI Advisor'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Manual Probe Log & Simulation Presets */}
      {showManualForm && (
        <form
          onSubmit={handleManualSubmit}
          className="rounded-3xl border border-[#E4EAE0] bg-white p-5 sm:p-6 space-y-5 shadow-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-base font-bold text-[#182414]">
              {lang === 'sw' ? 'Ingiza Vipimo vya Shamba au Jaribu Mfumo' : 'Log Field Probe Reading or Test Scenario'}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleSimulatedReading('dry')}
                className="rounded-full border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-xs font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
              >
                {lang === 'sw' ? 'Jaribu Ukame (19.5%)' : 'Simulate Drought (19.5%)'}
              </button>
              <button
                type="button"
                onClick={() => handleSimulatedReading('optimal')}
                className="rounded-full border border-[#BBF7D0] bg-[#F0FDF4] px-3 py-1.5 text-xs font-semibold text-[#166534] hover:bg-[#DCFCE7]"
              >
                {lang === 'sw' ? 'Jaribu Unyevu Bora (56%)' : 'Simulate Optimal (56%)'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Unyevu (%)' : 'Moisture (%)'}
              <input
                type="number"
                step="0.1"
                min="0"
                max="100"
                value={moistureInput}
                onChange={(e) => setMoistureInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'pH ya Udongo' : 'Soil pH'}
              <input
                type="number"
                step="0.1"
                min="0"
                max="14"
                value={phInput}
                onChange={(e) => setPhInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'EC (µS/cm)' : 'EC (µS/cm)'}
              <input
                type="number"
                step="10"
                min="0"
                max="5000"
                value={ecInput}
                onChange={(e) => setEcInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Joto Udongo (°C)' : 'Soil Temp (°C)'}
              <input
                type="number"
                step="0.1"
                value={tempInput}
                onChange={(e) => setTempInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Joto Anga DHT22 (°C)' : 'Air Temp DHT22 (°C)'}
              <input
                type="number"
                step="0.1"
                value={airTempInput}
                onChange={(e) => setAirTempInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Hewa DHT22 (%)' : 'Humidity DHT22 (%)'}
              <input
                type="number"
                step="1"
                min="0"
                max="100"
                value={humInput}
                onChange={(e) => setHumInput(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowManualForm(false)}
              className="rounded-full border border-[#DCE4D7] px-4 py-2 text-xs font-semibold text-[#586852] hover:text-[#182414]"
            >
              {lang === 'sw' ? 'Ghairi' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-[#82C841] px-5 py-2 text-xs font-bold text-[#13200D] hover:bg-[#72B634]"
            >
              {lang === 'sw' ? 'Hifadhi Kipimo' : 'Save Reading'}
            </button>
          </div>
        </form>
      )}

      {/* 6 Precision Sensor Gauges (including Atmospheric Temperature) */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SensorGauge
          label={lang === 'sw' ? 'Unyevu wa Udongo' : 'Soil Moisture'}
          value={latest ? latest.soilMoisture : null}
          unit="%"
          min={0}
          max={100}
          optimalRangeLabel={lang === 'sw' ? 'Kiwango Bora: 40% – 65%' : 'Optimal: 40% – 65%'}
          status={!latest ? 'empty' : lowMoisture ? 'critical' : highMoisture ? 'warning' : 'optimal'}
          statusText={
            !latest
              ? lang === 'sw'
                ? 'Hakuna Kipimo'
                : 'No Data'
              : lowMoisture
                ? lang === 'sw'
                  ? 'Kavu Sana'
                  : 'Critical Low'
                : highMoisture
                  ? lang === 'sw'
                    ? 'Maji Mengi'
                    : 'Saturated'
                  : lang === 'sw'
                    ? 'Sawa'
                    : 'Optimal'
          }
        />

        <SensorGauge
          label={lang === 'sw' ? 'pH ya Udongo' : 'Soil pH'}
          value={latest ? latest.ph : null}
          unit=""
          min={4}
          max={9}
          optimalRangeLabel={lang === 'sw' ? 'Kiwango Bora: 5.5 – 7.5' : 'Optimal: 5.5 – 7.5'}
          status={!latest ? 'empty' : abnormalPh ? 'warning' : 'optimal'}
          statusText={
            !latest
              ? lang === 'sw'
                ? 'Hakuna Kipimo'
                : 'No Data'
              : latest.ph < 5.5
                ? lang === 'sw'
                  ? 'Asidi Kali'
                  : 'Too Acidic'
                : latest.ph > 7.5
                  ? lang === 'sw'
                    ? 'Alkali'
                    : 'Alkaline'
                  : lang === 'sw'
                    ? 'Sawa'
                    : 'Balanced'
          }
        />

        <SensorGauge
          label={lang === 'sw' ? 'Uwezo wa Mbolea (EC)' : 'Conductivity (EC)'}
          value={latest ? latest.ec : null}
          unit="µS"
          min={0}
          max={3000}
          optimalRangeLabel={lang === 'sw' ? 'Kiwango Bora: 800 – 2400 µS/cm' : 'Optimal: 800 – 2400 µS/cm'}
          status={!latest ? 'empty' : highEc ? 'critical' : latest.ec < 800 ? 'warning' : 'optimal'}
          statusText={
            !latest
              ? lang === 'sw'
                ? 'Hakuna Kipimo'
                : 'No Data'
              : highEc
                ? lang === 'sw'
                  ? 'Chumvi Nyingi'
                  : 'High Salt'
                : latest.ec < 800
                  ? lang === 'sw'
                    ? 'Mbolea Ndogo'
                    : 'Low Nutrients'
                  : lang === 'sw'
                    ? 'Sawa'
                    : 'Optimal'
          }
        />

        <SensorGauge
          label={lang === 'sw' ? 'Joto la Udongo' : 'Soil Temperature'}
          value={latest ? latest.temperature : null}
          unit="°C"
          min={10}
          max={45}
          optimalRangeLabel={lang === 'sw' ? 'Kiwango Bora: 18°C – 30°C' : 'Optimal: 18°C – 30°C'}
          status={!latest ? 'empty' : latest.temperature > 33 ? 'warning' : 'optimal'}
          statusText={
            !latest
              ? lang === 'sw'
                ? 'Hakuna Kipimo'
                : 'No Data'
              : latest.temperature > 33
                ? lang === 'sw'
                  ? 'Joto Juu'
                  : 'Warm'
                : lang === 'sw'
                  ? 'Sawa'
                  : 'Normal'
          }
        />

        <SensorGauge
          label={lang === 'sw' ? 'Joto la Anga (DHT22)' : 'Atmospheric Temp (DHT22)'}
          value={atmosphericTemp}
          unit="°C"
          min={10}
          max={45}
          optimalRangeLabel="ESP32 DHT22 · 18°C – 32°C"
          status={
            atmosphericTemp === null
              ? 'empty'
              : atmosphericTemp > 34 || atmosphericTemp < 14
                ? 'warning'
                : 'optimal'
          }
          statusText={
            atmosphericTemp === null
              ? lang === 'sw'
                ? 'Hakuna Kipimo'
                : 'No Data'
              : atmosphericTemp > 34
                ? lang === 'sw'
                  ? 'Joto Kali'
                  : 'Hot'
                : atmosphericTemp < 14
                  ? lang === 'sw'
                    ? 'Baridi'
                    : 'Cool'
                  : lang === 'sw'
                    ? 'Sawa'
                    : 'Optimal'
          }
        />

        <SensorGauge
          label={lang === 'sw' ? 'Unyevu wa Hewa (DHT22)' : 'Air Humidity (DHT22)'}
          value={latest ? latest.humidity : null}
          unit="%"
          min={0}
          max={100}
          optimalRangeLabel="ESP32 DHT22 · 40% – 75%"
          status={!latest ? 'empty' : latest.humidity < 30 ? 'warning' : 'optimal'}
          statusText={
            !latest
              ? lang === 'sw'
                ? 'Hakuna Kipimo'
                : 'No Data'
              : latest.humidity < 30
                ? lang === 'sw'
                  ? 'Kavu'
                  : 'Dry Air'
                : lang === 'sw'
                  ? 'Sawa'
                  : 'Optimal'
          }
        />
      </section>

      {/* Dedicated Pump Control + NPK Summary Strip */}
      <section className="flex flex-col gap-4 rounded-2xl border border-[#E4EAE0] bg-white p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5 shadow-xs">
        <div className="space-y-3 sm:flex sm:flex-1 sm:items-center sm:gap-6 sm:space-y-0">
          <div className="flex items-center justify-between gap-3 sm:block">
            <p className="text-xs font-semibold text-[#182414]">
              {lang === 'sw' ? 'Udhibiti wa Pampu & NPK' : 'Pump Actuator & NPK'}
            </p>
            <div className="mt-0 sm:mt-2 inline-flex items-center gap-1 rounded-full bg-[#F5F7F3] p-0.5 border border-[#E4EAE0]">
              {(['AUTO', 'MANUAL'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onToggleMode(m)}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold ${
                    device.mode === m ? 'bg-[#24371B] text-white' : 'text-[#586852]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5 sm:min-w-[260px] font-mono-tabular text-xs">
            <div className="rounded-xl bg-[#F8FAF6] px-3 py-2 border border-[#E4EAE0]">
              <span className="text-[#7C8C76]">Nitrogen (N)</span>
              <p className="mt-0.5 text-sm font-bold text-[#182414]">{latest ? latest.nitrogen : '--'}</p>
            </div>
            <div className="rounded-xl bg-[#F8FAF6] px-3 py-2 border border-[#E4EAE0]">
              <span className="text-[#7C8C76]">Phosphorus (P)</span>
              <p className="mt-0.5 text-sm font-bold text-[#182414]">{latest ? latest.phosphorus : '--'}</p>
            </div>
            <div className="rounded-xl bg-[#F8FAF6] px-3 py-2 border border-[#E4EAE0]">
              <span className="text-[#7C8C76]">Potassium (K)</span>
              <p className="mt-0.5 text-sm font-bold text-[#182414]">{latest ? latest.potassium : '--'}</p>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onTogglePump}
          disabled={isPumpBusy}
          className={`flex items-center justify-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold transition-colors min-h-[44px] whitespace-nowrap shrink-0 ${
            device.water_pump_enabled
              ? 'bg-[#DC2626] text-white hover:bg-[#B91C1C]'
              : 'bg-[#82C841] text-[#13200D] hover:bg-[#72B634]'
          }`}
        >
          <Power className="h-4 w-4" />
          <span>
            {device.water_pump_enabled
              ? lang === 'sw'
                ? 'Zima Pampu ya Maji'
                : 'Stop Water Pump'
              : lang === 'sw'
                ? 'Washa Pampu ya Maji'
                : 'Start Water Pump'}
          </span>
        </button>
      </section>

      {/* Chart + Export Actions */}
      <section className="space-y-4">
        <TelemetryChart history={telemetryHistory} lang={lang} />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-medium text-[#2E7D32]">{reportNotice}</div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleWeeklyReport}
              className="inline-flex items-center gap-2 rounded-full border border-[#DCE4D7] bg-white px-4 py-2 text-xs font-semibold text-[#182414] shadow-xs hover:border-[#82C841]"
            >
              <FileSpreadsheet className="h-4 w-4 text-[#3C6A22]" />
              <span>{lang === 'sw' ? 'Tengeneza Ripoti ya Wiki' : 'Save Weekly Report'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-2 rounded-full border border-[#DCE4D7] bg-white px-4 py-2 text-xs font-semibold text-[#182414] shadow-xs hover:border-[#82C841]"
            >
              <Download className="h-4 w-4 text-[#0284C7]" />
              <span>{lang === 'sw' ? 'Pakua CSV' : 'Download CSV'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Telemetry & Watering Events — Mobile Cards + Desktop Tables */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-[#E4EAE0] bg-white p-4 sm:p-5 shadow-xs lg:col-span-7">
          <h3 className="font-display text-base font-bold text-[#182414]">
            {lang === 'sw' ? 'Kumbukumbu za Vipimo vya Hivi Karibuni' : 'Recent Telemetry Logs'}
          </h3>

          {/* Mobile Card List */}
          <div className="mt-4 space-y-2.5 md:hidden">
            {[...telemetryHistory]
              .reverse()
              .slice(0, 6)
              .map((row) => (
                <div
                  key={row.id}
                  className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5 text-xs"
                >
                  <div className="flex items-center justify-between font-mono-tabular">
                    <span className="font-semibold text-[#182414]">
                      {new Date(row.recorded_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <span className="text-[#586852]">{row.source}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-2 font-mono-tabular">
                    <div>
                      <span className="text-[10px] text-[#7C8C76]">{lang === 'sw' ? 'Unyevu' : 'Moist'}</span>
                      <p className={`font-bold ${row.soilMoisture < 25 ? 'text-[#DC2626]' : 'text-[#2E7D32]'}`}>
                        {row.soilMoisture}%
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7C8C76]">pH</span>
                      <p className="font-semibold text-[#182414]">{row.ph}</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7C8C76]">EC</span>
                      <p className="font-semibold text-[#182414]">{row.ec}</p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7C8C76]">{lang === 'sw' ? 'Joto' : 'Temp'}</span>
                      <p className="font-semibold text-[#182414]">{row.temperature}°C</p>
                    </div>
                  </div>
                </div>
              ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="mt-4 w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4EAE0] text-[#7C8C76]">
                  <th className="py-2.5 pr-3 font-medium">{lang === 'sw' ? 'Muda' : 'Time'}</th>
                  <th className="py-2.5 px-3 text-right font-medium">{lang === 'sw' ? 'Unyevu' : 'Moist'}</th>
                  <th className="py-2.5 px-3 text-right font-medium">pH</th>
                  <th className="py-2.5 px-3 text-right font-medium">EC</th>
                  <th className="py-2.5 px-3 text-right font-medium">{lang === 'sw' ? 'Joto' : 'Temp'}</th>
                  <th className="py-2.5 pl-3 text-right font-medium">{lang === 'sw' ? 'Chanzo' : 'Source'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4EAE0] font-mono-tabular">
                {[...telemetryHistory]
                  .reverse()
                  .slice(0, 8)
                  .map((row) => (
                    <tr key={row.id} className="h-10 hover:bg-[#F8FAF6]">
                      <td className="py-2 pr-3 text-[#586852]">
                        {new Date(row.recorded_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-semibold ${
                          row.soilMoisture < 25 ? 'text-[#DC2626]' : 'text-[#182414]'
                        }`}
                      >
                        {row.soilMoisture}%
                      </td>
                      <td className="py-2 px-3 text-right text-[#182414]">{row.ph}</td>
                      <td className="py-2 px-3 text-right text-[#182414]">{row.ec}</td>
                      <td className="py-2 px-3 text-right text-[#182414]">{row.temperature}°C</td>
                      <td className="py-2 pl-3 text-right text-[#586852]">{row.source}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-3xl border border-[#E4EAE0] bg-white p-4 sm:p-5 shadow-xs lg:col-span-5">
          <h3 className="font-display text-base font-bold text-[#182414]">
            {lang === 'sw' ? 'Historia ya Umwagiliaji' : 'Irrigation Sessions'}
          </h3>
          {wateringEvents.length === 0 ? (
            <p className="mt-4 text-xs text-[#586852]">
              {lang === 'sw' ? 'Hakuna rekodi ya umwagiliaji bado.' : 'No irrigation sessions logged yet.'}
            </p>
          ) : (
            <>
              {/* Mobile Card List */}
              <div className="mt-4 space-y-2.5 md:hidden">
                {wateringEvents.slice(0, 6).map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5 text-xs font-mono-tabular"
                  >
                    <div>
                      <p className="font-semibold text-[#182414]">
                        {new Date(ev.started_at).toLocaleDateString()} · {ev.mode}
                      </p>
                      <p className="mt-0.5 text-[#586852]">
                        {Math.max(1, Math.round(ev.duration_seconds / 60))} min
                      </p>
                    </div>
                    <span className="text-sm font-bold text-[#2E7D32]">{ev.liters_distributed} L</span>
                  </div>
                ))}
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="mt-4 w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E4EAE0] text-[#7C8C76]">
                      <th className="py-2.5 pr-3 font-medium">{lang === 'sw' ? 'Tarehe' : 'Date'}</th>
                      <th className="py-2.5 px-3 text-right font-medium">{lang === 'sw' ? 'Muda' : 'Duration'}</th>
                      <th className="py-2.5 pl-3 text-right font-medium">{lang === 'sw' ? 'Lita' : 'Liters'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E4EAE0] font-mono-tabular">
                    {wateringEvents.slice(0, 8).map((ev) => (
                      <tr key={ev.id} className="h-10 hover:bg-[#F8FAF6]">
                        <td className="py-2 pr-3 text-[#586852]">
                          {new Date(ev.started_at).toLocaleDateString()} · {ev.mode}
                        </td>
                        <td className="py-2 px-3 text-right text-[#182414]">
                          {Math.max(1, Math.round(ev.duration_seconds / 60))} min
                        </td>
                        <td className="py-2 pl-3 text-right font-semibold text-[#2E7D32]">
                          {ev.liters_distributed} L
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
};
