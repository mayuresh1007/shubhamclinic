export type InstructionLang = "EN" | "MR" | "HI";
export type DosagePattern = "1-0-0" | "0-0-1" | "1-0-1" | "1-1-1" | "1-1-1-1" | "SOS";

export type MealTiming =
  | "AFTER_FOOD"
  | "BEFORE_FOOD"
  | "EMPTY_STOMACH"
  | "AT_BEDTIME"
  | "BOTH_EYES"
  | "LEFT_EYE"
  | "RIGHT_EYE"
  | "BOTH_EARS"
  | "BOTH_NOSTRILS"
  | "AFFECTED_AREA"
  | "EXTERNAL_USE"
  | "AS_DIRECTED";

export type ErxDosageForm =
  | "TABLET"
  | "CAPSULE"
  | "SYRUP"
  | "SUSPENSION"
  | "DROPS"
  | "CREAM"
  | "OINTMENT"
  | "GEL"
  | "INHALER"
  | "SPRAY"
  | "SACHET"
  | "INJECTION"
  | "DEVICE"
  | "CONSUMABLE";

export interface ErxLineInput {
  skuCode?: string;
  medicineName: string;
  genericName?: string;
  dosageForm?: ErxDosageForm;
  doseAmount?: string;
  pattern: DosagePattern;
  mealTiming: MealTiming;
  durationDays: number;
  qtyUnits: number;
  customNote?: string;
}

export interface DosageFormPreset {
  form: ErxDosageForm;
  label: string;
  defaultDose: string;
  doseOptions: readonly string[];
  defaultTiming: MealTiming;
  timingOptions: readonly MealTiming[];
  /** True for bottles, tubes, vials, inhalers, sprays where Qty usually means 1 pack/bottle instead of doses * days. */
  isPackCountForm: boolean;
  qtyLabel: string;
  unitSummaryEn: string;
}

const ORAL_TIMINGS: readonly MealTiming[] = [
  "AFTER_FOOD",
  "BEFORE_FOOD",
  "EMPTY_STOMACH",
  "AT_BEDTIME",
  "AS_DIRECTED",
];

const DROP_TIMINGS: readonly MealTiming[] = [
  "BOTH_EYES",
  "LEFT_EYE",
  "RIGHT_EYE",
  "BOTH_EARS",
  "BOTH_NOSTRILS",
  "AFTER_FOOD",
  "BEFORE_FOOD",
  "AT_BEDTIME",
  "AS_DIRECTED",
];

const TOPICAL_TIMINGS: readonly MealTiming[] = [
  "AFFECTED_AREA",
  "EXTERNAL_USE",
  "AT_BEDTIME",
  "AS_DIRECTED",
];

