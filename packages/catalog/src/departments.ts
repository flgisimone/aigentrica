// AIgentrica's departments and the agents' code names.
// The role texts are not here: they are read from agents/ (the plan's «Single source» decision).

/** Content languages (F32): Italian in agents/<agency>/it/, English in agents/<agency>/en/ (F59). */
export type Lang = "it" | "en";
export const LANGS: readonly Lang[] = ["it", "en"];

export type DepartmentCode = "AIBPD" | "AICA" | "AIPCA" | "AISA" | "AIWDA";

/** Recommended model for an agent (F24): «inherit» keeps the one of the user's session. */
export type Model = "inherit" | "fable" | "opus" | "sonnet" | "haiku";
/** Reasoning effort measured with the model (F144), in the words of Claude Code's subagents. */
export type Effort = "low" | "medium" | "high" | "xhigh" | "max";

export interface DepartmentInfo {
  code: DepartmentCode;
  name: string;
  /** Short name, in the MCP prompt names («aisa-02-software») and in the panel: it does not change after publication (0.6.0). */
  short: string;
  /** Folder in agents/. */
  folder: string;
  /** What the department does, in one line, per language. */
  summary: Readonly<Record<Lang, string>>;
  /** One star per role file: index 0 is file 01, that is the director. */
  stars: readonly string[];
  /**
   * Recommended model and effort per role file number: the cheapest configuration that held against the best one
   * measured for the role (F144, summarised in examples/README.md). A role without an entry stays «inherit»: a new role
   * enters only after a measurement.
   */
  models?: Readonly<Record<number, readonly [Exclude<Model, "inherit">, Effort]>>;
}

export const DEPARTMENTS: readonly DepartmentInfo[] = [
  {
    code: "AIBPD",
    name: "AI Business & Product Development",
    short: "Business",
    folder: "ai_business_product_development_agency",
    summary: {
      it: "Obiettivi, requisiti, priorità, roadmap, business case e mercato.",
      en: "Goals, requirements, priorities, roadmap, business case and market.",
    },
    stars: ["ALDERAMIN", "PROCYON", "ALPHARD", "HAMAL", "ALGIEBA", "DIPHDA", "MENKENT", "MIRACH", "ALPHERATZ", "RASALHAGUE", "KOCHAB", "DENEBOLA"],
    models: {
      1: ["opus", "medium"],
      2: ["sonnet", "medium"],
      3: ["haiku", "medium"],
      4: ["haiku", "medium"],
      5: ["haiku", "medium"],
      6: ["haiku", "medium"],
      7: ["haiku", "medium"],
      8: ["haiku", "medium"],
      9: ["sonnet", "medium"],
      10: ["haiku", "medium"],
      11: ["sonnet", "medium"],
      12: ["sonnet", "medium"],
    },
  },
  {
    code: "AICA",
    name: "AI Cybersecurity",
    short: "Cybersecurity",
    folder: "ai_cybersecurity_agency",
    summary: {
      it: "Threat model, configurazioni, accessi, vulnerabilità e risposta agli incidenti.",
      en: "Threat model, configurations, access, vulnerabilities and incident response.",
    },
    stars: ["VEGA", "RIGEL", "BETELGEUSE", "ALNILAM", "ALNITAK", "MINTAKA", "SAIPH", "ELNATH", "WEZEN", "SARGAS", "ATRIA", "NUNKI"],
    models: {
      1: ["sonnet", "medium"],
      2: ["haiku", "medium"],
      3: ["haiku", "medium"],
      4: ["haiku", "medium"],
      5: ["haiku", "medium"],
      6: ["haiku", "medium"],
      7: ["haiku", "medium"],
      8: ["sonnet", "medium"],
      9: ["haiku", "medium"],
      10: ["haiku", "medium"],
      11: ["sonnet", "medium"],
      12: ["haiku", "medium"],
    },
  },
  {
    code: "AIPCA",
    name: "AI Privacy & Compliance",
    short: "Privacy",
    folder: "ai_privacy_compliance_agency",
    summary: {
      it: "GDPR, basi giuridiche, conservazione dei dati, fornitori e DPIA.",
      en: "GDPR, legal bases, data retention, vendors and DPIA.",
    },
    stars: ["ARCTURUS", "ALIOTH", "DUBHE", "ALKAID", "MIZAR", "MERAK", "ALCOR", "PHECDA", "MEGREZ", "THUBAN"],
    models: {
      1: ["sonnet", "medium"],
      2: ["sonnet", "medium"],
      3: ["haiku", "medium"],
      4: ["sonnet", "medium"],
      5: ["sonnet", "medium"],
      6: ["haiku", "medium"],
      7: ["sonnet", "medium"],
      8: ["haiku", "medium"],
      9: ["sonnet", "medium"],
      10: ["sonnet", "medium"],
    },
  },
  {
    code: "AISA",
    name: "AI Software",
    short: "Software",
    folder: "ai_software_agency",
    summary: {
      it: "Analisi, architettura, sviluppo, test, sicurezza applicativa e revisione del codice.",
      en: "Analysis, architecture, development, testing, application security and code review.",
    },
    stars: ["SIRIUS", "ALTAIR", "ALDEBARAN", "ANTARES", "SPICA", "POLLUX", "FOMALHAUT", "DENEB", "REGULUS", "CASTOR", "BELLATRIX", "MIRFAK"],
    models: {
      1: ["fable", "high"],
      2: ["sonnet", "medium"],
      3: ["sonnet", "medium"],
      4: ["sonnet", "medium"],
      5: ["opus", "low"],
      6: ["sonnet", "medium"],
      7: ["sonnet", "medium"],
      8: ["haiku", "medium"],
      9: ["sonnet", "medium"],
      10: ["sonnet", "medium"],
      11: ["sonnet", "medium"],
      12: ["haiku", "medium"],
    },
  },
  {
    code: "AIWDA",
    name: "AI Web Design",
    short: "Design",
    folder: "ai_web_design_agency",
    summary: {
      it: "Ricerca UX, interfacce, architettura informativa, design system, accessibilità e testi.",
      en: "UX research, interfaces, information architecture, design system, accessibility and copy.",
    },
    stars: ["CANOPUS", "ACHERNAR", "HADAR", "ACRUX", "MIMOSA", "ADHARA", "SHAULA", "GACRUX", "ALNAIR", "AVIOR"],
    models: {
      1: ["fable", "high"],
      2: ["fable", "high"],
      3: ["sonnet", "medium"],
      4: ["sonnet", "medium"],
      5: ["fable", "high"],
      6: ["sonnet", "medium"],
      7: ["sonnet", "medium"],
      8: ["sonnet", "medium"],
      9: ["sonnet", "medium"],
      10: ["sonnet", "medium"],
    },
  },
];
