import {
  inferExerciseEquipment,
  type EquipmentCategory,
  type Exercise,
  type MuscleGroup,
} from '../types/training';

export type SearchableExercise = Pick<Exercise, 'id' | 'name' | 'weightUnit' | 'equipment'> & {
  primaryMuscle?: MuscleGroup;
  secondaryMuscles?: MuscleGroup[];
};

const STOP_WORDS = new Set([
  'am', 'an', 'auf', 'bei', 'das', 'dem', 'den', 'der', 'des', 'die', 'ein', 'eine',
  'fuer', 'im', 'in', 'mit', 'nach', 'oder', 'und', 'vom', 'von', 'zu', 'zum', 'zur',
  'a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'or', 'the', 'to', 'with',
]);

/** Normalizes German umlauts, diacritics, punctuation and casing for search matching. */
export function normalizeSearchText(input: string): string {
  return input
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokenize(normalized: string): string[] {
  if (!normalized) return [];
  return normalized.split(' ').filter(Boolean);
}

/** Bounded Damerau-Levenshtein distance (returns maxDist + 1 when exceeded). */
export function editDistance(a: string, b: string, maxDist = 2): number {
  const la = a.length;
  const lb = b.length;
  if (a === b) return 0;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;

  let prev2 = new Array<number>(lb + 1).fill(0);
  let prev1 = new Array<number>(lb + 1);
  let curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev1[j] = j;

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cb = b.charCodeAt(j - 1);
      const cost = ca === cb ? 0 : 1;
      let val = Math.min(
        prev1[j] + 1,
        curr[j - 1] + 1,
        prev1[j - 1] + cost,
      );
      if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
        val = Math.min(val, prev2[j - 2] + 1);
      }
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev2;
    prev2 = prev1;
    prev1 = curr;
    curr = tmp;
  }
  return prev1[lb];
}

const MUSCLE_KEYWORDS: Record<MuscleGroup, string[]> = {
  chest: ['brust', 'chest', 'pecs', 'pec', 'brustmuskel', 'oberkoerper', 'torso'],
  chest_upper: ['brust', 'obere brust', 'chest', 'upper chest', 'pecs', 'pec', 'brustmuskel', 'oberkoerper', 'torso'],
  lats: ['lat', 'lats', 'latissimus', 'ruecken', 'back', 'breite', 'oberkoerper', 'torso'],
  upper_back: ['ruecken', 'oberer ruecken', 'nacken', 'trapez', 'traps', 'rhomboiden', 'back', 'upper back', 'oberkoerper', 'torso'],
  front_delts: ['schulter', 'schultern', 'vordere schulter', 'delts', 'front delts', 'shoulder', 'shoulders', 'oberkoerper', 'torso'],
  side_delts: ['schulter', 'schultern', 'seitliche schulter', 'delts', 'side delts', 'shoulder', 'shoulders', 'oberkoerper', 'torso'],
  rear_delts: ['schulter', 'schultern', 'hintere schulter', 'delts', 'rear delts', 'shoulder', 'shoulders', 'oberkoerper', 'torso'],
  biceps: ['bizeps', 'biceps', 'arm', 'arme', 'oberarm', 'oberarme', 'arms', 'limbs'],
  triceps: ['trizeps', 'triceps', 'arm', 'arme', 'oberarm', 'oberarme', 'arms', 'limbs'],
  quads: ['beine', 'bein', 'oberschenkel', 'vorderer oberschenkel', 'quads', 'quadriceps', 'quadrizeps', 'legs', 'leg', 'unterkoerper', 'limbs'],
  hamstrings: ['beine', 'bein', 'beinbeuger', 'beinrueckseite', 'hinterer oberschenkel', 'oberschenkel', 'hamstrings', 'hams', 'legs', 'leg', 'unterkoerper', 'limbs'],
  glutes: ['po', 'popo', 'hintern', 'gesaess', 'glutes', 'glute', 'booty', 'beine', 'unterkoerper', 'limbs'],
  adductors: ['adduktoren', 'innenschenkel', 'oberschenkel', 'beine', 'adductors', 'inner thigh', 'legs', 'unterkoerper'],
  calves: ['waden', 'wade', 'unterschenkel', 'calves', 'calf', 'beine', 'unterkoerper'],
  abs: ['bauch', 'bauchmuskeln', 'rumpf', 'core', 'abs', 'sixpack', 'obliques'],
};

