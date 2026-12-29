import {expect, test} from 'vitest';

import {GET} from './route';

test('serves the root changelog as markdown', async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/markdown; charset=utf-8');
    expect(await response.text()).toContain('# Changelog');
});
