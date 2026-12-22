/** Same rule as public.homework_targets_student: null means the whole class, [] means nobody.
 * Callers must also scope students/homeworks to the current class (RLS enforces this on the server).
 */
export function isHomeworkRecipient(studentId: string, studentIds: readonly string[] | null | undefined): boolean {
  return !!studentId && (studentIds == null || studentIds.includes(studentId));
}

export function homeworkTargets<S extends { id: string }>(students: readonly S[], studentIds: readonly string[] | null | undefined): S[] {
  return students.filter((s) => isHomeworkRecipient(s.id, studentIds));
}

/** One selector for student home, reports and reward statistics. */
export function homeworksForStudent<H extends { student_ids?: readonly string[] | null }>(homeworks: readonly H[], studentId: string): H[] {
  return homeworks.filter((h) => isHomeworkRecipient(studentId, h.student_ids));
}
