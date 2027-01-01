import { describe, expect, it } from "vitest";
import { homeworkReviewScope } from "@/lib/homework-review-scope";

const current = { id: "current", created_at: "2026-12-15T09:00:00Z", due_at: "2027-01-04T07:00:00Z", archived_at: null };
const overdue = { id: "overdue", created_at: "2026-12-08T09:00:00Z", due_at: "2026-12-14T07:00:00Z", archived_at: null };
const old = { id: "old", created_at: "2026-10-31T09:00:00Z", due_at: "2026-11-04T07:00:00Z", archived_at: "2026-11-07T09:00:00Z" };

describe("teacher homework review scope", () => {
  it("loads only non-archived homework, including overdue homework", () => {
    const scope = homeworkReviewScope([current, overdue, old], false);
    expect(scope.visible).toEqual([current, overdue]);
    expect(scope.ids).toEqual(["current", "overdue"]);
    expect(scope.filter).not.toContain(old.created_at);
  });
  it("loads archived homework only when the archive view is requested", () => {
    const scope = homeworkReviewScope([current, overdue, old], true);
    expect(scope.visible).toEqual([old]);
    expect(scope.ids).toEqual(["old"]);
    expect(scope.filter).not.toContain(current.created_at);
  });
  it("keeps tagged late answers without a deadline restriction and untagged legacy answers in their exact window", () => {
    expect(homeworkReviewScope([current], false).filter).toBe(
      "homework_id.in.(current),and(homework_id.is.null,created_at.gte.2026-12-15T09:00:00Z,created_at.lte.2027-01-04T07:00:00Z)",
    );
  });
  it("does not request any history when the selected view has no homework", () => {
    expect(homeworkReviewScope([old], false)).toEqual({ visible: [], ids: [], filter: null });
  });
});