import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const schoolLibraryQuery = (grade = "all", page = 0, search = "") => queryOptions({
  queryKey: ["school-library", grade, page, search.trim()],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("school_search_shared_lists", { _search: search.trim(), ...(grade === "all" ? {} : { _grade: grade }), _offset: page * 24 });
    if (error) throw error;
    return data;
  },
});

export const schoolWordsQuery = (listId: string, page = 0) => queryOptions({
  queryKey: ["school-library-words", listId, page],
  queryFn: async () => {
    const { data, error } = await supabase.rpc("school_shared_words", { _list: listId, _offset: page * 50 });
    if (error) throw error;
    return data;
  },
});