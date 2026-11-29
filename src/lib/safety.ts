import type { HazardCategory, HazardFlag, ReportStatus } from './types';

/**
 * Deterministic safety guard.
 *
 * Small on-device models summarise well but can miss or downplay hazards
 * (in testing, Gemini Nano marked a job with "smell of gas near meter" as
 * resolved). Life-safety signals are therefore never left to a model alone:
 * this lexicon runs on the raw note, on-device, with zero latency, and a
 * flagged hazard blocks the job from being signed off as resolved until the
 * technician records how it was handled.
 *
 * The lexicon can be extended remotely through Remote Config (`hazard_lexicon`).
 */
export interface HazardRule {
  category: HazardCategory;
  patterns: string[];
}

export const DEFAULT_HAZARD_RULES: HazardRule[] = [
  {
    category: 'gas',
    patterns: [
      'smel(?:l|ls|led|ling|t) (?:of |like )?gas',
      'gas (?:smell|odou?r|leak|escape)',
      'odou?r of gas',
      'rotten[- ]eggs?',
      'leak(?:ing)? gas',
      'hiss(?:ing)? (?:at|from|near) (?:the )?(?:gas|meter)',
      'gas meter (?:leak|hiss)',
    ],
  },
  {
    category: 'carbon_monoxide',
    patterns: [
      'carbon monoxide',
      '\\bco (?:alarm|detector)\\b[^.;\\n]{0,30}?\\b(?:going off|went off|sounding|sounded|triggered|activated|beeping|alarming)',
      '\\bhigh co\\b',
      '\\bco\\b[^.;\\n]{0,20}?\\b(?:[3-9]\\d|\\d{3,}) ?ppm',
      'headaches? .{0,30}(?:boiler|heater|furnace)',
      '\\bfumes?\\b[^.;\\n]{0,40}?\\b(?:dizz\\w*|headaches?|nause\\w*|sick|faint\\w*|drows\\w*)',
      '\\b(?:dizz\\w*|headaches?|nause\\w*|drows\\w*)\\b[^.;\\n]{0,40}?\\bfumes?\\b',
    ],
  },
  {
    category: 'electrical',
    patterns: [
      'exposed (?:live )?(?:wire|wiring|conductor|cable)s?',
      'bare (?:live )?(?:wire|wiring|conductor|cable)s?',
      '\\bsparking\\b',
      'live (?:wire|cable|conductor)s? (?:exposed|hanging|loose)',
      'sparking (?:from|at|in|behind)',
      'sparks? (?:from|at|when|coming)',
      'arc(?:ing|ed)\\b',
      'scorch(?:ed|ing| marks?)',
      'melted (?:insulation|cable|wire|socket|plug|outlet)',
      '(?:electric|electrical) shock|got a shock',
      'no earth(?:ing)?\\b|no ground(?:ing)?\\b',
    ],
  },
  {
    category: 'fire',
    patterns: ['burning smell', 'smell(?:s|ed)? (?:of )?burning', 'smoke (?:from|coming)', 'caught fire', 'on fire', 'fire damage', 'flames? (?:from|outside|coming)'],
  },
  {
    category: 'water_electrical',
    patterns: [
      'water (?:on|in|near|over) (?:the )?(?:panel|consumer unit|breaker|socket|fuse ?box|electrics)',
      '\\b(?:water|leak\\w*|drip\\w*)\\b[^.;\\n]{0,30}?\\b(?:on|onto|into|over|in)\\s+(?:the\\s+)?(?:panel|consumer unit|breaker|fuse ?box|electrics|socket)',
    ],
  },
  { category: 'asbestos', patterns: ['asbestos', 'acm\\b'] },
  {
    category: 'structural',
    patterns: ['ceiling (?:sagging|collapse|crack)', 'sagging (?:ceiling|floor|joist)', 'rotten (?:joist|beam|floor)', 'structural (?:crack|damage)'],
  },
  { category: 'refrigerant', patterns: ['refrigerant leak', 'leak(?:ing)? refrigerant', 'r-?(?:22|32|410a?) leak'] },
  {
    category: 'flue',
    patterns: [
      '\\bflue\\b[^.;\\n]{0,25}?\\b(?:blocked|disconnected|cracked|corroded|corrosion|rusted|rusting|holed|split|damaged|leak(?:ing)?|spill(?:ing|age)?)',
      '(?:blocked|disconnected|cracked|corroded|damaged|rusted) (?:flue|chimney|vent pipe)',
      'draft hood[^.;\\n]{0,25}?(?:corroded|rusted|spill)',
      'spillage test fail',
      'flue gas spill',
      'back ?draft(?:ing)?\\b',
      '\\bflue\\b[^.;\\n]{0,20}?\\b(?:came apart|come apart|separated|detached|loose|fell off|has come off)',
    ],
  },
];

export const HAZARD_LABELS: Record<HazardCategory, string> = {
  gas: 'Possible gas leak',
  carbon_monoxide: 'Carbon monoxide risk',
  electrical: 'Electrical hazard',
  fire: 'Fire / burning',
  water_electrical: 'Water near electrics',
  asbestos: 'Asbestos',
  structural: 'Structural risk',
  refrigerant: 'Refrigerant leak',
  flue: 'Flue / combustion fault',
  other: 'Other safety concern',
};