export const DOSAGE_FORM_PRESETS: Record<ErxDosageForm, DosageFormPreset> = {
  TABLET: {
    form: "TABLET",
    label: "Tablet",
    defaultDose: "1 tab",
    doseOptions: ["0.5 tab", "1 tab", "2 tabs"],
    defaultTiming: "AFTER_FOOD",
    timingOptions: ORAL_TIMINGS,
    isPackCountForm: false,
    qtyLabel: "Total Units (Tablets)",
    unitSummaryEn: "tabs",
  },
  CAPSULE: {
    form: "CAPSULE",
    label: "Capsule",
    defaultDose: "1 cap",
    doseOptions: ["1 cap", "2 caps"],
    defaultTiming: "AFTER_FOOD",
    timingOptions: ORAL_TIMINGS,
    isPackCountForm: false,
    qtyLabel: "Total Units (Capsules)",
    unitSummaryEn: "caps",
  },
  SYRUP: {
    form: "SYRUP",
    label: "Syrup",
    defaultDose: "5 ml",
    doseOptions: ["2.5 ml", "5 ml", "7.5 ml", "10 ml", "15 ml"],
    defaultTiming: "AFTER_FOOD",
    timingOptions: ORAL_TIMINGS,
    isPackCountForm: true,
    qtyLabel: "Total Bottles",
    unitSummaryEn: "bottle(s)",
  },
  SUSPENSION: {
    form: "SUSPENSION",
    label: "Suspension / Liquid",
    defaultDose: "5 ml",
    doseOptions: ["2.5 ml", "5 ml", "7.5 ml", "10 ml", "15 ml"],
    defaultTiming: "AFTER_FOOD",
    timingOptions: ORAL_TIMINGS,
    isPackCountForm: true,
    qtyLabel: "Total Bottles",
    unitSummaryEn: "bottle(s)",
  },
  DROPS: {
    form: "DROPS",
    label: "Drops (Eye / Ear / Nasal / Oral)",
    defaultDose: "2 drops",
    doseOptions: ["1 drop", "2 drops", "3 drops", "5 drops", "0.5 ml", "1 ml"],
    defaultTiming: "BOTH_EYES",
    timingOptions: DROP_TIMINGS,
    isPackCountForm: true,
    qtyLabel: "Total Drop Bottles",
    unitSummaryEn: "bottle(s)",
  },
  CREAM: {
    form: "CREAM",
    label: "Cream",
    defaultDose: "Thin layer",
    doseOptions: ["Thin layer", "Pea-sized amount", "Apply locally"],
    defaultTiming: "AFFECTED_AREA",
    timingOptions: TOPICAL_TIMINGS,
    isPackCountForm: true,
    qtyLabel: "Total Tubes",
    unitSummaryEn: "tube(s)",
  },
  OINTMENT: {
    form: "OINTMENT",
    label: "Ointment",
    defaultDose: "Thin layer",
    doseOptions: ["Thin layer", "Pea-sized amount", "Apply locally"],
    defaultTiming: "AFFECTED_AREA",
    timingOptions: TOPICAL_TIMINGS,
    isPackCountForm: true,
    qtyLabel: "Total Tubes",
    unitSummaryEn: "tube(s)",
  },
  GEL: {
    form: "GEL",
    label: "Gel",
    defaultDose: "Thin layer",
    doseOptions: ["Thin layer", "Pea-sized amount", "Apply locally"],
    defaultTiming: "AFFECTED_AREA",
    timingOptions: TOPICAL_TIMINGS,
    isPackCountForm: true,
    qtyLabel: "Total Tubes",
    unitSummaryEn: "tube(s)",
  },
  INHALER: {
    form: "INHALER",
    label: "Inhaler",
    defaultDose: "2 puffs",
    doseOptions: ["1 puff", "2 puffs"],
    defaultTiming: "AS_DIRECTED",
    timingOptions: ["AS_DIRECTED", "BEFORE_FOOD", "AFTER_FOOD", "AT_BEDTIME"],
    isPackCountForm: true,
    qtyLabel: "Total Inhalers",
    unitSummaryEn: "inhaler(s)",
  },
  SPRAY: {
    form: "SPRAY",
    label: "Spray (Nasal / Topical)",
    defaultDose: "1 spray",
    doseOptions: ["1 spray", "2 sprays"],
    defaultTiming: "BOTH_NOSTRILS",
    timingOptions: ["BOTH_NOSTRILS", "AFFECTED_AREA", "EXTERNAL_USE", "AS_DIRECTED"],
    isPackCountForm: true,
    qtyLabel: "Total Sprays",
    unitSummaryEn: "bottle(s)",
  },
  SACHET: {
    form: "SACHET",
    label: "Sachet / Powder",
    defaultDose: "1 sachet",
    doseOptions: ["0.5 sachet", "1 sachet"],
    defaultTiming: "AFTER_FOOD",
    timingOptions: ORAL_TIMINGS,
    isPackCountForm: false,
    qtyLabel: "Total Sachets",
    unitSummaryEn: "sachets",
  },
  INJECTION: {
    form: "INJECTION",
    label: "Injection",
    defaultDose: "1 vial/amp",
    doseOptions: ["1 vial/amp", "0.5 ml", "1 ml", "2 ml"],
    defaultTiming: "AS_DIRECTED",
    timingOptions: ["AS_DIRECTED", "AFTER_FOOD", "BEFORE_FOOD", "AT_BEDTIME"],
    isPackCountForm: false,
    qtyLabel: "Total Vials / Amps",
    unitSummaryEn: "vial(s)",
  },
  DEVICE: {
    form: "DEVICE",
    label: "Device",
    defaultDose: "1 unit",
    doseOptions: ["1 unit", "As directed"],
    defaultTiming: "AS_DIRECTED",
    timingOptions: ["AS_DIRECTED"],
    isPackCountForm: true,
    qtyLabel: "Total Units",
    unitSummaryEn: "unit(s)",
  },
  CONSUMABLE: {
    form: "CONSUMABLE",
    label: "Consumable",
    defaultDose: "1 unit",
    doseOptions: ["1 unit", "As directed"],
    defaultTiming: "AS_DIRECTED",
    timingOptions: ["AS_DIRECTED", "EXTERNAL_USE"],
    isPackCountForm: true,
    qtyLabel: "Total Units",
    unitSummaryEn: "unit(s)",
  },
};

