import { CheckDate, type Config } from '../types/index.js';

/** number of years before we revisit a feature with check_date */
const CHECK_DATE_THRESHOLD_YEARS = 4;

/** checks if an ISO date exists and if it it's less than X years old */
export const isChecked = (v: string | undefined): CheckDate => {
  if (!v) return CheckDate.No;

  const yearsAgo = (Date.now() - +new Date(v)) / 1000 / 60 / 60 / 24 / 365;
  return yearsAgo < CHECK_DATE_THRESHOLD_YEARS
    ? CheckDate.YesRecent
    : CheckDate.YesExpired;
};

export function getProjectId(config: Config) {
  const ref =
    config.merge.osm_key ||
    (config.metadata.project_id && `::noref::${config.metadata.project_id}`);
  if (!ref) {
    throw new SyntaxError(
      'A config with no .merge.osm_key must have .metadata.project_id',
    );
  }
  return ref;
}
