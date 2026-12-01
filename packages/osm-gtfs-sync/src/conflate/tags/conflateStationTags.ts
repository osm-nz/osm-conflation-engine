import { type Stop, TranslationsTableName } from 'gtfs-types';
import type { Tags } from 'osm-api';
import { getOsmRef, getStopCode } from '../../helpers/data.js';
import type { NetworkConfig } from '../../types/config.def.js';
import type { GetTranslations } from '../translations.ts';
import { deleteIgnoredTags } from './tagHelpers.js';
import { transformName } from './conflateStopTags.js';
import { conflateName } from './conflateName.ts';

const transformStationName = (name: string) =>
  name
    .replaceAll(/(\w)\/(\w)/g, '$1 / $2') // space between slashes
    .replace(/(^\/|\/$)/, ''); // leading or trailing slashes

export function conflateStationTags(
  config: NetworkConfig,
  getTranslations: GetTranslations | undefined,
  tags: Tags,
  gtfsItem: Stop,
) {
  const tagChanges: Tags = {};

  const gtfsStopCode = getStopCode(gtfsItem, config);

  // 0. check the ref tag
  const { key: refKey, value: ref } = getOsmRef('stop', config, tags);
  if (ref !== gtfsStopCode) tagChanges[refKey] = gtfsStopCode;

  // 1. ensure base tags are defined
  if (tags.type !== 'public_transport') tagChanges.type = 'public_transport';
  if (tags.public_transport !== 'stop_area') {
    tagChanges.public_transport = 'stop_area';
  }

  // 2. sync name/official_name
  const translations = getTranslations?.(
    TranslationsTableName.STOPS,
    'stop_name',
    gtfsItem.stop_id,
    gtfsItem.stop_name,
  );

  const gtfsName =
    gtfsItem.stop_name &&
    transformStationName(transformName(gtfsItem.stop_name));
  if (gtfsName) {
    const nameDiff = conflateName(config, tags, gtfsName, translations);
    Object.assign(tagChanges, nameDiff);
  }

  deleteIgnoredTags(config, tagChanges);
  return tagChanges;
}
