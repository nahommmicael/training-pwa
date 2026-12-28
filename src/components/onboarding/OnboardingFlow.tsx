import { createIconOptIn, getCurrentIcon, type IconName } from '../../engine/appIcon';
import { HealthControl } from '../Privacy';
import { OnboardingCsvImport } from './OnboardingCsvImport';
import { MotionDetails } from '../ui/MotionDetails';
import { SlidingSegmentedControl } from '../ui/SlidingSegmentedControl';
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArchiveRestore,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Layers,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { formatCardioBrief } from '../../engine/cardio';
import { CardioPickerSheet } from '../workout/CardioSheet';
import { ModalSheet } from '../ui/ModalSheet';
import { PreferredFreeDaysDetails } from '../ui/PreferredFreeDaysPicker';
import { strengthImage } from '../../engine/catalogImages';
import {
  STONE_LABELS,
  STONE_LABELS_EN,
  STONE_ORDER,
  StoneLookRow,
  type StoneTheme,
} from '../ui/StoneAppBackground';
import {
  getMuscleLabel,
  localizeExerciseName,
  localizeTemplateText,
  useI18n,
} from '../../i18n';
import { importFullBackup } from '../../db/backup';
import { equipmentFits, homeEquipmentKeys, isHomeExercise, isHomeTraining, studioEquipmentKeys } from './coachPlan';
import { commitOnboardingPlan, persistCalibration } from '../../db/onboardingCommit';
import { getTemplateShortCode } from '../../engine/schedule';
import { haptics } from '../../engine/nativeBridge';
import { scrollAppToTop } from '../../engine/scroll';
import {
  scoreExerciseSearch,
  MUSCLE_LABELS,
  type EquipmentCategory,
  type MuscleGroup,
  type PlannedCardioBlock,
} from '../../types/training';
import {
  allowedExercise,
  alternatives,
  bodyForms,
  buildTemplatePlan,
  catalog,
  clearSavedDrafts,
  createInitialDrafts,
  dayText,
  defaultSlotForExercise,
  describeExercise,
  evaluateDraft,
  equipmentItemsForPlan,
  examples,
  exercise,
  exerciseDetail,
  extraGearGroups,
  focusNotes,
  gear,
  goals,
  guidedBasePlan,
  chooseGuidedAlternative,
  type TemplateKey,
  kitLabels,
  loadSavedDrafts,
  machine,
  measureTypes,
  minutes,
  places,
  practice,
  recoveryNotice,
  requiredGear,
  requiredStudioGear,
  saveDrafts,
  slotPrescription,
  splitGear,
  templateKeys,
  templates,
  totalSetsOf,
  upcomingPreviewDates,
  usableExercise,
  weekdays,
  weekProblem,
  type BodyForm,
  type CustomUnitDraft,
  type DraftMap,
  type EquipmentStatus,
  type MeasureType,
  type OnboardingDraft,
  type OnboardingPlan,
  type OnboardingUnit,
} from './onboardingEngine';

type OnboardingScreen =
  | 'style'
  | 'reveal'
  | 'welcome'
  | 'week'
  | 'past'
  | 'gear'
  | 'replacement'
  | 'summary'
  | 'templates'
  | 'result'
  | 'edit';

const STONE_SUBTITLES: Record<StoneTheme, string> = {
  graphite: 'Klar & neutral',
  blue: 'Kühl & präzise',
  beige: 'Warm & ruhig',
  rose: 'Sanft & modern',
};

const STONE_SUBTITLES_EN: Record<StoneTheme, string> = {
  graphite: 'Clean & neutral',
  blue: 'Cool & precise',
  beige: 'Warm & calm',
  rose: 'Soft & modern',
};

const PLACES_EN: Record<string, string> = {
  Fitnessstudio: 'Gym',
  Zuhause: 'Home',
  Beides: 'Both',
};

const PRACTICE_EN: Record<string, string> = {
  'Ich fange gerade an.': 'I’m just getting started.',
  'Ich steige nach einer Pause wieder ein.': 'I’m returning after a break.',
  'Ich trainiere regelmäßig.': 'I train consistently.',
  'Ich bin mir unsicher.': 'Not sure.',
};

const GOALS_EN: Record<string, string> = {
  'Allgemeine Kraft und Fitness': 'General strength & fitness',
  'Ausgewogener Muskelaufbau': 'Balanced muscle growth',
  'Fokus Oberkörper & V-Form': 'Upper body & V-taper focus',
  'Fokus Unterkörper & Gesäß': 'Lower body & glutes focus',
};

const WEEKDAYS_EN = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

const TEMPLATES_EN: Record<string, [string, string]> = {
  two: ['Full Body A/B', 'Balanced full-body training across two sessions per week.'],
  three: ['Full Body A/B/C', 'Three compact, well-rounded sessions per week for consistent progress.'],
  glute_three: ['Lower Body & Glutes (3×)', 'Two dedicated leg and glute days plus one compact upper-body day.'],
  glute_four: ['Lower / Upper (Glutes & Legs)', 'Four sessions focused on glutes, legs, and core with balanced upper body.'],
  home_glute_core: ['Home Glutes & Core', 'Three mat and dumbbell workouts focused on glutes, legs, and core without gym machines.'],
  home_full_body: ['Home Full Body', 'Three compact full-body sessions using mat, bodyweight, or dumbbells.'],
  upper_lower: ['Upper / Lower (Balanced)', 'Classic 4-day split hitting every muscle group twice a week.'],
  split: ['Aesthetic Torso/Limbs', 'Four sessions emphasizing upper chest, V-taper, and shoulder width.'],
  ppl: ['Push / Pull / Legs (6×)', 'Time-tested 6-day split with dedicated push, pull, and leg days.'],
  ppl_ul: ['Push / Pull / Legs · Upper / Lower', 'Five sessions for experienced lifters with strong recovery capacity.'],
};

const LEVEL_EN: Record<string, string> = {
  Einstieg: 'Starter',
  Basis: 'Foundation',
  Aufbau: 'Hypertrophy',
  Standard: 'Standard',
  'Eigener Plan': 'Custom plan',
};

const GEAR_EN: Record<string, [string, string]> = {
  captain_chair_leg_raise: ['Leg raise station', 'Forearm pads and a back support for leg raises.'],
  assisted_pullup: ['Assisted pull-up', 'A counterweight supports your pull-up.'],
  assisted_dips: ['Assisted dips', 'A counterweight supports your dips.'],
  leg_press_mid: ['Leg Press', 'Seated sled or plate machine where you push a large footplate forward.'],
  seated_leg_curl: ['Seated Leg Curl', 'Thigh pad holds your legs while you curl the roller under the seat.'],
  horizontal_chest_press: ['Chest Press Machine', 'Upright seat pushing two chest-height handles straight forward.'],
  incline_chest_press: ['Incline Chest Press Machine', 'Angled backrest pressing handles diagonally upward.'],
  chest_supported_machine_row: ['Chest-Supported Row Machine', 'Chest rests on a pad while you pull wide handles toward you.'],
  lat_machine: ['Lat Pulldown Machine', 'Thighs locked under pads while pulling two overhead arms down.'],
  machine_lateral_raise: ['Lateral Raise Machine', 'Upper arms rest against side pads lifted outward.'],
  ab_crunch_machine: ['Ab Crunch Machine', 'Seated crunch curling your torso against a chest or shoulder pad.'],
  standing_calf_raise: ['Standing Calf Raise', 'Shoulder pads with an elevated step for heel raises.'],
  hack_squat: ['Hack Squat Machine', 'Back and shoulders rest against an angled guided sled.'],
  lying_leg_curl: ['Lying Leg Curl', 'Lying face down curling a padded roller toward your glutes.'],
  seated_cable_row_close: ['Seated Close-Grip Cable Row', 'Low pulley row station with a close neutral handle.'],
  lat_pulldown_wide: ['Cable Lat Pulldown (Bar)', 'High pulley with thigh pad and wide lat bar.'],
  close_grip_pulldown: ['Close-Grip Lat Pulldown', 'High pulley with thigh pad and close parallel handle.'],
  incline_db_lateral_raise: ['Dumbbells & Incline Bench', 'Adjustable incline bench and a pair of dumbbells.'],
  kneeling_cable_crunch: ['High Cable with Rope', 'High cable pulley with tricep rope for kneeling crunches.'],
  leg_press_calf_raise: ['Leg Press for Calf Raises', 'Footplate edge suitable for pressing through the balls of your feet.'],
  hip_thrust_machine: ['Hip Thrust Machine / Bench', 'Guided hip thrust station or sturdy flat bench.'],
  hip_abduction_machine: ['Hip Abduction Machine', 'Seated machine pressing pads outward for outer glutes.'],
};

const EQUIPMENT_LABELS_EN: Record<string, string> = {
  'Körpergewicht': 'Bodyweight', 'Matte / Körpergewicht': 'Mat / bodyweight', 'Widerstandsband': 'Resistance band',
  'Kurzhanteln': 'Dumbbells', 'Kabelzug': 'Cable station', 'Kurzhanteln und Schrägbank': 'Dumbbells and incline bench',
  'Kurzhanteln und Scott-Bank': 'Dumbbells and preacher bench', 'Langhantel und Bank': 'Barbell and bench',
  'Langhantel und Rack': 'Barbell and rack', 'Langhantel': 'Barbell', 'SZ-Stange': 'EZ bar',
  'Stufe / Körpergewicht': 'Step / bodyweight', 'Bank / Körpergewicht': 'Bench / bodyweight',
  'Kurzhantel und Bank': 'Dumbbell and bench', 'Klimmzugstange': 'Pull-up bar', 'Rückenstrecker-Bank': 'Back extension bench',
  'Multipresse': 'Smith machine', 'Brustpresse': 'Chest press', 'Beinstrecker': 'Leg extension',
  'Schulterpresse': 'Shoulder press', 'Abduktoren-Maschine': 'Hip abduction machine', 'Adduktoren-Maschine': 'Hip adduction machine',
  'Butterfly-Maschine': 'Pec deck', 'Reverse-Butterfly': 'Reverse pec deck', 'SZ-Stange / Scott-Bank': 'EZ bar / preacher bench',
};
for (const [key, label] of Object.entries(gear)) if (GEAR_EN[key]) EQUIPMENT_LABELS_EN[label[0]] = GEAR_EN[key][0];

function translateIssue(issue: string, isEn: boolean): string {
  if (!issue || !isEn) return issue;
  if (issue === 'Wähle deinen Trainingsort.') return 'Choose where you train.';
  if (issue === 'Bestätige bitte die Termine im Studio.') return 'Confirm whether all sessions happen at the gym.';
  if (issue === 'Wie oft möchtest du trainieren?') return 'Choose how many days per week you want to train.';
  if (issue === 'Wähle zwei bis sechs Trainingstage.') return 'Choose 2 to 6 training days.';
  if (issue === 'Angaben prüfen') return 'Check your selected days.';
  const mDays = issue.match(/^Wähle genau (\d+) Tage/);
  if (mDays) return `Select exactly ${mDays[1]} days, or leave day selection open.`;
  if (issue === 'Wähle deine Zeit pro Einheit.') return 'Choose your minutes per workout.';
  if (issue === 'Prüfe deine Erfahrung und dein Ziel.') return 'Check your experience and training goal.';
  if (issue === 'Bestätige die Trainingstage deiner Woche.') return 'Confirm your training days for the week.';
  if (issue === 'Die Häufigkeit passt nicht zur Vorlage.') return 'Selected day count does not match this template.';
  if (issue === 'Gib deinem Plan einen Namen.') return 'Give your plan a name.';
  if (issue === 'Füge jeder Einheit mindestens eine Übung hinzu.') return 'Add at least one exercise to every workout.';
  return issue;
}

function formatDayList(days: number[], isEn: boolean): string {
  return days.map((i) => (isEn ? WEEKDAYS_EN[i] : weekdays[i])).join(' · ');
}

function describeExerciseLocalized(d: OnboardingDraft, id: string, isEn: boolean) {
  const customItem = d.custom[id];
  if (customItem) {
    return {
      name: customItem.name,
      muscle: customItem.muscle
        ? getMuscleLabel(customItem.muscle, isEn ? 'en' : 'de')
        : isEn
          ? 'Custom exercise'
          : 'Eigene Übung',
    };
  }
  const base = exercise(id);
  return {
    name: isEn ? localizeExerciseName(id, base.name, 'en') : base.name,
    muscle: isEn ? getMuscleLabel(base.primaryMuscle, 'en') : base.muscle,
  };
}

type RouteEntry = {
  screen: OnboardingScreen;
  kind: OnboardingDraft['kind'];
};

type ActiveSheet =
  | null
  | { type: 'device'; id: string }
  | { type: 'swap'; slotId: string }
  | { type: 'catalog'; unitIndex?: number }
  | { type: 'custom'; forSlotId?: string; unitIndex?: number }
  | { type: 'cardio'; unitCode: string; editingBlock?: PlannedCardioBlock };

function toggleItem<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

export interface OnboardingRevealOverlayProps {
  female: boolean;
  isEn: boolean;
  active?: boolean;
  onDone: () => void;
}