const EQUIPMENT_ALIASES: Record<EquipmentCategory, string[]> = {
  machine: ['maschine', 'geraet', 'machine', 'gefuehrt'],
  barbell: ['langhantel', 'lh', 'sz', 'ez', 'barbell', 'bb', 'stange', 'frei', 'freie gewichte', 'free weight'],
  dumbbell: ['kurzhantel', 'kurzhanteln', 'kh', 'dumbbell', 'dumbbells', 'db', 'frei', 'freie gewichte', 'free weight'],
  cable: ['kabel', 'kabelzug', 'seil', 'seilzug', 'cable', 'turm', 'pulley'],
  band: ['widerstandsband', 'widerstandsbaender', 'resistance band', 'band', 'gummiband'],
  bodyweight: ['koerpergewicht', 'eigengewicht', 'bodyweight', 'bw', 'frei', 'calisthenics'],
};

interface SynonymRule {
  pattern: RegExp;
  aliases: string[];
}

const SYNONYM_RULES: SynonymRule[] = [
  {
    pattern: /brustpresse|chest.?press|bench.?press|bankdrueck|flachbank|schraegbank/,
    aliases: ['brustpresse', 'chest press', 'chestpress', 'bankdruecken', 'bench press', 'benchpress'],
  },
  {
    pattern: /schraeg|incline/,
    aliases: ['schraegbank', 'schraeg', 'incline', 'incline press', 'obere brust'],
  },
  {
    pattern: /butterfly|pec.?deck|pec.?fly|cable.?fly|fliegende|flys?\b/,
    aliases: ['butterfly', 'pec deck', 'pecdeck', 'pec fly', 'pecfly', 'fliegende', 'chest fly', 'flys', 'flies'],
  },
  {
    pattern: /latzug|lat.?pulldown|lat.?machine/,
    aliases: ['latzug', 'lat pulldown', 'latpulldown', 'pulldown', 'latziehen'],
  },
  {
    pattern: /klimmz|pull.?up|chin.?up/,
    aliases: ['klimmzug', 'klimmzuege', 'pull up', 'pullup', 'chin up', 'chinup'],
  },
  {
    pattern: /ruder|row\b|rows\b/,
    aliases: ['rudern', 'rudermaschine', 'row', 'rows', 'seated row', 'kabelrudern'],
  },
  {
    pattern: /rdl|rumaenisch|romanian|stiff.?leg/,
    aliases: ['rdl', 'rumaenisches kreuzheben', 'romanian deadlift', 'gestrecktes kreuzheben', 'kreuzheben', 'deadlift'],
  },
  {
    pattern: /kreuzheben|deadlift/,
    aliases: ['kreuzheben', 'deadlift', 'dl', 'heben'],
  },
  {
    pattern: /multipresse|smith/,
    aliases: ['multipresse', 'smith machine', 'smithmachine', 'smith'],
  },
  {
    pattern: /beinpresse|leg.?press/,
    aliases: ['beinpresse', 'leg press', 'legpress'],
  },
  {
    pattern: /beinstrecker|leg.?extension/,
    aliases: ['beinstrecker', 'leg extension', 'quad extension'],
  },
  {
    pattern: /beinbeuger|leg.?curl/,
    aliases: ['beinbeuger', 'leg curl', 'hamstring curl', 'beincurl'],
  },
  {
    pattern: /kniebeug|squat|hackenschmidt/,
    aliases: ['kniebeuge', 'kniebeugen', 'squat', 'squats', 'hack squat', 'hackenschmidt'],
  },
  {
    pattern: /bulgarian|split.?squat|ausfallschritt|lunge/,
    aliases: ['bulgarian split squat', 'split squat', 'ausfallschritt', 'ausfallschritte', 'lunge', 'lunges'],
  },
  {
    pattern: /wadenheben|calf.?raise/,
    aliases: ['wadenheben', 'calf raise', 'calfraise', 'wadenmaschine'],
  },
  {
    pattern: /seitheb|lateral.?raise/,
    aliases: ['seitheben', 'lateral raise', 'lat raise', 'side raise'],
  },
  {
    pattern: /schulterdrueck|shoulder.?press|overhead.?press|military.?press/,
    aliases: ['schulterdruecken', 'shoulder press', 'overhead press', 'ohp', 'military press'],
  },
  {
    pattern: /face.?pull|reverse.?fly|reverse.?butterfly|rear.?delt/,
    aliases: ['face pull', 'facepull', 'reverse fly', 'reverse butterfly', 'hintere schulter'],
  },
  {
    pattern: /trizeps|tricep|pushdown|french.?press|skullcrusher|stirndrueck/,
    aliases: ['trizepsdruecken', 'triceps pushdown', 'pushdown', 'tricep extension', 'french press', 'skullcrusher'],
  },
  {
    pattern: /\bdip(s)?\b|dip_/,
    aliases: ['dip', 'dips', 'barrenstuetz'],
  },
  {
    pattern: /liegestuetz|push.?up/,
    aliases: ['liegestuetz', 'liegestuetze', 'push up', 'pushup'],
  },
  {
    pattern: /bizeps|bicep|curl|scott|preacher|hammer|bayesian/,
    aliases: ['bizepscurl', 'bicep curl', 'curl', 'curls', 'scott curl', 'preacher curl', 'hammer curl', 'hammercurl'],
  },
  {
    pattern: /bauchmaschine|crunch|sit.?up|beinheben|leg.?raise|plank|unterarmstuetz/,
    aliases: ['bauchmaschine', 'crunch', 'crunches', 'ab crunch', 'sit up', 'situp', 'beinheben', 'leg raise', 'plank'],
  },
  {
    pattern: /hip.?thrust|glute.?bridge|hyperextension|rueckenstrecker|kickback/,
    aliases: ['hip thrust', 'hipthrust', 'glute bridge', 'beckenheben', 'rueckenstrecker', 'hyperextension', 'kickback'],
  },
];

