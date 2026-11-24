// Web Bluetooth (BLE) GATT integration for Shamba Smart ESP32 Field Unit (AGRI-ESP32-001)
// Supports reading live soil telemetry and pushing START/STOP pump commands over BLE GATT.

export const SHAMBA_BLE_SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
export const SHAMBA_TELEMETRY_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
export const SHAMBA_COMMAND_CHAR_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a9';

export interface BleTelemetryReading {
  soilMoisture: number;
  ph: number;
  ec: number;
  temperature: number;
  airTemperature?: number;
  humidity: number;
  nitrogen?: number;
  phosphorus?: number;
  potassium?: number;
}

export interface BleConnectionResult {
  connected: boolean;
  deviceName: string;
  reading?: BleTelemetryReading;
  fallbackReason?: string;
}

interface GattCharacteristic {
  readValue: () => Promise<DataView>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface GattServer {
  connected?: boolean;
  getPrimaryService: (uuid: string) => Promise<{
    getCharacteristic: (uuid: string) => Promise<GattCharacteristic>;
  }>;
}

interface BluetoothNavigator extends Navigator {
  bluetooth?: {
    requestDevice: (options: {
      filters?: Array<{ namePrefix?: string; services?: string[] }>;
      optionalServices?: string[];
      acceptAllDevices?: boolean;
    }) => Promise<{
      name?: string;
      gatt?: {
        connected?: boolean;
        connect: () => Promise<GattServer>;
      };
    }>;
  };
}

let activeCommandChar: GattCharacteristic | null = null;
let activeDeviceName: string | null = null;

export function isWebBluetoothSupported(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as BluetoothNavigator).bluetooth);
}

export function isBleCommandChannelActive(): boolean {
  return Boolean(activeCommandChar);
}

export function getConnectedBleDeviceName(): string | null {
  return activeDeviceName;
}

export async function sendPumpCommandOverBle(payload: {
  pump: 'START' | 'STOP';
  mode: 'AUTO' | 'MANUAL';
}): Promise<boolean> {
  if (!activeCommandChar || typeof activeCommandChar.writeValue !== 'function') {
    return false;
  }
  try {
    const encoded = new TextEncoder().encode(JSON.stringify(payload));
    await activeCommandChar.writeValue(encoded);
    return true;
  } catch {
    return false;
  }
}

export async function scanAndReadEsp32Ble(): Promise<BleConnectionResult> {
  const nav = navigator as BluetoothNavigator;
  if (!nav.bluetooth) {
    return {
      connected: false,
      deviceName: 'AGRI-ESP32-001',
      fallbackReason: 'Web Bluetooth haipatikani kwenye kivinjari hiki — imehamia mfumo wa Cloud & Supabase Telemetry.',
    };
  }

  try {
    const device = await nav.bluetooth.requestDevice({
      filters: [{ namePrefix: 'AGRI-ESP32' }, { namePrefix: 'Shamba' }],
      optionalServices: [SHAMBA_BLE_SERVICE_UUID],
    });

    const server = await device.gatt?.connect();
    if (!server) {
      throw new Error('GATT server haikuunganika');
    }

    const service = await server.getPrimaryService(SHAMBA_BLE_SERVICE_UUID);
    const char = await service.getCharacteristic(SHAMBA_TELEMETRY_CHAR_UUID);
    const dataView = await char.readValue();
    const decoder = new TextDecoder('utf-8');
    const rawJson = decoder.decode(dataView);
    const parsed = JSON.parse(rawJson) as Partial<BleTelemetryReading>;

    activeDeviceName = device.name || 'AGRI-ESP32-001';
    try {
      activeCommandChar = await service.getCharacteristic(SHAMBA_COMMAND_CHAR_UUID);
    } catch {
      activeCommandChar = null;
    }

    const rawParsed = parsed as Partial<BleTelemetryReading> & {
      air_temperature?: number;
      dht_temp?: number;
      air_humidity?: number;
    };
    const parsedAirTemp =
      rawParsed.airTemperature ?? rawParsed.air_temperature ?? rawParsed.dht_temp;

    return {
      connected: true,
      deviceName: activeDeviceName,
      reading: {
        soilMoisture: Number(rawParsed.soilMoisture ?? 45),
        ph: Number(rawParsed.ph ?? 6.4),
        ec: Number(rawParsed.ec ?? 1400),
        temperature: Number(rawParsed.temperature ?? parsedAirTemp ?? 26.2),
        airTemperature:
          parsedAirTemp !== undefined && Number.isFinite(Number(parsedAirTemp))
            ? Number(parsedAirTemp)
            : undefined,
        humidity: Number(rawParsed.humidity ?? rawParsed.air_humidity ?? 56),
        nitrogen: rawParsed.nitrogen !== undefined ? Number(rawParsed.nitrogen) : undefined,
        phosphorus: rawParsed.phosphorus !== undefined ? Number(rawParsed.phosphorus) : undefined,
        potassium: rawParsed.potassium !== undefined ? Number(rawParsed.potassium) : undefined,
      },
    };
  } catch (err) {
    activeCommandChar = null;
    activeDeviceName = null;
    const message = err instanceof Error ? err.message : 'BLE imeshindwa';
    return {
      connected: false,
      deviceName: 'AGRI-ESP32-001',
      fallbackReason:
        message.includes('cancelled') || message.includes('User')
          ? 'Uchanganuzi wa Bluetooth umesitishwa. Unaweza kutumia MQTT, HTTP API, au Supabase Sync.'
          : 'Kifaa cha BLE hakikupatikana karibu — mfumo umewasha Cloud & Supabase Sync.',
    };
  }
}
