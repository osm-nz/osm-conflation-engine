import type { Tags } from 'osm-api';
import type { NetworkConfig } from '../../types/config.def.ts';
import type { TranslationsObj } from '../translations.ts';
import { normalizeName } from './conflateStopTags.ts';

export function conflateName(
  config: NetworkConfig,
  tags: Tags,
  gtfsName: string,
  translations: TranslationsObj | undefined,
) {
  const tagChanges: Tags = {};

  if (!tags.name) {
    // no name, so add it
    tagChanges.name = gtfsName;
  } else if (
    config.overrideExistingNames &&
    normalizeName(tags.name) !== normalizeName(gtfsName)
  ) {
    // optional mode:
    // we forcefully override the name tag
    tagChanges.name = gtfsName;
    if (tags.official_name) tagChanges.official_name = '🗑️';
  } else if (
    normalizeName(tags.name) !== normalizeName(gtfsName) &&
    normalizeName(tags.official_name) !== normalizeName(gtfsName)
  ) {
    // default mode:
    // respect existing names, so add the GTFS name to the official_name tag
    tagChanges.official_name = gtfsName;
  }

  // 5b. sync translated name:*=* / official_name:*=*

  if (translations && !!Object.keys(translations).length) {
    for (const lang in translations) {
      const nameTag = `name:${lang}`;
      const officialNameTag = `official_name:${lang}`;
      const gtfsLocalisedName = translations[lang];
      if (!gtfsLocalisedName) continue;

      if (!tags[nameTag]) {
        // no name:*=*, so add it
        tagChanges[nameTag] = gtfsLocalisedName;
      } else if (
        config.overrideExistingNames &&
        normalizeName(tags[nameTag]) !== normalizeName(gtfsLocalisedName)
      ) {
        // optional mode:
        // we forcefully override the name:*=* tag
        tagChanges[nameTag] = gtfsLocalisedName;
        if (tags[officialNameTag]) tagChanges[officialNameTag] = '🗑️';
      } else if (
        normalizeName(tags[nameTag]) !== normalizeName(gtfsLocalisedName) &&
        normalizeName(tags[officialNameTag]) !==
          normalizeName(gtfsLocalisedName)
      ) {
        // default mode:
        // respect existing names, so add the GTFS name to the official_name:*=* tag
        tagChanges[officialNameTag] = gtfsLocalisedName;
      }
    }
  }

  return tagChanges;
}