export const OnboardingRevealOverlay: React.FC<OnboardingRevealOverlayProps> = ({
  female,
  isEn,
  active = true,
  onDone,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<import('../../../shared/atlas/atlasRenderer').PreparedOnboardingReveal>();
  const activeRef = useRef(active);
  const [firstFrame, setFirstFrame] = useState(false);
  const [failed, setFailed] = useState(false);
  const failedRef = useRef(false);
  const [fadingOut, setFadingOut] = useState(false);
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  activeRef.current = active;
  const hapticRef = useRef<{ cancel(): void } | null>(null);

  const finishImmediately = () => {
    if (doneRef.current) return;
    doneRef.current = true;
    hapticRef.current?.cancel();
    onDoneRef.current();
  };

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    let aborted = false;
    let handle: import('../../../shared/atlas/atlasRenderer').PreparedOnboardingReveal | undefined;
    setFirstFrame(false);
    failedRef.current = false;
    setFailed(false);
    import('../../../shared/atlas/atlasRenderer')
      .then(({ renderOnboardingReveal }) => {
        if (aborted || failedRef.current) return;
        handle = renderOnboardingReveal(el, female,
          () => { if (!aborted && !failedRef.current) setFirstFrame(true); },
          () => { if (!aborted) { failedRef.current = true; setFailed(true); } },
        );
        rendererRef.current = handle;
        if (failedRef.current) handle.dispose();
        else if (activeRef.current) handle.start();
      })
      .catch(() => { if (!aborted) { failedRef.current = true; setFailed(true); } });
    return () => {
      aborted = true;
      if (rendererRef.current === handle) rendererRef.current = undefined;
      handle?.dispose();
    };
  }, [female]);

  useEffect(() => {
    if (active) rendererRef.current?.start();
  }, [active]);

  useEffect(() => {
    if (!active || firstFrame || failed) return;
    // The text stays readable even when an unsupported WebGL context cannot provide a frame.
    const limit = window.setTimeout(() => {
      failedRef.current = true;
      rendererRef.current?.dispose();
      setFailed(true);
    }, 2500);
    return () => window.clearTimeout(limit);
  }, [active, firstFrame, failed]);

  useEffect(() => {
    if (!active || (!firstFrame && !failed)) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = reduced || failed ? 1800 : 4900;
    if (!reduced && firstFrame && !failed) hapticRef.current = haptics.sculptureReveal();
    const fadeTimer = window.setTimeout(() => setFadingOut(true), reduced ? duration : duration - 480);
    const finishTimer = window.setTimeout(finishImmediately, duration);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(finishTimer);
      hapticRef.current?.cancel();
      hapticRef.current = null;
    };
    // finishImmediately uses the latest completion callback through its ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, firstFrame, failed]);

  return (
    <button
      type="button"
      onClick={finishImmediately}
      disabled={!active}
      aria-hidden={!active}
      tabIndex={active ? 0 : -1}
      aria-label={isEn ? 'Tap to skip' : 'Tippen zum Überspringen'}
      className="fixed inset-0 z-50 flex flex-col items-center justify-between pt-safe pb-[max(env(safe-area-inset-bottom,0px),24px)] px-6 select-none cursor-pointer transition-opacity duration-[480ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
      style={{
        opacity: fadingOut ? 0 : 1,
        visibility: active ? 'visible' : 'hidden',
        pointerEvents: active ? 'auto' : 'none',
        background:
          'radial-gradient(110% 72% at 50% 44%, rgba(var(--app-action-rgb, 126, 178, 232), 0.10), rgba(8, 9, 12, 0.96) 74%)',
      }}
    >
      <canvas
        key={female ? 'female' : 'male'}
        ref={canvasRef}
        className="absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-[330ms] ease-out motion-reduce:transition-none"
        style={{ opacity: active && firstFrame ? 1 : 0 }}
      />

      {/* Borderless full-width atmospheric scrim (no visible box edges or clipped blur) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(115% 42% at 50% 61%, rgba(8, 9, 12, 0.72) 0%, rgba(8, 9, 12, 0.42) 48%, rgba(8, 9, 12, 0) 100%), linear-gradient(to top, rgba(8, 9, 12, 0.92) 0%, rgba(8, 9, 12, 0.50) 34%, rgba(8, 9, 12, 0) 64%)',
        }}
      />

      <span className="flex-1" aria-hidden="true" />

      <div
        className="relative z-10 flex flex-col items-center text-center gap-3.5 max-w-[320px] px-2"
      >
        <div className="flex flex-col items-center gap-1.5">
          <p
            className="text-[11.5px] font-semibold uppercase tracking-[0.22em]"
            style={{
              color: 'var(--app-action)',
              textShadow: '0 1px 16px rgba(8, 9, 12, 0.9)',
            }}
          >
            {isEn ? 'Your Muscle Atlas' : 'Dein Muskelatlas'}
          </p>
          <p
            className="text-[23px] font-semibold tracking-[-0.025em] text-white leading-[1.2]"
            style={{
              textShadow: '0 2px 24px rgba(0, 0, 0, 0.9), 0 0 48px rgba(8, 9, 12, 0.78)',
            }}
          >
            {isEn
              ? 'Load, recovery, and progress at a glance.'
              : 'Belastung, Erholung und Fortschritt im Blick.'}
          </p>
        </div>

        <p
          className="text-[12px] font-medium tracking-[0.03em] text-white/50"
          style={{ textShadow: '0 1px 12px rgba(0, 0, 0, 0.85)' }}
        >
          {isEn ? 'Tap to skip' : 'Tippen zum Überspringen'}
        </p>
      </div>

      <span className="flex-[0.68] min-h-[24px]" aria-hidden="true" />
    </button>
  );
};

export interface OnboardingFlowProps {
  stone: StoneTheme;
  onSelectStone: (stone: StoneTheme) => void;
  onOpenLook: () => void;
  canDismiss: boolean;
  previewMode?: boolean;
  hasExistingData: boolean;
  initialBodyForm?: 'male' | 'female' | 'neutral';
  initialPreferredFreeWeekdays?: number[];
  onComplete: () => void;
  onDismiss?: () => void;
  onKeepOpen?: () => void;
}

function profileBodyFormToDraft(form?: 'male' | 'female' | 'neutral'): BodyForm {
  if (form === 'male') return 'Männlich';
  if (form === 'female') return 'Weiblich';
  return 'Divers';
}

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  stone,
  onSelectStone,
  onOpenLook,
  canDismiss,
  previewMode = false,
  hasExistingData,
  initialBodyForm,
  initialPreferredFreeWeekdays,
  onComplete,
  onDismiss,
  onKeepOpen,
}) => {
  const { m, language } = useI18n();
  const isEn = language === 'en';
  const [iconOptIn] = useState(createIconOptIn);
  const [currentIcon, setCurrentIcon] = useState<IconName>();
  const [matchIcon, setMatchIcon] = useState(false);
  const initialSetup = !canDismiss && !previewMode;
  useEffect(() => {
    if (!initialSetup) return;
    void getCurrentIcon().then(icon => setCurrentIcon(icon.supported ? icon.name : undefined));
  }, [initialSetup]);
  const stoneLabels = isEn ? STONE_LABELS_EN : STONE_LABELS;
  const stoneSubtitles = isEn ? STONE_SUBTITLES_EN : STONE_SUBTITLES;
  const [drafts, setDrafts] = useState<DraftMap>(() => {
    if (canDismiss || previewMode) {
      const fresh = createInitialDrafts();
      const seededForm = profileBodyFormToDraft(initialBodyForm);
      for (const k of Object.keys(fresh) as Array<keyof DraftMap>) {
        fresh[k] = {
          ...fresh[k],
          bodyForm: seededForm,
          ...(initialPreferredFreeWeekdays !== undefined
            ? { preferredFreeWeekdays: [...initialPreferredFreeWeekdays] }
            : {}),
        };
      }
      return fresh;
    }
    return loadSavedDrafts();
  });
  const [alternativeOrigin, setAlternativeOrigin] = useState<OnboardingDraft | null>(null);
  const [history, setHistory] = useState<RouteEntry[]>(() =>
    canDismiss && !previewMode
      ? [{ screen: 'week', kind: 'guided' }]
      : [{ screen: 'style', kind: 'guided' }],
  );
  const [sheet, setSheet] = useState<ActiveSheet>(null);
  const [saving, setSaving] = useState(false);
  const [handoff, setHandoff] = useState<{
    planName: string;
    meta: string;
    beat: 'preparing' | 'ready';
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [handoffExiting, setHandoffExiting] = useState(false);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const current = history[history.length - 1];
  const d = drafts[current.kind];

  // The reveal completion callback is the sole route into the initial plan selection.
  // Wait for that screen to commit, then allow its first frames to settle.
  useLayoutEffect(() => {
    if (!initialSetup || current.screen === 'style') iconOptIn.cancel();
    return iconOptIn.settle(initialSetup && current.screen === 'welcome' && !sheet && !handoff);
  }, [initialSetup, current.screen, sheet, handoff, iconOptIn]);

  useEffect(() => {
    if (!canDismiss && !previewMode) saveDrafts(drafts);
  }, [drafts, canDismiss, previewMode]);

  useEffect(() => {
    if (document.activeElement instanceof HTMLButtonElement) document.activeElement.blur();
    scrollAppToTop('auto');
  }, [current.screen, current.kind]);

  const patch = (updates: Partial<OnboardingDraft>) => {
    setDrafts((prev) => {
      const curr = prev[current.kind];
      const updated: OnboardingDraft = { ...curr, ...updates };
      if (
        curr.goal !== updated.goal ||
        curr.experience !== updated.experience ||
        curr.frequency !== updated.frequency ||
        curr.duration !== updated.duration
      ) {
        updated.basis = false;
      }
      if (curr.place !== updated.place) {
        updated.studio = '';
      }
      if (current.kind === 'guided' && (curr.goal !== updated.goal || curr.frequency !== updated.frequency || curr.place !== updated.place || curr.studio !== updated.studio)) {
        updated.preferredTemplate = undefined;
        updated.swaps = {};
      }
      return { ...prev, [current.kind]: updated };
    });
  };

  const saveForm = async (form: BodyForm) => {
    if (previewMode) return true;
    try {
      await persistCalibration(form);
      return true;
    } catch {
      setErrorMsg(isEn ? 'Could not save your selection. Please retry.' : 'Auswahl nicht gespeichert. Bitte erneut versuchen.');
      return false;
    }
  };

  const setGlobalBodyForm = (bodyForm: BodyForm) => {
    if (d.bodyForm === bodyForm) return;
    void saveForm(bodyForm);
    haptics.detent();
    setDrafts((prev) => {
      const next = { ...prev };
      for (const k of Object.keys(next) as Array<keyof DraftMap>) {
        next[k] = { ...next[k], bodyForm };
      }
      return next;
    });
  };

  const go = (screen: OnboardingScreen, kind: OnboardingDraft['kind'] = current.kind) => {
    if (screen !== current.screen || kind !== current.kind) haptics.stoneClick();
    setErrorMsg(null);
    setHistory((prev) => {
      const top = prev[prev.length - 1];
      const correcting =
        ['summary', 'result', 'edit', 'replacement'].includes(top.screen) &&
        ['week', 'past', 'gear'].includes(screen);
      if (!correcting) {
        const existingIdx = prev.findIndex((p) => p.screen === screen && p.kind === kind);
        if (existingIdx >= 0) return prev.slice(0, existingIdx + 1);
      }
      return [...prev, { screen, kind }];
    });
  };

  const showReveal = async () => {
    if (saving) return;
    setSaving(true);
    if (await saveForm(d.bodyForm)) go('reveal');
    else iconOptIn.cancel();
    setSaving(false);
  };

  const back = () => {
    setErrorMsg(null);
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const selectGuidedAlternative = (key: TemplateKey) => {
    haptics.detent();
    setAlternativeOrigin(drafts.guided);
    setDrafts((prev) => ({ ...prev, guided: chooseGuidedAlternative(prev.guided, key) }));
    scrollAppToTop();
  };

  const restoreGuidedRecommendation = () => {
    if (!alternativeOrigin) return;
    haptics.detent();
    setDrafts((prev) => ({ ...prev, guided: alternativeOrigin }));
    setAlternativeOrigin(null);
    scrollAppToTop();
  };

  const handleApplyPlan = async () => {
    if (saving) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const preview = evaluateDraft(d);
      if (!previewMode) {
        onKeepOpen?.();
        await commitOnboardingPlan(d);
        clearSavedDrafts();
        haptics.weightLock();
      }
      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) {
        onComplete();
        return;
      }
      const planName =
        preview.plan.name.trim() || (isEn ? 'Your training plan' : 'Dein Trainingsplan');
      const daysCount = preview.plan.days.length;
      const unitsCount = preview.plan.units.length;
      setHandoff({
        planName,
        beat: 'preparing',
        meta: (import.meta.env.VITE_ENABLE_SANDBOX === 'true' && previewMode)
          ? isEn
            ? 'Preview complete · local data untouched'
            : 'Vorschau beendet · deine Daten bleiben unverändert'
          : isEn
            ? `${daysCount} ${daysCount === 1 ? 'day' : 'days'} · ${unitsCount} ${
                unitsCount === 1 ? 'workout' : 'workouts'
              } · saved locally`
            : `${daysCount} ${daysCount === 1 ? 'Tag' : 'Tage'} · ${unitsCount} ${
                unitsCount === 1 ? 'Einheit' : 'Einheiten'
              } · lokal gespeichert`,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not save plan.'
            : 'Plan konnte nicht gespeichert werden.',
      );
      setSaving(false);
    }
  };

  const finishHandoff = () => {
    setHandoff(null);
    setHandoffExiting(false);
    onComplete();
  };
  const skipHandoff = () => {
    if (handoffExiting) return;
    setHandoffExiting(true);
    window.setTimeout(finishHandoff, 420);
  };
  useEffect(() => {
    if (!handoff) return;
    // Beat 1 (~1850 ms): weiches Blur-Resolve. Beat 2 (~2150 ms): Ready-Karte, Backdrop blendet ab ~1730 ms aus.
    if (handoff.beat === 'preparing') {
      const t = window.setTimeout(
        () => setHandoff((h) => (h ? { ...h, beat: 'ready' } : h)),
        1850,
      );
      return () => window.clearTimeout(t);
    }
    const fade = window.setTimeout(() => setHandoffExiting(true), 1730);
    const done = window.setTimeout(finishHandoff, 2150);
    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(done);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handoff?.beat]);

  const handleBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (import.meta.env.VITE_ENABLE_SANDBOX === 'true' && previewMode) {
      setErrorMsg(
        isEn
          ? 'Backup import is disabled in onboarding preview.'
          : 'Backup-Import ist in der Onboarding-Vorschau deaktiviert.',
      );
      return;
    }
    setBackupStatus(null);
    setErrorMsg(null);
    try {
      const text = await file.text();
      onKeepOpen?.();
      await importFullBackup(text);
      clearSavedDrafts();
      setBackupStatus(
        isEn ? 'Backup restored.' : 'Backup erfolgreich wiederhergestellt.',
      );
      onComplete();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : isEn
            ? 'Could not read backup file.'
            : 'Backup-Datei konnte nicht eingelesen werden.',
      );
    }
  };

  const evaluated = useMemo(() => evaluateDraft(d), [d]);
  const guidedStep = (['week', 'past', 'gear'] as OnboardingScreen[]).indexOf(current.screen) + 1;
  const isFirstScreen = history.length <= 1;
  const guidedDraft = drafts.guided;
  const canResumeGuided = Boolean(
    guidedDraft.place || guidedDraft.days.length || guidedDraft.frequency || guidedDraft.duration,
  );

  const isCorrection =
    ['week', 'past', 'gear'].includes(current.screen) &&
    ['summary', 'result', 'edit', 'replacement'].includes(
      history[history.length - 2]?.screen ?? '',
    );

  const equipmentSummaryText = (plan: OnboardingPlan) =>
    plan.level === 'Standard'
      ? isEn
        ? 'Machines, cable station, incline bench, dumbbells, preacher bench & leg raise station'
        : splitGear
      : requiredGear(plan)
          .map((k) =>
            isEn
              ? (GEAR_EN[k]?.[0] ?? localizeExerciseName(k, catalog.get(k)?.name ?? k, 'en'))
              : (gear[k]?.[0] ?? catalog.get(k)?.name ?? k),
          )
          .join(', ');

  const isCompactScreen = current.screen === 'style' || current.screen === 'welcome';

  const revealStage = current.screen === 'style' || current.screen === 'reveal' ? (
    <OnboardingRevealOverlay
      key="onboarding-atlas-stage"
      female={d.bodyForm === 'Weiblich'}
      active={current.screen === 'reveal'}
      isEn={isEn}
      onDone={() => {
        setHistory((prev) => [...prev.filter((p) => p.screen !== 'reveal'), { screen: 'welcome', kind: current.kind }]);
      }}
    />
  ) : null;
  if (current.screen === 'reveal') return <>{revealStage}</>;

  if (handoff) {
    const isPreparing = handoff.beat === 'preparing';
    return (
      <button
        type="button"
        onClick={skipHandoff}
        role="status"
        aria-live="polite"
        className="animate-backdrop fixed inset-0 z-50 flex flex-col items-center justify-center px-8 text-center select-none cursor-pointer transition-opacity duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
        style={{
          opacity: handoffExiting ? 0 : 1,
          background:
            'radial-gradient(120% 70% at 50% 42%, rgba(var(--app-action-rgb, 126, 178, 232), 0.16), rgba(6, 7, 10, 0.5) 72%)',
        }}
      >
        <div
          key={handoff.beat}
          className="animate-apple-resolve relative flex flex-col items-center justify-center gap-2.5 max-w-xs min-h-[120px] motion-reduce:animate-none"
          style={{ animationDuration: isPreparing ? '1850ms' : '2150ms' }}
        >
          <p
            className="text-[12px] font-semibold uppercase tracking-[0.18em]"
            style={{ color: 'var(--app-action)' }}
          >
            {isPreparing
              ? isEn
                ? 'Setting up'
                : 'Einrichtung'
              : isEn
                ? 'Ready to train'
                : 'Bereit zum Start'}
          </p>
          <h1 className="text-[26px] font-bold tracking-[-0.03em] text-white leading-tight">
            {isPreparing
              ? isEn
                ? 'Preparing your plan …'
                : 'Plan wird vorbereitet …'
              : handoff.planName}
          </h1>
          <p className="text-[14px] text-white/60 tabular-nums">
            {isPreparing
              ? isEn
                ? 'Tailoring workouts to your setup.'
                : 'Einheiten werden auf dich abgestimmt.'
              : handoff.meta}
          </p>
        </div>
      </button>
    );
  }

  return (
    <>
    {revealStage}
    <div
      className={`min-h-[100dvh] px-4 pt-safe max-w-md mx-auto flex flex-col ${
        isCompactScreen
          ? 'onboarding-fit-screen pb-[max(env(safe-area-inset-bottom,0px),16px)]'
          : 'pb-[max(env(safe-area-inset-bottom,0px),28px)]'
      }`}
    >
      {/* Fixierter Safe-Area-Schutz: sanfter Verlauf ohne harte Blur-Kante */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-30"
        style={{
          height: 'calc(env(safe-area-inset-top, 0px) + 28px)',
          background:
            'linear-gradient(to bottom, rgba(8, 9, 12, 0.88) 0%, rgba(8, 9, 12, 0.45) 60%, transparent 100%)',
        }}
      />

      {/* Hidden JSON restore input for Welcome screen */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleBackupFile}
      />

      {/* Top Navigation Bar */}
      {(!isFirstScreen || canDismiss || current.screen === 'style') && (
        <header
          className={`flex items-center justify-between gap-3 ${
            isCompactScreen ? 'mb-2.5 min-h-[36px]' : 'mb-3.5 min-h-[40px]'
          }`}
        >
          {!isFirstScreen ? (
            <button
              type="button"
              data-edge-back={current.screen}
              disabled={!!sheet || saving}
              onClick={back}
              className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 py-1.5 -ml-2 text-[14px] font-medium text-white/90 hover:bg-white/[0.06] active:bg-white/[0.06] active:scale-95 transition-transform"
            >
              <ChevronLeft className="h-4 w-4" />
              {m.common.back}
            </button>
          ) : canDismiss && !previewMode ? (
            <span className="text-[12px] font-semibold tracking-wide uppercase text-ink-tertiary">
              {m.settings.startOnboarding}
            </span>
          ) : (
            <span className="text-[12px] font-medium tracking-wide uppercase text-ink-secondary">
              {m.onboarding.styleEyebrow}
            </span>
          )}

          {guidedStep > 0 && (
            <div
              className="flex items-center gap-1.5"
              aria-label={isEn ? `Step ${guidedStep} of 3` : `Schritt ${guidedStep} von 3`}
            >
              {[1, 2, 3].map((idx) => (
                <span
                  key={idx}
                  className="h-1.5 rounded-full transition-all duration-200"
                  style={{
                    width: idx === guidedStep ? '22px' : '8px',
                    backgroundColor:
                      idx <= guidedStep ? 'var(--app-action)' : 'rgba(255,255,255,0.16)',
                  }}
                />
              ))}
            </div>
          )}

          {canDismiss && onDismiss ? (
            <button
              type="button"
              onClick={onDismiss}
              aria-label={isEn ? 'Cancel plan switch' : 'Planwechsel abbrechen'}
              className="inline-flex items-center gap-1 rounded-full bg-white/[0.07] border border-white/[0.08] px-3 py-1.5 text-[13px] font-medium text-white/85 active:scale-95 transition"
            >
              <X className="h-3.5 w-3.5" />
              {m.common.cancel}
            </button>
          ) : current.screen === 'style' ? (
            <button
              type="button"
              disabled={saving} onClick={() => { iconOptIn.cancel(); void showReveal(); }}
              className="min-h-11 text-[13px] font-medium text-ink-secondary hover:text-white px-2 py-1 active:scale-95 transition"
            >
              {m.common.skip}
            </button>
          ) : (
            <span className="w-8" />
          )}
        </header>
      )}

      {/* Main Step Content */}
      <main
        key={`${current.screen}:${current.kind}`}
        className="animate-step-in flex-1 flex flex-col gap-5"
      >
        {errorMsg && (
          <div
            role="alert"
            className="rounded-2xl border border-accent-red/35 bg-accent-red/12 px-4 py-3 text-[13px] text-white"
          >
            {errorMsg}
          </div>
        )}
        {backupStatus && (
          <div
            role="status"
            className="rounded-2xl border border-accent-green/35 bg-accent-green/12 px-4 py-3 text-[13px] text-white"
          >
            {backupStatus}
          </div>
        )}

        {/* ── 0. STYLE PICKER (FIRST IMPRESSION) ── */}
        {current.screen === 'style' && (
          <div className="flex-1 flex flex-col gap-3.5 [@media(max-height:740px)]:gap-2.5 pt-1 pb-0">
            <div className="space-y-1.5">
              <h1 className="text-[31px] [@media(max-height:700px)]:text-[27px] leading-[1.08] font-bold tracking-[-0.03em] text-white">
                {m.onboarding.styleTitleTop}{' '}
                <br className="[@media(max-height:630px)]:hidden" />
                <span style={{ color: 'var(--app-action)' }}>{m.onboarding.styleTitleAccent}</span>
              </h1>
              <p className="text-[13.5px] leading-snug text-ink-secondary max-w-[34ch] [@media(max-height:630px)]:hidden">
                {m.onboarding.styleIntro}
              </p>
            </div>

            <div className="mt-[clamp(16px,5dvh,48px)] [@media(max-height:740px)]:mt-3 space-y-3.5 [@media(max-height:740px)]:space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5" role="group" aria-label={m.onboarding.styleEyebrow}>
                {STONE_ORDER.map((id) => {
                  const active = id === stone;
                  return (
                    <button
                      key={id}
                      type="button"
                      data-stone={id}
                      aria-pressed={active}
                      onClick={() => {
                        if (active) return;
                        iconOptIn.cancel();
                        setMatchIcon(false);
                        onSelectStone(id);
                        haptics.sandShift();
                      }}
                      className={`app-stone-tile relative flex flex-col justify-between min-h-[clamp(82px,11.6dvh,104px)] rounded-[20px] p-3 text-left transition-all active:scale-[0.98] ${
                        active
                          ? 'ring-2 ring-white/90 shadow-[0_12px_30px_rgba(0,0,0,0.48)]'
                          : 'border border-white/[0.12] opacity-85 hover:opacity-100'
                      }`}
                    >
                      <div className="flex justify-end">
                        <span
                          className={`h-5 w-5 rounded-full flex items-center justify-center transition ${
                            active ? 'bg-white text-black' : 'border border-white/25 bg-black/20'
                          }`}
                        >
                          {active && <Check className="h-3 w-3" strokeWidth={3} />}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[15px] font-semibold text-white drop-shadow">
                          {stoneLabels[id]}
                        </span>
                        <span className="block text-[11.5px] text-white/75 drop-shadow">
                          {stoneSubtitles[id]}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {initialSetup && iconOptIn.visible(stone, currentIcon) && (
                <button type="button" role="switch" aria-checked={matchIcon}
                  onClick={() => { iconOptIn.cancel(); setMatchIcon(value => !value); }}
                  className="flex items-center justify-between px-1 min-h-11 w-full text-sm font-medium">
                  {isEn ? 'Match app icon' : 'App-Symbol anpassen'}
                  <span className={`w-11 rounded-full p-[3px] transition-colors motion-reduce:transition-none ${matchIcon ? 'bg-[var(--app-action)]' : 'bg-white/20'}`}>
                    <span className={`block w-5 h-5 bg-white shadow rounded-full transition-transform motion-reduce:transition-none ${matchIcon ? 'translate-x-[18px]' : ''}`} />
                  </span>
                </button>
              )}

              <section className="space-y-2">
                <div className="flex items-baseline justify-between px-0.5">
                  <span className="text-[12px] font-semibold uppercase tracking-wider text-white/65">
                    {m.onboarding.bodyViewLabel}
                  </span>
                  <span className="text-[11px] text-white/50">{m.common.optional}</span>
                </div>
                <SlidingSegmentedControl
                  index={Math.max(0, bodyForms.indexOf(d.bodyForm))}
                  count={3}
                  label={m.onboarding.bodyViewLabel}
                  role="group"
                  className="relative grid grid-cols-3 rounded-full border border-white/[0.09] bg-white/[0.04] p-1"
                  pillClassName="absolute top-1 bottom-1 left-1 w-[calc((100%-8px)/3)] rounded-full segment-pill-inset"
                  pillStyle={{
                backgroundColor: 'var(--app-action)',
                    }}>
                  {bodyForms.map((form) => {
                    const active = d.bodyForm === form;
                    const formLabel = isEn
                      ? ({ Männlich: 'Male', Weiblich: 'Female', Divers: 'Diverse' }[form] ?? form)
                      : form;
                    return (
                      <button
                        key={form}
                        type="button"
                        aria-pressed={active}
                        disabled={saving} onClick={() => setGlobalBodyForm(form)}
                        className="relative z-10 min-h-11 rounded-full text-[13px] font-semibold transition-colors active:scale-95"
                        style={{
                          color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
                        }}
                      >
                        {formLabel}
                      </button>
                    );
                  })}
                </SlidingSegmentedControl>
                <p className="text-[11.5px] text-ink-tertiary px-0.5">
                  {m.onboarding.bodyViewHint}
                </p>
              </section>
            </div>

            <div className="mt-auto space-y-1.5 pt-0.5">
              <button
                type="button"
                disabled={saving} onClick={() => {
                  if (saving) return;
                  if (initialSetup) iconOptIn.queue(stone, currentIcon, matchIcon);
                  void showReveal();
                }}
                className="w-full h-[52px] rounded-full bg-white text-black text-[16px] font-semibold flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(0,0,0,0.35)] active:scale-[0.985] transition"
              >
                {m.common.next}
                <ArrowRight className="h-5 w-5" />
              </button>

            </div>
          </div>
        )}

        {/* ── 1. WELCOME ── */}
        {current.screen === 'welcome' && (
          <div className="flex-1 flex flex-col justify-between gap-5 [@media(max-height:740px)]:gap-3.5 pt-2 pb-0">
            <div className="space-y-2.5">
              <h1 className="text-[35px] [@media(max-height:700px)]:text-[30px] leading-[1.06] font-bold tracking-[-0.03em] text-white">
                {m.onboarding.welcomeTitleTop}
                <br />
                <span style={{ color: 'var(--app-action)' }}>{m.onboarding.welcomeTitleAccent}</span>
              </h1>
              <p className="text-[15.5px] leading-relaxed text-ink-secondary max-w-[30ch]">
                {m.onboarding.welcomeIntro}
              </p>
            </div>

            <div className="space-y-3">
              {canDismiss && onDismiss && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="w-full h-12 rounded-full border border-white/[0.12] bg-white/[0.06] text-[15px] font-semibold text-white active:scale-[0.985] transition"
                >
                  {isEn ? 'Back to my workout' : 'Zu meinem Training'}
                </button>
              )}

              <button
                type="button"
                onClick={() => go(canResumeGuided ? 'summary' : 'week', 'guided')}
                className="w-full h-[54px] rounded-full bg-white text-black text-[16px] font-semibold flex items-center justify-center gap-2 shadow-[0_10px_30px_rgba(0,0,0,0.35)] active:scale-[0.985] transition"
              >
                {canResumeGuided
                  ? isEn
                    ? 'Resume setup'
                    : 'Einrichtung fortsetzen'
                  : isEn
                    ? 'Find my plan'
                    : 'Plan finden'}
                <ArrowRight className="h-5 w-5" />
              </button>

              <div className="apple-surface rounded-[22px] divide-y divide-white/[0.07] overflow-hidden">
                <button
                  type="button"
                  onClick={() => go('templates')}
                  className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:bg-white/[0.05] transition"
                >
                  <span className="h-9 w-9 rounded-full bg-white/[0.07] flex items-center justify-center shrink-0">
                    <Layers className="h-4 w-4 text-white/90" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold text-white">
                      {isEn ? 'Browse templates' : 'Vorlagen ansehen'}
                    </span>
                    <span className="block text-[12px] text-ink-secondary">
                      {isEn
                        ? '10 proven splits · studio & home plans'
                        : '10 geprüfte Pläne · Studio & Zuhause'}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-ink-tertiary shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => go('edit', 'free')}
                  className="w-full px-4 py-3.5 flex items-center gap-3 text-left active:bg-white/[0.05] transition"
                >
                  <span className="h-9 w-9 rounded-full bg-white/[0.07] flex items-center justify-center shrink-0">
                    <Plus className="h-4 w-4 text-white/90" />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-semibold text-white">
                      {isEn ? 'Build custom plan' : 'Eigenen Plan erstellen'}
                    </span>
                    <span className="block text-[12px] text-ink-secondary">
                      {isEn
                        ? 'Custom exercises & flexible days'
                        : 'Freie Übungswahl & eigene Tage'}
                    </span>
                  </span>
                  <ArrowRight className="h-4 w-4 text-ink-tertiary shrink-0" />
                </button>
              </div>

              <div className="pt-2 flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 text-[14px] font-medium py-2 px-3 rounded-full text-white/85 hover:text-white active:scale-95 transition"
                  style={{ color: 'var(--app-action)' }}
                >
                  <ArchiveRestore className="h-4 w-4" />
                  {m.onboarding.backupLoad}
                </button>
                <OnboardingCsvImport previewMode={previewMode} onKeepOpen={onKeepOpen}
                  onComplete={onComplete} onContinue={() => go('templates')} />

                {!previewMode && <HealthControl onboarding />}
              </div>
            </div>
          </div>
        )}

        {/* ── 2. GUIDED STEP 1: DEINE WOCHE ── */}
        {current.screen === 'week' && (
          <WeekStep
            d={d}
            patch={patch}
            correction={isCorrection}
            isPlanSwitch={canDismiss && !previewMode}
            hasExistingData={hasExistingData}
            onNext={() => {
              if (isCorrection) {
                back();
              } else {
                go('past');
              }
            }}
            onTemplates={() => go('templates')}
            onFree={() => go('edit', 'free')}
          />
        )}

        {/* ── 3. GUIDED STEP 2: ERFAHRUNG, ZIEL & KÖRPERFORM ── */}
        {current.screen === 'past' && (
          <PastStep
            d={d}
            patch={patch}
            correction={isCorrection}
            onNext={() => {
              if (isCorrection) {
                back();
                return;
              }
              if (!isHomeTraining(d)) {
                go('gear');
              } else {
                go('result');
              }
            }}
            onTemplates={() => go('templates')}
            onFree={() => go('edit', 'free')}
          />
        )}

        {/* ── 4. GUIDED STEP 3: AUSSTATTUNG ── */}
        {current.screen === 'gear' && (
          <GearStep
            d={d}
            patch={patch}
            correction={isCorrection}
            onOpenDevice={(id) => setSheet({ type: 'device', id })}
            onNext={() => {
              if (evaluated.pendingConflicts.length > 0) go('replacement');
              else if (isCorrection) back();
              else go('result');
            }}
            onTemplates={() => go('templates')}
            onFree={() => go('edit', 'free')}
          />
        )}

        {/* ── 5. REPLACEMENT ── */}
        {current.screen === 'replacement' && (
          <ReplacementStep
            d={d}
            patch={patch}
            evaluated={evaluated}
            onOpenSwap={(slotId) => setSheet({ type: 'swap', slotId })}
            onCheckGear={() => go('gear')}
            onContinue={() => go(evaluated.issue ? 'summary' : 'result')}
            onTemplates={() => go('templates')}
            onFree={() => go('edit', 'free')}
          />
        )}

        {/* ── 6. SUMMARY ── */}
        {current.screen === 'summary' && (
          <SummaryStep
            d={d}
            evaluated={evaluated}
            patch={patch}
            onEditStyle={() => go('style')}
            onEditWeek={() => go('week')}
            onEditPast={() => go('past')}
            onEditGear={() => go('gear')}
            onContinue={() => go(evaluated.pendingConflicts.length ? 'replacement' : 'result')}
            onTemplates={() => go('templates')}
            onFree={() => go('edit', 'free')}
          />
        )}

        {/* ── 7. TEMPLATES (ALL 10) ── */}
        {current.screen === 'templates' && (
          <div className="space-y-4 pb-6">
            <div>
              <h1 className="text-[28px] font-bold tracking-tight text-white">
                {m.onboarding.templatesTitle}
              </h1>
              <p className="text-[14px] text-ink-secondary mt-1">
                {isEn
                  ? 'Pick a proven plan as your starting point. Every detail remains customizable.'
                  : 'Wähle einen Plan als Ausgangspunkt. Deine Änderungen gelten nur für deine Kopie.'}
              </p>
            </div>
            <div className="space-y-3">
              {(d.bodyForm === 'Weiblich'
                ? ([
                    'glute_three',
                    'glute_four',
                    'home_glute_core',
                    'home_full_body',
                    'upper_lower',
                    'two',
                    'three',
                    'split',
                    'ppl',
                    'ppl_ul',
                  ] as const)
                : templateKeys
              ).map((kind) => {
                const plan = buildTemplatePlan(kind);
                const tplTitle = isEn ? (TEMPLATES_EN[kind]?.[0] ?? plan.name) : plan.name;
                const tplDesc = isEn
                  ? (TEMPLATES_EN[kind]?.[1] ?? templates[kind][1])
                  : templates[kind][1];
                const lvlLabel = isEn ? (LEVEL_EN[plan.level] ?? plan.level) : plan.level;
                const times = plan.units.map(unit => unit.estimatedMinutes);
                const minTime = Math.min(...times);
                const maxTime = Math.max(...times);
                const timeText = `${minTime === maxTime ? minTime : `${minTime}–${maxTime}`} ${isEn ? 'min' : 'Min.'}`;
                return (
                  <section
                    key={kind}
                    className="apple-surface rounded-[22px] p-4 space-y-2.5"
                  >
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
                      {lvlLabel} · {plan.days.length} {isEn ? 'days' : 'Tage'} ·{' '}
                      {isEn ? `~${timeText}` : `ca. ${timeText}`}
                    </div>
                    <h2 className="text-[18px] font-semibold text-white">{tplTitle}</h2>
                    <p className="text-[13px] leading-relaxed text-ink-secondary">
                      {tplDesc}
                    </p>
                    <MotionDetails className="group pt-0.5" summaryClassName="inline-flex items-center gap-1 cursor-pointer list-none text-[12.5px] font-medium text-ink-secondary hover:text-white transition" summary={<>
                        <span className="motion-details-closed">{m.home.showMore}</span>
                        <span className="hidden motion-details-open">{m.home.showLess}</span>
                        <ChevronDown className="h-3.5 w-3.5 transition-transform motion-details-chevron" />
                       </>}>
                      <div className="mt-2.5 pt-2.5 border-t border-white/[0.06] space-y-2">
                        <p className="text-[12px] font-medium text-white/85">
                          {plan.units
                            .map((u) => (isEn ? localizeTemplateText(u.name, 'en') : u.name))
                            .join(' · ')}
                        </p>
                        <p className="text-[11.5px] leading-relaxed text-ink-tertiary">
                          {isEn ? 'Equipment' : 'Ausstattung'}: {equipmentSummaryText(plan)}
                        </p>
                      </div>
                    </MotionDetails>
                    <button
                      type="button"
                      onClick={() => go('result', kind)}
                      className="w-full h-11 rounded-full bg-white/[0.08] border border-white/[0.1] text-[14px] font-semibold text-white active:scale-[0.985] transition mt-1"
                    >
                      {isEn ? 'View template' : 'Vorlage ansehen'}
                    </button>
                </section>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => go('edit', 'free')}
              className="w-full py-2.5 text-[14px] font-medium text-center"
              style={{ color: 'var(--app-action)' }}
            >
              {isEn ? 'Build custom plan' : 'Eigenen Plan erstellen'}
            </button>
          </div>
        )}

        {/* ── 8. RESULT / PREVIEW & ADOPT ── */}
        {current.screen === 'result' && (
          <ResultStep
            d={d}
            evaluated={evaluated}
            stone={stone}
            hasExistingData={hasExistingData}
            saving={saving}
            equipmentText={equipmentSummaryText(evaluated.plan)}
            onOpenLook={onOpenLook}
            onApply={handleApplyPlan}
            onAlternative={selectGuidedAlternative}
            onRestoreRecommendation={alternativeOrigin && d.preferredTemplate ? restoreGuidedRecommendation : undefined}
            onEdit={() => go('edit')}
            onSummary={() => go('summary')}
            onTemplates={() => go('templates')}
            onGear={() => go('gear')}
            onOpenSwap={(slotId) => setSheet({ type: 'swap', slotId })}
            onOpenCardio={(unitCode, editingBlock) =>
              setSheet({ type: 'cardio', unitCode, editingBlock })
            }
          />
        )}

        {/* ── 9. EDITOR (CUSTOMIZE OR FREE PLAN) ── */}
        {current.screen === 'edit' && (
          <EditorStep
            d={d}
            evaluated={evaluated}
            patch={patch}
            onOpenCatalog={(unitIndex) => setSheet({ type: 'catalog', unitIndex })}
            onOpenCustom={(unitIndex) => setSheet({ type: 'custom', unitIndex })}
            onOpenSwap={(slotId) => setSheet({ type: 'swap', slotId })}
            onOpenCardio={(unitCode, editingBlock) =>
              setSheet({ type: 'cardio', unitCode, editingBlock })
            }
            onOpenSummary={() => go('summary')}
            onPreview={() => go('result')}
          />
        )}
      </main>

      {/* ── PORTAL SHEETS ── */}
      {sheet?.type === 'device' && (
        <DeviceDetailSheet
          id={sheet.id}
          d={d}
          patch={patch}
          onSwitchDevice={(nextId) => setSheet({ type: 'device', id: nextId })}
          onClose={() => {
            const needsSwap = evaluated.pendingConflicts.some(
              (c) => !c.unknown && machine(c.id) === sheet.id,
            );
            setSheet(null);
            if (needsSwap) go('replacement');
          }}
        />
      )}

      {sheet?.type === 'swap' && (
        <SwapAlternativeSheet
          slotId={sheet.slotId}
          d={d}
          isReplacementScreen={current.screen === 'replacement'}
          patch={patch}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.type === 'cardio' && (
        <CardioPickerSheet
          open
          onClose={() => setSheet(null)}
          lang={isEn ? 'en' : 'de'}
          modeVariant="plan"
          initialValue={sheet.editingBlock}
          onSave={(payload) => {
            const unitCode = sheet.unitCode;
            const existing = d.cardioByUnit?.[unitCode] ?? [];
            const nextBlock: PlannedCardioBlock = {
              id:
                sheet.editingBlock?.id ??
                `ocb_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              machineId: payload.machineId,
              mode: payload.mode,
              targetMinutes: payload.durationMinutes,
              effort: payload.effort,
              intervals: payload.intervals ? { ...payload.intervals } : undefined,
            };
            const nextList = sheet.editingBlock
              ? existing.map((b) => (b.id === sheet.editingBlock!.id ? nextBlock : b))
              : [...existing, nextBlock];
            patch({
              cardioByUnit: {
                ...(d.cardioByUnit ?? {}),
                [unitCode]: nextList,
              },
            });
          }}
          onDelete={
            sheet.editingBlock
              ? () => {
                  const unitCode = sheet.unitCode;
                  const nextList = (d.cardioByUnit?.[unitCode] ?? []).filter(
                    (b) => b.id !== sheet.editingBlock!.id,
                  );
                  patch({
                    cardioByUnit: {
                      ...(d.cardioByUnit ?? {}),
                      [unitCode]: nextList,
                    },
                  });
                }
              : undefined
          }
        />
      )}

      {sheet?.type === 'catalog' && (
        <CatalogPickerSheet
          d={d}
          unitIndex={sheet.unitIndex}
          patch={patch}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.type === 'custom' && (
        <CustomExerciseSheet
          d={d}
          forSlotId={sheet.forSlotId}
          unitIndex={sheet.unitIndex}
          patch={patch}
          onClose={() => setSheet(null)}
        />
      )}
    </div>
    </>
  );
};

/* ═══════════════════════════════════════════════════════════════
   SHARED UI BUILDING BLOCKS
   ═══════════════════════════════════════════════════════════════ */

function ChoiceGrid<T extends string | number>({
  items,
  value,
  onChange,
  format,
  vertical = false,
}: {
  items: readonly T[];
  value: T | '';
  onChange: (v: T) => void;
  format?: (v: T) => string;
  vertical?: boolean;
}) {
  if (vertical) {
    return (
      <div className="rounded-2xl bg-white/[0.035] divide-y divide-white/[0.06] overflow-hidden">
        {items.map((item) => {
          const active = value === item;
          return (
            <button
              key={String(item)}
              type="button"
              aria-pressed={active}
              onClick={() => { if (!active) { haptics.detent(); onChange(item); } }}
              className="w-full px-3.5 py-3 text-left text-[14px] font-medium flex items-center justify-between gap-2 transition active:bg-white/[0.05]"
              style={{
                backgroundColor: active
                  ? 'rgba(var(--app-action-rgb, 126, 178, 232), 0.14)'
                  : 'transparent',
                color: active ? '#ffffff' : 'rgba(255, 255, 255, 0.78)',
              }}
            >
              <span>{format ? format(item) : String(item)}</span>
              {active && (
                <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--app-action)' }} />
              )}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className="grid gap-1 rounded-2xl bg-white/[0.045] p-1"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const active = value === item;
        return (
          <button
            key={String(item)}
            type="button"
            aria-pressed={active}
            onClick={() => { if (!active) { haptics.detent(); onChange(item); } }}
            className="h-11 rounded-xl px-1.5 text-[13.5px] font-semibold tabular-nums truncate transition active:scale-[0.97]"
            style={{
              backgroundColor: active ? 'var(--app-action)' : 'transparent',
              color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
            }}
          >
            {format ? format(item) : String(item)}
          </button>
        );
      })}
    </div>
  );
}

function WeekdayPicker({
  d,
  patch,
}: {
  d: OnboardingDraft;
  patch: (u: Partial<OnboardingDraft>) => void;
}) {
  const { language } = useI18n();
  const isEn = language === 'en';
  const proposed = d.frequency > 0 ? examples[Math.min(6, d.frequency - 1)] : undefined;
  const note = d.days.length >= 2 ? recoveryNotice(d.days, d.kind) : null;

  return (
    <section className="space-y-2.5">
      <div className="flex items-baseline justify-between">
        <h3 className="text-[13.5px] font-semibold text-white">
          {isEn ? 'Training days' : 'Trainingstage'}
        </h3>
        {d.kind === 'free' ? (
          <span className="text-[12px] text-ink-secondary tabular-nums">
            {d.days.length > 0
              ? isEn
                ? `${d.days.length}× per week`
                : `${d.days.length}× pro Woche`
              : isEn
                ? 'Pick days'
                : 'Tage wählen'}
          </span>
        ) : (
          d.kind === 'guided' && (
            <span className="text-[12px] text-ink-tertiary">
              {isEn ? 'Optional' : 'Optional'}
            </span>
          )
        )}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {weekdays.map((label, idx) => {
          const active = d.days.includes(idx);
          return (
            <button
              key={label}
              type="button"
              aria-pressed={active}
              onClick={() => {
                haptics.detent();
                const next = toggleItem(d.days, idx).sort((a, b) => a - b);
                patch(d.kind === 'free' ? { days: next, frequency: next.length } : { days: next });
              }}
              className="h-11 w-full rounded-full text-[13px] font-semibold transition active:scale-90"
              style={{
                backgroundColor: active ? 'var(--app-action)' : 'rgba(255, 255, 255, 0.06)',
                color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.72)',
              }}
            >
              {isEn ? WEEKDAYS_EN[idx] : label}
            </button>
          );
        })}
      </div>

      {note && (
        <div
          role="status"
          className="border-l-2 pl-3 py-0.5 text-[12px] leading-relaxed text-ink-secondary"
          style={{ borderColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.55)' }}
        >
          <strong className="text-white/90 font-medium">
            {isEn
              ? note.title === 'Drei Tage in Folge'
                ? 'Three days in a row'
                : 'Back-to-back days'
              : note.title}{' '}
            ·{' '}
          </strong>
          {isEn ? note.bodyEn : note.body}
        </div>
      )}

      {d.kind !== 'free' && d.days.length > 0 && d.frequency > 0 && d.days.length !== d.frequency && (
        <p className="text-[12px] text-status-warn/90">
          {isEn
            ? `You selected ${d.days.length} of ${d.frequency} days. Adjust your selection or weekly frequency.`
            : `Du hast ${d.days.length} von ${d.frequency} Tagen gewählt. Passe die Auswahl oder die Häufigkeit an.`}
        </p>
      )}

      {d.kind !== 'free' && proposed && d.days.length === 0 && (
        <button
          type="button"
          onClick={() => { haptics.detent(); patch({ days: [...proposed] }); }}
          className="w-full h-10 rounded-full border border-white/[0.1] bg-white/[0.05] text-[13px] font-medium text-white/90 active:scale-[0.985] transition"
        >
          {isEn
            ? `Use ${formatDayList(proposed, true)}`
            : `${dayText(proposed)} übernehmen`}
        </button>
      )}
    </section>
  );
}

function ExtraKitSection({
  d,
  patch,
  homeOnly = false,
}: {
  d: OnboardingDraft;
  patch: (u: Partial<OnboardingDraft>) => void;
  homeOnly?: boolean;
}) {
  const { language } = useI18n();
  const isEn = language === 'en';
  const homeLabels: Record<string, string> = { dumbbells: 'Dumbbells', bands: 'Resistance bands', bench: 'Bench', pullup: 'Pull-up bar', barbell: 'Barbell', rack: 'Rack' };
  const [name, setName] = useState('');
  const trimmed = name.trim().slice(0, 72);

  const renderChip = (key: string) => {
    const active = d.kit.includes(key);
    return (
      <button
        key={key}
        type="button"
        aria-pressed={active}
        onClick={() => { haptics.detent(); patch({ kit: toggleItem(d.kit, key) }); }}
        className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-medium transition active:scale-95"
        style={{
          backgroundColor: active
            ? 'rgba(var(--app-action-rgb, 10, 132, 255), 0.18)'
            : 'rgba(255, 255, 255, 0.05)',
          border: active
            ? '1px solid rgba(var(--app-action-rgb, 10, 132, 255), 0.5)'
            : '1px solid rgba(255, 255, 255, 0.08)',
          color: active ? '#ffffff' : 'rgba(255, 255, 255, 0.8)',
        }}
      >
        {active ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
        {isEn && homeOnly ? homeLabels[key] : Object.hasOwn(kitLabels, key) ? kitLabels[key] : key}
      </button>
    );
  };

  if (homeOnly) return (
    <section className="space-y-2.5">
      <h3 className="text-[14px] font-semibold text-white">{isEn ? 'Equipment at home' : 'Ausstattung zu Hause'}</h3>
      <div className="flex flex-wrap gap-1.5">{homeEquipmentKeys.map(renderChip)}</div>
      <p className="text-[12px] text-ink-secondary">{isEn ? 'Bodyweight is always included. Select any equipment you have.' : 'Körpergewicht ist immer dabei. Wähle die Geräte, die dir zur Verfügung stehen.'}</p>
    </section>
  );
  return (
    <div className="space-y-4">
      {extraGearGroups.map((group) => (
        <div key={group.title} className="space-y-2">
          <h4 className="text-[12px] font-semibold uppercase tracking-wider text-ink-tertiary">
            {group.title}
          </h4>
          <div className="flex flex-wrap gap-1.5">
            {Object.keys(group.items).map(renderChip)}
          </div>
        </div>
      ))}
      <div className="space-y-2">
        <h4 className="text-[12px] font-semibold uppercase tracking-wider text-ink-tertiary">
          Eigenes Gerät
        </h4>
        <div className="flex flex-wrap gap-1.5">
          {d.kit.filter((id) => !Object.hasOwn(kitLabels, id)).map(renderChip)}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (trimmed && !d.kit.includes(trimmed)) {
              patch({ kit: [...d.kit, trimmed] });
              setName('');
            }
          }}
        >
          <input
            type="text"
            value={name}
            maxLength={54}
            onChange={(e) => setName(e.target.value)}
            placeholder="Gerätename"
            aria-label="Gerätename"
            className="flex-1 rounded-xl bg-white/[0.06] border border-white/[0.09] px-3 py-2 text-[16px] text-white placeholder:text-ink-tertiary"
          />
          <button
            type="submit"
            disabled={!trimmed || d.kit.includes(trimmed)}
            aria-label="Gerät hinzufügen"
            className="h-11 w-11 rounded-xl bg-white/[0.09] border border-white/[0.1] flex items-center justify-center text-white disabled:opacity-35"
          >
            <Plus className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}

function AltPathLinks({
  onTemplates,
  onFree,
}: {
  onTemplates: () => void;
  onFree: () => void;
}) {
  const { language } = useI18n();
  const isEn = language === 'en';
  return (
    <div className="flex items-center justify-center gap-5 pt-1 text-[13px] font-medium text-ink-secondary">
      <button type="button" onClick={onTemplates} className="hover:text-white transition">
        {isEn ? 'Browse templates' : 'Vorlagen ansehen'}
      </button>
      <span className="text-white/20">·</span>
      <button type="button" onClick={onFree} className="hover:text-white transition">
        {isEn ? 'Build custom plan' : 'Eigenen Plan erstellen'}
      </button>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   STEP SCREENS
   ═══════════════════════════════════════════════════════════════ */

function WeekStep({
  d,
  patch,
  correction,
  isPlanSwitch = false,
  hasExistingData = false,
  onNext,
  onTemplates,
  onFree,
}: {
  d: OnboardingDraft;
  patch: (u: Partial<OnboardingDraft>) => void;
  correction: boolean;
  isPlanSwitch?: boolean;
  hasExistingData?: boolean;
  onNext: () => void;
  onTemplates: () => void;
  onFree: () => void;
}) {
  const rawIssue = weekProblem(d);
  const { language } = useI18n();
  const isEn = language === 'en';
  const issue = translateIssue(rawIssue, isEn);
  const home = isHomeTraining(d);

  return (
    <div className="space-y-4 pb-6">
      <div className="space-y-2.5">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight text-white">
            {isPlanSwitch
              ? isEn
                ? 'Find your new plan'
                : 'Neuen Plan finden'
              : isEn
                ? 'Your week'
                : 'Deine Woche'}
          </h1>
          <p className="text-[14px] text-ink-secondary mt-1">
            {isPlanSwitch && hasExistingData
              ? isEn
                ? 'Your workout history, records, and saved working weights carry over automatically.'
                : 'Dein Verlauf, deine Rekorde und gespeicherten Arbeitsgewichte bleiben erhalten.'
              : isEn
                ? 'Train at home or at the gym, 2–6 days a week.'
                : 'Trainiere zu Hause oder im Studio, zwei bis sechs Tage pro Woche.'}
          </p>
        </div>

        {isPlanSwitch && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <button
              type="button"
              onClick={onTemplates}
              className="h-10 rounded-full bg-white/[0.06] border border-white/[0.10] px-3.5 text-[12.5px] font-semibold text-white/90 inline-flex items-center justify-center gap-1.5 active:bg-white/[0.12] active:scale-[0.98] transition"
            >
              <Layers className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
              {isEn ? '10 templates' : '10 Vorlagen'}
            </button>
            <button
              type="button"
              onClick={onFree}
              className="h-10 rounded-full bg-white/[0.06] border border-white/[0.10] px-3.5 text-[12.5px] font-semibold text-white/90 inline-flex items-center justify-center gap-1.5 active:bg-white/[0.12] active:scale-[0.98] transition"
            >
              <Plus className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
              {isEn ? 'Custom plan' : 'Eigener Plan'}
            </button>
          </div>
        )}
      </div>

      <div className="apple-surface rounded-[22px] p-4 space-y-5">
        <section className="space-y-2.5">
          <h3 className="text-[14px] font-semibold text-white">
            {isEn ? 'Where do you train?' : 'Wo trainierst du?'}
          </h3>
          <ChoiceGrid
            items={places}
            value={d.place}
            format={(p) => (isEn ? (PLACES_EN[p] ?? p) : p)}
            onChange={(place) => patch({ place })}
          />
          {d.place === places[2] && (
            <div className="pt-2 space-y-2">
              <h4 className="text-[13px] font-medium text-ink-secondary">
                {isEn
                  ? 'Can you do all planned sessions at the gym?'
                  : 'Kannst du alle geplanten Einheiten im Studio machen?'}
              </h4>
              <ChoiceGrid
                items={['Ja', 'Nein'] as const}
                value={d.studio}
                format={(v) => (isEn ? (v === 'Ja' ? 'Yes' : 'No') : v)}
                onChange={(studio) => patch({ studio })}
              />
            </div>
          )}
        </section>

        <section className="space-y-2.5">
          <h3 className="text-[14px] font-semibold text-white">
            {isEn ? 'How many days per week?' : 'Wie oft pro Woche?'}
          </h3>
          <ChoiceGrid
            items={[2, 3, 4, 5, 6] as const}
            value={d.frequency || ''}
            format={(n) => String(n)}
            onChange={(frequency) => patch({ frequency })}
          />
        </section>

        <section className="space-y-2.5">
          <h3 className="text-[14px] font-semibold text-white">
            {isEn ? 'Minutes per session' : 'Minuten pro Einheit'}
          </h3>
          <ChoiceGrid
            items={minutes}
            value={d.duration || ''}
            format={(n) => (n === 90 ? '90+' : String(n))}
            onChange={(duration) => patch({ duration })}
          />
        </section>

        {home && <ExtraKitSection d={d} patch={patch} homeOnly />}
        <WeekdayPicker d={d} patch={patch} />

        <PreferredFreeDaysDetails
          className="rounded-2xl bg-white/[0.035]"
          value={d.preferredFreeWeekdays}
          isEn={isEn}
          title={isEn ? 'Preferred free' : 'Bevorzugt frei'}
          badge={isEn ? 'Optional' : 'Optional'}
          hint={
            isEn
              ? 'Kept free when shifting whenever possible. Change later under “Plan week” or Settings.'
              : 'Werden beim Verschieben möglichst freigehalten. Später jederzeit unter „Woche planen“ & in den Einstellungen änderbar.'
          }
          onChange={(next) => patch({ preferredFreeWeekdays: next })}
        />
      </div>

      {issue && d.days.length > 0 && (
        <p className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-status-warn/90">{issue}</p>
      )}

      <button
        type="button"
        disabled={Boolean(rawIssue)}
        onClick={onNext}
        className="w-full h-[52px] rounded-full bg-white text-black text-[16px] font-semibold disabled:opacity-35 active:scale-[0.985] transition"
      >
        {correction
            ? isEn
              ? 'Done'
              : 'Fertig'
            : isEn
              ? 'Next'
              : 'Weiter'}
      </button>

      {!isPlanSwitch && (
        <AltPathLinks onTemplates={onTemplates} onFree={onFree} />
      )}
    </div>
  );
}

function PastStep({
  d,
  patch,
  correction,
  onNext,
  onTemplates,
  onFree,
}: {
  d: OnboardingDraft;
  patch: (u: Partial<OnboardingDraft>) => void;
  correction: boolean;
  onNext: () => void;
  onTemplates: () => void;
  onFree: () => void;
}) {
  const { m, language } = useI18n();
  const isEn = language === 'en';
  return (
    <div className="space-y-5 pb-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-white">
          {isEn ? 'Experience & goal' : 'Dein bisheriges Training'}
        </h1>
        <p className="text-[14px] text-ink-secondary mt-1">
          {isEn
            ? 'Sets your starting volume, exercise selection, and recommended split.'
            : 'Danach richten sich Satzanzahl, Übungsauswahl und Plan-Vorschlag.'}
        </p>
      </div>

      <div className="apple-surface rounded-[22px] p-4 space-y-5">
        <section className="space-y-2.5">
          <h3 className="text-[14px] font-semibold text-white">
            {isEn ? 'How have you been training lately?' : 'Wie hast du zuletzt trainiert?'}
          </h3>
          <ChoiceGrid
            vertical
            items={practice}
            value={d.experience}
            format={(v) => (isEn ? (PRACTICE_EN[v] ?? v) : v)}
            onChange={(experience) => patch({ experience })}
          />
        </section>

        <section className="space-y-2.5">
          <h3 className="text-[14px] font-semibold text-white">
            {isEn ? 'Your primary goal' : 'Dein Ziel'}
          </h3>
          <ChoiceGrid
            vertical
            items={goals}
            value={d.goal}
            format={(v) => (isEn ? (GOALS_EN[v] ?? v) : v)}
            onChange={(goal) => patch({ goal })}
          />
        </section>
      </div>

      <button
        type="button"
        disabled={!d.experience}
        onClick={onNext}
        className="w-full h-[52px] rounded-full bg-white text-black text-[16px] font-semibold disabled:opacity-35 active:scale-[0.985] transition"
      >
        {correction ? m.common.done : m.common.next}
      </button>

      <AltPathLinks onTemplates={onTemplates} onFree={onFree} />
    </div>
  );
}

function GearStep({
  d,
  patch,
  correction,
  onOpenDevice,
  onNext,
  onTemplates,
  onFree,
}: {
  d: OnboardingDraft;
  patch: (u: Partial<OnboardingDraft>) => void;
  correction: boolean;
  onOpenDevice: (id: string) => void;
  onNext: () => void;
  onTemplates: () => void;
  onFree: () => void;
}) {
  const { m, language } = useI18n();
  const isEn = language === 'en';
  const templatePlan = guidedBasePlan(d);
  const templateKeysForGear = requiredStudioGear(templatePlan);
  const { pendingConflicts: conflicts } = evaluateDraft(d);

  // Opt-out principle: automatically seed all required plan machines as available on entry
  useEffect(() => {
    if (templateKeysForGear.length === 0) return;
    const missingKeys = templateKeysForGear.filter((k) => !d.available[k]);
    if (missingKeys.length > 0) {
      patch({
        available: {
          ...d.available,
          ...Object.fromEntries(missingKeys.map((k) => [k, 'Vorhanden' as EquipmentStatus])),
        },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateKeysForGear.join('|')]);

  const slotIdsForDevice = (devKey: string) =>
    templatePlan.units
      .flatMap((u) => u.slots)
      .filter((s) => machine(s.primaryExerciseId) === devKey)
      .map((s) => s.slotId);

  const hasRealConflict = conflicts.some((c) => !c.unknown);

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-white">
          {isEn ? 'Does your gym have these?' : 'Steht alles in deinem Studio?'}
        </h1>
        <p className="text-[14px] text-ink-secondary mt-1">
          {isEn
            ? 'All preselected. Tap a station to swap it or check later.'
            : 'Alle vorausgewählt. Tippe zum Tauschen oder späteren Klären.'}
        </p>
      </div>

      <section className="apple-surface rounded-[20px] p-4 space-y-2.5">
        <h3 className="text-[14px] font-semibold text-white">{isEn ? 'Available equipment' : 'Verfügbare Ausstattung'}</h3>
        <div className="flex flex-wrap gap-1.5">
          {studioEquipmentKeys.map((key) => {
            const labels: Record<string, [string, string]> = {
              machine: ['Studio-Geräte', 'Machines'], cable: ['Kabelzug', 'Cable'], dumbbells: ['Kurzhanteln', 'Dumbbells'],
              barbell: ['Langhantel', 'Barbell'], bench: ['Hantelbank', 'Bench'], rack: ['Rack', 'Rack'], pullup: ['Klimmzugstange', 'Pull-up bar'],
            };
            const active = !['Fehlt', 'Passt für mich nicht'].includes(d.available[key]);
            return (
              <button key={key} type="button" aria-pressed={active} onClick={() => {
                haptics.detent(); patch({ available: { ...d.available, [key]: active ? 'Fehlt' : 'Vorhanden' } });
              }} className={`h-9 rounded-full px-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium border transition active:scale-95 ${active ? 'bg-white/[0.09] border-white/[0.15] text-white' : 'bg-white/[0.025] border-white/[0.06] text-ink-secondary'}`}>
                {active ? <Check className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} /> : <Plus className="h-3.5 w-3.5" />}
                {labels[key][isEn ? 1 : 0]}
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-2.5">
        {templateKeysForGear.map((key) => {
          const matchingSlots = slotIdsForDevice(key);
          const isSwapped = matchingSlots.some((sid) => Boolean(d.swaps[sid]));
          const status = d.available[key];
          const later = status === 'Unsicher';
          const missing = !isSwapped && !equipmentFits(d, key);
          const Icon = later || missing ? Minus : isSwapped ? ArrowLeftRight : Check;
          const label = later ? (isEn ? 'Check later' : 'Später klären')
            : missing ? (isEn ? 'Missing' : 'Fehlt') : isSwapped ? (isEn ? 'Swapped' : 'Getauscht')
              : (isEn ? 'Selected' : 'Aktiv');
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                haptics.detent();
                onOpenDevice(key);
              }}
              className="apple-surface rounded-[20px] p-2.5 text-left flex flex-col gap-2 active:scale-[0.97] transition-transform border border-white/[0.08]"
            >
              <div className="relative w-full">
                <MachineDiagram id={key} compact />
                <span className="absolute right-2 top-1.5 inline-flex items-center gap-1 text-[11px] font-medium"
                  style={{ color: later || missing ? 'rgba(255,255,255,.7)' : isSwapped ? '#fff' : 'var(--app-action)' }}>
                  <Icon size={13} strokeWidth={2} aria-hidden />{label}
                </span>
              </div>
              <span className="px-0.5 pb-0.5 text-[13px] font-medium text-white leading-snug line-clamp-2">
                {isEn ? (GEAR_EN[key]?.[0] ?? gear[key][0]) : gear[key][0]}
              </span>
            </button>
          );
        })}
      </div>

      <button
        type="button"
        onClick={onNext}
        className="w-full h-[52px] rounded-full bg-white text-black text-[16px] font-semibold active:scale-[0.985] transition"
      >
        {hasRealConflict
          ? isEn
            ? 'Pick replacement'
            : 'Ersatz wählen'
          : correction
            ? m.common.done
            : isEn
              ? 'View plan'
              : 'Plan ansehen'}
      </button>

      <AltPathLinks onTemplates={onTemplates} onFree={onFree} />
    </div>
  );
}

function ReplacementStep({
  d,
  patch,
  evaluated,
  onOpenSwap,
  onCheckGear,
  onContinue,
  onTemplates,
  onFree,
}: {
  d: OnboardingDraft;
  patch: (u: Partial<OnboardingDraft>) => void;
  evaluated: ReturnType<typeof evaluateDraft>;
  onOpenSwap: (slotId: string) => void;
  onCheckGear: () => void;
  onContinue: () => void;
  onTemplates: () => void;
  onFree: () => void;
}) {
  const { pendingConflicts: conflicts, changes, issue } = evaluated;
  const known = conflicts.filter((c) => !c.unknown);
  const grouped = known.filter((c, i) => known.findIndex((x) => x.id === c.id) === i);
  const hasUnknown = conflicts.some((c) => c.unknown);

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-white">
          Kurz Ersatz wählen
        </h1>
        <p className="text-[14px] text-ink-secondary mt-1" role="status">
          {!conflicts.length
            ? 'Alle betroffenen Übungen sind geklärt.'
            : `Für ${conflicts.length} ${
                conflicts.length === 1 ? 'fehlendes Gerät' : 'fehlende Geräte'
              } brauchst du eine Alternative. Danach geht es direkt weiter.`}
        </p>
      </div>

      {grouped.map((c) => (
        <section key={c.id} className="apple-surface rounded-[22px] p-4 space-y-2.5">
          <div className="text-[12px] text-ink-tertiary">
            {known
              .filter((x) => x.id === c.id)
              .map((x) => x.key)
              .join(' · ')}{' '}
            · {gear[machine(c.id)]?.[0] ?? c.id}
          </div>
          <h2 className="text-[17px] font-semibold text-white">{exercise(c.id).name}</h2>
          <button
            type="button"
            onClick={() => onOpenSwap(c.key)}
            className="w-full h-11 rounded-full bg-white text-black text-[14px] font-semibold active:scale-[0.985] transition"
          >
            Alternative wählen
            {c.options.length === 1 ? ` · ${gear[machine(c.options[0])]?.[0] ?? ''}` : ''}
          </button>
          <button
            type="button"
            onClick={() =>
              patch({
                available: { ...d.available, [machine(c.id)]: 'Unsicher' },
              })
            }
            className="w-full h-10 rounded-full border border-white/[0.12] bg-white/[0.06] text-[13px] font-semibold text-white active:scale-[0.985] transition"
          >
            Übung vorerst behalten
          </button>
        </section>
      ))}

      {changes.length > 0 && (
        <div className="apple-surface rounded-[20px] divide-y divide-white/[0.06]">
          {changes.map((c) => (
            <button
              key={c.key}
              type="button"
              onClick={() => onOpenSwap(c.key)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left"
            >
              <span className="text-[14px] font-medium text-white">{exercise(c.to).name}</span>
              <span className="text-[12px] text-accent-green font-semibold">{c.key} ✓</span>
            </button>
          ))}
        </div>
      )}

      {hasUnknown && (
        <p className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-ink-secondary">
          Gerät noch offen:{' '}
          {[
            ...new Set(
              conflicts
                .filter((c) => c.unknown)
                .map((c) => gear[machine(c.id)]?.[0] ?? c.id),
            ),
          ].join(', ')}
        </p>
      )}

      {!conflicts.length && (
        <button
          type="button"
          onClick={onContinue}
          className="w-full h-[52px] rounded-full bg-white text-black text-[16px] font-semibold active:scale-[0.985] transition"
        >
          {issue ? 'Angaben prüfen' : 'Weiter'}
        </button>
      )}

      <button
        type="button"
        onClick={onCheckGear}
        className="w-full h-11 rounded-full border border-white/[0.12] bg-white/[0.06] text-[14px] font-semibold text-white"
      >
        Ausstattung prüfen
      </button>

      {conflicts.length > 0 && <AltPathLinks onTemplates={onTemplates} onFree={onFree} />}
    </div>
  );
}

function SummaryStep({
  d,
  evaluated,
  patch,
  onEditStyle,
  onEditWeek,
  onEditPast,
  onEditGear,
  onContinue,
  onTemplates,
  onFree,
}: {
  d: OnboardingDraft;
  evaluated: ReturnType<typeof evaluateDraft>;
  patch: (u: Partial<OnboardingDraft>) => void;
  onEditStyle: () => void;
  onEditWeek: () => void;
  onEditPast: () => void;
  onEditGear: () => void;
  onContinue: () => void;
  onTemplates: () => void;
  onFree: () => void;
}) {
  const { m, language } = useI18n();
  const isEn = language === 'en';
  const { pendingConflicts: conflicts } = evaluated;
  const rawProblem = weekProblem(d);
  const problem = translateIssue(rawProblem, isEn);
  const devices = requiredStudioGear(guidedBasePlan(d));
  const proposed = d.frequency > 0 ? examples[Math.min(6, d.frequency - 1)] : undefined;
  const expIdx = (practice as readonly string[]).indexOf(d.experience);
  const expShort = isEn
    ? (['Starter', 'Returning', 'Consistent', 'Not sure'][expIdx] ?? 'Open')
    : (['Einstieg', 'Nach Pause', 'Regelmäßig', 'Unsicher'][expIdx] ?? 'Offen');

  const summaryRows: Array<{ title: string; info: string; onClick: () => void }> = [
    {
      title: isEn ? 'Location' : 'Trainingsort',
      info: d.place ? (isEn ? (PLACES_EN[d.place] ?? d.place) : d.place) : isEn ? 'Open' : 'Offen',
      onClick: onEditWeek,
    },
    {
      title: isEn ? 'Per week' : 'Pro Woche',
      info: d.frequency ? `${d.frequency}×` : isEn ? 'Open' : 'Offen',
      onClick: onEditWeek,
    },
    {
      title: isEn ? 'Days' : 'Tage',
      info: formatDayList(evaluated.plan.days, isEn) || (isEn ? 'Open' : 'Offen'),
      onClick: onEditWeek,
    },
    {
      title: isEn ? 'Duration' : 'Dauer',
      info: d.duration
        ? `${d.duration}${d.duration === 90 ? '+' : ''} ${m.common.minShort}`
        : isEn
          ? 'Open'
          : 'Offen',
      onClick: onEditWeek,
    },
    { title: isEn ? 'Experience' : 'Erfahrung', info: expShort, onClick: onEditPast },
    {
      title: isEn ? 'Goal' : 'Ziel',
      info: isEn ? (GOALS_EN[d.goal] ?? d.goal) : d.goal,
      onClick: onEditPast,
    },
    {
      title: isEn ? '3D body view' : '3D-Körperform',
      info: isEn
        ? ({ Männlich: 'Male', Weiblich: 'Female', Divers: 'Diverse' }[d.bodyForm] ?? d.bodyForm)
        : d.bodyForm,
      onClick: onEditStyle,
    },
  ];

  if (!rawProblem && isHomeTraining(d)) {
    summaryRows.push({ title: isEn ? 'Equipment' : 'Ausstattung', info: d.kit.length ? `${d.kit.length} ${isEn ? 'selected' : 'ausgewählt'}` : isEn ? 'Bodyweight' : 'Körpergewicht', onClick: onEditWeek });
  } else if (!rawProblem && devices.length > 0) {
    summaryRows.push({
      title: isEn ? 'Equipment' : 'Ausstattung',
      info: isEn ? `${devices.length} stations` : `${devices.length} Stationen`,
      onClick: onEditGear,
    });
  }

  return (
    <div className="space-y-4 pb-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight text-white">
          {isEn ? 'Your setup' : 'Deine Angaben'}
        </h1>
        <p className="text-[14px] text-ink-secondary mt-1">
          {isEn ? 'Tap any row to change it.' : 'Tippe auf eine Angabe, um sie zu ändern.'}
        </p>
      </div>

      <div className="apple-surface rounded-[22px] divide-y divide-white/[0.06]">
        {summaryRows.map((row) => (
          <button
            key={row.title}
            type="button"
            onClick={row.onClick}
            className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left active:bg-white/[0.04] transition"
          >
            <span className="text-[14px] font-medium text-white shrink-0">{row.title}</span>
            <span className="flex items-center gap-1.5 min-w-0 text-[13px] text-ink-secondary">
              <span className="truncate">{row.info}</span>
              <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
            </span>
          </button>
        ))}
      </div>

      {!problem && d.days.length === 0 && proposed && (
        <button
          type="button"
          onClick={() => { haptics.detent(); patch({ days: [...proposed] }); }}
          className="w-full h-11 rounded-full border border-white/[0.12] bg-white/[0.06] text-[14px] font-semibold text-white"
        >
          {isEn ? `Use ${formatDayList(proposed, true)}` : `Vorschlag bestätigen · ${dayText(proposed)}`}
        </button>
      )}

      {problem ? (
        <p className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-status-warn/90">
          {problem}
        </p>
      ) : !d.experience ? (
        <p className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-status-warn/90">
          {isEn ? 'Choose your training experience.' : 'Wähle unter „Erfahrung“, wie du zuletzt trainiert hast.'}
        </p>
      ) : (
        conflicts.length > 0 && (
          <p className="rounded-2xl border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-[13px] text-ink-secondary">
            Im nächsten Schritt prüfen wir, für welche Übungen es Alternativen gibt.
          </p>
        )
      )}

      <button
        type="button"
        disabled={Boolean(rawProblem) || !d.experience}
        onClick={onContinue}
        className="w-full h-[52px] rounded-full bg-white text-black text-[16px] font-semibold disabled:opacity-35 active:scale-[0.985] transition"
      >
        {conflicts.some((c) => !c.unknown)
          ? isEn
            ? 'Pick replacement'
            : 'Ersatz wählen'
          : isEn
            ? 'View recommended plan'
            : 'Trainingsplan finden'}
      </button>

      <AltPathLinks onTemplates={onTemplates} onFree={onFree} />
    </div>
  );
}

function UnitAccordion({
  unit,
  d,
  editable = false,
  conflicts = [],
  onOpenSwap,
}: {
  unit: OnboardingUnit;
  d: OnboardingDraft;
  editable?: boolean;
  conflicts?: Array<{ key: string }>;
  onOpenSwap?: (slotId: string) => void;
}) {
  const { m, language } = useI18n();
  const isEn = language === 'en';
  const unitTitle = editable
    ? `${m.common.exercises} (${unit.slots.length})`
    : isEn
      ? localizeTemplateText(unit.name, 'en')
      : unit.name;
  const unitTime = isEn ? unit.time.replace('Min.', 'min') : unit.time;
  return (
    <MotionDetails className="group" summaryClassName="px-4 py-3.5 flex items-center justify-between gap-2 cursor-pointer list-none w-full" summary={<>
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold text-white">
            {unitTitle}
          </span>
          <span className="block text-[12px] text-ink-secondary tabular-nums">
            {totalSetsOf(unit)} {m.common.setPlural} · {unitTime}
          </span>
        </span>
        <ChevronDown className="h-4 w-4 text-ink-tertiary shrink-0 transition-transform motion-details-chevron" />
       </>}>
      <div className="border-t border-white/[0.06]">
        {editable ? (
          <p className="px-4 pt-2.5 pb-1.5 text-[11.5px] text-ink-tertiary">
            {isEn ? 'Tap any exercise to swap it.' : 'Tippe auf eine Übung zum Tauschen.'}
          </p>
        ) : (
          <p className="px-4 pt-2.5 pb-1.5 text-[11px] text-ink-tertiary">
            {[
              ...new Set(
                unit.slots.map(
                  (slot) => describeExerciseLocalized(d, slot.primaryExerciseId, isEn).muscle,
                ),
              ),
            ].join(' · ')}
          </p>
        )}
        <div className="divide-y divide-white/[0.05]">
          {unit.slots.map((slot, i) => {
            const customMeta = exerciseDetail(d, slot.primaryExerciseId);
            const exDesc = describeExerciseLocalized(d, slot.primaryExerciseId, isEn);
            const metaLine = customMeta
              ? `${slotPrescription(d, slot)} · ${customMeta} · ${slot.restSeconds} s`
              : `${slotPrescription(d, slot)} ${m.common.repsShort} · ${slot.restSeconds} s`;
            const isSwapped = Boolean(d.swaps[slot.slotId]);
            const isConflict = conflicts.some((c) => c.key === slot.slotId);
            const rowContent = (
              <>
                <span className="w-4 text-[12px] text-ink-tertiary tabular-nums shrink-0">
                  {i + 1}
                </span>
                <div className="flex-1 min-w-0">
                  {isConflict && (
                    <span className="block text-[11px] font-semibold text-status-warn">
                      {isEn ? 'Pending' : 'Noch offen'}
                    </span>
                  )}
                  <span className="block text-[13.5px] font-medium text-white leading-snug">
                    {exDesc.name}
                  </span>
                  <span className="block text-[12px] text-ink-secondary tabular-nums mt-0.5">
                    {metaLine}
                    {isSwapped && (
                      <span style={{ color: 'var(--app-action)' }}>
                        {' '}
                        · {isEn ? 'swapped' : 'getauscht'}
                      </span>
                    )}
                  </span>
                  {slot.supersetWithNext && (
                    <span className="block text-[11px] text-ink-tertiary mt-0.5">
                      {isEn ? 'Superset with next exercise' : 'Supersatz mit der nächsten Übung'}
                    </span>
                  )}
                </div>
                {editable && onOpenSwap && (
                  <span
                    aria-hidden="true"
                    className="h-8 w-8 rounded-full bg-white/[0.06] flex items-center justify-center shrink-0"
                  >
                    <ArrowLeftRight
                      className="h-3.5 w-3.5"
                      style={{ color: isSwapped ? 'var(--app-action)' : 'rgba(255,255,255,0.72)' }}
                    />
                  </span>
                )}
              </>
            );

            if (editable && onOpenSwap) {
              return (
                <button
                  key={slot.slotId}
                  type="button"
                  onClick={() => onOpenSwap(slot.slotId)}
                  aria-label={isEn ? `Swap ${exDesc.name}` : `${exDesc.name} tauschen`}
                  className="w-full px-4 py-3 flex items-center gap-3 text-left active:bg-white/[0.04] transition"
                >
                  {rowContent}
                </button>
              );
            }

            return (
              <div key={slot.slotId} className="px-4 py-2.5 flex items-center gap-3">
                {rowContent}
              </div>
            );
          })}
        </div>
      </div>
    </MotionDetails>
  );
}

function ResultStep({
  d,
  evaluated,
  stone,
  hasExistingData,
  saving,
  onOpenLook,
  onApply,
  onAlternative,
  onRestoreRecommendation,
  onEdit,
  onSummary,
  onTemplates,
  onGear,
  onOpenSwap,
  onOpenCardio,
}: {
  d: OnboardingDraft;
  evaluated: ReturnType<typeof evaluateDraft>;
  stone: StoneTheme;
  hasExistingData: boolean;
  saving: boolean;
  equipmentText: string;
  onOpenLook: () => void;
  onApply: () => void;
  onAlternative: (key: TemplateKey) => void;
  onRestoreRecommendation?: () => void;
  onEdit: () => void;
  onSummary: () => void;
  onTemplates: () => void;
  onGear: () => void;
  onOpenSwap: (slotId: string) => void;
  onOpenCardio: (unitCode: string, editingBlock?: PlannedCardioBlock) => void;
}) {
  const { language } = useI18n();
  const isEn = language === 'en';
  const { plan, issue: rawIssue, ready, pendingConflicts: conflicts, changes, caution, recommended, resolvedKind, recommendationSource, curatedAlternatives } = evaluated;
  const issue = translateIssue(rawIssue, isEn);
  const guided = d.kind === 'guided';
  const free = d.kind === 'free';
  const sessionMinutes = plan.units.map((entry) => entry.estimatedMinutes);
  const shortest = Math.min(...sessionMinutes);
  const longest = Math.max(...sessionMinutes);
  const timeRange = shortest === longest ? String(shortest) : `${shortest}–${longest}`;
  const upcomingDates = upcomingPreviewDates(plan.days, plan.days.length, isEn ? 'en-US' : 'de-DE');
  const equipmentItems = equipmentItemsForPlan(plan).map((label) => isEn ? (EQUIPMENT_LABELS_EN[label] ?? label) : label);
  const goalIndex = (goals as readonly string[]).indexOf(d.goal);
  const goalShort = (isEn ? ['Strength & fitness', 'Muscle growth', 'V-taper', 'Glute focus'] : ['Kraft & Fitness', 'Muskelaufbau', 'V-Form', 'Gesäßfokus'])[goalIndex];
  const displayPlanName =
    isEn && resolvedKind !== 'free' && !d.names.plan
      ? (TEMPLATES_EN[resolvedKind]?.[0] ?? localizeTemplateText(plan.name, 'en'))
      : plan.name;

  return (
    <div className="space-y-4 pb-8">
      <div className="space-y-1">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-white/65">
          {guided
            ? recommended
              ? recommendationSource === 'synthesized'
                ? isEn ? 'Tailored to your week' : 'Auf deine Tage abgestimmt'
                : isEn ? 'Recommended for you' : 'Deine Empfehlung'
              : isEn
                ? 'Personal draft'
                : 'Persönlicher Entwurf'
            : free
              ? isEn
                ? 'Preview'
                : 'Vorschau'
              : isEn
                ? 'Your template'
                : 'Deine Vorlage'}{' '}
          · {isEn ? (LEVEL_EN[plan.level] ?? plan.level) : plan.level}
        </div>
        <h1 className="text-[28px] font-bold tracking-tight text-white">
          {displayPlanName || (isEn ? 'Untitled plan' : 'Unbenannter Plan')}
        </h1>
        <p className="text-[14px] text-ink-secondary">
          {plan.days.length}× {isEn ? 'per week' : 'pro Woche'} ·{' '}
          {`~${timeRange} ${isEn ? 'min' : 'Min.'}`}

        </p>
      </div>

      {guided && !rawIssue && (
        <p className="text-[13px] leading-relaxed text-ink-secondary px-1">
          {isEn
            ? `${plan.units.length} days · ${isHomeTraining(d) ? 'Home' : 'Gym'} · ${goalShort}`
            : `${plan.units.length} Tage · ${isHomeTraining(d) ? 'Zuhause' : 'Studio'} · ${goalShort}`}
        </p>
      )}
      {guided && plan.level === 'Einstieg' && d.duration >= 45 && shortest <= d.duration - 10 && (
        <p className="text-[12px] leading-relaxed text-ink-secondary px-1">{isEn ? 'Starter volume is deliberately moderate. Allow the extra time for technique and full rest periods.' : 'Zum Einstieg ist der Umfang bewusst moderat. Nutze die zusätzliche Zeit für Technik und vollständige Pausen.'}</p>
      )}
      {guided && isHomeTraining(d) && !d.kit.some((key) => ['dumbbells', 'bands', 'pullup', 'barbell'].includes(key)) && (
        <p className="text-[12px] text-ink-secondary px-1">{isEn ? 'Back exercises use unloaded movements. A band or pull-up bar expands your pulling options.' : 'Rückenübungen erfolgen ohne Zusatzlast. Ein Band oder eine Klimmzugstange erweitert deine Zugmöglichkeiten.'}</p>
      )}

      {issue && (
        <p className="rounded-2xl border border-status-warn/25 bg-status-warn/10 px-3.5 py-2.5 text-[13px] text-status-warn">
          {issue}
        </p>
      )}

      {conflicts.length > 0 && (
        <section className="apple-surface rounded-[20px] p-4 space-y-3">
          <h3 className="text-[15px] font-semibold text-white">Offene Übungen klären</h3>
          {conflicts.map((c) => (
            <div key={c.key} className="space-y-1.5 border-t border-white/[0.06] pt-2.5">
              <div className="text-[13px] font-semibold text-white">
                {c.key} · {exercise(c.id).name}
              </div>
              {c.options.length > 0 && !c.unknown ? (
                <button
                  type="button"
                  onClick={() => onOpenSwap(c.key)}
                  className="text-[13px] font-medium"
                  style={{ color: 'var(--app-action)' }}
                >
                  Alternative prüfen · {gear[machine(c.options[0])]?.[0] ?? ''}
                </button>
              ) : (
                <p className="text-[12px] text-ink-secondary">Ausstattung noch unklar.</p>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={onGear}
            className="w-full h-10 rounded-full bg-white/[0.08] text-[13px] font-semibold text-white"
          >
            Ausstattung überprüfen
          </button>
        </section>
      )}

      {changes.length > 0 && (
        <MotionDetails className="apple-surface rounded-[20px]" summaryClassName="w-full px-4 py-3 flex items-center justify-between gap-2 cursor-pointer list-none" summary={<>
          <span className="text-[13px] font-semibold text-white">{changes.length} {isEn ? (changes.length === 1 ? 'exercise adjustment' : 'exercise adjustments') : (changes.length === 1 ? 'Übungsanpassung' : 'Übungsanpassungen')}</span>
          <ChevronDown className="h-4 w-4 text-ink-tertiary motion-details-chevron" />
        </>}>
          <div className="px-4 pb-4 space-y-2">
            {changes.map((c) => (
              <div key={c.key} className="text-[13px]">
                <strong className="text-white">{describeExerciseLocalized(d, c.to, isEn).name}</strong>
                <span className="block text-[12px] text-ink-secondary">{isEn ? 'Instead of' : 'Statt'} {describeExerciseLocalized(d, c.from, isEn).name}</span>
              </div>
            ))}
          </div>
        </MotionDetails>
      )}

      {upcomingDates.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-white/65 px-1">
            {isEn ? 'Upcoming sessions' : 'Deine nächsten Termine'}
          </h3>
          <div className="apple-surface rounded-[20px] divide-y divide-white/[0.06]">
            {upcomingDates.map((dateStr, i) => (
              <div key={dateStr} className="px-4 py-2.5 flex items-center justify-between text-[13px]">
                <span className="font-medium text-white">
                  {isEn
                    ? localizeTemplateText(plan.units[i % plan.units.length].name, 'en')
                    : plan.units[i % plan.units.length].name}
                </span>
                <span className="text-ink-secondary tabular-nums">{dateStr}</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {caution && (
        <div
          role="status"
          className="rounded-2xl border border-white/[0.09] bg-white/[0.04] px-3.5 py-2.5 text-[12px] text-ink-secondary"
        >
          <strong className="block text-white font-semibold mb-0.5">
            {isEn
              ? caution.title === 'Drei Tage in Folge'
                ? 'Three days in a row'
                : 'Back-to-back days'
              : caution.title}
          </strong>
          {isEn ? caution.bodyEn : caution.body}
        </div>
      )}

      <section className="space-y-2">
        <h3 className="text-[12px] font-semibold uppercase tracking-wider text-white/65 px-1">
          {isEn ? 'Workouts' : 'Trainingseinheiten'}
        </h3>
        <div className="apple-surface rounded-[22px] divide-y divide-white/[0.06]">
          {plan.units.map((u) => (
            <div key={u.code}>
              <UnitAccordion unit={u} d={d} conflicts={conflicts} />
              <div className="px-4 pb-3 flex flex-wrap items-center gap-1.5">
                {(u.cardioBlocks ?? []).map((cb) => (
                  <button
                    key={cb.id}
                    type="button"
                    onClick={() => onOpenCardio(u.code, cb)}
                    className="h-7 rounded-full bg-white/[0.07] border border-white/[0.1] px-2.5 text-[11.5px] font-medium text-white/90 inline-flex items-center gap-1.5 active:bg-white/[0.12]"
                  >
                    <Activity className="h-3 w-3 shrink-0" style={{ color: 'var(--app-action)' }} />
                    <span>{formatCardioBrief(cb, isEn ? 'en' : 'de')}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => onOpenCardio(u.code)}
                  className="h-7 rounded-full bg-white/[0.03] border border-dashed border-white/[0.14] px-2.5 text-[11.5px] font-medium text-ink-secondary inline-flex items-center gap-1 active:text-white active:bg-white/[0.08]"
                >
                  <Plus className="h-3 w-3" style={{ color: 'var(--app-action)' }} />
                  {isEn ? 'Optional cardio' : 'Optional: Cardio'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {onRestoreRecommendation && (
        <button type="button" onClick={onRestoreRecommendation} className="flex items-center gap-1.5 text-[13px] font-medium px-1 text-ink-secondary active:text-white">
          <ChevronLeft className="h-4 w-4" />{isEn ? 'Back to your recommendation' : 'Zurück zu deiner Empfehlung'}
        </button>
      )}

      {curatedAlternatives.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-[12px] font-semibold uppercase tracking-wider text-white/65 px-1">{isEn ? 'Other proven plans' : 'Bewährte Alternativen'}</h3>
          <div className="apple-surface rounded-[20px] divide-y divide-white/[0.06]">
            {curatedAlternatives.map((key) => (
              <button key={key} type="button" onClick={() => onAlternative(key)} className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left active:bg-white/[0.05] transition">
                <span className="min-w-0">
                  <span className="block text-[14px] font-semibold text-white">{isEn ? TEMPLATES_EN[key][0] : templates[key][0]}</span>
                  <span className="block text-[12px] text-ink-secondary">{buildTemplatePlan(key).units.length} {isEn ? 'days · Proven template' : 'Tage · Bewährte Vorlage'}</span>
                </span>
                <ChevronRight className="h-4 w-4 text-ink-tertiary shrink-0" />
              </button>
            ))}
          </div>
        </section>
      )}

      {!free && (
        <MotionDetails
          className="apple-surface rounded-[22px]"
          summaryClassName="flex items-center justify-between gap-3 w-full cursor-pointer list-none px-4 py-3.5"
          summary={<>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-white">
                {isEn ? 'Equipment' : 'Ausstattung'}
              </span>
              <span className="block text-[12px] text-ink-secondary truncate">
                {equipmentItems.length <= 2
                  ? equipmentItems.join(' · ')
                  : isEn
                    ? `${equipmentItems.length} stations`
                    : `${equipmentItems.length} Geräte`}
              </span>
            </span>
            <ChevronDown className="h-4 w-4 text-ink-tertiary shrink-0 motion-details-chevron" />
          </>}
        >
          <div className="flex flex-wrap gap-1.5 px-4 pb-4">
            {equipmentItems.map((item) => (
              <span
                key={item}
                className="rounded-full bg-white/[0.06] border border-white/[0.08] px-3 py-1.5 text-[12.5px] text-white/85"
              >
                {item}
              </span>
            ))}
          </div>
        </MotionDetails>
      )}

      <StoneLookRow stone={stone} onOpen={onOpenLook} />

      {hasExistingData && (
        <p className="text-[12px] text-ink-secondary text-center px-2">
          {isEn
            ? 'Your previous workouts, records, body metrics, and saved exercise weights stay 100% intact.'
            : 'Deine bisherigen Trainings, Rekorde, Körperwerte und gespeicherten Gewichte bleiben vollständig erhalten.'}
        </p>
      )}

      <div className="space-y-2.5 pt-1">
        <button
          type="button"
          disabled={!ready || saving}
          onClick={onApply}
          className="w-full h-[54px] rounded-full bg-white text-black text-[16px] font-semibold disabled:opacity-35 active:scale-[0.985] transition"
        >
          {saving
            ? isEn
              ? 'Saving…'
              : 'Wird gespeichert …'
            : caution?.manual
              ? isEn
                ? 'Adopt plan anyway'
                : 'Plan übernehmen'
              : isEn
                ? 'Start this plan'
                : 'Plan übernehmen'}
        </button>

        <button
          type="button"
          onClick={onEdit}
          className="w-full h-11 rounded-full border border-white/[0.12] bg-white/[0.06] text-[14px] font-semibold text-white active:scale-[0.985] transition"
        >
          {isEn ? 'Customize plan' : 'Plan anpassen'}
        </button>

        <div className="flex items-center justify-center gap-5 pt-1 text-[13px] font-medium text-ink-secondary">
          {guided && !conflicts.length && (
            <>
              <button type="button" onClick={onSummary} className="hover:text-white transition">
                {isEn ? 'Edit answers' : 'Angaben ändern'}
              </button>
              <span className="text-white/20">·</span>
            </>
          )}
          <button type="button" onClick={onTemplates} className="hover:text-white transition">
            {isEn ? 'Browse other plans' : 'Andere Pläne ansehen'}
          </button>
        </div>
      </div>
    </div>
  );
}

const REP_RANGE_PRESETS: Array<[number, number]> = [
  [6, 10],
  [8, 12],
  [10, 15],
  [12, 16],
];

const TIME_RANGE_PRESETS: Array<[number, number]> = [
  [20, 40],
  [30, 60],
  [45, 90],
];

const MUSCLE_FILTER_CHIPS: Array<{ id: string; label: string }> = [
  { id: 'all', label: 'Alle' },
  { id: 'chest', label: 'Brust' },
  { id: 'back', label: 'Rücken' },
  { id: 'shoulders', label: 'Schultern' },
  { id: 'arms', label: 'Arme' },
  { id: 'legs', label: 'Beine' },
  { id: 'glutes', label: 'Gesäß' },
  { id: 'core', label: 'Core' },
  { id: 'home', label: 'Zuhause' },
];

function matchesMuscleFilter(id: string, primaryMuscle: MuscleGroup | undefined, filter: string): boolean {
  if (filter === 'all') return true;
  if (filter === 'home') return isHomeExercise(id);
  if (!primaryMuscle) return false;
  switch (filter) {
    case 'chest':
      return primaryMuscle === 'chest' || primaryMuscle === 'chest_upper';
    case 'back':
      return primaryMuscle === 'lats' || primaryMuscle === 'upper_back';
    case 'shoulders':
      return primaryMuscle === 'front_delts' || primaryMuscle === 'side_delts' || primaryMuscle === 'rear_delts';
    case 'arms':
      return primaryMuscle === 'biceps' || primaryMuscle === 'triceps';
    case 'legs':
      return primaryMuscle === 'quads' || primaryMuscle === 'hamstrings' || primaryMuscle === 'adductors' || primaryMuscle === 'calves';
    case 'glutes':
      return primaryMuscle === 'glutes';
    case 'core':
      return primaryMuscle === 'abs';
    default:
      return true;
  }
}

function getNormalizedCustomUnits(d: OnboardingDraft): CustomUnitDraft[] {
  if (d.customUnits && d.customUnits.length > 0) return d.customUnits;
  return [
    {
      id: 'unit_1',
      name: d.names.U1 ?? 'Tag A',
      shortCode: d.shortCodes?.U1,
      slots: (d.exercises ?? []).map((id) => defaultSlotForExercise(id, d.custom[id]?.measure)),
    },
  ];
}

function unitLabelAt(idx: number): string {
  return `Tag ${String.fromCharCode(65 + idx)}`;
}

function EditorStep({
  d,
  evaluated,
  patch,
  onOpenCatalog,
  onOpenCustom,
  onOpenSwap,
  onOpenCardio,
  onOpenSummary,
  onPreview,
}: {
  d: OnboardingDraft;
  evaluated: ReturnType<typeof evaluateDraft>;
  patch: (u: Partial<OnboardingDraft>) => void;
  onOpenCatalog: (unitIndex?: number) => void;
  onOpenCustom: (unitIndex?: number) => void;
  onOpenSwap: (slotId: string) => void;
  onOpenCardio: (unitCode: string, editingBlock?: PlannedCardioBlock) => void;
  onOpenSummary: () => void;
  onPreview: () => void;
}) {
  const { m, language } = useI18n();
  const isEn = language === 'en';
  const { plan, issue: rawIssue } = evaluated;
  const issue = translateIssue(rawIssue, isEn);
  const free = d.kind === 'free';

  const customUnits = free ? getNormalizedCustomUnits(d) : [];

  const updateCustomUnits = (nextUnits: CustomUnitDraft[]) => {
    const nextNames = { ...d.names };
    const nextShortCodes = { ...d.shortCodes };
    nextUnits.forEach((u, i) => {
      nextNames[`U${i + 1}`] = u.name;
      if (u.shortCode) nextShortCodes[`U${i + 1}`] = u.shortCode;
      else delete nextShortCodes[`U${i + 1}`];
    });
    const firstSlots = nextUnits[0]?.slots ?? [];
    patch({
      customUnits: nextUnits,
      names: nextNames,
      shortCodes: nextShortCodes,
      exercises: firstSlots.map((s) => s.exerciseId),
    });
  };

  const handleAddUnit = () => {
    if (customUnits.length >= 6) return;
    haptics.detent();
    const nextIdx = customUnits.length;
    const nextUnits: CustomUnitDraft[] = [
      ...customUnits,
      {
        id: `unit_${Date.now()}_${nextIdx}`,
        name: unitLabelAt(nextIdx),
        slots: [],
      },
    ];
    updateCustomUnits(nextUnits);
  };

  const handleMoveUnit = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= customUnits.length) return;
    haptics.detent();
    const copy = [...customUnits];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    updateCustomUnits(copy);
  };

  const handleRemoveUnit = (idx: number) => {
    if (customUnits.length <= 1) return;
    haptics.detent();
    const copy = customUnits.filter((_, i) => i !== idx);
    updateCustomUnits(copy);
  };

  const handleCycleRepRange = (unitIdx: number, slotIdx: number) => {
    haptics.detent();
    const unit = customUnits[unitIdx];
    const slot = unit?.slots[slotIdx];
    if (!unit || !slot) return;
    const isTime = slot.exerciseId === 'plank' || d.custom[slot.exerciseId]?.measure === 'time';
    const presets = isTime ? TIME_RANGE_PRESETS : REP_RANGE_PRESETS;
    const currentIdx = presets.findIndex(
      ([min, max]) => min === slot.minReps && max === slot.maxReps,
    );
    const [nextMin, nextMax] = presets[(currentIdx + 1) % presets.length];
    const nextUnits = customUnits.map((u, ui) =>
      ui !== unitIdx
        ? u
        : {
            ...u,
            slots: u.slots.map((s, si) =>
              si !== slotIdx ? s : { ...s, minReps: nextMin, maxReps: nextMax },
            ),
          },
    );
    updateCustomUnits(nextUnits);
  };

  const handleStepSets = (unitIdx: number, slotIdx: number, delta: number) => {
    haptics.detent();
    const nextUnits = customUnits.map((u, ui) =>
      ui !== unitIdx
        ? u
        : {
            ...u,
            slots: u.slots.map((s, si) =>
              si !== slotIdx
                ? s
                : { ...s, targetSets: Math.min(8, Math.max(1, s.targetSets + delta)) },
            ),
          },
    );
    updateCustomUnits(nextUnits);
  };

  const handleRemoveSlot = (unitIdx: number, slotIdx: number) => {
    haptics.detent();
    const nextUnits = customUnits.map((u, ui) =>
      ui !== unitIdx
        ? u
        : {
            ...u,
            slots: u.slots.filter((_, si) => si !== slotIdx),
          },
    );
    updateCustomUnits(nextUnits);
  };

  return (
    <div className="space-y-4 pb-8">
      <h1 className="text-[28px] font-bold tracking-tight text-white">
        {free
          ? isEn
            ? 'Custom plan'
            : 'Eigener Plan'
          : isEn
            ? 'Customize plan'
            : 'Plan anpassen'}
      </h1>

      <div className="apple-surface rounded-[22px] p-4 space-y-4">
        <label className="block space-y-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
            {m.onboarding.planNameLabel}
          </span>
          <input
            type="text"
            value={plan.name}
            onChange={(e) => patch({ names: { ...d.names, plan: e.target.value } })}
            placeholder={isEn ? 'e.g. My Training Plan' : 'z. B. Mein Trainingsplan'}
            className="w-full rounded-xl bg-white/[0.055] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-1 focus:ring-white/25"
          />
        </label>

        {d.kind === 'guided' ? (
          <button
            type="button"
            onClick={onOpenSummary}
            className="w-full py-2.5 flex items-center justify-between text-[14px] font-medium text-white border-t border-white/[0.06]"
          >
            <span>{isEn ? 'Edit weekly setup & goal' : 'Trainingsangaben ändern'}</span>
            <ChevronRight className="h-4 w-4 text-ink-tertiary" />
          </button>
        ) : (
          <WeekdayPicker d={d} patch={patch} />
        )}
      </div>

      {free ? (
        <>
          <div className="space-y-3">
            {customUnits.map((unit, uIdx) => {
              const autoBadge = getTemplateShortCode(unit.name || unitLabelAt(uIdx));
              return (
                <section key={unit.id} className="apple-surface rounded-[22px] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                      {isEn
                        ? `Workout ${uIdx + 1} of ${customUnits.length}`
                        : `Einheit ${uIdx + 1} von ${customUnits.length}`}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={uIdx === 0}
                        aria-label="Einheit nach oben verschieben"
                        onClick={() => handleMoveUnit(uIdx, -1)}
                        className="h-7 w-7 rounded-full bg-white/[0.06] flex items-center justify-center text-white/80 disabled:opacity-25 active:scale-90 transition"
                      >
                        <ChevronUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={uIdx === customUnits.length - 1}
                        aria-label="Einheit nach unten verschieben"
                        onClick={() => handleMoveUnit(uIdx, 1)}
                        className="h-7 w-7 rounded-full bg-white/[0.06] flex items-center justify-center text-white/80 disabled:opacity-25 active:scale-90 transition"
                      >
                        <ChevronDown className="h-3.5 w-3.5" />
                      </button>
                      {customUnits.length > 1 && (
                        <button
                          type="button"
                          aria-label="Einheit löschen"
                          onClick={() => handleRemoveUnit(uIdx)}
                          className="h-7 w-7 rounded-full bg-white/[0.06] flex items-center justify-center text-ink-secondary hover:text-accent-red active:scale-90 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-[1fr_76px] gap-2 items-end">
                    <label className="block space-y-1 min-w-0">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                        {isEn ? 'Workout name' : 'Name der Einheit'}
                      </span>
                      <input
                        type="text"
                        value={unit.name}
                        onChange={(e) => {
                          const nextUnits = customUnits.map((u, i) =>
                            i === uIdx ? { ...u, name: e.target.value } : u,
                          );
                          updateCustomUnits(nextUnits);
                        }}
                        placeholder={unitLabelAt(uIdx)}
                        className="w-full rounded-xl bg-white/[0.055] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-1 focus:ring-white/25"
                      />
                    </label>

                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                        {isEn ? 'Code' : 'Kürzel'}
                      </span>
                      <input
                        type="text"
                        maxLength={3}
                        value={unit.shortCode ?? ''}
                        onChange={(e) => {
                          const val = e.target.value.toUpperCase().replace(/\s+/g, '');
                          const nextUnits = customUnits.map((u, i) =>
                            i === uIdx ? { ...u, shortCode: val || undefined } : u,
                          );
                          updateCustomUnits(nextUnits);
                        }}
                        placeholder={autoBadge}
                        aria-label={`Kürzel für ${unit.name || unitLabelAt(uIdx)}`}
                        className="w-full rounded-xl bg-white/[0.055] px-2 py-2.5 text-center text-[16px] font-semibold uppercase text-white placeholder:text-ink-tertiary tabular-nums focus:outline-none focus:ring-1 focus:ring-white/25"
                      />
                    </label>
                  </div>

                  {unit.slots.length > 0 && (
                    <div className="-mx-4 border-t border-white/[0.06] divide-y divide-white/[0.05]">
                      {unit.slots.map((slot, sIdx) => {
                        const info = describeExerciseLocalized(d, slot.exerciseId, isEn);
                        const isTime =
                          slot.exerciseId === 'plank' ||
                          d.custom[slot.exerciseId]?.measure === 'time';
                        return (
                          <div
                            key={`${slot.exerciseId}_${sIdx}`}
                            className="px-4 py-2.5 flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="block text-[13.5px] font-medium text-white truncate">
                                {info.name}
                              </span>
                              <span className="block text-[11.5px] text-ink-secondary truncate">
                                {exerciseDetail(d, slot.exerciseId) ?? info.muscle}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <div className="inline-flex items-center rounded-full bg-white/[0.06] border border-white/[0.08]">
                                <button
                                  type="button"
                                  aria-label="Weniger Sätze"
                                  onClick={() => handleStepSets(uIdx, sIdx, -1)}
                                  className="h-7 w-6 flex items-center justify-center text-white/80 active:scale-90"
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="text-[12px] font-semibold text-white tabular-nums min-w-[14px] text-center">
                                  {slot.targetSets}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Mehr Sätze"
                                  onClick={() => handleStepSets(uIdx, sIdx, 1)}
                                  className="h-7 w-6 flex items-center justify-center text-white/80 active:scale-90"
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleCycleRepRange(uIdx, sIdx)}
                                aria-label="Wiederholungsbereich ändern"
                                className="h-7 px-2 rounded-full bg-white/[0.06] border border-white/[0.08] text-[11.5px] font-semibold text-white tabular-nums active:scale-95 transition"
                              >
                                {slot.minReps}–{slot.maxReps}
                                {isTime ? ' s' : ''}
                              </button>

                              <button
                                type="button"
                                aria-label={`${info.name} entfernen`}
                                onClick={() => handleRemoveSlot(uIdx, sIdx)}
                                className="h-7 w-7 rounded-full flex items-center justify-center text-ink-tertiary hover:text-white active:scale-90"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onOpenCatalog(uIdx)}
                      className="flex-1 h-10 rounded-full text-[13.5px] font-semibold flex items-center justify-center gap-1.5 active:scale-[0.985] transition"
                      style={{
                        backgroundColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.16)',
                        border: '1px solid rgba(var(--app-action-rgb, 126, 178, 232), 0.4)',
                        color: '#ffffff',
                      }}
                    >
                      <Plus className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                      {isEn ? 'Choose exercise' : 'Übung wählen'}
                      {unit.slots.length > 0 ? ` (${unit.slots.length})` : ''}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCustom(uIdx)}
                      className="h-10 px-3.5 rounded-full bg-white/[0.06] border border-white/[0.09] text-[12.5px] font-medium text-white/85 active:scale-[0.985] transition"
                    >
                      {isEn ? '+ Custom' : '+ Eigene'}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    {(d.cardioByUnit?.[`U${uIdx + 1}`] ?? []).map((cb) => (
                      <button
                        key={cb.id}
                        type="button"
                        onClick={() => onOpenCardio(`U${uIdx + 1}`, cb)}
                        className="h-8 rounded-full bg-white/[0.07] border border-white/[0.1] px-3 text-[12px] font-medium text-white inline-flex items-center gap-1.5 active:bg-white/[0.12]"
                      >
                        <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                        <span>{formatCardioBrief(cb, isEn ? 'en' : 'de')}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => onOpenCardio(`U${uIdx + 1}`)}
                      className="h-8 rounded-full bg-white/[0.03] border border-dashed border-white/[0.14] px-3 text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 active:text-white active:bg-white/[0.08]"
                    >
                      <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                      {isEn ? '+ Optional cardio' : '+ Cardio (optional)'}
                    </button>
                  </div>
                </section>
              );
            })}

            {customUnits.length < 6 && (
              <button
                type="button"
                onClick={handleAddUnit}
                className="w-full h-11 rounded-full border border-dashed border-white/[0.18] bg-white/[0.03] text-[13.5px] font-semibold text-white/90 flex items-center justify-center gap-1.5 active:scale-[0.985] transition"
              >
                <Plus className="h-4 w-4" />
                {isEn
                  ? `Add workout (${customUnits.length}/6)`
                  : `Einheit hinzufügen (${customUnits.length}/6)`}
              </button>
            )}
          </div>

          <MotionDetails
            className="apple-surface rounded-[20px] p-4"
            summaryClassName="flex items-center justify-between cursor-pointer list-none text-[14px] font-semibold text-white w-full"
            summary={<>
              <span>Ausstattung · {d.kit.length}</span>
              <ChevronDown className="h-4 w-4 text-ink-secondary" />
            </>}
          >
            <div className="pt-3">
              <ExtraKitSection d={d} patch={patch} />
            </div>
          </MotionDetails>
        </>
      ) : (
        plan.units.map((u) => {
          const autoBadge = getTemplateShortCode(u.name || u.code);
          return (
            <section key={u.code} className="apple-surface rounded-[22px] p-4 space-y-2.5">
              <div className="grid grid-cols-[1fr_76px] gap-2 items-end">
                <label className="block space-y-1.5 min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                    Einheit {u.code}
                  </span>
                  <input
                    type="text"
                    value={u.name}
                    onChange={(e) => patch({ names: { ...d.names, [u.code]: e.target.value } })}
                    placeholder="z. B. Ganzkörper A"
                    className="w-full rounded-xl bg-white/[0.055] px-3.5 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary focus:outline-none focus:ring-1 focus:ring-white/25"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                    Kürzel
                  </span>
                  <input
                    type="text"
                    maxLength={3}
                    value={d.shortCodes?.[u.code] ?? ''}
                    onChange={(e) =>
                      patch({
                        shortCodes: {
                          ...d.shortCodes,
                          [u.code]: e.target.value.toUpperCase().replace(/\s+/g, ''),
                        },
                      })
                    }
                    placeholder={autoBadge}
                    aria-label={`Kürzel für ${u.name || u.code}`}
                    className="w-full rounded-xl bg-white/[0.055] px-2 py-2.5 text-center text-[16px] font-semibold uppercase text-white placeholder:text-ink-tertiary tabular-nums focus:outline-none focus:ring-1 focus:ring-white/25"
                  />
                </label>
              </div>
              <p className="text-[11.5px] text-ink-tertiary">
                Für den Wochenkalender (leer = „{autoBadge}“).
              </p>
              <div className="-mx-4 -mb-4 border-t border-white/[0.06]">
                <UnitAccordion unit={u} d={d} editable onOpenSwap={onOpenSwap} />
                <div className="px-4 py-3 border-t border-white/[0.06] flex flex-wrap items-center gap-1.5">
                  {(d.cardioByUnit?.[u.code] ?? []).map((cb) => (
                    <button
                      key={cb.id}
                      type="button"
                      onClick={() => onOpenCardio(u.code, cb)}
                      className="h-8 rounded-full bg-white/[0.07] border border-white/[0.1] px-3 text-[12px] font-medium text-white inline-flex items-center gap-1.5 active:bg-white/[0.12]"
                    >
                      <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                      <span>{formatCardioBrief(cb, isEn ? 'en' : 'de')}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onOpenCardio(u.code)}
                    className="h-8 rounded-full bg-white/[0.03] border border-dashed border-white/[0.14] px-3 text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 active:text-white active:bg-white/[0.08]"
                  >
                    <Activity className="h-3.5 w-3.5" style={{ color: 'var(--app-action)' }} />
                    {isEn ? '+ Optional cardio' : '+ Cardio (optional)'}
                  </button>
                </div>
              </div>
            </section>
          );
        })
      )}

      {issue && (
        <p className="text-[12.5px] text-ink-secondary text-center px-2">
          {issue}
        </p>
      )}

      <button
        type="button"
        disabled={Boolean(rawIssue)}
        onClick={onPreview}
        className="w-full h-[52px] rounded-full bg-white text-black text-[16px] font-semibold disabled:opacity-35 active:scale-[0.985] transition"
      >
        {isEn ? 'Preview plan' : 'Plan ansehen'}
      </button>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════
   MODAL SHEETS
   ═══════════════════════════════════════════════════════════════ */

function MachineDiagram({ id, compact = false }: { id: string; compact?: boolean }) {
  const src = strengthImage(id);
  const en = useI18n().language === 'en';
  const label = (en ? GEAR_EN[id]?.[0] : gear[id]?.[0]) ?? (en ? 'Station' : 'Gerät');
  return (
    <div
      className={`rounded-2xl bg-white/[0.035] border border-white/[0.07] overflow-hidden flex items-center justify-center ${
        compact ? 'aspect-[4/3]' : 'aspect-[16/10] w-full max-h-[190px]'
      }`}
    >
      {src ? (
        <img
          src={src}
          alt={label}
          loading="lazy"
          decoding="async"
          className={`h-full w-full object-contain p-2 select-none ${compact ? 'pt-4' : ''}`}
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex flex-col items-center justify-center gap-1.5 text-white/35 p-3"
        >
          <Layers className={compact ? 'h-6 w-6' : 'h-8 w-8'} strokeWidth={1.5} />
          {!compact && (
            <span className="text-[11px] font-medium tracking-wide uppercase text-white/40">
              {en ? 'Preview coming soon' : 'Vorschau folgt'}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function DeviceDetailSheet({
  id,
  d,
  patch,
  onClose,
}: {
  id: string;
  d: OnboardingDraft;
  patch: (u: Partial<OnboardingDraft>) => void;
  onSwitchDevice?: (nextId: string) => void;
  onClose: () => void;
}) {
  const { m, language } = useI18n();
  const isEn = language === 'en';
  const info = gear[id];
  if (!info) return null;

  const templatePlan = guidedBasePlan(d);
  const matchingSlots = templatePlan.units
    .flatMap((u) => u.slots)
    .filter((s) => machine(s.primaryExerciseId) === id);
  const matchingSlotIds = matchingSlots.map((s) => s.slotId);
  const activeSwapId = matchingSlotIds.map((sid) => d.swaps[sid]).find(Boolean);

  const altIds = [
    ...new Set(
      matchingSlots.flatMap((s) =>
        s.alternativeExerciseIds.length > 0
          ? s.alternativeExerciseIds
          : (alternatives[s.primaryExerciseId] ?? []),
      ),
    ),
  ].filter((altId) => {
    if (!allowedExercise(d, altId) || !equipmentFits(d, altId) || machine(altId) === id) return false;
    // Prevent creating duplicate primary exercises inside the same workout unit
    return !templatePlan.units.some((u) => {
      const unitContainsDevice = u.slots.some((s) => machine(s.primaryExerciseId) === id);
      if (!unitContainsDevice) return false;
      return u.slots.some(
        (s) => machine(s.primaryExerciseId) !== id && s.primaryExerciseId === altId,
      );
    });
  });

  const isLater = d.available[id] === 'Unsicher';

  return (
    <ModalSheet open title={isEn ? (GEAR_EN[id]?.[0] ?? info[0]) : info[0]} onClose={onClose}>
      <div className="space-y-4 pb-2">
        <MachineDiagram id={id} />
        <p className="text-[14px] leading-relaxed text-ink-secondary">
          {isEn ? (GEAR_EN[id]?.[1] ?? info[2]) : info[2]}
        </p>

        {altIds.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-[12px] font-semibold uppercase tracking-wider text-ink-tertiary">
              {isEn ? '1-tap swap' : 'Direkter Austausch'}
            </h3>
            <div className="rounded-2xl bg-white/[0.04] border border-white/[0.07] divide-y divide-white/[0.06]">
              {altIds.map((altId) => {
                const altGearKey = machine(altId);
                const selected = activeSwapId === altId;
                const altExName = isEn
                  ? localizeExerciseName(altId, exercise(altId).name, 'en')
                  : exercise(altId).name;
                const altGearName = isEn
                  ? (GEAR_EN[altGearKey]?.[0] ?? gear[altGearKey]?.[0] ?? altExName)
                  : (gear[altGearKey]?.[0] ?? altExName);
                return (
                  <button
                    key={altId}
                    type="button"
                    onClick={() => {
                      haptics.detent();
                      const nextSwaps = { ...d.swaps };
                      for (const sid of matchingSlotIds) nextSwaps[sid] = altId;
                      patch({
                        available: {
                          ...d.available,
                          [id]: 'Vorhanden',
                          ...(Object.hasOwn(gear, altGearKey)
                            ? { [altGearKey]: 'Vorhanden' as EquipmentStatus }
                            : {}),
                        },
                        swaps: nextSwaps,
                      });
                      onClose();
                    }}
                    className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left active:bg-white/[0.05] transition"
                  >
                    <span className="min-w-0">
                      <span className="block text-[14px] font-medium text-white truncate">
                        {altGearName}
                      </span>
                      <span className="block text-[12px] text-ink-secondary truncate">
                        {altExName}
                      </span>
                    </span>
                    {selected ? (
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold"
                        style={{
                          backgroundColor: 'rgba(var(--app-action-rgb, 126, 178, 232), 0.22)',
                          color: 'var(--app-action)',
                        }}
                      >
                        {isEn ? 'Swapped' : 'Getauscht'}
                      </span>
                    ) : (
                      <ArrowLeftRight className="h-4 w-4 text-ink-tertiary shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        <div className="space-y-2 pt-1">
          {activeSwapId && (
            <button
              type="button"
              onClick={() => {
                haptics.detent();
                const nextSwaps = { ...d.swaps };
                for (const sid of matchingSlotIds) delete nextSwaps[sid];
                patch({
                  available: { ...d.available, [id]: 'Vorhanden' },
                  swaps: nextSwaps,
                });
                onClose();
              }}
              className="w-full h-11 rounded-full bg-white/[0.06] border border-white/[0.09] text-[14px] font-medium text-white"
            >
              {isEn ? 'Keep original' : 'Original behalten'}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              haptics.detent();
              patch({
                available: {
                  ...d.available,
                  [id]: isLater ? 'Vorhanden' : 'Unsicher',
                },
              });
              onClose();
            }}
            className="w-full h-11 rounded-full bg-white/[0.08] border border-white/[0.1] text-[14px] font-semibold text-white active:scale-[0.985] transition"
          >
            {isLater
              ? isEn
                ? 'Mark as available'
                : 'Ist doch vorhanden'
              : isEn
                ? 'Check at the gym later'
                : 'Später im Studio klären'}
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-full h-12 rounded-full bg-white text-black text-[15px] font-semibold"
          >
            {m.common.done}
          </button>
        </div>
      </div>
    </ModalSheet>
  );
}

function SwapAlternativeSheet({
  slotId,
  d,
  isReplacementScreen,
  patch,
  onClose,
}: {
  slotId: string;
  d: OnboardingDraft;
  isReplacementScreen: boolean;
  patch: (u: Partial<OnboardingDraft>) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'list' | 'custom'>('list');
  const [query, setQuery] = useState('');
  const { plan, changes, pendingConflicts: conflicts } = evaluateDraft(d);
  const activeUnit = plan.units.find((unit) => unit.slots.some((slot) => slot.slotId === slotId));
  const slotItem = activeUnit?.slots.find((slot) => slot.slotId === slotId);
  if (!slotItem) return null;
  const otherPrimaryIds = new Set(activeUnit?.slots.filter((slot) => slot.slotId !== slotId).map((slot) => slot.primaryExerciseId));

  const isGuided = d.kind === 'guided';
  const original = changes.find((c) => c.key === slotId)?.from ?? slotItem.primaryExerciseId;
  const recommended = (
    slotItem.alternativeExerciseIds.length > 0
      ? slotItem.alternativeExerciseIds
      : (alternatives[original] ?? [])
  ).filter((a) =>
    isGuided
      ? usableExercise(d, a) && !otherPrimaryIds.has(a)
      : a !== original && catalog.has(a),
  );

  const originalMuscle = exercise(original).primaryMuscle;
  const catalogEntries = [
    ...Object.keys(d.custom).map((id) => [id, describeExercise(d, id), false] as const),
    ...[...catalog.entries()].map(([id, e]) => [id, e, e.primaryMuscle === originalMuscle] as const),
  ]
    .map(([id, e, sameMuscle]) => {
      const catEntry = catalog.get(id);
      const score = scoreExerciseSearch(
        {
          id,
          name: e.name,
          primaryMuscle: catEntry?.primaryMuscle,
          equipment: catEntry?.equipment,
          weightUnit: catEntry?.weightUnit ?? 'total',
        },
        query,
        e.name,
        e.muscle,
      );
      return [id, e, sameMuscle, score] as const;
    })
    .filter(
      ([id, , , score]) =>
        id !== original &&
        (!isGuided || (usableExercise(d, id) && !otherPrimaryIds.has(id))) &&
        !recommended.includes(id) &&
        score > 0,
    )
    .sort((a, b) => {
      if (query.trim() && b[3] !== a[3]) return b[3] - a[3];
      return Number(b[2]) - Number(a[2]);
    });

  return (
    <ModalSheet
      open
      title={mode === 'custom' ? 'Eigene Übung erstellen' : `Übung tauschen · ${slotId}`}
      onClose={onClose}
    >
      {mode === 'custom' ? (
        <div key="custom" className="animate-step-in space-y-3 pb-2">
          <button
            type="button"
            onClick={() => setMode('list')}
            className="inline-flex items-center gap-1 -ml-1 text-[13.5px] font-medium text-ink-secondary hover:text-white transition"
          >
            <ChevronLeft className="h-4 w-4" />
            Zurück zur Auswahl
          </button>
          <CustomExerciseForm
            d={d}
            forSlotId={slotId}
            initialName={query.trim()}
            patch={patch}
            onDone={onClose}
          />
        </div>
      ) : (
        <div key="list" className="animate-step-in space-y-3.5 pb-2">
          <p className="text-[13px] text-ink-secondary">
            Statt <strong className="text-white">{exercise(original).name}</strong>. Die Satzanzahl
            bleibt gleich.
          </p>

        {recommended.length > 0 ? (
          <div className="space-y-2.5">
            {!isGuided && (
              <h3 className="text-[11px] font-semibold uppercase tracking-wider text-ink-tertiary">
                Empfohlene Alternativen
              </h3>
            )}
            {recommended.map((altId) => {
              const devKey = machine(altId);
              const usable = !isGuided || usableExercise(d, altId);
              const sameSlots = conflicts
                .filter((c) => c.id === original && !c.unknown && c.options.includes(altId))
                .map((c) => c.key);
              const targetKeys =
                isGuided && isReplacementScreen && sameSlots.includes(slotId)
                  ? sameSlots
                  : [slotId];
              const isSelected = d.swaps[slotId] === altId;

              return (
                <section
                  key={altId}
                  className="rounded-2xl bg-white/[0.04] border p-3.5 space-y-2.5"
                  style={{
                    borderColor: isSelected
                      ? 'rgba(var(--app-action-rgb, 126, 178, 232), 0.55)'
                      : 'rgba(255, 255, 255, 0.08)',
                  }}
                >
                  <div>
                    <h3 className="text-[15px] font-semibold text-white">
                      {exercise(altId).name}
                    </h3>
                    {gear[devKey]?.[2] ? (
                      <p className="text-[12px] text-ink-secondary mt-1">{gear[devKey][2]}</p>
                    ) : (
                      <p className="text-[12px] text-ink-secondary mt-0.5">
                        {exercise(altId).muscle}
                      </p>
                    )}
                    {focusNotes[altId] && (
                      <p className="text-[12px] text-status-warn/90 mt-1">{focusNotes[altId]}</p>
                    )}
                  </div>

                  {isGuided && !usable && (
                    <button
                      type="button"
                      onClick={() =>
                        patch({ available: { ...d.available, [devKey]: 'Vorhanden' } })
                      }
                      className="w-full h-10 rounded-full border border-white/[0.12] bg-white/[0.06] text-[13px] font-semibold text-white"
                    >
                      Ausstattung vorhanden und geeignet
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!usable}
                    onClick={() => {
                      patch({
                        swaps: {
                          ...d.swaps,
                          ...Object.fromEntries(targetKeys.map((k) => [k, altId])),
                        },
                      });
                      onClose();
                    }}
                    className="w-full h-10 rounded-full bg-white text-black text-[14px] font-semibold disabled:opacity-35"
                  >
                    {targetKeys.length > 1
                      ? `Für ${targetKeys.join(' · ')} bestätigen`
                      : 'Auswählen'}
                  </button>
                </section>
              );
            })}
          </div>
        ) : (
          isGuided && (
            <p className="text-[13px] text-status-warn/90">
              Für diesen Platz ist aktuell keine geeignete Alternative bestätigt.
            </p>
          )
        )}

        <div className="space-y-2.5">
            <MotionDetails className="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3.5 space-y-2.5" summaryClassName="flex items-center justify-between cursor-pointer list-none text-[13.5px] font-semibold text-white w-full" summary={<>
                <span>Andere Übung aus dem Katalog</span>
                <ChevronDown className="h-4 w-4 text-ink-secondary" />
               </>}>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Übung oder Muskel suchen"
                aria-label="Übung oder Muskel suchen"
                className="w-full rounded-xl bg-white/[0.06] px-3 py-2 text-[16px] text-white placeholder:text-ink-tertiary mt-2"
              />
              <div className="max-h-[30dvh] overflow-y-auto divide-y divide-white/[0.06]">
                {catalogEntries.length === 0 ? (
                  <div className="py-3 space-y-2 text-center">
                    <p className="text-[12px] text-ink-secondary">
                      Nicht im Katalog gefunden.
                    </p>
                    <button
                      type="button"
                      onClick={() => setMode('custom')}
                      className="text-[13px] font-semibold"
                      style={{ color: 'var(--app-action)' }}
                    >
                      + Eigene Übung erstellen
                    </button>
                  </div>
                ) : (
                  catalogEntries.map(([id, entry]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        patch({ swaps: { ...d.swaps, [slotId]: id } });
                        onClose();
                      }}
                      className="w-full py-2.5 flex items-center justify-between gap-2 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block text-[13.5px] font-medium text-white truncate">
                          {entry.name}
                        </span>
                        <span className="block text-[11.5px] text-ink-secondary">{entry.muscle}</span>
                      </span>
                      {d.swaps[slotId] === id ? (
                        <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--app-action)' }} />
                      ) : (
                        <Plus className="h-4 w-4 text-ink-tertiary shrink-0" />
                      )}
                    </button>
                  ))
                )}
              </div>
            </MotionDetails>

            <button
              type="button"
              onClick={() => setMode('custom')}
              className="w-full px-2 py-2 flex items-center justify-center gap-1 text-[13px] font-medium text-ink-secondary hover:text-white transition"
            >
              <span>Nicht dabei? Eigene Übung erstellen</span>
              <ChevronRight className="h-3.5 w-3.5 opacity-65 shrink-0" />
            </button>
          </div>

        {d.swaps[slotId] && (
          <button
            type="button"
            onClick={() => {
              const nextSwaps = { ...d.swaps };
              delete nextSwaps[slotId];
              patch({ swaps: nextSwaps });
              onClose();
            }}
            className="w-full py-2 text-[13px] font-medium text-center"
            style={{ color: 'var(--app-action)' }}
          >
            Original wiederherstellen
          </button>
        )}

        <button
          type="button"
          onClick={onClose}
          className="w-full h-11 rounded-full bg-white/[0.08] text-[14px] font-medium text-white"
        >
          Abbrechen
        </button>
      </div>
      )}
    </ModalSheet>
  );
}

function CatalogPickerSheet({
  d,
  unitIndex = 0,
  patch,
  onClose,
}: {
  d: OnboardingDraft;
  unitIndex?: number;
  patch: (u: Partial<OnboardingDraft>) => void;
  onClose: () => void;
}) {
  const [mode, setMode] = useState<'list' | 'custom'>('list');
  const [query, setQuery] = useState('');
  const [muscleFilter, setMuscleFilter] = useState<string>('all');
  const [equipFilter, setEquipFilter] = useState<'all' | EquipmentCategory>('all');

  const customUnits = getNormalizedCustomUnits(d);
  const safeIdx = Math.min(Math.max(0, unitIndex), Math.max(0, customUnits.length - 1));
  const activeUnit = customUnits[safeIdx];
  const selectedIds = activeUnit ? activeUnit.slots.map((s) => s.exerciseId) : d.exercises;

  const entries = [
    ...Object.keys(d.custom).map((id) => ({
      id,
      entry: describeExercise(d, id),
      primaryMuscle: d.custom[id]?.muscle,
      equipment: (d.custom[id]?.measure === 'reps' || d.custom[id]?.measure === 'time'
        ? 'bodyweight'
        : 'machine') as EquipmentCategory,
      weightUnit: (d.custom[id]?.measure === 'assistance'
        ? 'assisted'
        : d.custom[id]?.measure === 'reps' || d.custom[id]?.measure === 'time'
          ? 'bodyweight_plus'
          : 'total') as 'total' | 'per_hand' | 'bodyweight_plus' | 'assisted',
    })),
    ...[...catalog.entries()].map(([id, entry]) => ({
      id,
      entry,
      primaryMuscle: entry.primaryMuscle,
      equipment: entry.equipment,
      weightUnit: entry.weightUnit,
    })),
  ]
    .map((item) => ({
      ...item,
      score: scoreExerciseSearch(
        {
          id: item.id,
          name: item.entry.name,
          primaryMuscle: item.primaryMuscle,
          equipment: item.equipment,
          weightUnit: item.weightUnit,
        },
        query,
        item.entry.name,
        item.entry.muscle,
      ),
    }))
    .filter(
      ({ id, primaryMuscle, equipment, score }) =>
        matchesMuscleFilter(id, primaryMuscle, muscleFilter) &&
        (equipFilter === 'all' || equipment === equipFilter) &&
        score > 0,
    )
    .sort((a, b) => (query.trim() ? b.score - a.score : 0));

  const handleToggleExercise = (id: string) => {
    haptics.detent();
    const isSelected = selectedIds.includes(id);
    const nextUnits = customUnits.map((u, i) => {
      if (i !== safeIdx) return u;
      return {
        ...u,
        slots: isSelected
          ? u.slots.filter((s) => s.exerciseId !== id)
          : [...u.slots, defaultSlotForExercise(id, d.custom[id]?.measure)],
      };
    });
    patch({
      customUnits: nextUnits,
      exercises: nextUnits[0]?.slots.map((s) => s.exerciseId) ?? [],
    });
  };

  return (
    <ModalSheet
      open
      title={
        mode === 'custom'
          ? 'Eigene Übung erstellen'
          : `Übungen · ${activeUnit?.name || unitLabelAt(safeIdx)}`
      }
      onClose={onClose}
    >
      {mode === 'custom' ? (
        <div key="custom" className="animate-step-in space-y-3 pb-2">
          <button
            type="button"
            onClick={() => setMode('list')}
            className="inline-flex items-center gap-1 -ml-1 text-[13.5px] font-medium text-ink-secondary hover:text-white transition"
          >
            <ChevronLeft className="h-4 w-4" />
            Zurück zur Auswahl
          </button>
          <CustomExerciseForm
            d={d}
            unitIndex={safeIdx}
            initialName={query.trim()}
            patch={patch}
            onDone={() => {
              setQuery('');
              setMode('list');
            }}
          />
        </div>
      ) : (
        <div key="list" className="animate-step-in space-y-3 pb-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Übung oder Muskel suchen"
            aria-label="Übung oder Muskel suchen"
            className="w-full rounded-xl bg-white/[0.06] px-3 py-2.5 text-[16px] text-white placeholder:text-ink-tertiary"
          />

          <div
            className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar"
            role="group"
            aria-label="Muskelgruppen-Filter"
          >
            {MUSCLE_FILTER_CHIPS.map((chip) => {
              const active = muscleFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    haptics.detent();
                    setMuscleFilter(chip.id);
                  }}
                  className="shrink-0 h-8 px-3 rounded-full text-[12.5px] font-medium transition active:scale-95"
                  style={{
                    backgroundColor: active
                      ? 'var(--app-action)'
                      : 'rgba(255, 255, 255, 0.06)',
                    color: active ? '#0b0c0f' : 'rgba(255, 255, 255, 0.78)',
                  }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>

          <div
            className="flex gap-1.5 overflow-x-auto pb-0.5 -mx-1 px-1 no-scrollbar"
            role="group"
            aria-label="Geräte-Filter"
          >
            {(
              [
                ['all', 'Alle Geräte'],
                ['machine', 'Maschine'],
                ['barbell', 'Langhantel / SZ'],
                ['dumbbell', 'Kurzhantel'],
                ['cable', 'Kabel'],
                ['bodyweight', 'Körpergewicht'],
                ['band', 'Widerstandsband'],
              ] as Array<['all' | EquipmentCategory, string]>
            ).map(([cat, lbl]) => {
              const active = equipFilter === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    haptics.detent();
                    setEquipFilter(cat);
                  }}
                  className={`shrink-0 h-7 px-2.5 rounded-full text-[11.5px] font-semibold transition active:scale-95 ${
                    active
                      ? 'bg-white text-black'
                      : 'bg-white/[0.05] border border-white/[0.08] text-ink-secondary'
                  }`}
                >
                  {lbl}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-full h-11 rounded-full bg-white text-black text-[15px] font-semibold"
          >
            Fertig · {selectedIds.length} ausgewählt
          </button>

          <div className="max-h-[40dvh] overflow-y-auto rounded-2xl bg-white/[0.03] border border-white/[0.07] divide-y divide-white/[0.06]">
            {entries.length === 0 ? (
              <div className="p-4 text-center space-y-2">
                <p className="text-[13px] text-ink-secondary">Nicht im Katalog gefunden.</p>
                <button
                  type="button"
                  onClick={() => setMode('custom')}
                  className="text-[13px] font-semibold"
                  style={{ color: 'var(--app-action)' }}
                >
                  + Eigene Übung erstellen
                </button>
              </div>
            ) : (
              entries.map(({ id, entry }) => {
                const selected = selectedIds.includes(id);
                const def = defaultSlotForExercise(id, d.custom[id]?.measure);
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleToggleExercise(id)}
                    className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left"
                  >
                    {strengthImage(id) && (
                      <img src={strengthImage(id)} alt="" loading="lazy" decoding="async"
                        className="w-16 aspect-video rounded-lg object-cover shrink-0" />
                    )}
                    <span className="min-w-0">
                      <span className="block text-[14px] font-medium text-white truncate">
                        {entry.name}
                      </span>
                      <span className="block text-[12px] text-ink-secondary tabular-nums">
                        {exerciseDetail(d, id) ?? entry.muscle} · {def.targetSets} × {def.minReps}–{def.maxReps}
                      </span>
                    </span>
                    {selected ? (
                      <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--app-action)' }} />
                    ) : (
                      <Plus className="h-4 w-4 text-ink-tertiary shrink-0" />
                    )}
                  </button>
                );
              })
            )}
          </div>

          <button
            type="button"
            onClick={() => setMode('custom')}
            className="w-full px-2 py-2 flex items-center justify-center gap-1 text-[13px] font-medium text-ink-secondary hover:text-white transition"
          >
            <span>Nicht dabei? Eigene Übung erstellen</span>
            <ChevronRight className="h-3.5 w-3.5 opacity-65 shrink-0" />
          </button>
        </div>
      )}
    </ModalSheet>
  );
}

function CustomExerciseForm({
  d,
  forSlotId,
  unitIndex = 0,
  initialName = '',
  patch,
  onDone,
}: {
  d: OnboardingDraft;
  forSlotId?: string;
  unitIndex?: number;
  initialName?: string;
  patch: (u: Partial<OnboardingDraft>) => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(initialName);
  const [muscle, setMuscle] = useState<MuscleGroup>('chest');
  const [measure, setMeasure] = useState<MeasureType>('load');
  const [gearChoice, setGearChoice] = useState(d.kit[0] ?? '');

  return (
    <form
      className="space-y-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = name.trim().slice(0, 72);
        if (!trimmed) return;
        let idx = 1;
        while (d.custom[`own_${idx}`]) idx++;
        const id = `own_${idx}`;
        const nextCustom = {
          ...d.custom,
          [id]: { name: trimmed, muscle, measure, gear: gearChoice },
        };
        if (forSlotId) {
          patch({
            custom: nextCustom,
            swaps: { ...d.swaps, [forSlotId]: id },
          });
        } else {
          const customUnits = getNormalizedCustomUnits(d);
          const safeIdx = Math.min(Math.max(0, unitIndex), Math.max(0, customUnits.length - 1));
          const nextUnits = customUnits.map((u, i) =>
            i !== safeIdx
              ? u
              : {
                  ...u,
                  slots: [...u.slots, defaultSlotForExercise(id, measure)],
                },
          );
          patch({
            custom: nextCustom,
            customUnits: nextUnits,
            exercises: nextUnits[0]?.slots.map((s) => s.exerciseId) ?? [...d.exercises, id],
          });
        }
        onDone();
      }}
    >
      <label className="block space-y-1">
        <span className="text-[12px] text-ink-secondary">Übungsname</span>
        <input
          required
          maxLength={72}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="z. B. Kabel-Überzüge"
          className="w-full rounded-xl bg-white/[0.06] px-3 py-2.5 text-[16px] text-white"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-[12px] text-ink-secondary">Zielmuskel</span>
        <div className="relative">
          <select
            value={muscle}
            onChange={(e) => setMuscle(e.target.value as MuscleGroup)}
            className="w-full appearance-none rounded-xl bg-white/[0.06] px-3.5 py-2.5 pr-9 text-[16px] text-white focus:outline-none focus:ring-1 focus:ring-white/25"
          >
            {(Object.entries(MUSCLE_LABELS) as Array<[MuscleGroup, string]>).map(([k, label]) => (
              <option key={k} value={k} className="bg-[#16171c] text-white">
                {label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-secondary" />
        </div>
      </label>

      <label className="block space-y-1">
        <span className="text-[12px] text-ink-secondary">Messart</span>
        <div className="relative">
          <select
            value={measure}
            onChange={(e) => setMeasure(e.target.value as MeasureType)}
            className="w-full appearance-none rounded-xl bg-white/[0.06] px-3.5 py-2.5 pr-9 text-[16px] text-white focus:outline-none focus:ring-1 focus:ring-white/25"
          >
            {Object.entries(measureTypes).map(([k, label]) => (
              <option key={k} value={k} className="bg-[#16171c] text-white">
                {label}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-secondary" />
        </div>
      </label>

      <label className="block space-y-1">
        <span className="text-[12px] text-ink-secondary">Gerät oder Hilfsmittel</span>
        <div className="relative">
          <select
            value={gearChoice}
            onChange={(e) => setGearChoice(e.target.value)}
            className="w-full appearance-none rounded-xl bg-white/[0.06] px-3.5 py-2.5 pr-9 text-[16px] text-white focus:outline-none focus:ring-1 focus:ring-white/25"
          >
            <option value="" className="bg-[#16171c] text-white">
              Keine Angabe
            </option>
            <option value="Studio-Maschine" className="bg-[#16171c] text-white">
              Studio-Maschine
            </option>
            {extraGearGroups.map((group) => (
              <optgroup key={group.title} label={group.title} className="bg-[#16171c] text-white">
                {Object.entries(group.items).map(([k, label]) => (
                  <option key={k} value={k} className="bg-[#16171c] text-white">
                    {label}
                  </option>
                ))}
              </optgroup>
            ))}
            {d.kit.some((k) => !Object.hasOwn(kitLabels, k)) && (
              <optgroup label="Eigene Geräte" className="bg-[#16171c] text-white">
                {d.kit
                  .filter((k) => !Object.hasOwn(kitLabels, k))
                  .map((k) => (
                    <option key={k} value={k} className="bg-[#16171c] text-white">
                      {k}
                    </option>
                  ))}
              </optgroup>
            )}
          </select>
          <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-secondary" />
        </div>
      </label>

      <button
        type="submit"
        disabled={!name.trim()}
        className="w-full h-12 rounded-full bg-white text-black text-[15px] font-semibold disabled:opacity-35"
      >
        {forSlotId ? 'Übung übernehmen' : 'Zum Plan hinzufügen'}
      </button>
    </form>
  );
}

function CustomExerciseSheet({
  d,
  forSlotId,
  unitIndex,
  patch,
  onClose,
}: {
  d: OnboardingDraft;
  forSlotId?: string;
  unitIndex?: number;
  patch: (u: Partial<OnboardingDraft>) => void;
  onClose: () => void;
}) {
  return (
    <ModalSheet open title="Eigene Übung erstellen" onClose={onClose}>
      <div className="pb-2">
        <CustomExerciseForm
          d={d}
          forSlotId={forSlotId}
          unitIndex={unitIndex}
          patch={patch}
          onDone={onClose}
        />
      </div>
    </ModalSheet>
  );
}