export const DOSAGE_FORM_LIST: readonly DosageFormPreset[] = Object.values(DOSAGE_FORM_PRESETS);

export function normalizeDosageForm(raw?: string | null): ErxDosageForm {
  const upper = (raw ?? "TABLET").trim().toUpperCase();
  if (upper in DOSAGE_FORM_PRESETS) {
    return upper as ErxDosageForm;
  }
  return "TABLET";
}

export function getDosePresetConfig(dosageForm?: string | null): DosageFormPreset {
  return DOSAGE_FORM_PRESETS[normalizeDosageForm(dosageForm)];
}

export const TIMING_DISPLAY_LABELS: Record<MealTiming, string> = {
  AFTER_FOOD: "After Food",
  BEFORE_FOOD: "Before Food",
  EMPTY_STOMACH: "Empty Stomach",
  AT_BEDTIME: "At Bedtime",
  BOTH_EYES: "In Both Eyes",
  LEFT_EYE: "In Left Eye",
  RIGHT_EYE: "In Right Eye",
  BOTH_EARS: "In Both Ears",
  BOTH_NOSTRILS: "In Both Nostrils",
  AFFECTED_AREA: "On Affected Area",
  EXTERNAL_USE: "External Use Only",
  AS_DIRECTED: "As Directed",
};

const PATTERN_LABELS: Record<DosagePattern, Record<InstructionLang, string>> = {
  "1-0-0": {
    EN: "1 tab Morning",
    MR: "सकाळी १ गोळी",
    HI: "सुबह 1 गोली",
  },
  "0-0-1": {
    EN: "1 tab Night",
    MR: "रात्री १ गोळी",
    HI: "रात को 1 गोली",
  },
  "1-0-1": {
    EN: "1 tab Morning & Night (1-0-1)",
    MR: "सकाळी १ व रात्री १ गोळी (1-0-1)",
    HI: "सुबह 1 व रात को 1 गोली (1-0-1)",
  },
  "1-1-1": {
    EN: "1 tab Morning, Afternoon & Night (1-1-1)",
    MR: "सकाळी, दुपारी व रात्री १-१ गोळी (1-1-1)",
    HI: "सुबह, दोपहर और रात को 1-1 गोली (1-1-1)",
  },
  "1-1-1-1": {
    EN: "1 tab 4 times daily (6-hourly)",
    MR: "दर ६ तासांनी १ गोळी (दिवसातून ४ वेळा)",
    HI: "हर 6 घंटे में 1 गोली (दिन में 4 बार)",
  },
  SOS: {
    EN: "1 tab SOS (when needed)",
    MR: "गरज भासल्यास १ गोळी (SOS)",
    HI: "ज़रूरत पड़ने पर 1 गोली (SOS)",
  },
};

