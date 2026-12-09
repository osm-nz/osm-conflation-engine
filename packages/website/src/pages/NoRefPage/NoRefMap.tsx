import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Group, Select } from '@mantine/core';
import * as maplibregl from 'maplibre-gl';
import type { ExpressionSpecification } from 'maplibre-gl';
import type { OsmPatch, OsmPatchFeature } from 'osm-api';
import type { Project } from '../../api/conflation.js';
import { calcBBox } from '../../util/geo.js';
import { IS_SELECTED, createMap } from '../ProjectPage/map-utils.js';
import { IssuePopup } from './IssuePopup.js';
import { useImagery } from './useImagery.js';
import { useKeyboardShortcut } from './useKeyboardShortcut.js';
import classes from './NoRefPage.module.css';

const SOURCE = 'issues';
const ISSUES_LINE = 'issues-line';
const ISSUES_POINT = 'issues-point';
const ISSUES_CLICK_TARGET = 'issues-click-target';

const ALL_LAYERS = [ISSUES_LINE, ISSUES_POINT, ISSUES_CLICK_TARGET];
const CLICKABLE_LAYERS = [ISSUES_CLICK_TARGET, ISSUES_POINT];

/** orange for typos, red for missing */
const COLOUR: ExpressionSpecification = [
  'case',
  ['==', ['get', '__action'], 'edit'],
  '#f90',
  '#e00',
];

const OPACITY: ExpressionSpecification = ['case', IS_SELECTED, 0.3, 1];

interface Selection {
  index: number;
  issue: OsmPatchFeature;
  lngLat: maplibregl.LngLat;
}

const getExtentKey = (refTag: string) => `mapExtent-${refTag}`;

function readExtent(refTag: string) {
  try {
    const [zoom, lat, lng] = localStorage
      .getItem(getExtentKey(refTag))!
      .split('/')
      .map(Number) as [z: number, lat: number, lon: number];
    if (Number.isNaN(zoom + lat + lng)) return undefined;
    return { zoom, center: { lat, lng } };
  } catch {
    return undefined;
  }
}

function saveExtent(refTag: string, map: maplibregl.Map) {
  const { lat, lng } = map.getCenter();
  try {
    localStorage.setItem(
      getExtentKey(refTag),
      [map.getZoom().toFixed(2), lat.toFixed(5), lng.toFixed(5)].join('/'),
    );
  } catch {
    // not important
  }
}

export const NoRefMap: React.FC<{
  project: Project;
  osmPatch: OsmPatch;
  /** extra buttons to show next to the imagery picker */
  children?: React.ReactNode;
}> = ({ project, osmPatch, children }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map>();
  const [popupPortal] = useState(() => document.createElement('div'));
  const [selected, setSelected] = useState<Selection>();
  const [hidden, setHidden] = useState(false);

  const { refTag } = project;
  const imagery = useImagery(map, ISSUES_LINE);

  useEffect(() => {
    const newMap = createMap(containerRef.current!);

    const popup = new maplibregl.Popup({
      closeOnClick: false,
      offset: 8,
      maxWidth: '360px',
    }).setDOMContent(popupPortal);
    popup.on('close', () => setSelected(undefined));

    newMap.on('load', () => {
      newMap.addSource(SOURCE, {
        type: 'geojson',
        data: osmPatch,
        // so that we can find the original feature, since maplibre
        // stringifies nested properties like __oldTags
        generateId: true,
      });

      newMap.addLayer({
        id: ISSUES_LINE,
        type: 'line',
        source: SOURCE,
        filter: [
          'in',
          ['geometry-type'],
          ['literal', ['LineString', 'MultiLineString']],
        ],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': COLOUR,
          'line-width': 5,
          'line-opacity': OPACITY,
        },
      });
      newMap.addLayer({
        id: ISSUES_POINT,
        type: 'circle',
        source: SOURCE,
        filter: ['in', ['geometry-type'], ['literal', ['Point', 'MultiPoint']]],
        paint: {
          'circle-color': COLOUR,
          'circle-opacity': OPACITY,
          'circle-radius': 6,
          'circle-stroke-color': '#fff',
          'circle-stroke-width': 1,
        },
      });
      newMap.addLayer({
        id: ISSUES_CLICK_TARGET,
        type: 'line',
        source: SOURCE,
        filter: [
          'in',
          ['geometry-type'],
          ['literal', ['LineString', 'MultiLineString']],
        ],
        paint: { 'line-width': 16, 'line-opacity': 0 },
      });

      const extent = readExtent(refTag);
      const bounds = calcBBox(osmPatch.features.map((f) => f.geometry));
      if (extent) {
        newMap.jumpTo(extent);
      } else if (bounds) {
        newMap.fitBounds(bounds, { padding: 32, animate: false });
      }

      newMap.on('click', (event) => {
        const [feature] = newMap.queryRenderedFeatures(event.point, {
          layers: CLICKABLE_LAYERS,
        });
        if (!feature) {
          popup.remove();
          return;
        }

        if (!popup.isOpen()) popup.addTo(newMap);
        popup.setLngLat(event.lngLat);

        const index = feature.id as number;
        const issue = osmPatch.features[index]!;
        setSelected({ index, issue, lngLat: event.lngLat });
      });

      for (const layer of CLICKABLE_LAYERS) {
        newMap.on('mouseenter', layer, () => {
          newMap.getCanvas().style.cursor = 'pointer';
        });
        newMap.on('mouseleave', layer, () => {
          newMap.getCanvas().style.cursor = '';
        });
      }

      newMap.on('moveend', () => saveExtent(refTag, newMap));

      setMap(newMap);
    });

    return () => {
      popup.remove();
      newMap.remove();
      setMap(undefined);
    };
  }, [refTag, osmPatch, popupPortal]);

  // make the selected feature transparent
  useEffect(() => {
    if (!map || !selected) return undefined;
    const target = { source: SOURCE, id: selected.index };
    map.setFeatureState(target, { selected: true });
    return () => {
      // the map might have already been destroyed, if the
      // user clicked the navbar's back button
      if (map.getSource(SOURCE)) {
        map.setFeatureState(target, { selected: false });
      }
    };
  }, [map, selected]);

  useEffect(() => {
    if (!map) return;
    for (const layer of ALL_LAYERS) {
      map.setLayoutProperty(layer, 'visibility', hidden ? 'none' : 'visible');
    }
  }, [map, hidden]);

  useKeyboardShortcut('h', () => setHidden((current) => !current));

  return (
    <div className={classes.mapWrapper}>
      <div ref={containerRef} className={classes.map} />

      <Group className={classes.toolbar} gap="xs" wrap="nowrap">
        <Select
          className={classes.imagery}
          data={imagery.options}
          value={imagery.current}
          onChange={(id) => id && imagery.select(id)}
          allowDeselect={false}
          searchable
          size="xs"
        />
        {children}
      </Group>

      {selected &&
        createPortal(
          <IssuePopup
            project={project}
            issue={selected.issue}
            lngLat={selected.lngLat}
          />,
          popupPortal,
        )}
    </div>
  );
};
