import { promises as fs } from 'node:fs';
import type {
  Ctx,
  MatchOutput,
  OSMData,
  SourceData,
} from '../../types/index.js';
import { matchByRef } from './matchByRef.js';
import { matchByName } from './matchByName.js';

export async function match(
  ctx: Ctx,
  sourceData: SourceData,
  osmData: OSMData,
) {
  const ignoreList = new Set<string>(
    JSON.parse(await fs.readFile(ctx.tempFileNames.ignore_list, 'utf8')),
  );

  const { osm_key: osmKey } = ctx.config.merge;
  const output: MatchOutput =
    osmKey === null
      ? matchByName(ctx, sourceData, osmData, ignoreList)
      : matchByRef(ctx, osmKey, sourceData, osmData, ignoreList);

  await fs.writeFile(ctx.tempFileNames.matches, JSON.stringify(output));

  return { output };
}
