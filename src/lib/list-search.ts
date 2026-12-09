export function matchesListSearch(list: { title: string; description?: string | null }, search: string): boolean {
  const term = search.trim().toLocaleLowerCase();
  return !term || list.title.toLocaleLowerCase().includes(term)
    || (list.description ?? "").toLocaleLowerCase().includes(term);
}