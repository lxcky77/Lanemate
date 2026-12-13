// An in-memory storage object for tests, with the few operations src/lanemate.js uses. It
// behaves like @forge/kvs where the event handling depends on it: a missing key reads as
// undefined, FAIL_IF_EXISTS rejects with the code KEY_CONFLICT, and a query comes in pages.
// Ticket #29 turns storage into a module of its own; until then this is the minimum.

export const createMemoryStorage = ({ pageSize = 100 } = {}) => {
  const entries = new Map();
  // Values are copied on the way in and out, as real storage would
  const copy = (value) => structuredClone(value);

  return {
    get: async (key) => (entries.has(key) ? copy(entries.get(key)) : undefined),
    set: async (key, value, options) => {
      if (options?.keyPolicy === 'FAIL_IF_EXISTS' && entries.has(key)) {
        throw Object.assign(new Error(`Key ${key} already exists`), { code: 'KEY_CONFLICT' });
      }
      entries.set(key, copy(value));
    },
    delete: async (key) => {
      entries.delete(key);
    },
    // The cursor is the last key of the page before
    queryPrefix: async (prefix, cursor) => {
      const keys = [...entries.keys()]
        .filter((key) => key.startsWith(prefix))
        .sort()
        .filter((key) => !cursor || key > cursor);
      const page = keys.slice(0, pageSize);
      return {
        results: page.map((key) => ({ key, value: copy(entries.get(key)) })),
        nextCursor: keys.length > pageSize ? page[page.length - 1] : undefined,
      };
    },

    // For the test to look inside
    keys: () => [...entries.keys()].sort(),
  };
};
