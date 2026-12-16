import type {
  GetChanfanaRequest,
  GetChanfanaResponse,
  IgnoreListAdd,
  IgnoreListGet,
  IgnoreListMarkAsReviewed,
  LockCreate,
  LockGet,
  RunHistoryGetAll,
  TempFileUpload,
} from '@osm-conflation-engine/server';
import { type OsmChange, getAuthToken } from 'osm-api';

export const API_BASE_URL = 'https://osm-conflation-engine.kyle.kiwi';

type WrappedResponse<T = unknown> =
  { success: true; result: T } | { success: false; errors: unknown[] };

async function wrappedFetch<T extends WrappedResponse>(
  path: string,
  options?: RequestInit,
) {
  const headers = new Headers(options?.headers);
  const authToken = getAuthToken();
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);

  const result = await fetch(API_BASE_URL + path, {
    ...options,
    headers,
  });
  if (result.status >= 400) {
    const body = await result.text();
    throw new Error(
      `HTTP Error ${result.status} ${result.statusText}: ${body}`,
    );
  }

  const json: T = await result.json();
  if (!json.success) {
    throw new Error(`Internal Error: ${JSON.stringify(json)}`);
  }

  return json.result as T extends WrappedResponse<infer U> ? U : never;
}

export function getAllProjects() {
  return wrappedFetch<GetChanfanaResponse<RunHistoryGetAll>>(
    '/api/run_history',
  );
}

export async function getIgnoreList(refTag: string) {
  const resp = await wrappedFetch<GetChanfanaResponse<IgnoreListGet>>(
    `/api/ignore_list/${refTag}`,
  );

  // impossible, just to keep TS happy
  return resp.filter((r) => typeof r !== 'string');
}

export function addToIgnoreList(
  refTag: string,
  body: GetChanfanaRequest<IgnoreListAdd>,
) {
  return wrappedFetch<GetChanfanaResponse<IgnoreListAdd>>(
    `/api/ignore_list/${refTag}`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

export function markIgnoreListAsReviewed(
  refTag: string,
  body: GetChanfanaRequest<IgnoreListMarkAsReviewed>,
) {
  return wrappedFetch<GetChanfanaResponse<IgnoreListMarkAsReviewed>>(
    `/api/ignore_list/${refTag}`,
    {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}

export function getLocks(refTag: string) {
  return wrappedFetch<GetChanfanaResponse<LockGet>>(`/api/lock/${refTag}`);
}

export function lockDataset(refTag: string, datasetId: string) {
  return wrappedFetch<GetChanfanaResponse<LockCreate>>(
    `/api/lock/${refTag}/${datasetId}`,
    { method: 'PUT' },
  );
}

export function uploadTempFile(osmChange: OsmChange) {
  return wrappedFetch<GetChanfanaResponse<TempFileUpload>>('/api/temp_file', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(osmChange),
  });
}

type GetType<Func extends (...args: never[]) => Promise<unknown[]>> = Awaited<
  ReturnType<Func>
>[number];

/* eslint-disable @typescript-eslint/no-empty-object-type */
export interface Project extends GetType<typeof getAllProjects> {}
export interface Lock extends GetType<typeof getLocks> {}
export interface IgnoredRow extends GetType<typeof getIgnoreList> {}
