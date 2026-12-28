// Strength Level, kg standards, Bodyweight Ratio and level definitions.
// https://strengthlevel.com/strength-standards/{bench-press,squat,deadlift}/kg
const anchors: Record<string, { male: number[]; female: number[] }> = {
  barbell_bench_press: { male: [.5, 1, 1.25, 1.5, 2], female: [.3, .5, .75, 1.1, 1.45] },
  barbell_back_squat: { male: [.75, 1.25, 1.75, 2.25, 2.75], female: [.5, .75, 1.25, 1.75, 2.25] },
  barbell_deadlift: { male: [1, 1.5, 2, 2.5, 3.25], female: [.75, 1, 1.5, 2, 2.5] },
};
const percentiles = [5, 20, 50, 80, 95];

export function strengthReference(id: string, profile: 'male' | 'female' | 'neutral', e1rm: number, weight?: number) {
  if (!weight || weight <= 35 || !Number.isFinite(weight) || profile === 'neutral' || !Object.hasOwn(anchors, id)) return;
  const ratios = anchors[id][profile];
  const ratio = e1rm / weight;
  if (!Number.isFinite(ratio) || ratio < ratios[0]) return;
  for (let i = 1; i < ratios.length; i++) {
    if (ratio > ratios[i]) continue;
    const fraction = (ratio - ratios[i - 1]) / (ratios[i] - ratios[i - 1]);
    return Math.round(percentiles[i - 1] + fraction * (percentiles[i] - percentiles[i - 1]));
  }
  return 95;
}
