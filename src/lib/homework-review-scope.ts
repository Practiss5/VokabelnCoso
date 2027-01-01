type HomeworkScope = { id: string; created_at: string; due_at: string; archived_at?: string | null };

/** Only fetch the displayed homework. Keep untagged legacy answers in each exact assignment window. */
export function homeworkReviewScope<T extends HomeworkScope>(homeworks: readonly T[], archived: boolean) {
  const visible = homeworks.filter((h) => !!h.archived_at === archived);
  return {
    visible,
    ids: visible.map((h) => h.id),
    filter: visible.length ? [
      `homework_id.in.(${visible.map((h) => h.id).join(",")})`,
      ...visible.map((h) => `and(homework_id.is.null,created_at.gte.${h.created_at},created_at.lte.${h.due_at})`),
    ].join(",") : null,
  };
}