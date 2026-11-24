export interface CropGuide {
  id: string;
  slug: string;
  titleSw: string;
  titleEn: string;
  subtitleSw: string;
  subtitleEn: string;
  optimalPh: string;
  optimalMoisture: string;
  optimalEc: string;
  spacingSw: string;
  spacingEn: string;
  fertilizerSchedule: Array<{
    stageSw: string;
    stageEn: string;
    inputSw: string;
    inputEn: string;
    timingSw: string;
    timingEn: string;
  }>;
  pestsAndDiseases: Array<{
    name: string;
    symptomSw: string;
    symptomEn: string;
    controlSw: string;
    controlEn: string;
  }>;
  advisorPromptSw: string;
  advisorPromptEn: string;
}

export const CROP_GUIDES: CropGuide[] = [
  {
    id: 'guide-maize',
    slug: 'mahindi',
    titleSw: 'Mahindi (Maize)',
    titleEn: 'Maize Farming',
    subtitleSw: 'Kilimo cha kisasa cha mahindi ya nafaka na mbegu bora za ukame',
    subtitleEn: 'Precision maize cultivation for high grain yield and drought resilience',
    optimalPh: '5.8 – 7.0',
    optimalMoisture: '45% – 65%',
    optimalEc: '1,000 – 1,800 µS/cm',
    spacingSw: '75cm kati ya mistari × 30cm shina kwa shina (mbegu 1–2)',
    spacingEn: '75cm between rows × 30cm between plants (1–2 seeds per hole)',
    fertilizerSchedule: [
      {
        stageSw: 'Kupanda (Basal)',
        stageEn: 'Planting (Basal)',
        inputSw: 'DAP au Minjingu Mazao (kg 50/ekari)',
        inputEn: 'DAP or Minjingu Mazao (50 kg/acre)',
        timingSw: 'Siku ya kupanda, funika na udongo kidogo',
        timingEn: 'At planting, cover lightly before placing seed',
      },
      {
        stageSw: 'Kukuzia Awamu 1',
        stageEn: 'Top Dressing 1',
        inputSw: 'CAN au Urea (kg 50/ekari)',
        inputEn: 'CAN or Urea (50 kg/acre)',
        timingSw: 'Wiki 3–4 baada ya kuota (urefu wa goti)',
        timingEn: '3–4 weeks after emergence (knee height)',
      },
      {
        stageSw: 'Kutoa Mbelewele',
        stageEn: 'Tasseling Stage',
        inputSw: 'NPK 17:17:17 (kg 25–50/ekari)',
        inputEn: 'NPK 17:17:17 (25–50 kg/acre)',
        timingSw: 'Wiki 6–7 kabla ya mbelewele',
        timingEn: 'Week 6–7 just before tasseling',
      },
    ],
    pestsAndDiseases: [
      {
        name: 'Viwavi Jeshi (Fall Armyworm)',
        symptomSw: 'Matundu kwenye majani machanga na kinyesi kama unga katikati ya shina.',
        symptomEn: 'Windowpane leaf feeding and sawdust-like frass in the whorl.',
        controlSw: 'Nyunyizia Emamectin Benzoate jioni au tumia mchanga/majivu kwenye hatua ya awali.',
        controlEn: 'Spray Emamectin Benzoate at dusk or apply targeted biocontrol early.',
      },
      {
        name: 'Ugonjwa wa Mistari (Maize Streak Virus)',
        symptomSw: 'Mistari ya njano sambamba kwenye majani yanayoletwa na wadudu warukao.',
        symptomEn: 'Broken yellow chlorotic streaks along leaf veins transmitted by leafhoppers.',
        controlSw: 'Panda mbegu zinazostahimili na dhibiti wadudu mapema.',
        controlEn: 'Plant resistant hybrids and control leafhopper vectors early.',
      },
    ],
    advisorPromptSw: 'Nipe ratiba kamili ya mbolea na umwagiliaji wa mahindi kwa ekari moja kulingana na udongo wangu.',
    advisorPromptEn: 'Give me a complete fertilizer and irrigation schedule for one acre of maize based on my soil sensors.',
  },
  {
    id: 'guide-rice',
    slug: 'mpunga',
    titleSw: 'Mpunga (Rice)',
    titleEn: 'Rice Paddy (SRI)',
    subtitleSw: 'Mfumo wa SRI wa kuokoa maji na kuongeza machipukizi mengi',
    subtitleEn: 'System of Rice Intensification (SRI) for water savings and high tillering',
    optimalPh: '5.5 – 6.8',
    optimalMoisture: '65% – 85%',
    optimalEc: '1,200 – 2,200 µS/cm',
    spacingSw: '25cm × 25cm (mche 1 mchanga wa siku 10–14)',
    spacingEn: '25cm × 25cm (single 10–14 day old seedling per hill)',
    fertilizerSchedule: [
      {
        stageSw: 'Kuandaa Shamba',
        stageEn: 'Land Prep',
        inputSw: 'Samadi iliyooza vizuri + DAP (kg 40/ekari)',
        inputEn: 'Composted manure + DAP (40 kg/acre)',
        timingSw: 'Siku 1–3 kabla ya kupandikiza',
        timingEn: '1–3 days prior to transplanting',
      },
      {
        stageSw: 'Kuchipua (Tillering)',
        stageEn: 'Active Tillering',
        inputSw: 'Urea (kg 50/ekari)',
        inputEn: 'Urea (50 kg/acre)',
        timingSw: 'Siku 21 baada ya kupandikiza',
        timingEn: '21 days after transplanting',
      },
      {
        stageSw: 'Kubeba Mimba (Panicle)',
        stageEn: 'Panicle Initiation',
        inputSw: 'NPK + Sulphate of Potash (kg 30/ekari)',
        inputEn: 'NPK + Sulphate of Potash (30 kg/acre)',
        timingSw: 'Siku 45–50 baada ya kupandikiza',
        timingEn: '45–50 days after transplanting',
      },
    ],
    pestsAndDiseases: [
      {
        name: 'Ugonjwa wa Madoa ya Majani (Rice Blast)',
        symptomSw: 'Madoa yenye umbo la almasi yenye rangi ya kijivu katikati.',
        symptomEn: 'Diamond-shaped lesions with gray centers on leaves and neck.',
        controlSw: 'Epuka Urea nyingi kupita kiasi na tumia dawa za Azoxystrobin mapema.',
        controlEn: 'Avoid excessive nitrogen and apply Azoxystrobin preventively.',
      },
    ],
    advisorPromptSw: 'Elekeza jinsi ya kudhibiti maji katika kilimo cha mpunga wa SRI na muda wa kuweka Urea.',
    advisorPromptEn: 'Explain water management in SRI rice cultivation and optimal Urea application timing.',
  },
  {
    id: 'guide-veg',
    slug: 'mboga',
    titleSw: 'Mbogamboga (Nyanya & Kabichi)',
    titleEn: 'Horticulture (Tomato & Cabbage)',
    subtitleSw: 'Uzalishaji wa mboga zenye ubora wa soko kupitia umwagiliaji wa matone',
    subtitleEn: 'High-value tomato, onion, and cabbage production with drip irrigation',
    optimalPh: '6.0 – 6.8',
    optimalMoisture: '50% – 70%',
    optimalEc: '1,400 – 2,500 µS/cm',
    spacingSw: 'Nyanya: 60cm × 45cm · Kabichi: 45cm × 45cm',
    spacingEn: 'Tomato: 60cm × 45cm · Cabbage: 45cm × 45cm',
    fertilizerSchedule: [
      {
        stageSw: 'Kupandikiza',
        stageEn: 'Transplanting',
        inputSw: 'DAP + Samadi (gramu 10 kwa shina)',
        inputEn: 'DAP + Well-rotted Manure (10g/plant)',
        timingSw: 'Siku ya kupandikiza kitaluni kwenda shambani',
        timingEn: 'At transplanting into main field',
      },
      {
        stageSw: 'Kukua na Maua',
        stageEn: 'Vegetative & Flowering',
        inputSw: 'NPK 17:17:17 + Calcium Nitrate (kuzuia kuoza kitako)',
        inputEn: 'NPK 17:17:17 + Calcium Nitrate (prevents blossom end rot)',
        timingSw: 'Wiki 3 na Wiki 5 baada ya kupandikiza',
        timingEn: 'Weeks 3 and 5 post-transplant',
      },
      {
        stageSw: 'Kujaza Matunda',
        stageEn: 'Fruit Fill',
        inputSw: 'Multi-K (Potassium Nitrate) + Boron',
        inputEn: 'Multi-K (Potassium Nitrate) + Boron',
        timingSw: 'Kila baada ya siku 10–14 kupitia drip',
        timingEn: 'Every 10–14 days via drip fertigation',
      },
    ],
    pestsAndDiseases: [
      {
        name: 'Tuta Absoluta & Bakajani (Early/Late Blight)',
        symptomSw: 'Michirizi ya mabuu ndani ya majani ya nyanya au madoa meusi ya ukungu.',
        symptomEn: 'Leaf-mining galleries or dark concentric fungal lesions on lower leaves.',
        controlSw: 'Weka mitego ya Tuta, punguza maji ya juu ya majani, na tumia Mancozeb/Metalaxyl.',
        controlEn: 'Use pheromone traps, irrigate at root zone only, and rotate copper/Mancozeb.',
      },
    ],
    advisorPromptSw: 'Ni ugonjwa gani huleta nyanya kuoza kitako (Blossom End Rot) na nipige dawa gani?',
    advisorPromptEn: 'How do I prevent blossom end rot in tomatoes and balance Calcium with my soil EC?',
  },
  {
    id: 'guide-livestock',
    slug: 'mifugo',
    titleSw: 'Mifugo & Malisho',
    titleEn: 'Livestock & Fodder',
    subtitleSw: 'Uunganishaji wa kilimo mseto, malisho ya kisasa na mbolea ya samadi',
    subtitleEn: 'Crop-livestock integration, Napier/Brachiaria fodder, and organic manure loops',
    optimalPh: '5.8 – 7.2',
    optimalMoisture: '40% – 60%',
    optimalEc: '900 – 1,800 µS/cm',
    spacingSw: 'Majani ya Tembo (Napier): 90cm × 60cm',
    spacingEn: 'Napier Grass / Brachiaria: 90cm × 60cm',
    fertilizerSchedule: [
      {
        stageSw: 'Upandaji wa Malisho',
        stageEn: 'Fodder Establishment',
        inputSw: 'Samadi tani 4/ekari + TSP',
        inputEn: '4 tons/acre Manure + TSP',
        timingSw: 'Mwanzoni mwa mvua au kwa umwagiliaji',
        timingEn: 'Start of rains or under drip irrigation',
      },
      {
        stageSw: 'Baada ya Kukata',
        stageEn: 'After Every Cut',
        inputSw: 'Slurry / Samadi ya maji + CAN kidogo',
        inputEn: 'Bioslurry + light CAN top-dress',
        timingSw: 'Kila siku 45–60 baada ya uvunaji',
        timingEn: 'Every 45–60 days post-harvest cut',
      },
    ],
    pestsAndDiseases: [
      {
        name: 'Ugonjwa wa Kichwa Kudumaa (Napier Stunt)',
        symptomSw: 'Majani kuwa madogo ya njano na mmea kudumaa.',
        symptomEn: 'Yellowing, shortened internodes, and stunted bushy clumps.',
        controlSw: 'Ng’oa mashina yaliyoathirika na panda aina zinazovumilia kama Kakamega 1.',
        controlEn: 'Rogue infected stools and plant tolerant Napier or Brachiaria varieties.',
      },
    ],
    advisorPromptSw: 'Nipe mpango wa kutengeneza mbolea bora ya samadi kutoka mifugo kwa ajili ya bustani ya mboga.',
    advisorPromptEn: 'How do I compost livestock manure properly to raise soil organic matter without burning seedlings?',
  },
  {
    id: 'guide-irrigation',
    slug: 'umwagiliaji',
    titleSw: 'Umwagiliaji wa Kisasa',
    titleEn: 'Solar Drip Irrigation',
    subtitleSw: 'Uendeshaji wa pampu ya jua na ESP32 kwa ufanisi wa matone',
    subtitleEn: 'Automated ESP32 solar pump scheduling and drip line maintenance',
    optimalPh: '6.0 – 7.5 (Maji)',
    optimalMoisture: 'Washa < 25% · Zima ≥ 55%',
    optimalEc: 'Chini ya 2,000 µS/cm',
    spacingSw: 'Mistari ya drip kila 45cm–75cm kulingana na zao',
    spacingEn: 'Drip emitters every 20–30cm along 45–75cm rows',
    fertilizerSchedule: [
      {
        stageSw: 'Usafishaji wa Vichujio',
        stageEn: 'Filter Maintenance',
        inputSw: 'Safisha Screen/Disc Filter',
        inputEn: 'Flush Screen/Disc Filter',
        timingSw: 'Kila baada ya saa 4 za umwagiliaji',
        timingEn: 'Every 4 hours of pump operation',
      },
      {
        stageSw: 'Muda Bora wa Kumwagilia',
        stageEn: 'Optimal Timing',
        inputSw: 'Saa 12:00 – 2:30 asubuhi au Saa 11:00 jioni',
        inputEn: '06:00–08:30 AM or 17:00–18:30 PM',
        timingSw: 'Hupunguza uvukizi kwa 35%',
        timingEn: 'Cuts evaporation loss by 35%',
      },
    ],
    pestsAndDiseases: [
      {
        name: 'Kuziba kwa Matundu ya Drip (Bio-clogging)',
        symptomSw: 'Baadhi ya mimea kukosa maji licha ya pampu kuwaka.',
        symptomEn: 'Dry patches along lateral drip lines while pump pressure spikes.',
        controlSw: 'Fungua mwisho wa mistari ya drip (flush) kila wiki moja.',
        controlEn: 'Open lateral end-caps to flush sediment weekly.',
      },
    ],
    advisorPromptSw: 'Kwa vipimo vya sasa vya unyevu wa udongo wangu, nimwagilie kwa dakika ngapi na lita ngapi?',
    advisorPromptEn: 'Based on my current soil moisture sensor reading, how many minutes and liters should I irrigate today?',
  },
  {
    id: 'guide-market',
    slug: 'soko',
    titleSw: 'Soko & Uhifadhi Bora',
    titleEn: 'Market & Post-Harvest',
    subtitleSw: 'Kupunguza upotevu baada ya kuvuna na kuuza kwa bei ya juu',
    subtitleEn: 'Hermetic PICS storage, moisture testing, and market timing strategies',
    optimalPh: 'N/A (Ghalani)',
    optimalMoisture: '< 13.5% (Nafaka)',
    optimalEc: 'Kavu & Safi',
    spacingSw: 'Weka magunia juu ya chaga (pallets) 15cm kutoka sakafuni',
    spacingEn: 'Stack bags on wooden pallets 15cm off floor and 50cm from walls',
    fertilizerSchedule: [
      {
        stageSw: 'Kukausha Nafaka',
        stageEn: 'Grain Drying',
        inputSw: 'Turubai safi (epuka kukausha ardhini kuepuka sumukuvu)',
        inputEn: 'Raised tarpaulins (prevents Aflatoxin contamination)',
        timingSw: 'Hadi unyevu ushuke chini ya 13.5%',
        timingEn: 'Until grain moisture reaches <13.5%',
      },
      {
        stageSw: 'Kuhifadhi bila Sumu',
        stageEn: 'Hermetic Storage',
        inputSw: 'Mifuko ya PICS yenye tabaka tatu',
        inputEn: 'Triple-layer PICS hermetic bags',
        timingSw: 'Inalinda mahindi dhidi ya dumuzi kwa miezi 12+',
        timingEn: 'Protects maize from weevils for 12+ months without chemicals',
      },
    ],
    pestsAndDiseases: [
      {
        name: 'Dumuzi (Larger Grain Borer) & Sumukuvu',
        symptomSw: 'Unga mweupe kwenye magunia au ukungu wa kijani.',
        symptomEn: 'Boring dust around bags or greenish mold in damp grain.',
        controlSw: 'Kausha vizuri kabla ya kufunga mifuko ya PICS bila hewa.',
        controlEn: 'Dry thoroughly before sealing airtight in PICS bags.',
      },
    ],
    advisorPromptSw: 'Bei ya mahindi na nyanya katika masoko makubwa ya Tanzania leo ikoje na ni lini muda mzuri wa kuuza?',
    advisorPromptEn: 'What are current maize and tomato market prices in Tanzania and when is the best time to sell?',
  },
];
