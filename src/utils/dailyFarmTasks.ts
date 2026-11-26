import type {
  DeviceState,
  FarmerProfile,
  Language,
  SoilTelemetry,
  WeatherData,
} from '../types/farm';

export type TaskPriority = 'urgent' | 'recommended' | 'routine';
export type TaskCategory = 'irrigation' | 'weather' | 'soil' | 'crop_care';
export type TaskActionType = 'start_pump' | 'stop_pump' | 'monitor' | 'advisor';

export interface DailyFarmTask {
  id: string;
  priority: TaskPriority;
  category: TaskCategory;
  title: string;
  description: string;
  reason: string;
  timeWindow: string;
  actionLabel?: string;
  actionType?: TaskActionType;
}

interface TaskInput {
  lang: Language;
  profile: FarmerProfile;
  device: DeviceState;
  latestTelemetry: SoilTelemetry | null;
  weather: WeatherData | null;
}

export function buildDailyFarmTasks({
  lang,
  profile,
  device,
  latestTelemetry,
  weather,
}: TaskInput): DailyFarmTask[] {
  const isSw = lang === 'sw';
  const crop = profile.primary_crop || (isSw ? 'mazao yako' : 'your crops');
  const irrigation = profile.irrigation_type || (isSw ? 'umwagiliaji wa matone' : 'drip irrigation');

  const moisture =
    latestTelemetry && Number.isFinite(latestTelemetry.soilMoisture)
      ? Number(latestTelemetry.soilMoisture.toFixed(1))
      : null;
  const ph =
    latestTelemetry && Number.isFinite(latestTelemetry.ph)
      ? Number(latestTelemetry.ph.toFixed(1))
      : null;
  const ec =
    latestTelemetry && Number.isFinite(latestTelemetry.ec)
      ? Math.round(latestTelemetry.ec)
      : null;
  const airHumidity =
    latestTelemetry && Number.isFinite(latestTelemetry.humidity)
      ? Math.round(latestTelemetry.humidity)
      : weather && Number.isFinite(weather.humidity)
        ? Math.round(weather.humidity)
        : null;

  const temp =
    weather && Number.isFinite(weather.current_temp)
      ? Number(weather.current_temp.toFixed(1))
      : latestTelemetry && Number.isFinite(latestTelemetry.airTemperature ?? latestTelemetry.temperature)
        ? Number((latestTelemetry.airTemperature ?? latestTelemetry.temperature).toFixed(1))
        : null;

  const wind =
    weather && Number.isFinite(weather.wind_speed)
      ? Number(weather.wind_speed.toFixed(1))
      : null;

  const weatherCondition = weather?.condition || (isSw ? 'Hali ya kawaida' : 'Clear / Mild');
  const todayForecast = weather?.forecast?.[0] ?? null;
  const rainMm = todayForecast && Number.isFinite(todayForecast.precipMm) ? todayForecast.precipMm : 0;
  const isRainy =
    rainMm >= 5 || /rain|mvua|shower|storm|thunder|radi|drizzle/i.test(weatherCondition);

  const tasks: DailyFarmTask[] = [];

  // 1. Soil moisture + weather driven irrigation task
  if (moisture === null) {
    tasks.push({
      id: 'task-fetch-moisture',
      priority: 'urgent',
      category: 'irrigation',
      title: isSw
        ? 'Chukua kipimo cha unyevu wa udongo kutoka kifaa'
        : 'Fetch live soil moisture from your ESP32 device',
      description: isSw
        ? device.is_claimed
          ? `Kifaa ${device.device_name} hakina kipimo kipya cha unyevu. Fungua Monitor ukague usomaji kabla ya kumwagilia ${crop}.`
          : `Unganisha ESP32 yako au chukua kipimo cha udongo ili kupata ratiba sahihi ya umwagiliaji wa ${crop}.`
        : device.is_claimed
          ? `${device.device_name} has no recent soil moisture reading yet. Open Monitor to pull live readings before irrigating ${crop}.`
          : `Pair your ESP32 sensor or record a soil reading to calibrate daily irrigation for ${crop}.`,
      reason: isSw
        ? `Unyevu: -- · Hali ya hewa: ${weatherCondition}${temp !== null ? ` (${temp}°C)` : ''}`
        : `Soil moisture: -- · Weather: ${weatherCondition}${temp !== null ? ` (${temp}°C)` : ''}`,
      timeWindow: isSw ? 'Sasa hivi' : 'Right now',
      actionLabel: isSw ? 'Fungua Monitor' : 'Open Monitor',
      actionType: 'monitor',
    });
  } else if (moisture < 25 && isRainy) {
    tasks.push({
      id: 'task-moisture-low-rain',
      priority: 'recommended',
      category: 'irrigation',
      title: isSw
        ? 'Fanya umwagiliaji mfupi au subiri mvua ya leo'
        : 'Pause heavy irrigation — rainfall expected',
      description: isSw
        ? `Unyevu wa udongo uko chini (${moisture}%), lakini utabiri unaonyesha mvua (${rainMm} mm). Kagua shamba alasiri na washa ${irrigation} kwa muda mfupi endapo mvua itachelewa.`
        : `Soil moisture is low (${moisture}%), but ${rainMm} mm rain is forecast today. Check topsoil by afternoon and run a short ${irrigation} pulse only if rain misses your plots.`,
      reason: isSw
        ? `Unyevu ${moisture}% (<25%) · Mvua inayotarajiwa ${rainMm} mm`
        : `Moisture ${moisture}% (<25%) · Expected rain ${rainMm} mm`,
      timeWindow: isSw ? 'Alasiri · 15:30–17:30' : 'Afternoon · 15:30–17:30',
      actionLabel: isSw ? 'Angalia Monitor' : 'Check Monitor',
      actionType: 'monitor',
    });
  } else if (moisture < 25) {
    tasks.push({
      id: 'task-irrigate-now',
      priority: 'urgent',
      category: 'irrigation',
      title: isSw
        ? `Mwagilia ${crop} — udongo umekauka (${moisture}%)`
        : `Irrigate ${crop} immediately — low soil moisture (${moisture}%)`,
      description: isSw
        ? `Unyevu umeshuka chini ya kiwango salama (${moisture}%). Washa ${irrigation} asubuhi au jioni hadi unyevu ufikie 45%–55% bila kupoteza maji kwenye jua kali.`
        : `Soil moisture dropped below 25% (${moisture}%) under ${weatherCondition.toLowerCase()} conditions. Run ${irrigation} until root-zone moisture recovers to 45%–55%.`,
      reason: isSw
        ? `Unyevu ${moisture}% · Hewa ${temp !== null ? `${temp}°C` : weatherCondition}`
        : `Soil moisture ${moisture}% · Weather ${temp !== null ? `${temp}°C` : weatherCondition}`,
      timeWindow: isSw ? 'Mapema / Jioni · 06:00–08:30 au 16:30–18:30' : 'Morning / Dusk · 06:00–08:30 or 16:30–18:30',
      actionLabel: device.water_pump_enabled
        ? isSw
          ? 'Fuatilia Pampu'
          : 'Monitor Pump'
        : isSw
          ? 'Washa Pampu'
          : 'Start Pump',
      actionType: device.water_pump_enabled ? 'monitor' : 'start_pump',
    });
  } else if (moisture < 45) {
    const hotDay = temp !== null && temp >= 29;
    tasks.push({
      id: 'task-moderate-moisture-mulch',
      priority: hotDay ? 'recommended' : 'routine',
      category: 'irrigation',
      title: isSw
        ? hotDay
          ? `Weka matandazo & mwagilia jioni (${moisture}%)`
          : `Panga umwagiliaji mwepesi wa jioni (${moisture}%)`
        : hotDay
          ? `Add mulch & schedule evening drip (${moisture}%)`
          : `Schedule light evening watering (${moisture}%)`,
      description: isSw
        ? hotDay
          ? `Joto la leo (${temp}°C) linaongeza uvukizi. Tandaza majani makavu shina la ${crop} kuhifadhi unyevu wa ${moisture}% na umwagilie baada ya saa 10:30 jioni.`
          : `Unyevu wa ${moisture}% unatosha kwa asubuhi; kagua udongo jioni na ongeza maji kidogo endapo unyevu utashuka chini ya 30%.`
        : hotDay
          ? `High heat (${temp}°C) increases evaporation. Apply dry mulch around ${crop} roots to lock in ${moisture}% moisture and water after 16:30.`
          : `Moisture (${moisture}%) is steady for now; re-check topsoil late afternoon and top up lightly if it dips below 30%.`,
      reason: isSw
        ? `Unyevu ${moisture}% · ${temp !== null ? `Joto ${temp}°C` : weatherCondition}`
        : `Soil moisture ${moisture}% · ${temp !== null ? `Temp ${temp}°C` : weatherCondition}`,
      timeWindow: isSw ? 'Jioni · 16:30–18:30' : 'Evening · 16:30–18:30',
      actionLabel: isSw ? 'Angalia Mwenendo' : 'View Trend',
      actionType: 'monitor',
    });
  } else if (moisture <= 65) {
    tasks.push({
      id: 'task-moisture-optimal',
      priority: 'routine',
      category: 'irrigation',
      title: isSw
        ? `Unyevu uko sawa (${moisture}%) — usimwagilie kupita kiasi`
        : `Optimal soil moisture (${moisture}%) — hold irrigation`,
      description: isSw
        ? device.water_pump_enabled
          ? `Pampu bado iko ON wakati unyevu umeshafika ${moisture}%. Zima pampu kuokoa maji, umeme wa sola, na kulinda mizizi ya ${crop}.`
          : `Mizizi ya ${crop} ina unyevu mzuri wa ${moisture}%. Okoa maji leo na uelekeze nguvu kwenye palizi au ukaguzi wa mimea.`
        : device.water_pump_enabled
          ? `Pump is still running while moisture has reached ${moisture}%. Turn off the pump to conserve water and solar battery.`
          : `${crop} root zone is well hydrated at ${moisture}%. Save water today and focus on weeding or plant health checks.`,
      reason: isSw
        ? `Unyevu bora ${moisture}% · ${weatherCondition}`
        : `Optimal moisture ${moisture}% · ${weatherCondition}`,
      timeWindow: isSw ? 'Mchana mzima' : 'All day',
      actionLabel: device.water_pump_enabled
        ? isSw
          ? 'Zima Pampu'
          : 'Turn Off Pump'
        : undefined,
      actionType: device.water_pump_enabled ? 'stop_pump' : undefined,
    });
  } else {
    tasks.push({
      id: 'task-drainage-excess',
      priority: 'urgent',
      category: 'irrigation',
      title: isSw
        ? `Kagua mifereji ya kutoa maji — udongo umejaa (${moisture}%)`
        : `Clear drainage furrows — high soil moisture (${moisture}%)`,
      description: isSw
        ? `Unyevu wa udongo ni ${moisture}% (>65%)${isRainy ? ` pamoja na mvua (${rainMm} mm)` : ''}. Hakikisha pampu imezimwa na safisha mifereji kuzuia kuoza kwa mizizi.`
        : `Soil moisture is saturated at ${moisture}% (>65%)${isRainy ? ` with ${rainMm} mm rain` : ''}. Ensure the pump stays off and clear runoff channels to protect roots.`,
      reason: isSw
        ? `Unyevu mwingi ${moisture}% · ${isRainy ? `Mvua ${rainMm} mm` : weatherCondition}`
        : `High moisture ${moisture}% · ${isRainy ? `Rain ${rainMm} mm` : weatherCondition}`,
      timeWindow: isSw ? 'Asubuhi · 07:00–10:00' : 'Morning · 07:00–10:00',
      actionLabel: device.water_pump_enabled
        ? isSw
          ? 'Zima Pampu'
          : 'Turn Off Pump'
        : isSw
          ? 'Angalia Monitor'
          : 'Check Monitor',
      actionType: device.water_pump_enabled ? 'stop_pump' : 'monitor',
    });
  }

  // 2. Weather-driven spraying, fertilizing, and field work timing
  if (isRainy) {
    tasks.push({
      id: 'task-rain-hold-spray',
      priority: 'recommended',
      category: 'weather',
      title: isSw
        ? 'Ahirisha kunyunyizia dawa na mbolea ya majani'
        : 'Delay pesticide spraying & foliar feeding',
      description: isSw
        ? `Mvua (${rainMm} mm) inaweza kuosha dawa na virutubisho kwenye majani ya ${crop}. Tumia muda huu kusafisha magugu au kuimarisha matuta.`
        : `Expected rainfall (${rainMm} mm) will wash away sprays and foliar nutrients. Use today for weeding or reinforcing raised beds instead.`,
      reason: isSw
        ? `Hali ya hewa: ${weatherCondition} · Mvua ${rainMm} mm`
        : `Weather: ${weatherCondition} · Rain ${rainMm} mm`,
      timeWindow: isSw ? 'Kati ya manyunyu' : 'Between showers',
    });
  } else if (wind !== null && wind >= 18) {
    tasks.push({
      id: 'task-wind-hold-spray',
      priority: 'recommended',
      category: 'weather',
      title: isSw
        ? `Epuka kupuliza dawa mchana — upepo mkali (${wind} km/h)`
        : `Hold spraying — high wind speed (${wind} km/h)`,
      description: isSw
        ? `Upepo wa ${wind} km/h utapeperusha dawa pembeni. Subiri hadi jioni au kesho alfajiri upepo utakapopungua chini ya 12 km/h.`
        : `Winds at ${wind} km/h cause spray drift. Postpone spraying until dusk or dawn when wind drops below 12 km/h.`,
      reason: isSw
        ? `Upepo ${wind} km/h · ${weatherCondition}`
        : `Wind ${wind} km/h · ${weatherCondition}`,
      timeWindow: isSw ? 'Baada ya saa 11:30 jioni' : 'After 17:30',
    });
  } else if (temp !== null && temp >= 30) {
    tasks.push({
      id: 'task-heat-early-work',
      priority: 'recommended',
      category: 'weather',
      title: isSw
        ? `Kamilisha palizi mapema kabla ya joto kali (${temp}°C)`
        : `Finish weeding & field work before peak heat (${temp}°C)`,
      description: isSw
        ? `Joto la anga ni ${temp}°C. Palilia na kagua wadudu kabla ya saa 3:30 asubuhi kisha epuka kuvuruga udongo mchana kuzuia upotevu wa unyevu.`
        : `Ambient heat is ${temp}°C. Complete weeding and canopy checks before 09:30 and avoid disturbing soil midday to preserve moisture.`,
      reason: isSw
        ? `Joto ${temp}°C · Upepo ${wind !== null ? `${wind} km/h` : '--'}`
        : `Temperature ${temp}°C · Wind ${wind !== null ? `${wind} km/h` : '--'}`,
      timeWindow: isSw ? 'Asubuhi · 06:00–09:30' : 'Early Morning · 06:00–09:30',
    });
  } else {
    tasks.push({
      id: 'task-ideal-foliar-scouting',
      priority: 'routine',
      category: 'weather',
      title: isSw
        ? 'Hali tulivu — kagua wadudu na weka mbolea ya majani'
        : 'Calm weather window — scout pests & apply foliar care',
      description: isSw
        ? `Upepo mpole${wind !== null ? ` (${wind} km/h)` : ''} na joto la wastani${temp !== null ? ` (${temp}°C)` : ''} ni muda mzuri wa kukagua majani ya ${crop} au kunyunyizia virutubisho.`
        : `Mild temperature${temp !== null ? ` (${temp}°C)` : ''} and calm wind${wind !== null ? ` (${wind} km/h)` : ''} provide ideal conditions for foliar feeding and leaf scouting.`,
      reason: isSw
        ? `${weatherCondition}${temp !== null ? ` · ${temp}°C` : ''}${wind !== null ? ` · Upepo ${wind} km/h` : ''}`
        : `${weatherCondition}${temp !== null ? ` · ${temp}°C` : ''}${wind !== null ? ` · Wind ${wind} km/h` : ''}`,
      timeWindow: isSw ? 'Asubuhi au Jioni' : 'Morning or Late Afternoon',
    });
  }

  // 3. Soil pH / EC / Humidity fungal-disease task
  if (ph !== null && (ph < 5.5 || ph > 7.5)) {
    tasks.push({
      id: 'task-soil-ph-balance',
      priority: 'urgent',
      category: 'soil',
      title: isSw
        ? `Rekebisha pH ya udongo (sasa ni ${ph})`
        : `Correct soil pH balance (currently ${ph})`,
      description: isSw
        ? ph < 5.5
          ? `Udongo una tindikali nyingi (pH ${ph}). Andaa chokaa ya kilimo au mbolea ya samadi iliyoiva kusawazisha pH kuelekea 6.0–6.8.`
          : `Udongo una alkali nyingi (pH ${ph}). Ongeza mboji/samadi au salfa ya kilimo kusaidia ${crop} kufyonza virutubisho.`
        : ph < 5.5
          ? `Soil is acidic (pH ${ph}). Schedule agricultural lime or well-rotted compost to raise pH toward 6.0–6.8.`
          : `Soil is alkaline (pH ${ph}). Incorporate organic compost or gypsum so ${crop} can absorb micronutrients.`,
      reason: isSw ? `Kipimo cha kifaa: pH ${ph} (bora 5.5–7.5)` : `Device sensor: pH ${ph} (target 5.5–7.5)`,
      timeWindow: isSw ? 'Leo · Kabla ya umwagiliaji' : 'Today · Before watering',
      actionLabel: isSw ? 'Uliza Daktari AI' : 'Ask AI Doctor',
      actionType: 'advisor',
    });
  } else if (airHumidity !== null && (airHumidity >= 78 || (isRainy && (temp ?? 25) >= 22))) {
    tasks.push({
      id: 'task-fungal-scouting',
      priority: 'recommended',
      category: 'crop_care',
      title: isSw
        ? `Kagua ukungu & madoa kwenye majani (unyevu hewa ${airHumidity}%)`
        : `Scout leaves for fungal blight (air humidity ${airHumidity}%)`,
      description: isSw
        ? `Unyevu wa hewa wa ${airHumidity}% unaongeza hatari ya ukungu/blight kwenye ${crop}. Piga picha jani lenye madoa kupata ushauri wa haraka.`
        : `High ambient humidity (${airHumidity}%) elevates fungal blight risk on ${crop}. Inspect lower leaves and scan any spots with Daktari AI.`,
      reason: isSw
        ? `Unyevu hewa ${airHumidity}%${moisture !== null ? ` · Udongo ${moisture}%` : ''}`
        : `Air humidity ${airHumidity}%${moisture !== null ? ` · Soil ${moisture}%` : ''}`,
      timeWindow: isSw ? 'Asubuhi · Majani yakishakauka umande' : 'Mid-morning · After dew dries',
      actionLabel: isSw ? 'Pima Jani (AI)' : 'Scan Leaf (AI)',
      actionType: 'advisor',
    });
  } else if (ec !== null && ec > 2200) {
    tasks.push({
      id: 'task-ec-flush',
      priority: 'recommended',
      category: 'soil',
      title: isSw
        ? `Punguza chumvi ya udongo — EC iko juu (${ec} µS/cm)`
        : `Flush excess soil salts — high EC (${ec} µS/cm)`,
      description: isSw
        ? `Kiwango cha EC ni ${ec} µS/cm. Mwagia maji safi bila mbolea kwa mzunguko mmoja ili kusafisha chumvi karibu na mizizi.`
        : `EC reached ${ec} µS/cm. Run one clean-water irrigation cycle without liquid fertilizer to leach salt buildup near roots.`,
      reason: isSw ? `EC ${ec} µS/cm · pH ${ph ?? '--'}` : `EC ${ec} µS/cm · pH ${ph ?? '--'}`,
      timeWindow: isSw ? 'Asubuhi · 07:00–09:00' : 'Morning · 07:00–09:00',
      actionLabel: isSw ? 'Fungua Monitor' : 'Open Monitor',
      actionType: 'monitor',
    });
  } else {
    tasks.push({
      id: 'task-emitter-and-log',
      priority: 'routine',
      category: 'crop_care',
      title: isSw
        ? 'Kagua mipira ya matone & ukuaji wa mimea'
        : 'Inspect drip emitters & crop canopy health',
      description: isSw
        ? `Pitisha ukaguzi wa haraka kwenye mirija ya ${irrigation} kuhakikisha haina vumbi wala kuziba, na kagua shina la ${crop}.`
        : `Walk your ${irrigation} lines to clear any clogged emitters and check ${crop} stems and new shoots for healthy vigor.`,
      reason: isSw
        ? `${ph !== null ? `pH ${ph} · ` : ''}${moisture !== null ? `Unyevu ${moisture}%` : weatherCondition}`
        : `${ph !== null ? `pH ${ph} · ` : ''}${moisture !== null ? `Moisture ${moisture}%` : weatherCondition}`,
      timeWindow: isSw ? 'Muda wowote leo' : 'Anytime today',
      actionLabel: isSw ? 'Uliza Daktari AI' : 'Ask AI Doctor',
      actionType: 'advisor',
    });
  }

  return tasks;
}
