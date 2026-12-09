import type {
  OsmPatchFeature,
  OsmFeature as StandardOsmFeature,
  Tags,
} from 'osm-api';
import type {
  Feature,
  FeatureCollection,
  GeoJsonProperties,
  Geometry,
  Polygon,
} from 'geojson';
import type { Step } from '../constants/defaults.js';
import type { MatchType, SourceData } from './internal.def.js';
import type { Config } from './config.def.js';

export type TagDiff = OsmPatchFeature['properties'];

/** see microsoft/TypeScript#202 */
export type Identity<out T> = { _: T; readonly __: unique symbol };

export type OsmFeatureTypeShort = 'n' | 'w' | 'r';
export type OsmId = `${OsmFeatureTypeShort}${number}`;
export type DatasetId = string & Identity<'DatasetId'>;

export type Vec2 = [lon: number, lat: number];

/** the action from an {@link OsmPatch} file */
export type Action =
  'create' | (OsmPatchFeature['properties']['__action'] & {});

export enum OsmFlags {
  None = 0,
  IsLastEditedByImporter = 1 << 0,
  IsRecentlyChanged = 1 << 1,
  IsChecked = 1 << 2,
  IsCheckedRecently = 1 << 3,
}

export interface OsmFeature {
  id: OsmId;
  sectors: string[];
  centroid: Vec2;
  tags: Tags;
  metadata?: Partial<
    Pick<StandardOsmFeature, 'changeset' | 'version' | 'user' | 'timestamp'>
  >;
  flags: number & OsmFlags;
}

export interface SourceDataFeature<
  G extends Geometry = Geometry,
  P extends GeoJsonProperties = GeoJsonProperties,
> extends Feature<G, P> {
  /** list of sector IDs (h3 hexes) that this feature passes through */
  sectors: string[];
  centroid: Vec2;
}

type MaybePromise<T> = T | Promise<T>;

export interface ConflationResultExtra {
  /** @deprecated this is poorly named, use `extraFeatures` instead */
  createFeatures?: OsmPatchFeature[];
  extraFeatures?: OsmPatchFeature[];
  warnings?: string[];
}

export interface ConflationDiff {
  tags: TagDiff;
  geometry?: Geometry;
}

export interface SingleFeatureConflationResult {
  category?: string;
  group?: string;
  diff: ConflationDiff | undefined;
  extra?: ConflationResultExtra;
}

export interface MutliFeatureConflationResult {
  category?: string;
  group?: string;
  diffPerFeature: { [id: OsmId]: ConflationDiff };
  extra?: ConflationResultExtra;
}

// this is the public API, so any break changes require a major version bump
export interface Callbacks<G extends Geometry, P extends GeoJsonProperties> {
  /**
   * called for every OSM feature, you should return a key which is unique
   * within its sector. For example, this could be the most important tags
   * concatenated together, if those tags are usually unique within the
   * local area (the sector).
   *
   * You can return multiple keys, for example for both `name` and `old_name`.
   * Returning an empty array means the feature will never be matched.
   */
  getLocalKeyForOsm(osmFeature: OsmFeature): string | string[];
  /**
   * see docs for {@link getLocalKeyForOsm}. This is the equivilant callback
   * for the source data, which is called for every feature.
   */
  getLocalKeyForSource(
    sourceFeature: SourceDataFeature<G, P>,
  ): string | string[];

  /**
   * given a ref, this function should return alterantive variants for
   * matching. For example, if the ref is `00123`, this function could
   * return `123`, which will also be considered for matching.
   */
  getAltRefs?(ref: DatasetId): DatasetId[];

  /**
   * optional, by default a username which ends in `_import` is considered
   * to be an importer. Use this callback if you want to customise the
   * behaviour.
   */
  isImportUser?(username: string): boolean;

  // TODO: documentation for each
  mergeOneToOne(input: {
    source: SourceDataFeature<G, P>;
    osm: OsmFeature;
  }): MaybePromise<SingleFeatureConflationResult | undefined>;

