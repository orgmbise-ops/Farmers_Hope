import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

export interface BridgeTelemetryInput {
  id: string;
  serial_number: string;
  soilMoisture: number;
  ph: number;
  ec: number;
  temperature: number;
  humidity: number;
  nitrogen?: number | null;
  phosphorus?: number | null;
  potassium?: number | null;
  pump: boolean;
  mode: "AUTO" | "MANUAL";
  recorded_at: string;
}

export interface BridgeDeviceInput {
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
}

export interface BridgeWateringInput {
  started_at: string;
  ended_at: string;
  duration_seconds: number;
  liters_distributed: number;
  synced_from_offline: boolean;
  mode: "AUTO" | "MANUAL";
}

export interface BridgeProfileInput {
  name: string;
  region: string;
  district: string;
  acreage: number;
  primary_crop: string;
  soil_type: string;
  irrigation_type: string;
  email: string;
  phone: string;
}

export interface BridgeWeeklyReportInput {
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

export interface BridgeAiLogInput {
  user_message: string;
  ai_response: string;
  context_crop: string;
  context_ph: number | null;
  recorded_at: string;
}

export interface InboundTelemetryPayload {
  supabaseId: string;
  serial_number: string;
  soilMoisture: number;
  ph: number;
  ec: number;
  temperature: number;
  airTemperature?: number;
  humidity: number;
  nitrogen?: number | null;
  phosphorus?: number | null;
  potassium?: number | null;
  pump: boolean;
  mode: "AUTO" | "MANUAL";
  recorded_at: string;
}

export interface SupabaseSyncStatus {
  supabase_configured: boolean;
  supabase_connected: boolean;
  realtime_active: boolean;
  last_synced_at: string | null;
  last_error: string | null;
  has_service_role: boolean;
}

export interface VerifiedSupabaseUser {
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
}

export interface HydratedSupabaseWorkspace {
  profile?: Partial<BridgeProfileInput>;
  device?: {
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
  telemetryHistory?: Array<InboundTelemetryPayload & { source: "SUPABASE" }>;
  wateringEvents?: Array<BridgeWateringInput & { id: string }>;
  weeklyReports?: Array<BridgeWeeklyReportInput & { id: string }>;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value?: string | null): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export class SupabaseBridge {
  private readonly url: string;
  private readonly anonKey: string;
  private readonly serviceKey: string;
  private readonly dbClient: SupabaseClient | null = null;
  private readonly authClient: SupabaseClient | null = null;
  private channel: RealtimeChannel | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;

  private connected = false;
  private realtimeActive = false;
  private lastSyncedAt: string | null = null;
  private lastError: string | null = null;
  private seenTelemetryKeys = new Set<string>();
  private lastKnownPumpReq: string | null = null;
  private isPulling = false;

  constructor() {
    this.url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
    this.anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "").trim();
    this.serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

    if (this.url && (this.serviceKey || this.anonKey)) {
      const serverKey = this.serviceKey || this.anonKey;
      this.dbClient = createClient(this.url, serverKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
      this.authClient = createClient(this.url, this.anonKey || serverKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      });
    }
  }

  isConfigured(): boolean {
    return Boolean(this.dbClient);
  }

  getPublicAuthConfig() {
    return {
      supabaseConfigured: Boolean(this.url && this.anonKey),
      supabaseUrl: this.url && this.anonKey ? this.url : "",
      supabaseAnonKey: this.url && this.anonKey ? this.anonKey : "",
    };
  }

  getStatus(): SupabaseSyncStatus {
    return {
      supabase_configured: this.isConfigured(),
      supabase_connected: this.connected,
      realtime_active: this.realtimeActive,
      last_synced_at: this.lastSyncedAt,
      last_error: this.lastError,
      has_service_role: Boolean(this.serviceKey),
    };
  }

  private markSuccess() {
    this.connected = true;
    this.lastSyncedAt = new Date().toISOString();
    this.lastError = null;
  }

