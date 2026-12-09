import { describe, expect, it } from 'vitest';
import type { LineString } from 'geojson';
import { matchByName } from '../matchByName.js';
import {
  type Ctx,
  MatchType,
  type OSMData,
  type SourceData,
} from '../../../types/internal.def.js';
import {
  type DatasetId,
  type OsmFeature,
  OsmFlags,
  type OsmId,
  type Vec2,
} from '../../../types/callbacks.def.js';
import { getNameCode } from '../../../util/names.js';

type MockSource = { id: string; name: string };

const NAME_KEYS = ['name', 'old_name', 'not:name'];

const ctx = {
  config: { merge: { osm_key: null, dataset_column: 'id' } },
  callbacks: {
    getLocalKeyForOsm: (o) =>
      o.id.startsWith('n')
        ? []
        : NAME_KEYS.flatMap((k) => o.tags[k]?.split(';') || []).map(
            getNameCode,
          ),
    getLocalKeyForSource: (s) => getNameCode(s.properties.name),
  },
} as Ctx<LineString, MockSource>;

/** a 100m long east-west street, starting at `lng` */
const createSourceRow = (
  id: string,
  name: string,
  lng: number,
  sectors = ['s1'],
): SourceData<LineString, MockSource> => ({
  [<DatasetId>id]: {
    type: 'Feature',
    id,
    centroid: [lng + 0.0005, -36],
    properties: { id, name },
    geometry: {
      type: 'LineString',
      coordinates: [
        [lng, -36],
        [lng + 0.001, -36],
      ],
    },
    sectors,
  },
});

const createOsmFeature = (
  id: OsmId,
  tags: Record<string, string>,
  centroid: Vec2,
  sector = 's1',
): OsmFeature => ({
  id,
  tags,
  centroid,
  sectors: [sector],
  flags: OsmFlags.None,
});

const toOsmData = (features: OsmFeature[]): OSMData => ({
  withRef: {},
  duplicateRefs: {},
  semi: {},
  noRef: Object.fromEntries(features.map((f) => [f.id, f])),
  count: 0,
});

describe(matchByName, () => {
  it('matches features by name', () => {
    const sourceData: SourceData = {
      ...createSourceRow('r1', 'Bob Street', 176), // 1:1
      ...createSourceRow('r2', 'Long Road', 176, ['s1', 's2']), // 1:1, but in a different sector
      ...createSourceRow('r3', 'Split Road', 176), // 1:many
      ...createSourceRow('r4', 'Renamed Road', 176), // 1:1 via old_name
      ...createSourceRow('r5', 'Wrong Road', 176), // 1:1 via not:name
      ...createSourceRow('r6', 'Far Away Road', 176), // missing, OSM is 50km away
      ...createSourceRow('r7', 'Missing Road', 176), // missing, no candidates
      ...createSourceRow('r8', 'Typo Street', 176), // missing, but there's a near match
      ...createSourceRow('r9', 'Kāwerau Avenue', 176), // missing, but there's a near match without macrons
      ...createSourceRow('r10', 'Bobs Street', 176), // missing, the near match was already matched to r1
      ...createSourceRow('r11', 'Ignored Road', 176), // in the ignore list
    };
    const osmData = toOsmData([
      createOsmFeature('w1', { name: 'Bob Street' }, [176.0005, -36]),
      createOsmFeature('w2', { name: 'Long Road' }, [176.0005, -36], 's2'),
      createOsmFeature('w3', { name: 'Split Road' }, [176.0002, -36]),
      createOsmFeature('w4', { name: 'Split Road' }, [176.0008, -36]),
      createOsmFeature(
        'w5',
        { name: 'New Road', old_name: 'Renamed Road' },
        [176.0005, -36],
      ),
      createOsmFeature(
        'w6',
        { name: 'Right Road', 'not:name': 'Wrong Road' },
        [176.0005, -36],
      ),
      createOsmFeature('w7', { name: 'Far Away Road' }, [176.6, -36]),
      createOsmFeature('w8', { name: 'Typo Stret' }, [176.0005, -36]),
      createOsmFeature('w9', { name: 'Kawerau Avenue' }, [176.0005, -36]),
      createOsmFeature('w10', { name: 'Ignored Road' }, [176.0005, -36]),
      createOsmFeature('n1', { name: 'Missing Road' }, [176.0005, -36]), // nodes are skipped
    ]);

    const output = matchByName(
      ctx as Ctx,
      sourceData,
      osmData,
      new Set(['r11']),
    );

    expect(output).toStrictEqual({
      [MatchType.OneToOne]: [
        { source: 'r1', osm: 'w1' },
        { source: 'r2', osm: 'w2' },
        { source: 'r4', osm: 'w5' },
        { source: 'r5', osm: 'w6' },
      ],
      [MatchType.OneToMany]: [{ source: 'r3', osm: ['w3', 'w4'] }],
      [MatchType.ManyToOne]: {},
      [MatchType.ManyToMany]: [],
      [MatchType.Delete]: [],
      [MatchType.Guess]: [
        { source: 'r6', osmCandidates: [] },
        { source: 'r7', osmCandidates: [] },
        { source: 'r8', osmCandidates: ['w8'] },
        { source: 'r9', osmCandidates: ['w9'] },
        { source: 'r10', osmCandidates: [] },
      ],
    });
  });

  it('sorts the near matches by distance', () => {
    const sourceData: SourceData = createSourceRow('r1', 'Typo Street', 176);
    const osmData = toOsmData([
      createOsmFeature('w1', { name: 'Typo Streat' }, [176.005, -36]),
      createOsmFeature('w2', { name: 'Typo Sreet' }, [176.001, -36]),
      createOsmFeature('w3', { name: 'Typo Streets' }, [176.05, -36]), // too far
    ]);

    expect(
      matchByName(ctx as Ctx, sourceData, osmData, new Set())[MatchType.Guess],
    ).toStrictEqual([{ source: 'r1', osmCandidates: ['w2', 'w1'] }]);
  });
});
