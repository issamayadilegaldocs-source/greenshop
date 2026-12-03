/** Reads every row of a query, page by page: the API caps a single response at 1000 rows. */
export async function fetchAllRows<T, E>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
): Promise<{ data: T[]; error: E | null }> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 999);
    if (error || !data) return { data: rows, error };
    rows.push(...data);
    if (data.length < 1000) return { data: rows, error: null };
  }
}