  private markError(context: string, err: unknown) {
    const msg = err instanceof Error ? err.message : typeof err === "object" && err && "message" in err ? String((err as { message: unknown }).message) : String(err);
    this.lastError = `${context}: ${msg}`.slice(0, 220);
  }

  private getScopedClient(userAccessToken?: string): SupabaseClient | null {
    if (this.serviceKey && this.dbClient) {
      return this.dbClient;
    }
    const cleanJwt = typeof userAccessToken === "string" ? userAccessToken.trim() : "";
    if (this.url && this.anonKey && cleanJwt && cleanJwt.split(".").length === 3) {
      return createClient(this.url, this.anonKey, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
        global: {
          headers: {
            Authorization: `Bearer ${cleanJwt}`,
          },
        },
      });
    }
    return this.dbClient;
  }

  async verifyAccessToken(accessToken: string): Promise<VerifiedSupabaseUser | null> {
    const client = this.authClient || this.dbClient;
    if (!client || !accessToken) return null;
    try {
      const timeoutPromise = new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), 5000);
      });
      const authPromise = client.auth.getUser(accessToken).then(({ data, error }) => {
        if (error || !data?.user) {
          return null;
        }
        const user = data.user;
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const parsedAcreage = Number(meta.acreage);
        return {
          id: user.id,
          name:
            (typeof meta.name === "string" && meta.name.trim()) ||
            (typeof meta.full_name === "string" && meta.full_name.trim()) ||
            user.email?.split("@")[0] ||
            "Mkulima",
          email: user.email || "farmer@shambasmart.tz",
          phone: (typeof meta.phone === "string" && meta.phone.trim()) || "+255 754 ***",
          region: (typeof meta.region === "string" && meta.region.trim()) || "Dodoma",
          district: (typeof meta.district === "string" && meta.district.trim()) || undefined,
          acreage: Number.isFinite(parsedAcreage) && parsedAcreage > 0 ? parsedAcreage : undefined,
          primary_crop:
            (typeof meta.primary_crop === "string" && meta.primary_crop.trim()) || undefined,
          soil_type: (typeof meta.soil_type === "string" && meta.soil_type.trim()) || undefined,
          irrigation_type:
            (typeof meta.irrigation_type === "string" && meta.irrigation_type.trim()) || undefined,
        };
      });
      return await Promise.race([authPromise, timeoutPromise]);
    } catch {
      return null;
    }
  }

  async verifyDeviceInSupabase(serialNumber: string, claimCode: string, userAccessToken?: string): Promise<boolean> {
    const client = this.getScopedClient(userAccessToken);
    if (!client) return false;
    try {
      const { data, error } = await client
        .from("device_inventory")
        .select("serial_number, claim_code")
        .eq("serial_number", serialNumber)
        .maybeSingle();

      if (error || !data) return false;
      this.markSuccess();
      return String(data.claim_code || "").trim() === claimCode.trim();
    } catch {
      return false;
    }
  }

  async unclaimDeviceOwner(serialNumber: string, userId?: string, userAccessToken?: string): Promise<void> {
    const client = this.getScopedClient(userAccessToken);
    if (!client || !serialNumber) return;
    try {
      let query = client
        .from("device_inventory")
        .update({ is_claimed: false, owner_id: null, claimed_at: null })
        .eq("serial_number", serialNumber);
      if (isUuid(userId)) {
        query = query.eq("owner_id", userId);
      }
      const { error } = await query;
      if (error) {
        this.markError("unclaimDeviceOwner", error);
      } else {
        this.markSuccess();
      }
    } catch (err) {
      this.markError("unclaimDeviceOwner", err);
    }
  }

  async fetchUserOwnedWorkspace(userId: string, userAccessToken?: string): Promise<HydratedSupabaseWorkspace | null> {
    const client = this.getScopedClient(userAccessToken);
    if (!client || !isUuid(userId)) return null;
    try {
      const fetchPromise = (async (): Promise<HydratedSupabaseWorkspace> => {
        const [farmerRes, deviceRes, actuatorRes, wateringRes, reportRes] = await Promise.all([
          client
            .from("farmers")
            .select("name, region, district, acreage, primary_crop, soil_type, irrigation_type, email, phone")
            .eq("user_id", userId)
            .maybeSingle(),
          client
            .from("device_inventory")
            .select("serial_number, claim_code, device_name, is_claimed, pump_req, claimed_at")
            .eq("owner_id", userId)
            .eq("is_claimed", true)
            .order("claimed_at", { ascending: false })
            .limit(1)
            .maybeSingle(),
          client
            .from("actuator_states")
            .select("water_pump_enabled, mode, last_updated, active_session_started_at")
            .eq("user_id", userId)
            .maybeSingle(),
          client
            .from("watering_events")
            .select("id, started_at, ended_at, duration_seconds, liters_distributed, synced_from_offline, mode")
            .eq("user_id", userId)
            .order("started_at", { ascending: false })
            .limit(20),
          client
            .from("weekly_report_requests")
            .select("id, created_at, farmer_name, primary_crop, avg_moisture, avg_ph, avg_ec, avg_temp, total_liters, total_pump_minutes, readings_count")
            .eq("user_id", userId)
            .order("created_at", { ascending: false })
            .limit(12),
        ]);

        if (deviceRes.error) {
          this.markError("hydrate device_inventory", deviceRes.error);
        }

        const result: HydratedSupabaseWorkspace = {};

        if (farmerRes.data) {
          const f = farmerRes.data;
          result.profile = {
            name: typeof f.name === "string" && f.name.trim() ? f.name : undefined,
            region: typeof f.region === "string" && f.region.trim() ? f.region : undefined,
            district: typeof f.district === "string" && f.district.trim() ? f.district : undefined,
            acreage: Number.isFinite(Number(f.acreage)) && Number(f.acreage) > 0 ? Number(f.acreage) : undefined,
            primary_crop: typeof f.primary_crop === "string" && f.primary_crop.trim() ? f.primary_crop : undefined,
            soil_type: typeof f.soil_type === "string" && f.soil_type.trim() ? f.soil_type : undefined,
            irrigation_type: typeof f.irrigation_type === "string" && f.irrigation_type.trim() ? f.irrigation_type : undefined,
            email: typeof f.email === "string" && f.email.trim() ? f.email : undefined,
            phone: typeof f.phone === "string" && f.phone.trim() ? f.phone : undefined,
          };
        }

        if (Array.isArray(wateringRes.data)) {
          result.wateringEvents = wateringRes.data.map((w) => ({
            id: String(w.id),
            started_at: String(w.started_at || new Date().toISOString()),
            ended_at: String(w.ended_at || w.started_at || new Date().toISOString()),
            duration_seconds: Number(w.duration_seconds) || 60,
            liters_distributed: Number(w.liters_distributed) || 0,
            synced_from_offline: Boolean(w.synced_from_offline),
            mode: w.mode === "MANUAL" ? "MANUAL" : "AUTO",
          }));
        }

        if (Array.isArray(reportRes.data)) {
          result.weeklyReports = reportRes.data.map((r) => ({
            id: String(r.id),
            created_at: String(r.created_at || new Date().toISOString()),
            farmer_name: String(r.farmer_name || "Mkulima"),
            primary_crop: String(r.primary_crop || "Mahindi"),
            avg_moisture: Number(r.avg_moisture) || 0,
            avg_ph: Number(r.avg_ph) || 0,
            avg_ec: Number(r.avg_ec) || 0,
            avg_temp: Number(r.avg_temp) || 0,
            total_liters: Number(r.total_liters) || 0,
            total_pump_minutes: Number(r.total_pump_minutes) || 0,
            readings_count: Number(r.readings_count) || 0,
          }));
        }

        if (deviceRes.data && deviceRes.data.serial_number) {
          const serial = String(deviceRes.data.serial_number).trim().toUpperCase();
          const pumpReqRaw = deviceRes.data.pump_req === "START" ? "START" : "STOP";
          const actuator = actuatorRes.data;
          result.device = {
            serial_number: serial,
            claim_code: String(deviceRes.data.claim_code || ""),
            device_name: String(deviceRes.data.device_name || serial),
            is_claimed: true,
            pump_req: actuator ? (actuator.water_pump_enabled ? "START" : "STOP") : pumpReqRaw,
            water_pump_enabled: actuator ? Boolean(actuator.water_pump_enabled) : pumpReqRaw === "START",
            mode: actuator?.mode === "MANUAL" ? "MANUAL" : "AUTO",
            last_updated: String(actuator?.last_updated || deviceRes.data.claimed_at || new Date().toISOString()),
            active_session_started_at: actuator?.active_session_started_at ? String(actuator.active_session_started_at) : null,
          };

          const telRes = await client
            .from("farm_telemetry")
            .select("*")
            .eq("serial_number", serial)
            .order("created_at", { ascending: false })
            .limit(40);

          if (telRes.error) {
            this.markError("hydrate farm_telemetry", telRes.error);
          } else if (Array.isArray(telRes.data)) {
            result.telemetryHistory = [...telRes.data]
              .reverse()
              .filter(
                (row) =>
                  Number.isFinite(Number(row.moisture)) &&
                  Number.isFinite(Number(row.ph)) &&
                  Number.isFinite(Number(row.ec)) &&
                  Number.isFinite(Number(row.temperature)) &&
                  Number.isFinite(Number(row.humidity))
              )
              .map((row) => {
                const temperature = Number(row.temperature);
                const rawAir = row.air_temperature ?? row.airTemperature;
                const airTemperature =
                  rawAir !== null && rawAir !== undefined && Number.isFinite(Number(rawAir))
                    ? Number(rawAir)
                    : temperature;
                return {
                  supabaseId: String(row.id),
                  serial_number: String(row.serial_number || serial),
                  soilMoisture: Number(row.moisture),
                  ph: Number(row.ph),
                  ec: Number(row.ec),
                  temperature,
                  airTemperature,
                  humidity: Number(row.humidity),
                  nitrogen:
                    row.nitrogen !== null && row.nitrogen !== undefined && Number.isFinite(Number(row.nitrogen))
                      ? Number(row.nitrogen)
                      : null,
                  phosphorus:
                    row.phosphorus !== null && row.phosphorus !== undefined && Number.isFinite(Number(row.phosphorus))
                      ? Number(row.phosphorus)
                      : null,
                  potassium:
                    row.potassium !== null && row.potassium !== undefined && Number.isFinite(Number(row.potassium))
                      ? Number(row.potassium)
                      : null,
                  pump: Boolean(row.pump),
                  mode: row.mode === "MANUAL" ? "MANUAL" : "AUTO",
                  recorded_at: String(row.created_at || new Date().toISOString()),
                  source: "SUPABASE" as const,
                };
              });
          }
        }

        if (!deviceRes.error) {
          this.markSuccess();
        }
        return result;
      })();

      return await Promise.race([
        fetchPromise,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000)),
      ]);
    } catch (err) {
      this.markError("fetchUserOwnedWorkspace", err);
      return null;
    }
  }

  async mirrorTelemetry(record: BridgeTelemetryInput, userId?: string, userAccessToken?: string): Promise<void> {
    const client = this.getScopedClient(userAccessToken);
    if (!client) return;
    const dedupKey = `${record.serial_number}:${record.recorded_at}:${record.soilMoisture}`;
    this.seenTelemetryKeys.add(dedupKey);
    if (this.seenTelemetryKeys.size > 200) {
      const first = this.seenTelemetryKeys.values().next().value;
      if (first) this.seenTelemetryKeys.delete(first);
    }

    try {
      const { error } = await client.from("farm_telemetry").insert({
        serial_number: record.serial_number,
        moisture: record.soilMoisture,
        ph: record.ph,
        ec: record.ec,
        temperature: record.temperature,
        humidity: record.humidity,
        nitrogen: record.nitrogen ?? null,
        phosphorus: record.phosphorus ?? null,
        potassium: record.potassium ?? null,
        pump: record.pump,
        mode: record.mode,
        created_at: record.recorded_at,
      });

      if (error) {
        this.markError("farm_telemetry", error);
      } else {
        this.markSuccess();
      }

      if (isUuid(userId)) {
        const { error: soilErr } = await client.from("soil_logs").insert({
          user_id: userId,
          moisture: record.soilMoisture,
          ph: record.ph,
          ec: record.ec,
          temperature: record.temperature,
          humidity: record.humidity,
          nitrogen: record.nitrogen ?? null,
          phosphorus: record.phosphorus ?? null,
          potassium: record.potassium ?? null,
          recorded_at: record.recorded_at,
        });
        if (soilErr) {
          this.markError("soil_logs", soilErr);
        }
      }
    } catch (err) {
      this.markError("mirrorTelemetry", err);
    }
  }

  async mirrorDeviceAndPump(
    device: BridgeDeviceInput,
    userId?: string,
    userAccessToken?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const client = this.getScopedClient(userAccessToken);
    if (!client) return { ok: false, error: "Supabase not configured" };
    this.lastKnownPumpReq = device.pump_req;
    try {
      const deviceUpsert: Record<string, unknown> = {
        serial_number: device.serial_number,
        claim_code: device.claim_code || "",
        pump_req: device.pump_req,
        device_name: device.device_name,
        is_claimed: device.is_claimed,
      };
      if (isUuid(userId)) {
        deviceUpsert.owner_id = device.is_claimed ? userId : null;
        deviceUpsert.claimed_at = device.is_claimed ? device.last_updated : null;
      }

      const { error: invErr } = await client
        .from("device_inventory")
        .upsert(deviceUpsert, { onConflict: "serial_number" });

      if (invErr) {
        this.markError("device_inventory", invErr);
      } else {
        this.markSuccess();
      }

      const { error: ctrlErr } = await client
        .from("app_control")
        .upsert({ id: 1, pump_req: device.pump_req === "START" ? "START" : "STOP" }, { onConflict: "id" });

      if (ctrlErr) {
        this.markError("app_control", ctrlErr);
      }

      if (isUuid(userId)) {
        const { error: actErr } = await client.from("actuator_states").upsert(
          {
            user_id: userId,
            water_pump_enabled: device.water_pump_enabled,
            mode: device.mode,
            last_updated: device.last_updated,
            active_session_started_at: device.active_session_started_at,
          },
          { onConflict: "user_id" }
        );
        if (actErr) {
          this.markError("actuator_states", actErr);
        }
      }
      return { ok: !invErr, error: invErr?.message };
    } catch (err) {
      this.markError("mirrorDeviceAndPump", err);
      return { ok: false, error: err instanceof Error ? err.message : "Unknown mirror error" };
    }
  }

  async mirrorWateringEvent(event: BridgeWateringInput, userId?: string, userAccessToken?: string): Promise<void> {
    const client = this.getScopedClient(userAccessToken);
    if (!client || !isUuid(userId)) return;
    try {
      const { error } = await client.from("watering_events").insert({
        user_id: userId,
        started_at: event.started_at,
        ended_at: event.ended_at,
        duration_seconds: event.duration_seconds,
        liters_distributed: event.liters_distributed,
        synced_from_offline: event.synced_from_offline,
        mode: event.mode,
      });
      if (error) {
        this.markError("watering_events", error);
      } else {
        this.markSuccess();
      }
    } catch (err) {
      this.markError("mirrorWateringEvent", err);
    }
  }

  async mirrorProfile(
    profile: BridgeProfileInput,
    userId?: string,
    userAccessToken?: string
  ): Promise<{ ok: boolean; error?: string }> {
    const client = this.getScopedClient(userAccessToken);
    if (!client || !isUuid(userId)) {
      return { ok: false, error: "Supabase client or user_id missing" };
    }
    const row = {
      user_id: userId,
      name: profile.name,
      email: profile.email,
      phone: profile.phone,
      region: profile.region,
      district: profile.district,
      acreage: profile.acreage,
      primary_crop: profile.primary_crop,
      soil_type: profile.soil_type,
      irrigation_type: profile.irrigation_type,
    };
    try {
      let { error } = await client
        .from("farmers")
        .upsert(row, { onConflict: "user_id" });

      if (error && /no unique|exclusion constraint|42P10/i.test(error.message || "")) {
        const { data: existing } = await client
          .from("farmers")
          .select("user_id")
          .eq("user_id", userId)
          .maybeSingle();
        if (existing) {
          ({ error } = await client.from("farmers").update(row).eq("user_id", userId));
        } else {
          ({ error } = await client.from("farmers").insert(row));
        }
      }

      if (error) {
        this.markError("farmers", error);
        return { ok: false, error: error.message };
      }
      this.markSuccess();
      return { ok: true };
    } catch (err) {
      this.markError("mirrorProfile", err);
      return { ok: false, error: err instanceof Error ? err.message : "Unknown mirrorProfile error" };
    }
  }

  async mirrorWeeklyReport(report: BridgeWeeklyReportInput, userId?: string, userAccessToken?: string): Promise<void> {
    const client = this.getScopedClient(userAccessToken);
    if (!client || !isUuid(userId)) return;
    try {
      const { error } = await client.from("weekly_report_requests").insert({
        user_id: userId,
        farmer_name: report.farmer_name,
        primary_crop: report.primary_crop,
        avg_moisture: report.avg_moisture,
        avg_ph: report.avg_ph,
        avg_ec: report.avg_ec,
        avg_temp: report.avg_temp,
        total_liters: report.total_liters,
        total_pump_minutes: report.total_pump_minutes,
        readings_count: report.readings_count,
        created_at: report.created_at,
      });
      if (error) {
        this.markError("weekly_report_requests", error);
      } else {
        this.markSuccess();
      }
    } catch (err) {
      this.markError("mirrorWeeklyReport", err);
    }
  }

  async mirrorAiLog(log: BridgeAiLogInput, userId?: string, userAccessToken?: string): Promise<void> {
    const client = this.getScopedClient(userAccessToken);
    if (!client || !isUuid(userId)) return;
    try {
      const { error } = await client.from("ai_interaction_logs").insert({
        user_id: userId,
        user_message: log.user_message,
        ai_response: log.ai_response,
        context_crop: log.context_crop,
        context_ph: log.context_ph,
        recorded_at: log.recorded_at,
      });
      if (error) {
        this.markError("ai_interaction_logs", error);
      } else {
        this.markSuccess();
      }
    } catch (err) {
      this.markError("mirrorAiLog", err);
    }
  }

  async mirrorOfflineLog(
    mutation: { type: string; payload: Record<string, unknown>; recorded_at: string },
    userId?: string,
    userAccessToken?: string
  ): Promise<void> {
    const client = this.getScopedClient(userAccessToken);
    if (!client || !isUuid(userId)) return;
    try {
      const { error } = await client.from("offline_logs").insert({
        user_id: userId,
        type: mutation.type,
        payload: mutation.payload,
        recorded_at: mutation.recorded_at,
        synced: true,
      });
      if (error) {
        this.markError("offline_logs", error);
      } else {
        this.markSuccess();
      }
    } catch (err) {
      this.markError("mirrorOfflineLog", err);
    }
  }

  async pullLatestSnapshot(
    serialNumber: string,
    handlers: {
      onInboundTelemetry: (payload: InboundTelemetryPayload) => void;
      onInboundPumpCommand: (pumpReq: "START" | "STOP") => void;
    },
    options: { skipTelemetryIfRealtime?: boolean; userAccessToken?: string; limit?: number } = {}
  ): Promise<{ pulledTelemetry: number; pumpReq: string | null }> {
    const client = this.getScopedClient(options.userAccessToken);
    if (!client || this.isPulling) {
      return { pulledTelemetry: 0, pumpReq: null };
    }

    this.isPulling = true;
    let pulledTelemetry = 0;
    let pumpReq: string | null = null;

    try {
      const fetchTelemetry = !options.skipTelemetryIfRealtime || !this.realtimeActive;
      const limit = options.limit ?? 25;
      const [telRes, invRes, ctrlRes] = await Promise.all([
        fetchTelemetry
          ? client
              .from("farm_telemetry")
              .select("*")
              .eq("serial_number", serialNumber)
              .order("created_at", { ascending: false })
              .limit(limit)
          : Promise.resolve({ data: null, error: null }),
        client
          .from("device_inventory")
          .select("pump_req")
          .eq("serial_number", serialNumber)
          .maybeSingle(),
        client
          .from("app_control")
          .select("pump_req")
          .eq("id", 1)
          .maybeSingle(),
      ]);

      if (telRes.error) {
        this.markError("pull farm_telemetry", telRes.error);
      } else if (Array.isArray(telRes.data)) {
        this.markSuccess();
        const ordered = [...telRes.data].reverse();
        for (const row of ordered) {
          const recordedAt = String(row.created_at || new Date().toISOString());
          const moisture = Number(row.moisture);
          const ph = Number(row.ph);
          const ec = Number(row.ec);
          const temperature = Number(row.temperature);
          const humidity = Number(row.humidity);
          if (
            !Number.isFinite(moisture) ||
            !Number.isFinite(ph) ||
            !Number.isFinite(ec) ||
            !Number.isFinite(temperature) ||
            !Number.isFinite(humidity)
          ) {
            continue;
          }
          const rawAir = row.air_temperature ?? row.airTemperature;
          const airTemperature =
            rawAir !== null && rawAir !== undefined && Number.isFinite(Number(rawAir))
              ? Number(rawAir)
              : temperature;
          const dedupKey = `${serialNumber}:${recordedAt}:${moisture}`;
          const idKey = `id:${row.id}`;
          if (this.seenTelemetryKeys.has(dedupKey) || this.seenTelemetryKeys.has(idKey)) {
            continue;
          }
          this.seenTelemetryKeys.add(dedupKey);
          this.seenTelemetryKeys.add(idKey);
          pulledTelemetry++;
          handlers.onInboundTelemetry({
            supabaseId: String(row.id),
            serial_number: String(row.serial_number || serialNumber),
            soilMoisture: moisture,
            ph,
            ec,
            temperature,
            airTemperature,
            humidity,
            nitrogen: row.nitrogen !== null && row.nitrogen !== undefined && Number.isFinite(Number(row.nitrogen)) ? Number(row.nitrogen) : null,
            phosphorus: row.phosphorus !== null && row.phosphorus !== undefined && Number.isFinite(Number(row.phosphorus)) ? Number(row.phosphorus) : null,
            potassium: row.potassium !== null && row.potassium !== undefined && Number.isFinite(Number(row.potassium)) ? Number(row.potassium) : null,
            pump: Boolean(row.pump),
            mode: row.mode === "MANUAL" ? "MANUAL" : "AUTO",
            recorded_at: recordedAt,
          });
        }
      }

      const rawReq = invRes.data?.pump_req || ctrlRes.data?.pump_req;
      if (rawReq === "START" || rawReq === "STOP") {
        pumpReq = rawReq;
        if (this.lastKnownPumpReq && this.lastKnownPumpReq !== rawReq) {
          this.lastKnownPumpReq = rawReq;
          handlers.onInboundPumpCommand(rawReq);
        } else if (!this.lastKnownPumpReq) {
          this.lastKnownPumpReq = rawReq;
        }
      }
    } catch (err) {
      this.markError("pullLatestSnapshot", err);
    } finally {
      this.isPulling = false;
    }

    return { pulledTelemetry, pumpReq };
  }

  startSyncLoop(
    getClaimedSerials: () => string[],
    handlers: {
      onInboundTelemetry: (payload: InboundTelemetryPayload) => void;
      onInboundPumpCommand: (pumpReq: "START" | "STOP", serialNumber?: string) => void;
    }
  ): void {
    if (!this.dbClient) return;

    const pullAllClaimed = () => {
      const serials = Array.from(new Set(getClaimedSerials().filter(Boolean).map((s) => s.toUpperCase())));
      for (const serial of serials) {
        this.pullLatestSnapshot(
          serial,
          {
            onInboundTelemetry: handlers.onInboundTelemetry,
            onInboundPumpCommand: (pumpReq) => handlers.onInboundPumpCommand(pumpReq, serial),
          },
          { skipTelemetryIfRealtime: true }
        ).catch(() => {});
      }
    };

    pullAllClaimed();

    if (this.pollTimer) {
      clearInterval(this.pollTimer);
    }
    this.pollTimer = setInterval(pullAllClaimed, 25000);

    try {
      this.channel = this.dbClient
        .channel("shamba-smart-sync")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "farm_telemetry" },
          (payload) => {
            const row = payload.new as Record<string, unknown>;
            const claimedSerials = getClaimedSerials().map((s) => s.toUpperCase());
            const rowSerial = row.serial_number ? String(row.serial_number).toUpperCase() : "";
            if (!rowSerial || !claimedSerials.includes(rowSerial)) return;
            const recordedAt = String(row.created_at || new Date().toISOString());
            const moisture = Number(row.moisture);
            const ph = Number(row.ph);
            const ec = Number(row.ec);
            const temperature = Number(row.temperature);
            const humidity = Number(row.humidity);
            if (
              !Number.isFinite(moisture) ||
              !Number.isFinite(ph) ||
              !Number.isFinite(ec) ||
              !Number.isFinite(temperature) ||
              !Number.isFinite(humidity)
            ) {
              return;
            }
            const dedupKey = `${rowSerial}:${recordedAt}:${moisture}`;
            const idKey = `id:${row.id}`;
            if (this.seenTelemetryKeys.has(dedupKey) || this.seenTelemetryKeys.has(idKey)) return;
            this.seenTelemetryKeys.add(dedupKey);
            this.seenTelemetryKeys.add(idKey);
            this.markSuccess();
            const rawAir = row.air_temperature ?? row.airTemperature;
            const airTemperature =
              rawAir !== null && rawAir !== undefined && Number.isFinite(Number(rawAir))
                ? Number(rawAir)
                : temperature;
            handlers.onInboundTelemetry({
              supabaseId: String(row.id),
              serial_number: rowSerial,
              soilMoisture: moisture,
              ph,
              ec,
              temperature,
              airTemperature,
              humidity,
              nitrogen: row.nitrogen !== null && row.nitrogen !== undefined && Number.isFinite(Number(row.nitrogen)) ? Number(row.nitrogen) : null,
              phosphorus: row.phosphorus !== null && row.phosphorus !== undefined && Number.isFinite(Number(row.phosphorus)) ? Number(row.phosphorus) : null,
              potassium: row.potassium !== null && row.potassium !== undefined && Number.isFinite(Number(row.potassium)) ? Number(row.potassium) : null,
              pump: Boolean(row.pump),
              mode: row.mode === "MANUAL" ? "MANUAL" : "AUTO",
              recorded_at: recordedAt,
            });
          }
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "device_inventory" },
          (payload) => {
            const row = payload.new as Record<string, unknown>;
            const claimedSerials = getClaimedSerials().map((s) => s.toUpperCase());
            const rowSerial = row.serial_number ? String(row.serial_number).toUpperCase() : "";
            if (!rowSerial || !claimedSerials.includes(rowSerial)) return;
            if (row.pump_req === "START" || row.pump_req === "STOP") {
              if (this.lastKnownPumpReq !== row.pump_req) {
                this.lastKnownPumpReq = row.pump_req;
                this.markSuccess();
                handlers.onInboundPumpCommand(row.pump_req, rowSerial);
              }
            }
          }
        )
        .subscribe((status) => {
          this.realtimeActive = status === "SUBSCRIBED";
          if (status === "SUBSCRIBED") {
            this.markSuccess();
          }
        });
    } catch (err) {
      this.markError("realtime", err);
    }
  }

  stop(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.channel && this.dbClient) {
      this.dbClient.removeChannel(this.channel).catch(() => {});
      this.channel = null;
    }
    this.realtimeActive = false;
  }
}