interface MovementRule {
  pattern: RegExp;
  keywords: string[];
}

const MOVEMENT_RULES: MovementRule[] = [
  {
    pattern: /brustpresse|chest.?press|bench.?press|bankdrueck|flachbank|schraegbank|liegestuetz|push.?up/,
    keywords: ['druecken', 'schieben', 'push', 'press', 'vorne', 'horizontal'],
  },
  {
    pattern: /schulterdrueck|shoulder.?press|overhead.?press|military.?press|arnold/,
    keywords: ['druecken', 'schieben', 'push', 'press', 'oben', 'ueberkopf', 'overhead'],
  },
  {
    pattern: /\bdip(s)?\b|dip_/,
    keywords: ['druecken', 'schieben', 'push', 'unten', 'stuetzen'],
  },
  {
    pattern: /beinpresse|leg.?press|kniebeug|squat|hackenschmidt|ausfallschritt|lunge/,
    keywords: ['druecken', 'schieben', 'push', 'beugen', 'strecken'],
  },
  {
    pattern: /latzug|pulldown|klimmz|pull.?up|chin.?up/,
    keywords: ['ziehen', 'pull', 'oben', 'runterziehen', 'herunterziehen'],
  },
  {
    pattern: /ruder|row\b|rows\b|face.?pull/,
    keywords: ['ziehen', 'rudern', 'pull', 'row', 'ranziehen', 'heranziehen', 'hinten'],
  },
  {
    pattern: /beinstrecker|leg.?extension|trizeps|tricep|pushdown|french.?press|skullcrusher|hyperextension|rueckenstrecker|hip.?thrust/,
    keywords: ['strecken', 'druecken', 'extension', 'ausstrecken'],
  },
  {
    pattern: /beinbeuger|leg.?curl|bizeps|bicep|curl|crunch|bauchmaschine/,
    keywords: ['beugen', 'ziehen', 'curl', 'einrollen', 'anziehen'],
  },
  {
    pattern: /kreuzheben|deadlift|rdl|seitheb|lateral.?raise|wadenheben|calf.?raise|beinheben|leg.?raise|shrug/,
    keywords: ['heben', 'raise', 'lift', 'ziehen'],
  },
  {
    pattern: /butterfly|pec.?deck|pec.?fly|cable.?fly|fliegende|flys?\b|addukt|abdukt/,
    keywords: ['fliegende', 'fly', 'zusammenfuehren', 'vorne', 'oeffnen', 'spreizen'],
  },
];

