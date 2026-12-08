import { describe, it, expect } from "vitest";
import postgres from "postgres";

const signatures = [
  "public.school_shared_lists(text,integer)",
  "public.school_search_shared_lists(text,text,integer)",
  "public.school_shared_words(uuid,integer)",
  "public.copy_school_list(uuid)",
  "public.set_school_list_shared(uuid,boolean)",
];

describe("school library database permissions", () => {
  for (const signature of signatures) {
    it(`${signature}: authenticated access allowed, visitor access denied`, async () => {
      const connection = process.env["SUPABASE_DB_URL"];
      if (!connection) throw new Error("SUPABASE_DB_URL required for database permission tests");
      const sql = postgres(connection, { max: 1, onnotice: () => {} });
      try {
        const rows = await sql`select has_function_privilege('anon',${signature},'EXECUTE') as anon, has_function_privilege('authenticated',${signature},'EXECUTE') as authenticated`;
        expect(rows[0]?.['anon']).toBe(false);
        expect(rows[0]?.['authenticated']).toBe(true);
      } finally { await sql.end(); }
    });
  }
});
