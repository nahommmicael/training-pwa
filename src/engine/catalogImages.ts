import type { CardioMachineId } from './cardio';

const images = import.meta.glob('../assets/machines/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>;

const strengthImages: Record<string, string> = {};

const groups: Record<string, string[]> = {
  incline_chest_press: ['incline_chest_press'],
  horizontal_chest_press: ['horizontal_chest_press', 'decline_chest_press_machine'],
  lat_pulldown: ['lat_machine', 'lat_pulldown_wide', 'lat_pulldown_bar', 'close_grip_pulldown', 'close_grip_lat_pulldown', 'single_arm_lat_pulldown'],
  assisted_pullup_dip: ['assisted_pullup', 'assisted_chinup', 'assisted_dips'],
  machine_lateral_raise: ['machine_lateral_raise', 'lateral_raise_machine'],
  chest_supported_machine_row: ['chest_supported_machine_row'],
  pec_deck_machine: ['pec_deck_butterfly', 'reverse_pec_deck'],
  shoulder_press_machine: ['shoulder_press_machine'],
  hack_squat: ['hack_squat', 'pendulum_squat'],
  leg_press: ['leg_press_mid', 'leg_press_calf', 'leg_press_calf_raise', 'leg_press_high', 'single_leg_press'],
  seated_leg_curl: ['seated_leg_curl'],
  lying_leg_curl: ['lying_leg_curl'],
  leg_extension: ['leg_extension'],
  hip_thrust_machine: ['hip_thrust_machine'],
  hip_adduction_abduction: ['hip_adduction_machine', 'hip_abduction_machine'],
  standing_calf_raise: ['standing_calf_raise'],
  calf_raise_seated: ['calf_raise_seated'],
  ab_crunch_machine: ['ab_crunch_machine'],
  smith_squat: ['smith_squat', 'smith_bench_press', 'smith_incline_press', 'smith_shoulder_press', 'smith_rdl', 'smith_hip_thrust', 'smith_calf_raise'],
  t_bar_row: ['t_bar_row'],
  cable_tower: ['cable_lateral_raise', 'cable_fly_mid', 'low_to_high_cable_fly', 'high_to_low_cable_fly', 'bayesian_cable_curl', 'cable_kickback', 'cable_triceps_kickback', 'cable_woodchopper', 'cable_pallof_press'],
  cable_pulley_rope: ['overhead_cable_triceps', 'kneeling_cable_crunch', 'face_pulls', 'cable_triceps_pushdown_rope', 'cable_triceps_vbar', 'cable_rope_hammer_curl', 'cable_rope', 'straight_arm_pulldown', 'cable_bicep_curl', 'cable_pull_through'],
  seated_cable_row: ['seated_cable_row_close', 'cable_row_wide', 'single_arm_cable_row'],
  glute_hyperextension: ['glute_hyperextension', 'back_extension_lower_back'],
  preacher_bench: ['preacher_curl', 'db_preacher_curl'],
  power_tower: ['pull_up_free', 'chin_up_free', 'dip_free', 'hanging_leg_raise', 'captain_chair_leg_raise', 'inverted_row'],
  bodyweight_mat: ['bw_squat', 'bw_reverse_lunge', 'pike_push_up', 'hamstring_walkout', 'prone_w_raise', 'prone_pulldown', 'band_seated_row', 'band_pull_apart', 'push_up', 'plank', 'side_plank', 'ab_wheel_rollout', 'reverse_crunch', 'glute_bridge_floor', 'single_leg_glute_bridge', 'dead_bug', 'bodyweight_calf_raise'],
  dumbbells: ['db_rdl', 'goblet_squat', 'bulgarian_split_squat', 'one_arm_db_row', 'seated_db_shoulder_press', 'db_lateral_raise', 'db_hammer_curl', 'db_lunges', 'db_reverse_lunges', 'step_up_db', 'arnold_press', 'shrugs_db', 'db_bent_over_row', 'db_curl_standing', 'db_triceps_overhead', 'db_rear_delt_fly', 'kettlebell_swing', 'db_concentration_curl', 'wrist_curl_db'],
  incline_bench_db: ['db_incline_press', 'incline_db_lateral_raise', 'incline_skullcrusher', 'incline_db_curl', 'chest_supported_db_row', 'incline_db_fly', 'db_incline_bench'],
  flat_bench_db: ['flat_db_press', 'db_floor_press', 'chest_fly_db', 'bench_dips', 'db_pullover'],
  barbell_bench: ['barbell_bench_press', 'close_grip_bench_press', 'decline_bench_press'],
  barbell_incline_bench: ['barbell_incline_bench'],
  power_rack: ['barbell_back_squat', 'barbell_front_squat', 'barbell_ohp', 'barbell_good_morning'],
  barbell_floor: ['barbell_deadlift', 'barbell_sumo_deadlift', 'barbell_rdl', 'barbell_row', 'barbell_hip_thrust', 'barbell_shrugs'],
  ez_bar: ['ez_bar_curl', 'skullcrusher_ez', 'ez_reverse_curl'],
};

for (const [image, ids] of Object.entries(groups)) {
  for (const id of ids) strengthImages[id] = image;
}

export function strengthImage(id: string): string | undefined {
  const image = strengthImages[id];
  return image ? images[`../assets/machines/${image}.png`] : undefined;
}

export function cardioImage(id: CardioMachineId): string | undefined {
  return images[`../assets/machines/${id}.png`];
}