interface TokenBucket {
  text: string;
  words: string[];
  bigrams: string[];
}

function makeBucket(rawParts: string[]): TokenBucket {
  const text = normalizeSearchText(rawParts.join(' '));
  const words = tokenize(text);
  const bigrams: string[] = [];
  for (let i = 0; i < words.length - 1; i++) {
    bigrams.push(words[i] + words[i + 1]);
  }
  return { text, words, bigrams };
}

type MatchKind = 'none' | 'fuzzy' | 'substring' | 'prefix' | 'exact';

function matchTokenInBucket(token: string, bucket: TokenBucket): MatchKind {
  if (!bucket.text) return 'none';
  for (const w of bucket.words) {
    if (w === token) return 'exact';
  }
  for (const bg of bucket.bigrams) {
    if (bg === token) return 'exact';
  }
  for (const w of bucket.words) {
    if (w.startsWith(token)) return 'prefix';
  }
  if (token.length >= 3 && bucket.text.includes(token)) {
    return 'substring';
  }
  // Light typo tolerance for words of 4+ chars
  if (token.length >= 4) {
    const maxDist = token.length >= 8 ? 2 : 1;
    for (const w of bucket.words) {
      if (w.length >= 4 && editDistance(token, w, maxDist) <= maxDist) {
        return 'fuzzy';
      }
    }
    for (const bg of bucket.bigrams) {
      if (bg.length >= 5 && editDistance(token, bg, maxDist) <= maxDist) {
        return 'fuzzy';
      }
    }
  }
  return 'none';
}

function buildExerciseBuckets(
  ex: SearchableExercise,
  localizedName: string,
  muscleLabel: string,
) {
  const equip = inferExerciseEquipment(ex);
  const idWords = ex.id.replace(/_/g, ' ');
  const nameRaw = `${localizedName} ${ex.name} ${idWords}`;
  const nameNorm = normalizeSearchText(nameRaw);

  const aliasParts: string[] = [...EQUIPMENT_ALIASES[equip]];
  for (const rule of SYNONYM_RULES) {
    if (rule.pattern.test(nameNorm)) {
      aliasParts.push(...rule.aliases);
    }
  }

  const primaryMuscleParts: string[] = [muscleLabel];
  if (ex.primaryMuscle && MUSCLE_KEYWORDS[ex.primaryMuscle]) {
    primaryMuscleParts.push(...MUSCLE_KEYWORDS[ex.primaryMuscle]);
  }

  const movementAndSecondaryParts: string[] = [];
  for (const rule of MOVEMENT_RULES) {
    if (rule.pattern.test(nameNorm)) {
      movementAndSecondaryParts.push(...rule.keywords);
    }
  }
  if (ex.secondaryMuscles) {
    for (const m of ex.secondaryMuscles) {
      if (MUSCLE_KEYWORDS[m]) {
        movementAndSecondaryParts.push(...MUSCLE_KEYWORDS[m]);
      }
    }
  }

  return {
    nameNorm,
    name: makeBucket([nameRaw]),
    alias: makeBucket(aliasParts),
    primaryMuscle: makeBucket(primaryMuscleParts),
    movementSecondary: makeBucket(movementAndSecondaryParts),
  };
}

