/**
 * Links added together form a batch. Tells when the last one is through, so that
 * there is one notification per batch and not one per file.
 *
 * Loaded as a plain script by index.html and via require() in the tests.
 */
const createBatches = () => {
  const batches = new Map();
  return {
    open: (batch, id) => {
      const entry = batches.get(batch) || {
        ids: new Set(),
        folders: new Set(),
        done: 0,
        failed: 0,
      };
      entry.ids.add(id);
      batches.set(batch, entry);
    },
    /**
     * @param {'done'|'failed'|'removed'} result
     * @param {string} [folder]  where the files of this entry are
     * @returns {{done: number, failed: number, folder: string|null}|null} totals once
     *   nothing is left; folder is null if the files are not all in the same one
     */
    settle: (batch, id, result, folder) => {
      const entry = batches.get(batch);
      if (!entry || !entry.ids.delete(id)) return null;
      if (result !== 'removed') entry[result] += 1;
      if (result === 'done') entry.folders.add(folder);
      if (entry.ids.size > 0) return null;
      batches.delete(batch);
      const [first = null] = entry.folders;
      return {
        done: entry.done,
        failed: entry.failed,
        folder: entry.folders.size === 1 ? first : null,
      };
    },
  };
};

if (typeof module !== 'undefined') module.exports = { createBatches };
