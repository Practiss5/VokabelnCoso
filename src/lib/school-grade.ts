export const SCHOOL_GRADES = ["9H", "10H", "11H"] as const;
export type SchoolGrade = (typeof SCHOOL_GRADES)[number];

export function isSchoolGrade(value: string): value is SchoolGrade {
  return SCHOOL_GRADES.some((grade) => grade === value);
}