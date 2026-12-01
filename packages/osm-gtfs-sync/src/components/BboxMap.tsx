import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import type { BBox } from '../types/config.def.js';
import { bboxToCentroid } from '../helpers/geo.js';
import 'maplibre-gl/dist/maplibre-gl.css';

maplibregl.setWorkerUrl(workerUrl);

const SOURCE = 'bboxes';

const STYLE: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

export interface BboxRectangle {
  bbox: BBox;
  colour: string;
}

const bboxToPolygon = ({ bbox, colour }: BboxRectangle): Feature<Polygon> => ({
  type: 'Feature',
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [bbox.minLon, bbox.minLat],
        [bbox.maxLon, bbox.minLat],
        [bbox.maxLon, bbox.maxLat],
        [bbox.minLon, bbox.maxLat],
        [bbox.minLon, bbox.minLat],
      ],
    ],
  },
  properties: { colour },
});

export const BboxMap: React.FC<{
  rectangles: BboxRectangle[];
}> = ({ rectangles }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map>();

  const centroid = bboxToCentroid(rectangles[0]!.bbox);

  useEffect(() => {
    const newMap = new maplibregl.Map({
      container: containerRef.current!,
      style: STYLE,
      center: [centroid.lon, centroid.lat],
      zoom: 5,
      attributionControl: { compact: true },
    });
    newMap.addControl(new maplibregl.NavigationControl(), 'top-right');

    newMap.on('load', () => {
      newMap.addSource(SOURCE, {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
      newMap.addLayer({
        id: `${SOURCE}-fill`,
        type: 'fill',
        source: SOURCE,
        paint: { 'fill-color': ['get', 'colour'], 'fill-opacity': 0.2 },
      });
      newMap.addLayer({
        id: `${SOURCE}-outline`,
        type: 'line',
        source: SOURCE,
        paint: { 'line-color': ['get', 'colour'], 'line-width': 3 },
      });
      setMap(newMap);
    });

    return () => newMap.remove();
  }, [centroid.lat, centroid.lon]);

  useEffect(() => {
    if (!map) return;

    const data: FeatureCollection = {
      type: 'FeatureCollection',
      features: rectangles.map(bboxToPolygon),
    };
    map.getSource<maplibregl.GeoJSONSource>(SOURCE)?.setData(data);
  }, [map, rectangles]);

  return <div ref={containerRef} style={{ width: '50vw', height: '50vw' }} />;
};
