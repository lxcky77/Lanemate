// The tracking module: the stored record of every open pull request, and the rule that each
// pull request of an overlapping pair is warned only once. It owns the storage keys, the
// prefix query and its paging, the clean-up of records left by earlier versions, and the
// atomic claim behind the once-only rule.
//
// Interface. A pull request reference is { repoId, prId }; a record has these fields, so a
// record can be passed wherever a reference is asked for. `record.key` identifies a record
// and is the same for every record of one pull request.
//   get(ref)                        the stored record as it is, or undefined
//   track(fields)                   saves the record of a pull request, replacing an older
//                                   one, and returns it with its `key`
//   forget(ref)                     deletes the record; no error when there is none
//   openIn(repoId)                  every open record of a repository
//   fillInFiles(ref, files)         saves freshly read files into a record whose files were
//                                   unknown: null when the record is gone, otherwise
//                                   { record, saved }, where saved is false when a newer
//                                   update had already filled them in
//   warnEachOnce(record, other, post)
//                                   calls post(target) for each pull request of the pair
//                                   that has not been warned about it yet, `record` first.
//                                   post returns true when the warning was posted. Never
//                                   throws because of post or of a claim.
//
// `storage` is the low-level seam: get(key), set(key, value, options), delete(key) and
// queryPrefix(prefix, cursor) -> { results: [{ key, value }], nextCursor }, with the meaning
// of the same operations of @forge/kvs. src/index.js passes in the adapter over @forge/kvs;
// tests pass in test-support/memory-storage.js. Nothing here imports Forge, so the module
// runs under `npm test`.
//
// Storage layout:
//   pr:<repoUuid>:<prId>              the record of an open pull request
//   warned:<keyA>:<keyB>:<prId>       true once that pull request of the pair was warned;
//                                     keyA and keyB are the two record keys, sorted
//   warned:<keyA>:<keyB>              written by earlier versions: both were warned

// Storage keys may only contain a-z A-Z 0-9 : . _ - # and spaces, so the braces come off
const unbrace = (id) => id.replace(/[{}]/g, '');
const repoPrefix = (repoId) => `pr:${unbrace(repoId)}:`;
const keyOf = (ref) => `${repoPrefix(ref.repoId)}${ref.prId}`;

export const createTracking = (storage) => {
  const get = (ref) => storage.get(keyOf(ref));

  // A plain save: the newest event of a pull request wins
  const track = async (fields) => {
    const record = { key: keyOf(fields), ...fields };
    await storage.set(record.key, record);
    return record;
  };

  // Nothing about a closed pull request is kept. The "warned" keys stay, and they hold only
  // repository and pull request ids.
  const forget = (ref) => storage.delete(keyOf(ref));

  // Reads every open pull request record of a repository. A prefix query replaces the old
  // shared "active" list, which two events arriving at once could overwrite.
  const openIn = async (repoId) => {
    const records = [];
    let cursor;
    do {
      const page = await storage.queryPrefix(repoPrefix(repoId), cursor);
      for (const { key, value } of page.results) {
        if (value && value.state === 'OPEN') {
          // Records saved before 0.1.0-beta.2 held the author's name
          const { author, ...record } = value;
          if ('author' in value) {
            // Rewrite the stored record without the name. A plain set is enough here: only
            // records from before 0.1.0-beta.2 have the field, and every save since then writes
            // the record without it, so this runs once per old record. In that one moment a
            // close event or an update of the same pull request could be overwritten.
            // A failed rewrite must not stop the read; the next read tries again.
            await storage
              .set(key, record)
              .catch((error) => console.error('Lanemate: could not remove old author name', key, error));
          }
          records.push(record);
        } else {
          // Records of closed pull requests left over from before 0.1.0-beta.2
          await storage
            .delete(key)
            .catch((error) => console.error('Lanemate: could not delete old record', key, error));
        }
      }
      cursor = page.nextCursor;
    } while (cursor);
    return records;
  };

  const fillInFiles = async (ref, files) => {
    // The stored record is read again just before saving: a close event may have deleted it,
    // or a newer update may have replaced it while Bitbucket was being read
    const stored = await storage.get(keyOf(ref));
    if (!stored || stored.state !== 'OPEN') return null;
    // Records saved before 0.1.0-beta.2 held the author's name
    const { author, filesUnknown, ...rest } = stored;
    if (!filesUnknown) return { record: rest, saved: false };

    const record = { ...rest, files };
    await storage.set(keyOf(ref), record);
    return { record, saved: true };
  };

  const warnEachOnce = async (record, other, post) => {
    const pairKey = `warned:${[keyOf(record), keyOf(other)].sort().join(':')}`;
    // Earlier versions kept one key per pair, set before the comments were posted. Such a
    // pair counts as warned on both sides, so nobody gets a second warning after an upgrade.
    if ((await storage.get(pairKey)) !== undefined) return;

    await warnOnce(`${pairKey}:${record.prId}`, record, post);
    await warnOnce(`${pairKey}:${other.prId}`, other, post);
  };

  // Warns one pull request of a pair, unless that pull request already has its warning. The
  // claim comes before the post and is kept only when the warning was posted, so a failed
  // warning is tried again on a later update of either pull request.
  const warnOnce = async (claimKey, target, post) => {
    // FAIL_IF_EXISTS makes the claim atomic, so two events arriving at once can't both warn
    try {
      await storage.set(claimKey, true, { keyPolicy: 'FAIL_IF_EXISTS' });
    } catch (error) {
      // KEY_CONFLICT means this pull request was already warned about the pair
      if (error?.code !== 'KEY_CONFLICT') {
        console.error('Lanemate: could not record warning', claimKey, error);
      }
      return;
    }

    let posted = false;
    try {
      posted = await post(target);
    } catch (error) {
      console.error('Lanemate: could not write warning', claimKey, error);
    }
    if (posted) return;

    // Give the claim back so the next update tries again. If this fails the claim stays and
    // this pull request is not warned about the pair.
    try {
      await storage.delete(claimKey);
    } catch (error) {
      console.error('Lanemate: could not release warning claim', claimKey, error);
    }
  };

  return { get, track, forget, openIn, fillInFiles, warnEachOnce };
};
