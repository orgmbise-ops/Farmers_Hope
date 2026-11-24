import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Cloud, Cpu, FileText, Lock, LogOut, RefreshCw, Save, ShieldCheck, Trash2, Wifi } from 'lucide-react';
import { PrivacyPolicyModal } from '../components/PrivacyPolicyModal';
import type { AppTab, DeviceState, FarmerProfile, Language, MqttConfig, SyncStatus, WeeklyReport } from '../types/farm';

interface ProfileViewProps {
  lang: Language;
  isGuest?: boolean;
  profile: FarmerProfile;
  device: DeviceState;
  mqtt: MqttConfig;
  sync: SyncStatus;
  weeklyReports: WeeklyReport[];
  onSaveProfile: (updated: FarmerProfile) => Promise<void>;
  onClaimDevice: (payload: {
    serial_number: string;
    claim_code: string;
    device_name: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUnclaimDevice?: () => Promise<{ ok: boolean; error?: string }>;
  onConfigureMqtt: (payload: {
    enabled: boolean;
    broker_url: string;
    telemetry_topic: string;
    command_topic: string;
    client_id: string;
    username?: string;
    password?: string;
  }) => Promise<{ ok: boolean; mqtt?: MqttConfig; error?: string }>;
  onSyncSupabase: () => Promise<{ ok: boolean; pulled?: number; error?: string }>;
  onNavigate: (tab: AppTab) => void;
  onLogout: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  lang,
  isGuest = false,
  profile,
  device,
  mqtt,
  sync,
  weeklyReports,
  onSaveProfile,
  onClaimDevice,
  onUnclaimDevice,
  onConfigureMqtt,
  onSyncSupabase,
  onNavigate,
  onLogout,
}) => {
  const [form, setForm] = useState<FarmerProfile>(profile);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  const [serial, setSerial] = useState(device.is_claimed ? device.serial_number : '');
  const [claimCode, setClaimCode] = useState(device.is_claimed ? device.claim_code : '');
  const [deviceName, setDeviceName] = useState(device.is_claimed ? device.device_name : '');
  const [deviceNotice, setDeviceNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [unclaimingDevice, setUnclaimingDevice] = useState(false);
  const [bannerImgFailed, setBannerImgFailed] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);

  useEffect(() => {
    setForm(profile);
  }, [profile]);

  useEffect(() => {
    setSerial(device.is_claimed ? device.serial_number : '');
    setClaimCode(device.is_claimed ? device.claim_code : '');
    setDeviceName(device.is_claimed ? device.device_name : '');
  }, [device.is_claimed, device.serial_number, device.claim_code, device.device_name]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    if (!file.type.startsWith('image/')) {
      setPhotoError(lang === 'sw' ? 'Tafadhali chagua faili la picha (JPG/PNG).' : 'Please select an image file (JPG/PNG).');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = async () => {
        const maxDim = 256;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressedDataUrl = canvas.toDataURL('image/jpeg', 0.82);

        const nextForm: FarmerProfile = { ...form, avatar_url: compressedDataUrl };
        setForm(nextForm);
        setSavingProfile(true);
        await onSaveProfile(nextForm);
        setSavingProfile(false);
        setProfileSavedMsg(
          lang === 'sw' ? 'Picha ya wasifu imesasishwa.' : 'Profile photo updated.'
        );
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemovePhoto = async () => {
    const nextForm: FarmerProfile = { ...form, avatar_url: '' };
    setForm(nextForm);
    setSavingProfile(true);
    await onSaveProfile(nextForm);
    setSavingProfile(false);
    setProfileSavedMsg(
      lang === 'sw' ? 'Picha ya wasifu imeondolewa.' : 'Profile photo removed.'
    );
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSavedMsg(null);
    await onSaveProfile(form);
    setSavingProfile(false);
    setProfileSavedMsg(
      lang === 'sw' ? 'Wasifu wa mkulima umehifadhiwa.' : 'Farmer profile saved.'
    );
  };

  const handleDeviceClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      setDeviceNotice({
        ok: false,
        text:
          lang === 'sw'
            ? 'Wageni hawawezi kuunganisha kifaa. Tafadhali fungua akaunti au ingia kwanza.'
            : 'Guests cannot connect hardware. Please sign up or sign in first.',
      });
      return;
    }
    setDeviceNotice(null);
    const res = await onClaimDevice({
      serial_number: serial,
      claim_code: claimCode,
      device_name: deviceName,
    });
    if (res.ok) {
      setDeviceNotice({
        ok: true,
        text:
          lang === 'sw'
            ? `Kifaa ${serial.toUpperCase()} kimeunganishwa kikamilifu.`
            : `Device ${serial.toUpperCase()} paired successfully.`,
      });
    } else {
      setDeviceNotice({
        ok: false,
        text: res.error || (lang === 'sw' ? 'Imeshindikana kuunganisha kifaa.' : 'Failed to pair device.'),
      });
    }
  };

  const handleDeviceUnclaim = async () => {
    if (!onUnclaimDevice || unclaimingDevice) return;
    setUnclaimingDevice(true);
    setDeviceNotice(null);
    const res = await onUnclaimDevice();
    setUnclaimingDevice(false);
    if (res.ok) {
      setDeviceNotice({
        ok: true,
        text: lang === 'sw' ? 'Kifaa kimetenganishwa na akaunti hii.' : 'Device unpaired from this account.',
      });
    } else {
      setDeviceNotice({
        ok: false,
        text: res.error || (lang === 'sw' ? 'Imeshindikana kutenganisha kifaa.' : 'Failed to unpair device.'),
      });
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-3xl bg-gradient-to-br from-[#233519] via-[#344A24] to-[#4A632E] p-5 text-white shadow-sm sm:p-6">
        <div className="flex items-center gap-3.5">
          <img
            src={form.avatar_url || '/assets/shamba-smart-logo.png'}
            alt={form.name || 'Shamba Smart'}
            referrerPolicy="no-referrer"
            className="h-14 w-14 rounded-full border-2 border-[#82C841] object-cover bg-[#182414]"
          />
          <div>
            <h1 className="font-display text-xl font-bold text-white sm:text-2xl">
              {isGuest
                ? lang === 'sw'
                  ? 'Wasifu wa Mgeni (Guest) & Vifaa vya IoT'
                  : 'Guest Session & ESP32 Hardware'
                : lang === 'sw'
                  ? 'Wasifu wa Mkulima & Vifaa vya IoT'
                  : 'Farmer Biography & ESP32 Hardware'}
            </h1>
            <p className="mt-0.5 text-xs text-white/80">
              {isGuest
                ? lang === 'sw'
                  ? 'Umeingia kama mgeni — taarifa za akaunti nyingine zimetengwa na za muda tu.'
                  : 'Signed in as Guest — other users’ personal data stays completely separated.'
                : lang === 'sw'
                  ? 'Taarifa za shamba lako zinamsaidia Daktari wa Shamba kutoa ushauri sahihi.'
                  : 'Your farm parameters calibrate AI agronomy advice and irrigation metrics.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/12 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md hover:bg-[#DC2626] hover:border-[#DC2626] transition-colors min-h-[40px]"
        >
          <LogOut className="h-4 w-4" />
          <span>{lang === 'sw' ? 'Ondoka (Sign Out)' : 'Sign Out'}</span>
        </button>
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Editable Farmer Profile */}
        <form
          onSubmit={handleProfileSubmit}
          className="rounded-3xl border border-[#E4EAE0] bg-white p-5 sm:p-6 space-y-5 shadow-xs lg:col-span-7"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#182414]">
              {lang === 'sw' ? 'Taarifa za Shamba' : 'Farm Biography'}
            </h2>
            {profileSavedMsg && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2E7D32]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {profileSavedMsg}
              </span>
            )}
          </div>

          {/* Profile Photo Option */}
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-4">
            <img
              src={form.avatar_url || '/assets/shamba-smart-logo.png'}
              alt={form.name}
              referrerPolicy="no-referrer"
              className="h-16 w-16 shrink-0 rounded-full border-2 border-[#82C841] object-cover bg-white"
            />
            <div className="flex-1 min-w-[180px] space-y-2">
              <div>
                <p className="font-display text-sm font-bold text-[#182414]">
                  {lang === 'sw' ? 'Picha ya Wasifu (Profile Photo)' : 'Profile Photo'}
                </p>
                <p className="text-xs text-[#586852]">
                  {lang === 'sw'
                    ? 'Pakia picha yako au ya shamba lako ili ionekane kwenye akaunti yako.'
                    : 'Upload your personal or farm avatar photo for your account.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={savingProfile}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#24371B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#334B26] min-h-[38px]"
                >
                  <Camera className="h-3.5 w-3.5 text-[#82C841]" />
                  <span>{lang === 'sw' ? 'Chagua Picha' : 'Upload Photo'}</span>
                </button>
                {form.avatar_url && (
                  <button
                    type="button"
                    onClick={handleRemovePhoto}
                    disabled={savingProfile}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-white px-3.5 py-2 text-xs font-semibold text-[#586852] hover:text-[#DC2626] min-h-[38px]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{lang === 'sw' ? 'Ondoa' : 'Remove'}</span>
                  </button>
                )}
              </div>
              {photoError && <p className="text-xs font-medium text-[#DC2626]">{photoError}</p>}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Jina la Mkulima' : 'Farmer Name'}
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Zao Kuu' : 'Primary Crop'}
              <input
                type="text"
                required
                value={form.primary_crop}
                onChange={(e) => setForm({ ...form, primary_crop: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Mkoa' : 'Region'}
              <input
                type="text"
                required
                value={form.region}
                onChange={(e) => setForm({ ...form, region: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Wilaya' : 'District'}
              <input
                type="text"
                required
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Ukubwa wa Shamba (Ekari)' : 'Farm Size (Acres)'}
              <input
                type="number"
                step="0.5"
                min="0.5"
                required
                value={form.acreage}
                onChange={(e) => setForm({ ...form, acreage: Number(e.target.value) })}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Aina ya Udongo' : 'Soil Type'}
              <input
                type="text"
                value={form.soil_type}
                onChange={(e) => setForm({ ...form, soil_type: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Mfumo wa Umwagiliaji' : 'Irrigation System'}
              <input
                type="text"
                value={form.irrigation_type}
                onChange={(e) => setForm({ ...form, irrigation_type: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
            <label className="text-xs text-[#586852]">
              {lang === 'sw' ? 'Namba ya Simu' : 'Phone Number'}
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none"
              />
            </label>
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex items-center gap-2 rounded-full bg-[#82C841] px-5 py-2.5 text-sm font-bold text-[#13200D] hover:bg-[#72B634] min-h-[44px]"
            >
              <Save className="h-4 w-4" />
              <span>{lang === 'sw' ? 'Hifadhi Wasifu' : 'Save Biography'}</span>
            </button>
          </div>
        </form>

        {/* Hardware Pairing Card */}
        <form
          onSubmit={handleDeviceClaim}
          className="flex flex-col justify-between rounded-3xl border border-[#E4EAE0] bg-white p-5 sm:p-6 space-y-5 shadow-xs lg:col-span-5"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {isGuest ? (
                  <Lock className="h-5 w-5 text-[#B45309]" />
                ) : (
                  <Cpu className="h-5 w-5 text-[#3C6A22]" />
                )}
                <h2 className="font-display text-lg font-bold text-[#182414]">
                  {lang === 'sw' ? 'Kifaa cha ESP32 Field Hub' : 'ESP32 Hardware Pairing'}
                </h2>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isGuest
                    ? 'bg-[#FEF3C7] text-[#B45309]'
                    : device.is_claimed
                      ? 'bg-[#EEF7E4] text-[#2E7D32]'
                      : 'bg-[#F5F7F3] text-[#586852]'
                }`}
              >
                {isGuest
                  ? lang === 'sw'
                    ? 'Imefungwa (Mgeni)'
                    : 'Locked for Guest'
                  : device.is_claimed
                    ? lang === 'sw'
                      ? 'Imeunganishwa'
                      : 'Paired'
                    : lang === 'sw'
                      ? 'Haijaunganishwa (Hiari)'
                      : 'Unpaired (Optional)'}
              </span>
            </div>

            {isGuest && (
              <div className="rounded-2xl border border-[#FCD34D] bg-[#FFFBEB] p-3.5 text-xs text-[#92400E] space-y-1.5">
                <p className="font-bold flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {lang === 'sw'
                      ? 'Kuunganisha Kifaa Kumefungwa kwa Mgeni'
                      : 'Device Connection Locked in Guest Mode'}
                  </span>
                </p>
                <p className="leading-relaxed">
                  {lang === 'sw'
                    ? 'Unatumia Demo Sensor Monitor kwa sasa. Tafadhali fungua akaunti au ingia kwanza ili uweze kuunganisha na kuhifadhi kifaa chako halisi cha ESP32.'
                    : 'You are viewing Demo Sensor Monitor data. Please sign up or sign in with a registered account first if you want to link ESP32 hardware.'}
                </p>
              </div>
            )}

            <label className="block text-xs text-[#586852]">
              {lang === 'sw' ? 'Namba ya Kifaa (Serial Number)' : 'Device Serial Number'}
              <input
                type="text"
                required
                disabled={isGuest}
                value={serial}
                onChange={(e) => setSerial(e.target.value)}
                placeholder="AGRI-ESP32-001"
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
              />
            </label>

            <label className="block text-xs text-[#586852]">
              {lang === 'sw' ? 'Msimbo wa Kuunganisha (Claim Code)' : 'Claim Code'}
              <input
                type="text"
                required
                disabled={isGuest}
                value={claimCode}
                onChange={(e) => setClaimCode(e.target.value)}
                placeholder="849201"
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 font-mono-tabular text-sm text-[#182414] focus:border-[#82C841] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
              />
            </label>

            <label className="block text-xs text-[#586852]">
              {lang === 'sw' ? 'Jina la Kifaa Shambani' : 'Field Unit Label'}
              <input
                type="text"
                required
                disabled={isGuest}
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder={lang === 'sw' ? 'Mf. Shamba Unit 01' : 'e.g. Field Unit 01'}
                className="mt-1.5 w-full rounded-xl border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-2.5 text-sm text-[#182414] focus:border-[#82C841] focus:outline-none disabled:cursor-not-allowed disabled:opacity-55"
              />
            </label>

            {deviceNotice && (
              <p className={`text-xs font-semibold ${deviceNotice.ok ? 'text-[#2E7D32]' : 'text-[#DC2626]'}`}>
                {deviceNotice.text}
              </p>
            )}

            {/* Quick MQTT + Supabase Sync Status Box */}
            <div className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5 text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#182414]">
                  <Wifi className={`h-3.5 w-3.5 ${mqtt.connected ? 'text-[#2E7D32]' : 'text-[#586852]'}`} />
                  {lang === 'sw' ? 'Muunganisho wa MQTT' : 'ESP32 MQTT Bridge'}
                </span>
                <span className={`font-semibold ${mqtt.connected ? 'text-[#2E7D32]' : 'text-[#586852]'}`}>
                  {mqtt.connected
                    ? lang === 'sw'
                      ? 'Imeunganishwa'
                      : 'Connected'
                    : lang === 'sw'
                      ? 'Haijawashwa'
                      : 'Standby'}
                </span>
              </div>
              <p className="truncate font-mono-tabular text-[11px] text-[#586852]">
                {mqtt.broker_url} · {mqtt.telemetry_topic}
              </p>

              <div className="flex items-center justify-between gap-2 border-t border-[#E4EAE0] pt-2">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#182414]">
                  <Cloud className={`h-3.5 w-3.5 ${sync.supabase_connected ? 'text-[#2E7D32]' : 'text-[#586852]'}`} />
                  {lang === 'sw' ? 'Supabase Cloud Sync' : 'Supabase Cloud Sync'}
                </span>
                <span className={`font-semibold ${sync.supabase_connected ? 'text-[#2E7D32]' : 'text-[#586852]'}`}>
                  {sync.supabase_connected
                    ? lang === 'sw'
                      ? 'Hai (Realtime)'
                      : 'Synced Live'
                    : sync.supabase_configured
                      ? lang === 'sw'
                        ? 'Inaunganisha'
                        : 'Connecting'
                      : lang === 'sw'
                        ? 'Inasubiri Secrets'
                        : 'Standby'}
                </span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onNavigate('monitor')}
                  className="rounded-full border border-[#DCE4D7] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#182414] hover:border-[#82C841]"
                >
                  {lang === 'sw' ? 'Sanidi Vifaa Kwenye Monitor →' : 'Configure ESP32 in Monitor →'}
                </button>
                <button
                  type="button"
                  onClick={() => void onSyncSupabase()}
                  className="inline-flex items-center gap-1 rounded-full border border-[#DCE4D7] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#24371B] hover:border-[#82C841]"
                >
                  <RefreshCw className="h-3 w-3 text-[#3C6A22]" />
                  <span>{lang === 'sw' ? 'Sawazisha' : 'Sync Now'}</span>
                </button>
                {mqtt.enabled && !isGuest && (
                  <button
                    type="button"
                    onClick={() =>
                      onConfigureMqtt({
                        enabled: false,
                        broker_url: mqtt.broker_url,
                        telemetry_topic: mqtt.telemetry_topic,
                        command_topic: mqtt.command_topic,
                        client_id: mqtt.client_id,
                        username: mqtt.username,
                      })
                    }
                    className="rounded-full border border-[#FECACA] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#DC2626]"
                  >
                    {lang === 'sw' ? 'Zima MQTT' : 'Disable'}
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            {isGuest ? (
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center justify-center gap-2 rounded-full bg-[#82C841] py-3 text-sm font-bold text-[#13200D] transition-colors hover:bg-[#74B935] min-h-[44px]"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {lang === 'sw'
                    ? 'Fungua Akaunti / Ingia Kuunganisha Kifaa'
                    : 'Sign Up or Sign In to Connect Device'}
                </span>
              </button>
            ) : (
              <button
                type="submit"
                className="w-full rounded-full bg-[#24371B] py-3 text-sm font-bold text-white transition-colors hover:bg-[#334B26] min-h-[44px]"
              >
                {lang === 'sw' ? 'Sasisha / Unganisha Kifaa' : 'Pair / Update Hardware'}
              </button>
            )}
            {!isGuest && device.is_claimed && onUnclaimDevice && (
              <button
                type="button"
                onClick={handleDeviceUnclaim}
                disabled={unclaimingDevice}
                className="w-full rounded-full border border-[#FECACA] bg-[#FEF2F2] py-2.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-[#FEE2E2] min-h-[40px]"
              >
                {unclaimingDevice
                  ? lang === 'sw'
                    ? 'Inatenganisha...'
                    : 'Unpairing...'
                  : lang === 'sw'
                    ? 'Tenganisha Kifaa (Unpair)'
                    : 'Unpair Device'}
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Weekly Reports Archive */}
      {weeklyReports.length > 0 && (
        <section className="rounded-3xl border border-[#E4EAE0] bg-white p-5 sm:p-6 shadow-xs">
          <div className="flex items-center gap-2 border-b border-[#E4EAE0] pb-4">
            <FileText className="h-4.5 w-4.5 text-[#3C6A22]" />
            <h2 className="font-display text-base font-bold text-[#182414]">
              {lang === 'sw' ? 'Kumbukumbu za Ripoti za Wiki' : 'Saved Weekly Agronomy Reports'}
            </h2>
          </div>

          {/* Mobile cards */}
          <div className="mt-4 space-y-2.5 md:hidden">
            {weeklyReports.map((rep) => (
              <div key={rep.id} className="rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-3.5 text-xs font-mono-tabular">
                <div className="flex justify-between font-semibold text-[#182414]">
                  <span>{new Date(rep.created_at).toLocaleDateString()}</span>
                  <span className="text-[#2E7D32]">{rep.total_liters} L</span>
                </div>
                <p className="mt-1 text-[#586852]">
                  Moist {rep.avg_moisture}% · pH {rep.avg_ph} · EC {rep.avg_ec} µS
                </p>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="mt-4 hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E4EAE0] text-[#7C8C76]">
                  <th className="py-2 pr-3 font-medium">{lang === 'sw' ? 'Tarehe' : 'Date'}</th>
                  <th className="py-2 px-3 text-right font-medium">{lang === 'sw' ? 'Wastani Unyevu' : 'Avg Moist'}</th>
                  <th className="py-2 px-3 text-right font-medium">Avg pH</th>
                  <th className="py-2 px-3 text-right font-medium">Avg EC</th>
                  <th className="py-2 px-3 text-right font-medium">{lang === 'sw' ? 'Maji (L)' : 'Water (L)'}</th>
                  <th className="py-2 pl-3 text-right font-medium">{lang === 'sw' ? 'Vipimo' : 'Readings'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4EAE0] font-mono-tabular">
                {weeklyReports.map((rep) => (
                  <tr key={rep.id} className="h-10">
                    <td className="py-2 pr-3 text-[#586852]">
                      {new Date(rep.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-2 px-3 text-right text-[#182414]">{rep.avg_moisture}%</td>
                    <td className="py-2 px-3 text-right text-[#182414]">{rep.avg_ph}</td>
                    <td className="py-2 px-3 text-right text-[#182414]">{rep.avg_ec} µS</td>
                    <td className="py-2 px-3 text-right font-semibold text-[#2E7D32]">{rep.total_liters} L</td>
                    <td className="py-2 pl-3 text-right text-[#586852]">{rep.readings_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* DBTTC Showcase Banner & Privacy Policy / Copyright Card */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        <div className="overflow-hidden rounded-3xl border border-[#E4EAE0] bg-white shadow-xs lg:col-span-6">
          {!bannerImgFailed ? (
            <img
              src="/assets/aistudio/Gemini_Generated_Image_gjvoddgjvoddgjvo_2d6229e9.jpg"
              alt="DBTTC Shamba Smart Farmers Hope · Don Bosco Technical Training College Dodoma"
              referrerPolicy="no-referrer"
              onError={() => setBannerImgFailed(true)}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-60 items-center justify-center bg-[#24371B] p-6 text-center text-sm font-semibold text-white">
              DBTTC Dodoma · Shamba Smart Farmers Hope
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-3xl border border-[#E4EAE0] bg-white p-5 sm:p-6 shadow-xs lg:col-span-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-5 w-5 text-[#3C6A22]" />
              <h2 className="font-display text-base font-bold text-[#182414]">
                {lang === 'sw' ? 'Sera ya Faragha & Hakimiliki' : 'Privacy Policy & Copyright'}
              </h2>
            </div>

            <div className="space-y-2 text-xs leading-relaxed text-[#495943]">
              <p>
                <strong className="text-[#182414]">© 2026 Robinson R Mbise.</strong>{' '}
                {lang === 'sw'
                  ? 'Hakimiliki zote za mfumo huu ni mali ya Robinson R Mbise, Mchapishaji (Publisher) na Mwanzilishi Mwenza (Co-Founder) wa Farmers Hope.'
                  : 'All copyrights reserved by Robinson R Mbise, Publisher and Co-Founder of Farmers Hope.'}
              </p>
              <p>
                {lang === 'sw'
                  ? 'Taarifa za vipimo vya udongo na maswali ya shamba zinaweza kutumika kuboresha Daktari AI na kuboresha uzoefu wa mtumiaji shambani.'
                  : 'User telemetry, crop questions, and interactions may be used to improve AI agronomy models and enhance the user experience.'}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#E4EAE0] pt-4">
            <span className="text-xs font-medium text-[#586852]">
              Farmers Hope · DBTTC Dodoma
            </span>
            <button
              type="button"
              onClick={() => setShowPrivacy(true)}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#24371B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#334B26] min-h-[40px]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[#82C841]" />
              <span>{lang === 'sw' ? 'Soma Sera Kamili' : 'Read Full Policy'}</span>
            </button>
          </div>
        </div>
      </section>

      <PrivacyPolicyModal
        isOpen={showPrivacy}
        onClose={() => setShowPrivacy(false)}
        lang={lang}
      />
    </div>
  );
};
