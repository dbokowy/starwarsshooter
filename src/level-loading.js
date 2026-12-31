/** Wait for every named scene dependency, including failures, before starting play. */
export async function prepareLevelAssets(tasks, onProgress = () => {}) {
  let completed = 0;
  const results = await Promise.allSettled(tasks.map(async task => {
    try { return await task.load(); }
    finally { onProgress(++completed, tasks.length); }
  }));
  const failed = results.flatMap((result, index) => result.status === 'rejected' ? [tasks[index].name] : []);
  if (failed.length) throw new Error(`Nie udało się załadować: ${failed.join(', ')}`);
}
