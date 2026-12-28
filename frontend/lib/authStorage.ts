// Some phones reject SecureStore items over 2 KB. Split large sessions into
// UTF-8-safe blocks, publishing the index only after all blocks are written.
type Store = {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
};

export function sessionStorageAdapter(store: Store, newId: () => string) {
  async function keys(name: string): Promise<string[]> {
    const index = await store.read(name);
    if (!index) return [];
    const [id, count] = index.split(":");
    if (!/^[\w-]+$/.test(id) || !/^\d{1,4}$/.test(count)) return [];
    return Array.from({ length: Number(count) }, (_, i) => name + "." + id + "." + i);
  }

  return {
    async getItem(name: string) {
      const parts = await keys(name);
      if (!parts.length) return null;
      const blocks = await Promise.all(parts.map(store.read));
      return blocks.includes(null) ? null : blocks.join("");
    },
    async setItem(name: string, value: string) {
      const previous = await keys(name);
      const id = newId();
      const blocks = value.match(/[\s\S]{1,500}/gu) || [""];
      const written: string[] = [];
      try {
        for (const block of blocks) {
          const key = name + "." + id + "." + written.length;
          await store.write(key, block);
          written.push(key);
        }
        await store.write(name, id + ":" + written.length);
      } catch (error) {
        await Promise.allSettled(written.map(store.remove));
        throw error;
      }
      await Promise.allSettled(previous.map(store.remove));
    },
    async removeItem(name: string) {
      const parts = await keys(name);
      await store.remove(name);
      await Promise.all(parts.map(store.remove));
    },
  };
}
