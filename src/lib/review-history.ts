import { fetchAllReviews } from "@/lib/fetch-all";

/** Preserved answers are private and RLS-scoped exactly like live answers. */
export async function fetchReviewHistory<T>(page: (table: "reviews" | "deleted_word_reviews", from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const live = await fetchAllReviews((f, t) => page("reviews", f, t));
  const preserved = await fetchAllReviews((f, t) => page("deleted_word_reviews", f, t));
  return [...live, ...preserved];
}
