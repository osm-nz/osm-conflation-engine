import type { RasterSourceSpecification } from 'maplibre-gl';
import type { ELI } from './eli.def.js';

export const DEFAULT_IMAGERY_ID = 'MAPNIK';

/** converts an imagery layer from ELI into a maplibre source */
export function eliToSource(eli: ELI): RasterSourceSpecification {
  let url = eli.url
    .replaceAll('{zoom}', '{z}')
    .replace(
      /{switch:([^}]+)}/,
      (_, options: string) => options.split(',', 1)[0]!,
    );

  let scheme: RasterSourceSpecification['scheme'] = 'xyz';
  if (url.includes('{-y}')) {
    url = url.replaceAll('{-y}', '{y}');
    scheme = 'tms';
  }

  if (eli.type === 'wms') {
    url = url
      .replaceAll('{proj}', 'EPSG:3857')
      .replaceAll('{bbox}', '{bbox-epsg-3857}')
      .replaceAll('{width}', '256')
      .replaceAll('{height}', '256');
  }

  const source: RasterSourceSpecification = {
    type: 'raster',
    tiles: [url],
    tileSize: 256,
    scheme,
  };
  if (eli.min_zoom !== undefined) source.minzoom = eli.min_zoom;
  if (eli.max_zoom !== undefined) source.maxzoom = eli.max_zoom;

  // strip HTML to be compatible with Trusted Types
  const attribution = eli.attribution?.text?.replaceAll(/[<>]/g, '');
  if (attribution) source.attribution = attribution;

  return source;
}
