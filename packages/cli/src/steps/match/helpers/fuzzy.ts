// only used for comparing names
export const stripMacrons = (str: string) =>
  str.normalize('NFD').replaceAll(/[̀-ͯ]/g, '');

/** lower threshold for short names */
export const getMaxEditDistance = (key: string) => (key.length < 12 ? 1 : 2);

/**
 * Perf optimisation trick: This function returns every string that
 * can be created by deleting up to N characters.
 * Given two strings with an edit distance of N, they must share at
 * least one member of their sets
 */
export function getDeleteVariants(str: string, maxDeletions: 1 | 2 = 2) {
  const variants = new Set([str]);
  for (let i = 0; i < str.length; i++) {
    const once = str.slice(0, i) + str.slice(i + 1);
    variants.add(once);
    if (maxDeletions < 2) continue;
    for (let j = i; j < once.length; j++) {
      variants.add(once.slice(0, j) + once.slice(j + 1));
    }
  }
  return variants;
}
