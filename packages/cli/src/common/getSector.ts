import type { Geometry } from 'geojson';
import {
  POLYGON_TO_CELLS_FLAGS,
  gridPathCells,
  latLngToCell,
  polygonToCellsExperimental,
} from 'h3-js';
import { DEFAULT_SECTOR_RESOLUTION } from '../constants/defaults.js';

/** converts geojson geometry into a sorted list of h3 grids. */
export function getSector(
  geometry: Geometry,
  _resolution: number | undefined,
): string[] {
  const resolution = _resolution || DEFAULT_SECTOR_RESOLUTION;
  switch (geometry.type) {
    case 'GeometryCollection': {
      throw new Error('not supported');
    }

    case 'Point': {
      return [
        latLngToCell(
          geometry.coordinates[1]!,
          geometry.coordinates[0]!,
          resolution,
        ),
      ];
    }

    case 'MultiPoint': {
      const grids = new Set<string>();
      for (const [lon, lat] of geometry.coordinates) {
        const grid = latLngToCell(lat!, lon!, resolution);
        grids.add(grid);
      }
      return [...grids].toSorted();
    }

    case 'LineString':
    case 'MultiLineString': {
      // this is cheaper than polygonToCells
      const grids = new Set<string>();
      const lines =
        geometry.type === 'LineString'
          ? [geometry.coordinates]
          : geometry.coordinates;
      for (const line of lines) {
        let prev: string | undefined;
        for (const [lon, lat] of line) {
          const grid = latLngToCell(lat!, lon!, resolution);
          grids.add(grid);

          // if we crossed a grid boundary, we might actually have
          // crossed multiple grids, if we had an extremely long straight
          // segment with no vertexes in the intermediate grids.
          if (prev && grid !== prev) {
            try {
              for (const gridd of gridPathCells(prev, grid)) {
                grids.add(gridd);
              }
            } catch {
              // gridPathCells crashes for extremely long lines, which we
              // can just ignore, because we'll never have lines that span
              // the globe.
            }
          }
          prev = grid;
        }
      }
      return [...grids].toSorted();
    }

    case 'Polygon': {
      return polygonToCellsExperimental(
        geometry.coordinates,
        resolution,
        POLYGON_TO_CELLS_FLAGS.containmentOverlapping,
        true,
      ).toSorted();
    }

    case 'MultiPolygon': {
      const grids = new Set<string>();
      for (const ring of geometry.coordinates) {
        const newGrids = polygonToCellsExperimental(
          ring,
          resolution,
          POLYGON_TO_CELLS_FLAGS.containmentOverlapping,
          true,
        );
        for (const grid of newGrids) grids.add(grid);
      }
      return [...grids].toSorted();
    }

    default: {
      throw new TypeError(geometry satisfies never);
    }
  }
}