function translateDoseToken(dose: string, lang: InstructionLang): string {
  if (lang === "EN") return dose;
  const lowered = dose.trim().toLowerCase();
  const map: Record<string, { MR: string; HI: string }> = {
    "0.5 tab": { MR: "अर्धी गोळी", HI: "आधी गोली" },
    "1 tab": { MR: "१ गोळी", HI: "1 गोली" },
    "2 tabs": { MR: "२ गोळ्या", HI: "2 गोलियां" },
    "1 cap": { MR: "१ कॅप्सूल", HI: "1 कैप्सूल" },
    "2 caps": { MR: "२ कॅप्सूल", HI: "2 कैप्सूल" },
    "1 drop": { MR: "१ थेंब", HI: "1 बूंद" },
    "2 drops": { MR: "२ थेंब", HI: "2 बूंदें" },
    "3 drops": { MR: "३ थेंब", HI: "3 बूंदें" },
    "5 drops": { MR: "५ थेंब", HI: "5 बूंदें" },
    "thin layer": { MR: "पातळ थर लावावा", HI: "पतली परत लगाएं" },
    "pea-sized amount": { MR: "वाटाण्याच्या आकाराएवढे लावावे", HI: "मटर के दाने जितना लगाएं" },
    "apply locally": { MR: "स्थानिक भागावर लावावे", HI: "प्रभावित जगह पर लगाएं" },
    "1 puff": { MR: "१ पफ", HI: "1 पफ" },
    "2 puffs": { MR: "२ पफ", HI: "2 पफ" },
    "1 spray": { MR: "१ स्प्रे", HI: "1 स्प्रे" },
    "2 sprays": { MR: "२ स्प्रे", HI: "2 स्प्रे" },
    "0.5 sachet": { MR: "अर्धे सॅशे", HI: "आधा सैशे" },
    "1 sachet": { MR: "१ सॅशे", HI: "1 सैशे" },
    "1 vial/amp": { MR: "१ इंजेक्शन", HI: "1 इंजेक्शन" },
    "1 unit": { MR: "१ युनिट", HI: "1 यूनिट" },
    "as directed": { MR: "डॉक्टरांच्या सल्ल्यानुसार", HI: "डॉक्टर के निर्देशानुसार" },
  };
  return map[lowered]?.[lang] ?? dose;
}

function formatFrequencyPhrase(
  pattern: DosagePattern,
  doseAmount: string,
  lang: InstructionLang,
): string {
  const translatedDose = translateDoseToken(doseAmount, lang);
  if (lang === "EN") {
    switch (pattern) {
      case "1-0-0":
        return `${translatedDose} Morning`;
      case "0-0-1":
        return `${translatedDose} Night`;
      case "1-0-1":
        return `${translatedDose} Morning & Night (1-0-1)`;
      case "1-1-1":
        return `${translatedDose} Morning, Afternoon & Night (1-1-1)`;
      case "1-1-1-1":
        return `${translatedDose} 4 times daily (6-hourly)`;
      case "SOS":
        return `${translatedDose} SOS (when needed)`;
    }
  }
  if (lang === "MR") {
    switch (pattern) {
      case "1-0-0":
        return `सकाळी ${translatedDose}`;
      case "0-0-1":
        return `रात्री ${translatedDose}`;
      case "1-0-1":
        return `सकाळी व रात्री ${translatedDose} (1-0-1)`;
      case "1-1-1":
        return `सकाळी, दुपारी व रात्री ${translatedDose} (1-1-1)`;
      case "1-1-1-1":
        return `दर ६ तासांनी ${translatedDose} (दिवसातून ४ वेळा)`;
      case "SOS":
        return `गरज भासल्यास ${translatedDose} (SOS)`;
    }
  }
  switch (pattern) {
    case "1-0-0":
      return `सुबह ${translatedDose}`;
    case "0-0-1":
      return `रात को ${translatedDose}`;
    case "1-0-1":
      return `सुबह व रात को ${translatedDose} (1-0-1)`;
    case "1-1-1":
      return `सुबह, दोपहर और रात को ${translatedDose} (1-1-1)`;
    case "1-1-1-1":
      return `हर 6 घंटे में ${translatedDose} (दिन में 4 बार)`;
    case "SOS":
      return `ज़रूरत पड़ने पर ${translatedDose} (SOS)`;
  }
}

