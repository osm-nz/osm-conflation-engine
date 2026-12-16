import { promises as fs } from 'node:fs';
import type {
  Ctx,
  MatchOutput,
  OSMData,
  SourceData,
} from '../../types/index.js';
import { readIgnoreList } from '../download/fetchIgnoreList.js';
import { matchByRef } from './matchByRef.js';
import { matchByName } from './matchByName.js';

export async function match(
  ctx: Ctx,
  sourceData: SourceData,
  osmData: OSMData,
) {
  const { osm_key: osmKey } = ctx.config.merge;
  const output: MatchOutput =
    osmKey === null
      ? matchByName(ctx, sourceData, osmData)
      : matchByRef(ctx, osmKey, sourceData, osmData, await readIgnoreList(ctx));

  await fs.writeFile(ctx.tempFileNames.matches, JSON.stringify(output));

  return { output };
}
