import { memo, useMemo } from 'react';
import { CommsChannel } from 'gtfs-sqlite';
import type { ConflationResult } from '../../conflate/index.js';
import type { NetworkConfig } from '../../types/config.def.js';
import { ProgressBar } from '../../components/ProgressBar.js';
import { BboxMap, type BboxRectangle } from '../../components/BboxMap.js';
import { downloadBlob } from '../../helpers/js.js';
import { RenderStops } from './Results/RenderStops.js';
import { RenderStations } from './Results/RenderStations.js';
import { RenderRoutes } from './Results/RenderRoutes.js';
import type { PatchFiles } from './index.tsx';

export type OnSelect = (newPatchFiles: PatchFiles) => void;

export const Review = memo<{
  network: NetworkConfig;
  result: ConflationResult;
  onSelect: OnSelect;
}>(({ network, result, onSelect }) => {
  const rectangles = useMemo(() => {
    const list: BboxRectangle[] = [];
    if (network.bbox) list.push({ bbox: network.bbox, colour: 'teal' });
    if (result.bbox) list.push({ bbox: result.bbox, colour: 'pink' });
    return list;
  }, [network.bbox, result.bbox]);

  return (
    <>
      Done!
      <h1>Overview</h1>
      <table>
        <tbody>
          {result.stops && (
            <tr>
              <td style={{ paddingRight: 8 }}>Stops</td>
              <td style={{ width: '100%' }}>
                <ProgressBar count={result.stops.count} />
              </td>
            </tr>
          )}
          {result.stops && (
            <tr>
              <td style={{ paddingRight: 8 }}>Entrances</td>
              <td style={{ width: '100%' }}>
                <ProgressBar count={result.stops.entranceCount} />
              </td>
            </tr>
          )}
          {result.stations && (
            <tr>
              <td style={{ paddingRight: 8 }}>Stations</td>
              <td style={{ width: '100%' }}>
                <ProgressBar count={result.stations.count} />
              </td>
            </tr>
          )}
          {result.routes && (
            <tr>
              <td style={{ paddingRight: 8 }}>Routes</td>
              <td style={{ width: '100%' }}>
                <ProgressBar count={result.routes.count} />
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <h1>Stops</h1>
      {result.stops ? (
        <RenderStops data={result.stops} onSelect={onSelect} />
      ) : (
        'Not started yet.'
      )}
      <h1>Stations</h1>
      {result.stations ? (
        <RenderStations data={result.stations} onSelect={onSelect} />
      ) : (
        'Not started yet.'
      )}
      <h1>Routes</h1>
      {result.routes && result.stops ? (
        <RenderRoutes
          data={result.routes}
          gtfsRouteData={result.stops.gtfsRouteData}
          onSelect={onSelect}
        />
      ) : (
        'Not started yet.'
      )}
      <hr />
      <button
        type="button"
        onClick={async () => {
          const comms = CommsChannel(network.code);
          const blobUrl = await comms.dump();
          downloadBlob(`${network.code}.sqlite3`, blobUrl);
        }}
      >
        Export sqlite3 DB dump
      </button>
      {!!rectangles.length && <BboxMap rectangles={rectangles} />}
      <span style={{ color: 'pink' }}>Pink</span> = extent of the GTFS data{' '}
      <br />
      <span style={{ color: 'teal' }}>Teal</span> = custom extent used by this
      tool.
    </>
  );
});

Review.displayName = 'Review';
