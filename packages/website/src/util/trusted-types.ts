import {
  setTrustedTypesPolicy as maplibre_setTrustedTypesPolicy,
  setWorkerUrl as maplibre_setWorkerUrl,
} from 'maplibre-gl';
import {
  setTrustedTypesPolicy as gtfs_setSqlitePolicy,
  setWorkerUrl as gtfs_setSqliteWorkerUrl,
} from 'gtfs-sqlite';
import maplibre_workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import gtfs_workerUrl from 'gtfs-sqlite/sql.worker?worker&url';
import { OSM_ATTRIBUTION } from '../pages/ProjectPage/map-utils.js';

maplibre_setWorkerUrl(maplibre_workerUrl);
gtfs_setSqliteWorkerUrl(gtfs_workerUrl);

if (window.trustedTypes) {
  const policy = window.trustedTypes.createPolicy('default', {
    createHTML: (html) => {
      if (html === OSM_ATTRIBUTION) return html; // for maplibre

      // temporary hack for mantine:
      // (https://github.com/mantinedev/mantine/issues/9451)
      // otherwise we could block all other HTML
      if (html.includes('<')) {
        throw new Error('unsafe HTML was blocked', { cause: html });
      }
      return html;
    },

    createScriptURL: (url) => {
      if (url === maplibre_workerUrl) return url;
      if (url === gtfs_workerUrl) return url;

      throw new Error('Not Allowed');
    },
  });

  maplibre_setTrustedTypesPolicy(policy);
  gtfs_setSqlitePolicy(policy);
}