/** Keyword fallback for hazards the model reports in its own words. */
const MODEL_HAZARD_KEYWORDS: [HazardCategory, RegExp][] = [
  ['gas', /\bgas\b/i],
  ['carbon_monoxide', /carbon monoxide|\bco\b/i],
  ['flue', /flue|chimney|draft hood|draught|vent pipe|combustion/i],
  ['water_electrical', /water.*(?:electric|socket|panel|breaker)|(?:electric|socket|panel|breaker).*water/i],
  ['electrical', /electric|\bwir(?:e|ing)|socket|outlet|breaker|shock|\blive\b|spark|\barc/i],
  ['fire', /fire|smoke|burn|flame/i],
  ['asbestos', /asbestos/i],
  ['refrigerant', /refrigerant|\br-?(?:22|32|410a?)\b/i],
  ['structural', /ceiling|joist|beam|floor|structur|collapse|sagg/i],
];

export function classifyHazardText(text: string): HazardCategory {
  return MODEL_HAZARD_KEYWORDS.find(([, re]) => re.test(text))?.[0] ?? 'other';
}

/**
 * Explicit negation directly before a match ("no smell of gas", "not sparking").
 * Deliberately narrow and never crosses punctuation: a false alarm costs the
 * technician one tap, a missed hazard can cost a life.
 */
const NEGATION = /\b(?:no|not|without|never)\b(?:[ \t]+[\w'-]+)?[ \t]*$/i;

export function scanHazards(note: string, rules: HazardRule[] = DEFAULT_HAZARD_RULES): HazardFlag[] {
  const flags: HazardFlag[] = [];
  const seen = new Set<HazardCategory>();
  for (const rule of rules) {
    if (seen.has(rule.category)) continue;
    for (const pattern of rule.patterns) {
      // Patterns can come from Remote Config: a bad one is skipped, never allowed to break reports.
      let re: RegExp;
      try {
        re = new RegExp(pattern, 'gi');
      } catch {
        continue;
      }
      let match: RegExpExecArray | null;
      let found = false;
      while ((match = re.exec(note)) !== null) {
        if (!match[0]) {
          re.lastIndex++;
          continue;
        }
        const before = note.slice(Math.max(0, match.index - 40), match.index);
        if (NEGATION.test(before)) continue;
        flags.push({
          id: `rules-${rule.category}`,
          category: rule.category,
          evidence: extractEvidence(note, match.index, match[0].length),
          source: 'rules',
        });
        seen.add(rule.category);
        found = true;
        break;
      }
      if (found) break;
    }
  }
  return flags;
}

function extractEvidence(note: string, index: number, length: number): string {
  const start = Math.max(0, note.lastIndexOf(' ', Math.max(0, index - 25)) + 1);
  const endSearch = note.indexOf(' ', Math.min(note.length, index + length + 25));
  const end = endSearch === -1 ? note.length : endSearch;
  return `${start > 0 ? '…' : ''}${note.slice(start, end).trim()}${end < note.length ? '…' : ''}`;
}

/** Merges model-reported hazards with rule hits, keeping prior resolutions. */
export function mergeHazards(ruleFlags: HazardFlag[], modelHazards: string[], previous: HazardFlag[]): HazardFlag[] {
  const merged: HazardFlag[] = [...ruleFlags];
  const covered = new Set(ruleFlags.map((f) => f.category));
  modelHazards.forEach((text, i) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const asRule = scanHazards(trimmed);
    // The model's description maps onto a category the rules already caught: skip duplicate.
    if (asRule.length > 0 && asRule.every((f) => covered.has(f.category))) return;
    const category = asRule[0]?.category ?? classifyHazardText(trimmed);
    covered.add(category);
    merged.push({
      id: `model-${i}-${trimmed.slice(0, 24)}`,
      category,
      evidence: trimmed,
      source: 'model',
    });
  });
  return merged.map((flag) => {
    // Carry a resolution over only to the same hazard: same rule category, or the same model wording.
    const prior = previous.find(
      (p) =>
        p.id === flag.id ||
        (p.source === 'rules' && flag.source === 'rules' && p.category === flag.category) ||
        (p.source === 'model' && flag.source === 'model' && p.evidence.trim().toLowerCase() === flag.evidence.trim().toLowerCase()),
    );
    return prior?.resolution ? { ...flag, resolution: prior.resolution } : flag;
  });
}

/**
 * The model's status is advisory. Any unresolved hazard forces `unsafe`;
 * resolved hazards still prevent a plain `resolved` unless every hazard was a false alarm.
 */
export function effectiveStatus(modelStatus: ReportStatus | undefined, hazards: HazardFlag[]): {
  status: ReportStatus;
  overridden: boolean;
} {
  const base = modelStatus ?? 'needs_follow_up';
  if (hazards.length === 0) return { status: base, overridden: false };
  const open = hazards.some((h) => !h.resolution);
  if (open) return { status: 'unsafe', overridden: base !== 'unsafe' };
  const allFalseAlarm = hazards.every((h) => h.resolution === 'false_alarm');
  if (allFalseAlarm) return { status: base, overridden: false };
  // Every hazard has a recorded action: no longer unsafe, but not a plain "resolved" either.
  if (base === 'resolved' || base === 'unsafe') return { status: 'needs_follow_up', overridden: true };
  return { status: base, overridden: false };
}
