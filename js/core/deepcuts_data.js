// Deep Cuts stores each category's answer table once (puzzles.json _shared.dc_cats) and each day's questions just name a category.
// answer row = [name, points, "alias|alias", 1 when the points are an estimate]. This fills in prompt + answers for the game.
export function hydrateDeepCuts(puzzles, shared) {
  const cats = (shared && shared.dc_cats) || {};
  return (puzzles || []).map((p) => ({ ...p, questions: (p.questions || []).map((q) => {
    const c = q.cat && cats[q.cat];
    if (!c) return q;
    return { ...q, prompt: q.prompt || c.prompt, answers: c.answers.map((a) => ({ name: a[0], tier: a[1], aliases: a[2] ? a[2].split('|') : [], estimated: !!a[3] })) };
  }) }));
}
