import { beforeEach, describe, expect, it, vi } from "vitest";
import { schoolLibraryQuery } from "@/lib/school-library";

const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));

async function read(grade = "all", page = 0, search = "") {
  const options = schoolLibraryQuery(grade, page, search);
  const fn = options.queryFn;
  if (typeof fn !== "function") throw new Error("Query function required");
  return fn({} as Parameters<typeof fn>[0]);
}

describe("school library search query", () => {
  beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: [], error: null }); });
  it("passes the trimmed title/theme search to the server", async () => {
    await read("all", 0, "  La maison  ");
    expect(rpc).toHaveBeenCalledWith("school_search_shared_lists", { _search: "La maison", _offset: 0 });
  });
  it("combines search with the selected school grade", async () => {
    await read("10H", 0, "unité 1");
    expect(rpc).toHaveBeenCalledWith("school_search_shared_lists", { _search: "unité 1", _grade: "10H", _offset: 0 });
  });
  it("keeps the search when requesting the second page", async () => {
    await read("9H", 1, "animaux");
    expect(rpc).toHaveBeenCalledWith("school_search_shared_lists", { _search: "animaux", _grade: "9H", _offset: 24 });
  });
  it("separates cached results for different search terms", () => {
    expect(schoolLibraryQuery("9H", 0, "maison").queryKey).not.toEqual(schoolLibraryQuery("9H", 0, "animaux").queryKey);
  });
  it("clearing the search requests all lists in the chosen grade", async () => {
    await read("11H", 0, "");
    expect(rpc).toHaveBeenCalledWith("school_search_shared_lists", { _search: "", _grade: "11H", _offset: 0 });
  });
});