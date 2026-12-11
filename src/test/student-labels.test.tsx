import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StudentCodes } from "@/components/StudentCodes";

const mocks = vi.hoisted(() => ({ update: vi.fn(), success: vi.fn(), error: vi.fn(), rows: [{ id: "one", code: "TEST0001", label: "Ancien", student_id: null, revoked: false, created_at: "2026-12-11" }], fail: false }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/student-codes.functions", () => ({ resetStudentPin: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({
  select: () => ({ eq: () => ({ order: () => ({ order: async () => ({ data: mocks.rows, error: null }) }) }) }),
  update: (payload: { label: string }) => {
    mocks.update(payload);
    return { eq: () => ({ eq: () => ({ select: () => ({ single: async () => {
      if (mocks.fail) return { data: null, error: { message: "Refus" } };
      mocks.rows = mocks.rows.map(r => ({ ...r, label: payload.label }));
      return { data: { id: "one" }, error: null };
    } }) }) }) };
  },
}) } }));

beforeEach(() => { mocks.rows = [{ id: "one", code: "TEST0001", label: "Ancien", student_id: null, revoked: false, created_at: "2026-12-11" }]; mocks.fail = false; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });
async function open() {
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><StudentCodes classId="class" /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: /Codes élèves/ }));
  return await screen.findByRole("textbox", { name: "Nom de l’élève 1" });
}
describe("enregistrement explicite des noms", () => {
  it("ne sauvegarde pas au départ du champ puis sauvegarde au clic et relit le nom", async () => {
    const input = await open();
    fireEvent.change(input, { target: { value: "Lucas" } });
    fireEvent.blur(input);
    expect(mocks.update).not.toHaveBeenCalled();
    const save = screen.getAllByRole("button", { name: "Enregistrer les noms" }).at(-1);
    if (!save) throw new Error("Bouton d’enregistrement absent");
    fireEvent.click(save);
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith("1 nom enregistré."));
    expect(mocks.update).toHaveBeenCalledWith({ label: "Lucas" });
    expect(input).toHaveValue("Lucas");
    expect(screen.getAllByRole("button", { name: "Enregistrer les noms" }).every(b => b.hasAttribute("disabled"))).toBe(true);
  });
  it("conserve le nom après un refus et permet de réessayer", async () => {
    const input = await open();
    fireEvent.change(input, { target: { value: "Zoé" } });
    mocks.fail = true;
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(mocks.error).toHaveBeenCalled());
    expect(input).toHaveValue("Zoé");
    expect(mocks.success).not.toHaveBeenCalled();
    mocks.fail = false;
    fireEvent.keyDown(input, { key: "Enter" });
    await waitFor(() => expect(mocks.success).toHaveBeenCalledWith("1 nom enregistré."));
    expect(mocks.rows[0]?.label).toBe("Zoé");
  });
});
