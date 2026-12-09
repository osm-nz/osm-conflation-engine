/** checks if the edit-distance between two strings is within a certain threshold */
export function isWithinEditDistance(
  a: string,
  b: string,
  maxEditDistance: number,
) {
  if (Math.abs(a.length - b.length) > maxEditDistance) return false;

  let previousRow = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const currentRow = [i];
    let rowMinimum = i;

    for (let j = 1; j <= b.length; j++) {
      currentRow[j] = Math.min(
        previousRow[j]! + 1,
        currentRow[j - 1]! + 1,
        previousRow[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      rowMinimum = Math.min(rowMinimum, currentRow[j]!);
    }

    if (rowMinimum > maxEditDistance) return false;
    previousRow = currentRow;
  }

  return previousRow[b.length]! <= maxEditDistance;
}
