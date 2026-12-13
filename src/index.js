// The Forge entry point. It wires the real dependencies into the event handling of
// src/lanemate.js and exports the handlers that manifest.yml names. All logic lives in the
// modules it imports; this file is the only one that imports the Forge packages.

import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { createBitbucket } from './bitbucket.js';
import { createLanemate } from './lanemate.js';
import { createTracking } from './tracking.js';

// The Forge adapter of the Bitbucket module: requests are sent as the app, and paths are built
// with Forge's `route`
const bitbucket = createBitbucket({
  route,
  request: (path, options) => api.asApp().requestBitbucket(path, options),
});

// The Forge adapter of the storage the tracking module keeps its records in: the few
// operations it uses, on Forge storage
const storage = {
  get: (key) => kvs.get(key),
  set: (key, value, options) => kvs.set(key, value, options),
  delete: (key) => kvs.delete(key),
  queryPrefix: (prefix, cursor) => {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    return query.getMany();
  },
};

const lanemate = createLanemate({ bitbucket, tracking: createTracking(storage) });

const resolver = new Resolver();
resolver.define('getTrackedPullRequests', lanemate.getTrackedPullRequests);

export const handler = resolver.getDefinitions();
export const onPullRequest = lanemate.onPullRequest;
export const onPullRequestClosed = lanemate.onPullRequestClosed;