const MEAL_LABELS: Record<MealTiming, Record<InstructionLang, string>> = {
  AFTER_FOOD: {
    EN: "after food",
    MR: "जेवणानंतर",
    HI: "खाने के बाद",
  },
  BEFORE_FOOD: {
    EN: "before food",
    MR: "जेवणापूर्वी",
    HI: "खाने से पहले",
  },
  EMPTY_STOMACH: {
    EN: "empty stomach",
    MR: "उपाशी पोटी",
    HI: "खाली पेट",
  },
  AT_BEDTIME: {
    EN: "at bedtime",
    MR: "झोपण्यापूर्वी",
    HI: "सोने से पहले",
  },
  BOTH_EYES: {
    EN: "in both eyes",
    MR: "दोन्ही डोळ्यांत",
    HI: "दोनों आँखों में",
  },
  LEFT_EYE: {
    EN: "in left eye",
    MR: "डाव्या डोळ्यात",
    HI: "बाईं आँख में",
  },
  RIGHT_EYE: {
    EN: "in right eye",
    MR: "उजव्या डोळ्यात",
    HI: "दाईं आँख में",
  },
  BOTH_EARS: {
    EN: "in both ears",
    MR: "दोन्ही कानांत",
    HI: "दोनों कानों में",
  },
  BOTH_NOSTRILS: {
    EN: "in both nostrils",
    MR: "दोन्ही नाकपुड्यांत",
    HI: "दोनों नथुनों में",
  },
  AFFECTED_AREA: {
    EN: "on affected area",
    MR: "प्रभावित भागावर",
    HI: "प्रभावित हिस्से पर",
  },
  EXTERNAL_USE: {
    EN: "for external use",
    MR: "बाह्य वापरासाठी",
    HI: "बाहरी उपयोग के लिए",
  },
  AS_DIRECTED: {
    EN: "as directed",
    MR: "डॉक्टरांच्या सल्ल्यानुसार",
    HI: "डॉक्टर के निर्देशानुसार",
  },
};

export interface InstructionOptions {
  dosageForm?: ErxDosageForm | string | null;
  doseAmount?: string | null;
}

export function formatDosageInstruction(
  pattern: DosagePattern,
  mealTiming: MealTiming,
  durationDays: number,
  lang: InstructionLang,
  options?: InstructionOptions,
): string {
  const days = Math.max(1, Math.trunc(durationDays));
  const form = normalizeDosageForm(options?.dosageForm);
  const preset = DOSAGE_FORM_PRESETS[form];
  const rawDose = options?.doseAmount?.trim();
  const isDefaultTablet = form === "TABLET" && (!rawDose || rawDose.toLowerCase() === "1 tab");

  const dosePart = isDefaultTablet
    ? PATTERN_LABELS[pattern][lang]
    : formatFrequencyPhrase(pattern, rawDose || preset.defaultDose, lang);
  const mealPart = MEAL_LABELS[mealTiming][lang];

  if (lang === "MR") {
    return `${dosePart} — ${mealPart} — ${days} दिवस`;
  }
  if (lang === "HI") {
    return `${dosePart} — ${mealPart} — ${days} दिन`;
  }
  return `${dosePart} ${mealPart} for ${days} ${days === 1 ? "day" : "days"}`;
}

export function buildAllLanguageInstructions(
  pattern: DosagePattern,
  mealTiming: MealTiming,
  durationDays: number,
  options?: InstructionOptions,
): Record<InstructionLang, string> {
  return {
    EN: formatDosageInstruction(pattern, mealTiming, durationDays, "EN", options),
    MR: formatDosageInstruction(pattern, mealTiming, durationDays, "MR", options),
    HI: formatDosageInstruction(pattern, mealTiming, durationDays, "HI", options),
  };
}

export function estimateDefaultQtyUnits(
  pattern: DosagePattern,
  days: number,
  dosageForm?: ErxDosageForm | string | null,
): number {
  if (getDosePresetConfig(dosageForm).isPackCountForm) {
    return 1;
  }
  const perDay: Record<DosagePattern, number> = {
    "1-0-0": 1,
    "0-0-1": 1,
    "1-0-1": 2,
    "1-1-1": 3,
    "1-1-1-1": 4,
    SOS: 2,
  };
  return perDay[pattern] * Math.max(1, days);
}

export interface DiagnosisTemplate {
  id: string;
  label: string;
  diagnosis: string;
  chiefComplaintHint: string;
  advice: string;
  items: ErxLineInput[];
}