  mergeOneToMany?(input: {
    source: SourceDataFeature<G, P>;
    osm: OsmFeature[];
  }): MaybePromise<MutliFeatureConflationResult | undefined>;

  mergeManyToOne?(input: {
    source: SourceDataFeature<G, P>[];
    osm: OsmFeature;
  }): MaybePromise<SingleFeatureConflationResult | undefined>;

  mergeManyToMany?(input: {
    source: SourceDataFeature<G, P>[];
    osm: OsmFeature[];
  }): MaybePromise<MutliFeatureConflationResult | undefined>;

  /**
   * called for OSM features which have a ref tag that does not exist in the
   * source dataset. You need to decide whether to:
   * (1) delete this feature; or
   * (2) only remove the import related tags; or
   * (3) do nothing.
   */
  deleteFeature?(input: {
    osm: OsmFeature;
  }): MaybePromise<SingleFeatureConflationResult | undefined>;

  /**
   * Calls for each feature in the source dataset where a matching feature
   * could not be found in OSM. If there are potential matches, these are
   * supplied using the `osmCandidates` argument. If you choose to accept
   * one of these candidates, return the `selection` property set to that
   * feature's {@link OsmId}. If not, return `selection: undefined`, which
   * will create a new OSM feature instead.
   */
  create(input: {
    source: SourceDataFeature<G, P>;
    osmCandidates: OsmFeature[];
  }): MaybePromise<
    | (SingleFeatureConflationResult & {
        /**
         * undefined means that no selection was made, so we
         * will create a new OSM feature instead
         */
        selection: OsmId | undefined;
      })
    | undefined
  >;

  /**
   * optional, called after the conflation stage once all diffs have been
   * allocated to a group. You can apply any addition transformations to
   * the features in each layer.
   */
  postprocessLayer?(input: {
    category: string;
    group: string;
    features: OsmPatchFeature[];
    osmData: Record<OsmId, OsmFeature>;
    sourceData: SourceData<G, P>;
  }): MaybePromise<void>;

  /**
   * optional, called after the conflation stage for every group. You can
   * return the changeset tags which will be applied to this group, and
   * optionally `instructions` which are shown in the website UI, before
   * someone starts working on this group.
   */
  getChangesetTags?(input: { category: string; group: string }): MaybePromise<{
    instructions?: string;
    changesetTags?: Tags;
  }>;

  /**
   * optional, called ONCE after conflation is finished. use this
   * if you to add any other any other {@link OsmPatchFeature}
   * features to the output, or any warnings.
   */
  addCustomLayers?(): MaybePromise<{
    [category: string]: {
      [group: string]: ConflationResultExtra;
    };
  }>;
}
export interface RunOptions {
  steps?: Step[];
  use_cache?: boolean;
}

export interface ConflateResult {
  config: Config;
  warnings: string[];
  countsByPhase: {
    init: {
      sourceDataset: number;
      osm: {
        // these 4 are mutataly exclusive
        withRef: number;
        duplicateRefs: number;
        semi: number;
        noRef: number;

        // these are independant of the previous 4
        recentlyChecked: number;
        recentlyChanged: number;
        lastEditedByImporter: number;
      };
      ignored: number;
    };
    matched: Record<MatchType, number>;
    conflated: ConflationResult;
  };
}

export interface ConflationResult {
  create: number;
  edit: number;
  delete: number;
  perfect: number;
}

export interface RecursiveHistoryRow {
  date: string;
  conflated: ConflationResult;
}

export interface RecursiveHistoryFile {
  /** ISO Date */
  lastUpdated: string;
  rows: RecursiveHistoryRow[];
}

export interface RunResult {
  conflate?: ConflateResult;
}

export interface IndexFileProperties {
  id: string;
  category: string;
  group: string;
  title: string;
  instructions: string | undefined;
  count: string;
  totalCount: number;
}

/** the shape of `index.geo.json` */
export type IndexFile = FeatureCollection<Polygon, IndexFileProperties> & {
  __reports: string[];
};
