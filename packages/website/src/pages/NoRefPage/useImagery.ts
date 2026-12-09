import { useEffect, useMemo, useState } from 'react';
import type * as maplibregl from 'maplibre-gl';
import type { ELI } from './api/eli.def.js';
import { DEFAULT_IMAGERY_ID, eliToSource } from './api/imagery.js';
import { useKeyboardShortcut } from './useKeyboardShortcut.js';
import { eliQueryPromise } from './api/eli.js';

const SOURCE = 'imagery';

export function useImagery(
  map: maplibregl.Map | undefined,
  beforeLayerId: string,
) {
  const [available, setAvailable] = useState<ELI[]>([]);
  // undefined is the default imagery
  const [history, setHistory] = useState<(ELI | undefined)[]>([undefined]);
  const [current] = history;
  const currentId = current?.id || DEFAULT_IMAGERY_ID;

  // update the list whenever the map moves
  useEffect(() => {
    if (!map) return undefined;
    let cancelled = false;

    const onMoveEnd = () => {
      eliQueryPromise
        .then((query) => {
          if (cancelled) return;
          const { lng, lat } = map.getCenter();
          const list = query([lng, lat]);
          setAvailable((old) =>
            old.map((x) => x.id).join(',') === list.map((x) => x.id).join(',')
              ? old
              : list,
          );
        })
        .catch(console.error);
    };
    onMoveEnd();
    map.on('moveend', onMoveEnd);
    return () => {
      cancelled = true;
      map.off('moveend', onMoveEnd);
    };
  }, [map]);

  // add the selected imagery to the map
  useEffect(() => {
    if (!map) return;
    if (map.getLayer(SOURCE)) map.removeLayer(SOURCE);
    if (map.getSource(SOURCE)) map.removeSource(SOURCE);

    if (!current || current.id === DEFAULT_IMAGERY_ID) return;

    map.addSource(SOURCE, eliToSource(current));
    map.addLayer(
      { id: SOURCE, type: 'raster', source: SOURCE },
      map.getLayer(beforeLayerId) ? beforeLayerId : undefined,
    );
  }, [map, current, beforeLayerId]);

  // toggle between the last and 2nd-last used imagery layers
  useKeyboardShortcut('b', () => {
    if (history.length > 1) setHistory([history[1], history[0]]);
  });

  const options = useMemo(() => {
    const labels: Record<string, string> = {
      [DEFAULT_IMAGERY_ID]: 'OpenStreetMap',
    };
    for (const eli of available) {
      labels[eli.id] = (eli.best ? '⭐️ ' : '') + eli.name;
    }
    // if the map moved away from the current imagery, still show it
    if (current && !(current.id in labels)) {
      labels[current.id] = current.name;
    }
    return Object.entries(labels).map(([value, label]) => ({ value, label }));
  }, [available, current]);

  const select = (id: string) => {
    if (id === currentId) return;
    const eli =
      id === DEFAULT_IMAGERY_ID
        ? undefined
        : available.find((x) => x.id === id);
    setHistory([eli, current]);
  };

  return { options, current: currentId, select };
}
