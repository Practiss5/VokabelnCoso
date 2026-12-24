/** Frozen selection intersected with the words still available. New list words never join it. */
export function homeworkWordIds(selected: readonly string[] | null | undefined, available: readonly string[]): string[] {
  const ids = selected?.length ? new Set(selected) : null;
  return [...new Set(available)].filter((id) => !ids || ids.has(id));
}
