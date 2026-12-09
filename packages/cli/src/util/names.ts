/**
 * normalises a name for use as a comparator key.
 * TODO: this should be a region-specific configuration.
 */
export function getNameCode(name: string) {
  return name
    .toLowerCase()
    .replace(/saint /, 'st ')
    .replace(/mount /, 'mt ')
    .replace(/number /, 'no ')
    .normalize('NFD')
    .replaceAll(/(?!̄)\p{M}/gu, '') // strip all diacritics except macrons
    .normalize('NFC') // strip all remaining characters except these
    .replaceAll(/[^A-Za-z0-9āēīōū]/g, '');
}
