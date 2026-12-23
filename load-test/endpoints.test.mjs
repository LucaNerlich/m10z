import assert from 'node:assert/strict';
import test from 'node:test';

import {ENDPOINT_NAMES, failureMetricKey} from './lib/endpoints.mjs';

test('endpoint registry drives the failure metric keys', () => {
    assert.ok(ENDPOINT_NAMES.includes('api_search'));
    assert.equal(failureMetricKey('api_search'), 'm10z_fail_api_search');
    assert.equal(new Set(ENDPOINT_NAMES).size, ENDPOINT_NAMES.length);
});
