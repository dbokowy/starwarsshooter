export const LEVEL_TWO_MIN_LOADING_MS = 4000;
export const LEVEL_TWO_LOADING_TIPS = [
  'Prom Lambda ma wytrzymalszy kadłub niż myśliwce TIE.',
  'Schowaj się w polu złomu, by zgubić pościg.',
  'Wrogowie mogą rozbić się o wrak i kosmiczny złom.',
  'Ciężkie działa krążowników niszczą myśliwce jednym trafieniem.',
  'Skrzydłowi pomagają ci walczyć z wrogami.'
];

export function getLevelTwoLoadingTip(random = Math.random) {
  return LEVEL_TWO_LOADING_TIPS[Math.floor(random() * LEVEL_TWO_LOADING_TIPS.length)];
}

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
