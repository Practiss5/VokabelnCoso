import { describe, expect, it } from "vitest";
import { isSchoolGrade, SCHOOL_GRADES } from "@/lib/school-grade";

describe("school library degrees", () => {
  it("provides exactly the three requested degrees", () => {
    expect(SCHOOL_GRADES).toEqual(["9H", "10H", "11H"]);
  });
  it.each(["9H", "10H", "11H"])("accepts %s", (grade) => {
    expect(isSchoolGrade(grade)).toBe(true);
  });
  it.each(["A1", "A2", "B1", "8H", "", "10I"])("does not confuse %s with a school degree", (grade) => {
    expect(isSchoolGrade(grade)).toBe(false);
  });
});