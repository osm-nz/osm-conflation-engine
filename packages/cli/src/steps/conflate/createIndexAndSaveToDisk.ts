import { promises as fs } from 'node:fs';
import { join } from 'node:path';
import type { OsmPatch } from 'osm-api';
import type { Feature, Polygon } from 'geojson';
import type {
  ConflateResult,
  Ctx,
  IgnoredLog,
  IndexFile,
  IndexFileProperties,
  MatchOutput,
  OutputLayers,
} from '../../types/index.js';
import { IS_UNIT_TEST } from '../../constants/defaults.js';
import { sha256 as hash } from '../../helpers.js';
import { calcCount } from '../../common/calcCount.js';
import { bboxToPolygon } from '../../common/bboxToPolygon.js';
import { calcBBox } from '../../common/calcBBox.js';
import { readIgnoreList } from '../download/fetchIgnoreList.js';
import { generateReports } from './stats/generateReports.js';
import {
  RECURSIVE_HISTORY_FILE_NAME,
  amendRecursiveHistory,
} from './stats/amendRecursiveHistory.js';
import { DATASET_ID_KEY } from './index.js';

function toId(suburb: string) {
  // macrons are url safe
  return `${suburb.replaceAll(/[^\dA-Za-zĀāĒēĪīŌōŪū]/g, '').slice(0, 100)}_${hash(suburb).slice(0, 6)}`;
}

export async function createIndexAndSaveToDisk(
  ctx: Ctx,
  metrics: ConflateResult,
  matches: MatchOutput,
  output: OutputLayers,
  ignored: IgnoredLog,
): Promise<void> {
  const outputFolder =
    ctx.config.output?.folder || join(process.cwd(), 'output');
  const subFolderName = 'datasets';

  const reports = generateReports(ctx, matches, output, ignored);

  // in ::noref:: mode, merge everything into a single file since
  // the FE UI is different (née Missing Streets)
  const allFeatures = ctx.config.merge.osm_key
    ? []
    : Object.values(output).flatMap((groups) =>
        Object.values(groups).flatMap((layer) => layer.features),
      );

  // we need to manually add the ignored features to the count in ::noref:: mode
  const ignoreList = ctx.config.merge.osm_key
    ? undefined
    : await readIgnoreList(ctx);

  const meta = ctx.config.merge.osm_key
    ? Object.entries(output).flatMap(([category, groups]) =>
        Object.entries(groups).map(([group, items]) => {
          const title = [category, group].filter(Boolean).join(' - ');
          return {
            id: toId(title),
            category,
            group,
            title,
            bbox: items.bbox,
            instructions: items.instructions,
            ...calcCount(items.features),
          };
        }),
      )
    : [
        {
          id: '_all',
          category: '',
          group: '',
          title: 'All',
          bbox: calcBBox(allFeatures),
          instructions: undefined,
          ...calcCount(
            allFeatures.filter(
              (f) =>
                !f.properties[DATASET_ID_KEY] ||
                !ignoreList?.has(f.properties[DATASET_ID_KEY]),
            ),
          ),
        },
      ];

  // create index.geo.json
  const newIndexFile: IndexFile = {
    type: 'FeatureCollection',
    features: meta
      .map(({ bbox, ...other }): Feature<Polygon, IndexFileProperties> => {
        return {
          type: 'Feature',
          geometry: bboxToPolygon(bbox),
          properties: other,
        };
      })
      .toSorted((a, b) => a.properties.title.localeCompare(b.properties.title)),

    __reports: [
      ...Object.keys(reports),
      ...(ctx.config.output?.custom_report_file_names || []),
    ],
  };

  const recursiveHistory = await amendRecursiveHistory(ctx, metrics);

  await fs.mkdir(join(outputFolder, subFolderName), { recursive: true });
  await fs.writeFile(
    join(outputFolder, 'index.geo.json'),
    JSON.stringify(newIndexFile, null, IS_UNIT_TEST ? 2 : undefined),
  );
  await fs.writeFile(
    join(outputFolder, 'metrics.json'),
    JSON.stringify(metrics, null, 2),
  );
  await fs.writeFile(
    join(outputFolder, RECURSIVE_HISTORY_FILE_NAME),
    JSON.stringify(recursiveHistory, null, 2),
  );

  for (const reportName in reports) {
    await fs.writeFile(join(outputFolder, reportName), reports[reportName]!);
  }

  if (ctx.config.merge.osm_key) {
    // if there is a ref tag, then use multiple files
    // save each suburb
    for (const v of meta) {
      const geojson: OsmPatch = {
        type: 'FeatureCollection',
        ...output[v.category]![v.group]!,
      };

      await fs.writeFile(
        join(outputFolder, subFolderName, `${v.id}.osmPatch.geo.json`),
        JSON.stringify(geojson, null, IS_UNIT_TEST ? 2 : undefined),
      );
    }
  } else {
    const all: OsmPatch = { type: 'FeatureCollection', features: allFeatures };
    await fs.writeFile(
      join(outputFolder, subFolderName, '_all.osmPatch.geo.json'),
      JSON.stringify(all, null, IS_UNIT_TEST ? 2 : undefined),
    );
  }
}
