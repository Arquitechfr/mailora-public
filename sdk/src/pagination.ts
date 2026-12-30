interface Page<T> {
  data: T[];
  hasMore: boolean;
}

/**
 * Every item of a paginated list, page after page, read only as you go.
 *
 * @example
 * for await (const contact of paginate((page) => mailora.contacts.list({ page, limit: 100 }))) {
 *   console.log(contact.email);
 * }
 */
export async function* paginate<T>(read: (page: number) => Promise<Page<T>>, { from = 1 }: { from?: number } = {}): AsyncGenerator<T, void, undefined> {
  for (let page = from; ; page += 1) {
    const { data, hasMore } = await read(page);
    yield* data;
    if (!hasMore) return;
  }
}