export const DIAGNOSIS_TEMPLATES: readonly DiagnosisTemplate[] = [
  {
    id: "viral-urti",
    label: "Acute Viral Fever / URTI",
    diagnosis: "Acute Upper Respiratory Tract Infection (Viral)",
    chiefComplaintHint: "Fever, rhinorrhea, mild body ache",
    advice: "Adequate hydration, steam inhalation twice daily, rest for 3 days.",
    items: [
      {
        skuCode: "MED-001",
        medicineName: "Dolo 650",
        genericName: "Paracetamol",
        dosageForm: "TABLET",
        doseAmount: "1 tab",
        pattern: "SOS",
        mealTiming: "AFTER_FOOD",
        durationDays: 3,
        qtyUnits: 6,
        customNote: "Take if temp > 100°F (max 3/day)",
      },
      {
        skuCode: "MED-024",
        medicineName: "Montair LC",
        genericName: "Montelukast + Levocetirizine",
        dosageForm: "TABLET",
        doseAmount: "1 tab",
        pattern: "0-0-1",
        mealTiming: "AFTER_FOOD",
        durationDays: 5,
        qtyUnits: 5,
      },
    ],
  },
  {
    id: "pharyngitis",
    label: "Acute Bacterial Pharyngitis",
    diagnosis: "Acute Bacterial Pharyngitis",
    chiefComplaintHint: "Sore throat, odynophagia, fever",
    advice: "Warm saline gargles TDS. Complete full antibiotic course.",
    items: [
      {
        skuCode: "MED-041",
        medicineName: "Taxim-O 200",
        genericName: "Cefixime",
        dosageForm: "TABLET",
        doseAmount: "1 tab",
        pattern: "1-0-1",
        mealTiming: "AFTER_FOOD",
        durationDays: 5,
        qtyUnits: 10,
      },
      {
        skuCode: "MED-019",
        medicineName: "Pan 40",
        genericName: "Pantoprazole",
        dosageForm: "TABLET",
        doseAmount: "1 tab",
        pattern: "1-0-0",
        mealTiming: "EMPTY_STOMACH",
        durationDays: 5,
        qtyUnits: 5,
      },
    ],
  },
  {
    id: "gastritis",
    label: "Acid Peptic Disease / Gastritis",
    diagnosis: "Acute Acid Peptic Disease (Gastritis)",
    chiefComplaintHint: "Epigastric burning, nausea, bloating",
    advice: "Avoid spicy/oily food and late dinners. Small frequent meals.",
    items: [
      {
        skuCode: "MED-020",
        medicineName: "Pan-D Capsule PR",
        genericName: "Pantoprazole + Domperidone",
        dosageForm: "CAPSULE",
        doseAmount: "1 cap",
        pattern: "1-0-0",
        mealTiming: "EMPTY_STOMACH",
        durationDays: 10,
        qtyUnits: 10,
      },
      {
        skuCode: "MED-004",
        medicineName: "Digene Mint Gel",
        genericName: "Antacid Suspension",
        dosageForm: "SUSPENSION",
        doseAmount: "10 ml",
        pattern: "1-0-1",
        mealTiming: "AFTER_FOOD",
        durationDays: 5,
        qtyUnits: 1,
        customNote: "Shake bottle well before use",
      },
    ],
  },
  {
    id: "dm-htn",
    label: "Type 2 DM + Hypertension Follow-up",
    diagnosis: "Type 2 Diabetes Mellitus & Essential Hypertension (Controlled)",
    chiefComplaintHint: "Routine chronic follow-up",
    advice: "Low-salt diabetic diet, 30 min brisk walk daily. Repeat FBS/PPBS in 4 weeks.",
    items: [
      {
        skuCode: "MED-025",
        medicineName: "Glycomet 500 SR",
        genericName: "Metformin",
        dosageForm: "TABLET",
        doseAmount: "1 tab",
        pattern: "1-0-1",
        mealTiming: "AFTER_FOOD",
        durationDays: 30,
        qtyUnits: 60,
      },
      {
        skuCode: "MED-026",
        medicineName: "Telma 40",
        genericName: "Telmisartan",
        dosageForm: "TABLET",
        doseAmount: "1 tab",
        pattern: "1-0-0",
        mealTiming: "AFTER_FOOD",
        durationDays: 30,
        qtyUnits: 30,
      },
    ],
  },
];
