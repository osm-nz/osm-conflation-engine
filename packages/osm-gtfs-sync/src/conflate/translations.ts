import type { SqlWorker } from 'gtfs-sqlite';
import type {
  GtfsFiles,
  LegacyTranslations,
  Translations,
  TranslationsTableName,
} from 'gtfs-types';

export type TranslationsObj = {
  [targetLang: string]: string;
};

interface TLegacy {
  [sourceString: string]: TranslationsObj;
}

type TStandardised = Partial<
  Record<
    TranslationsTableName,
    {
      byPk: {
        [primaryKey: string]: {
          [columnName: string]: TranslationsObj;
        };
      };
      byValue: {
        [columnName: string]: TLegacy;
      };
    }
  >
>;

/** GTFS stores it fully uppercase, so we need to normalise the case back to the normal mix (e.g. `zh-Hans`) */
function normaliseLanguage(language: string) {
  try {
    return new Intl.Locale(language).toString();
  } catch {
    return language; // invalid lang
  }
}

/** gets a translatable string from `translations.txt` if it exists */
export type GetTranslations = <T extends TranslationsTableName>(
  tableName: T,
  columnName: keyof GtfsFiles[`${T}.txt`],
  primaryKey: string | number,
  untranslated: string | undefined,
) => TranslationsObj | undefined;

/** parses `translations.txt` */
export async function loadTranslations(
  comms: SqlWorker,
): Promise<GetTranslations | undefined> {
  // abort if the table doesn't even exist
  if (!(await comms.getColumns('translations')).size) return undefined;

  const legacy: TLegacy = {};
  const standardised: TStandardised = {};

  // useless block so that `all` can get gc'd
  {
    const all = await comms.exec<Translations | LegacyTranslations>(
      /* sql */ ' SELECT * from translations',
    );

    for (const row of all) {
      if ('trans_id' in row && row.trans_id) {
        // legacy format
        legacy[row.trans_id] ||= {};
        legacy[row.trans_id][normaliseLanguage(row.lang)] = row.translation;
      } else if ('table_name' in row && row.table_name) {
        // standardised format
        const language = normaliseLanguage(row.language);
        standardised[row.table_name] ||= { byPk: {}, byValue: {} };
        if (row.record_id) {
          // option 1: by primary key
          standardised[row.table_name]!.byPk[row.record_id] ||= {};
          standardised[row.table_name]!.byPk[row.record_id][row.field_name] ||=
            {};
          standardised[row.table_name]!.byPk[row.record_id][row.field_name][
            language
          ] = row.translation;
        } else if (row.field_value) {
          // option 2: by value
          standardised[row.table_name]!.byValue[row.field_name] ||= {};
          standardised[row.table_name]!.byValue[row.field_name][
            row.field_value
          ] ||= {};
          standardised[row.table_name]!.byValue[row.field_name][
            row.field_value
          ][language] ||= row.translation;
        }
      }
    }
  }

  return function getTranslation(
    tableName,
    columnName,
    primaryKey,
    untranslated = '',
  ) {
    const merged: TranslationsObj = {
      ...legacy[untranslated],
      ...standardised[tableName]?.byValue?.[<never>columnName]?.[untranslated],
      ...standardised[tableName]?.byPk?.[primaryKey]?.[<never>columnName],
    };
    return Object.keys(merged).length ? merged : undefined;
  };
}
