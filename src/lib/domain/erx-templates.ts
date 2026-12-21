export type InstructionLang = "EN" | "MR" | "HI";
export type DosagePattern = "1-0-0" | "0-0-1" | "1-0-1" | "1-1-1" | "1-1-1-1" | "SOS";
export type MealTiming = "AFTER_FOOD" | "BEFORE_FOOD" | "EMPTY_STOMACH" | "AT_BEDTIME";

export interface ErxLineInput {
  skuCode?: string;
  medicineName: string;
  genericName?: string;
  pattern: DosagePattern;
  mealTiming: MealTiming;
  durationDays: number;
  qtyUnits: number;
  customNote?: string;
}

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
};

export function formatDosageInstruction(
  pattern: DosagePattern,
  mealTiming: MealTiming,
  durationDays: number,
  lang: InstructionLang,
): string {
  const days = Math.max(1, Math.trunc(durationDays));
  const dosePart = PATTERN_LABELS[pattern][lang];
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
): Record<InstructionLang, string> {
  return {
    EN: formatDosageInstruction(pattern, mealTiming, durationDays, "EN"),
    MR: formatDosageInstruction(pattern, mealTiming, durationDays, "MR"),
    HI: formatDosageInstruction(pattern, mealTiming, durationDays, "HI"),
  };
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
        pattern: "1-0-1",
        mealTiming: "AFTER_FOOD",
        durationDays: 5,
        qtyUnits: 10,
      },
      {
        skuCode: "MED-019",
        medicineName: "Pan 40",
        genericName: "Pantoprazole",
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
        pattern: "1-0-0",
        mealTiming: "EMPTY_STOMACH",
        durationDays: 10,
        qtyUnits: 10,
      },
      {
        skuCode: "MED-004",
        medicineName: "Digene Mint Gel",
        genericName: "Antacid Suspension",
        pattern: "1-0-1",
        mealTiming: "AFTER_FOOD",
        durationDays: 5,
        qtyUnits: 1,
        customNote: "10 ml after meals",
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
        pattern: "1-0-1",
        mealTiming: "AFTER_FOOD",
        durationDays: 30,
        qtyUnits: 60,
      },
      {
        skuCode: "MED-026",
        medicineName: "Telma 40",
        genericName: "Telmisartan",
        pattern: "1-0-0",
        mealTiming: "AFTER_FOOD",
        durationDays: 30,
        qtyUnits: 30,
      },
    ],
  },
];