/**
 * Scores how well an exercise matches a search query (0 = no match, higher = more relevant).
 * Ranking priority: exact name > synonym/alias > primary muscle > movement/secondary muscle.
 */
export function scoreExerciseSearch(
  ex: SearchableExercise,
  query: string,
  localizedName: string,
  muscleLabel: string,
): number {
  const qNorm = normalizeSearchText(query);
  if (!qNorm) return 1;

  const rawTokens = tokenize(qNorm);
  const meaningfulTokens = rawTokens.filter((t) => !STOP_WORDS.has(t));
  const tokens = meaningfulTokens.length > 0 ? meaningfulTokens : rawTokens;
  if (tokens.length === 0) return 1;

  const buckets = buildExerciseBuckets(ex, localizedName, muscleLabel);
  const locNorm = normalizeSearchText(localizedName);
  const rawNameNorm = normalizeSearchText(ex.name);

  let score = 0;

  // Full-phrase bonuses on the direct name
  if (locNorm === qNorm || rawNameNorm === qNorm) {
    score += 1200;
  } else if (locNorm.startsWith(qNorm) || rawNameNorm.startsWith(qNorm)) {
    score += 800;
  } else if (qNorm.length >= 3 && (locNorm.includes(qNorm) || rawNameNorm.includes(qNorm))) {
    score += 550;
  }

  // Every query token must match at least one of the 4 semantic buckets (order-independent)
  for (const token of tokens) {
    const nameHit = matchTokenInBucket(token, buckets.name);
    if (nameHit !== 'none') {
      score += nameHit === 'exact' ? 160 : nameHit === 'prefix' ? 130 : nameHit === 'substring' ? 105 : 85;
      continue;
    }

    const aliasHit = matchTokenInBucket(token, buckets.alias);
    if (aliasHit !== 'none') {
      score += aliasHit === 'exact' ? 68 : aliasHit === 'prefix' ? 56 : aliasHit === 'substring' ? 48 : 38;
      continue;
    }

    const primaryHit = matchTokenInBucket(token, buckets.primaryMuscle);
    if (primaryHit !== 'none') {
      score += primaryHit === 'exact' ? 32 : primaryHit === 'prefix' ? 26 : primaryHit === 'substring' ? 22 : 17;
      continue;
    }

    const moveSecHit = matchTokenInBucket(token, buckets.movementSecondary);
    if (moveSecHit !== 'none') {
      score += moveSecHit === 'exact' ? 14 : moveSecHit === 'prefix' ? 11 : moveSecHit === 'substring' ? 9 : 7;
      continue;
    }

    // Token matched nothing -> exercise does not match
    return 0;
  }

  return score;
}

export function matchesExerciseSearch(
  ex: SearchableExercise,
  query: string,
  localizedName: string,
  muscleLabel: string,
): boolean {
  return scoreExerciseSearch(ex, query, localizedName, muscleLabel) > 0;
}

/**
 * Filters and ranks exercises by search relevance (exact name > synonym/alias > primary muscle > movement/secondary),
 * falling back to the provided comparator on ties or empty queries.
 */
export function rankExercisesBySearch<T extends SearchableExercise>(
  exercises: T[],
  query: string,
  getLocalizedName: (ex: T) => string,
  getMuscleLabel: (ex: T) => string,
  tieBreaker?: (a: T, b: T) => number,
): T[] {
  const qNorm = normalizeSearchText(query);
  const compare = tieBreaker ?? ((a, b) => getLocalizedName(a).localeCompare(getLocalizedName(b), 'de'));
  if (!qNorm) {
    return [...exercises].sort(compare);
  }
  const scored: Array<{ ex: T; score: number }> = [];
  for (const ex of exercises) {
    const score = scoreExerciseSearch(ex, query, getLocalizedName(ex), getMuscleLabel(ex));
    if (score > 0) scored.push({ ex, score });
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return compare(a.ex, b.ex);
  });
  return scored.map((item) => item.ex);
}
