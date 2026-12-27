export function normalizeSchoolText(value: string): string {
  return (value || '')
    .trim()
    .toLowerCase()
    .replace(/\b(in|at|the|of)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function labelKeys(value: string): string[] {
  const normalized = normalizeSchoolText(value);
  if (!normalized) return [];
  const keys = new Set<string>([normalized]);
  keys.add(
    normalized
      .replace(/\b(study abroad|semester|program)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  );
  return [...keys].filter(Boolean);
}

export function studentCountsForPrograms(
  programs: { id: string; name: string; shortName: string; slug: string }[],
  labelCounts: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  const byKey = new Map<string, string>();
  for (const program of programs) {
    out[program.id] = 0;
    for (const key of [program.name, program.shortName, program.slug]) {
      for (const normalized of labelKeys(key)) {
        if (!byKey.has(normalized)) byKey.set(normalized, program.id);
      }
    }
  }

  for (const [label, count] of Object.entries(labelCounts)) {
    if (!count) continue;
    const id = labelKeys(label)
      .map((key) => byKey.get(key))
      .find(Boolean);
    if (id) out[id] += count;
  }
  return out;
}

export function programLabelMatches(
  program: { name: string; shortName: string },
  label: string,
): boolean {
  const needle = label.trim().toLowerCase();
  if (!needle) return false;
  if (needle === program.name.trim().toLowerCase()) return true;
  const shortName = program.shortName.trim().toLowerCase();
  return Boolean(shortName) && needle === shortName;
}
