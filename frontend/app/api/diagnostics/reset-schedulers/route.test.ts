import {afterEach, beforeEach, expect, test, vi} from 'vitest';

import {GET, POST} from './route';

const {audio, article} = vi.hoisted(() => {
    const feed = () => {
        let running = true;
        return {
            getSchedulerState: () => ({schedulerStarted: running, hasTimer: running, schedulerStartedAtMs: null}),
            stopScheduler: vi.fn(() => {
                running = false;
            }),
        };
    };
    return {audio: feed(), article: feed()};
});

vi.mock('@/src/lib/rss/feedRegistry', () => ({feedRegistry: {audio, article}}));

const request = (token?: string) =>
    new Request('https://m10z.de/api/diagnostics/reset-schedulers', {
        headers: token ? {'x-m10z-diagnostics-token': token} : {},
    });

beforeEach(() => vi.stubEnv('DIAGNOSTICS_TOKEN', 'diag-secret'));
afterEach(() => vi.unstubAllEnvs());

test('requires the diagnostics token', async () => {
    expect((await GET(request())).status).toBe(401);
    expect((await POST(request())).status).toBe(401);
    expect(audio.stopScheduler).not.toHaveBeenCalled();
});

test('GET reports and POST stops both schedulers', async () => {
    const running = {schedulerStarted: true, hasTimer: true, schedulerStartedAtMs: null};
    const stopped = {schedulerStarted: false, hasTimer: false, schedulerStartedAtMs: null};

    const before = await GET(request('diag-secret'));
    expect(before.headers.get('Cache-Control')).toBe('no-store');
    expect(await before.json()).toMatchObject({stopped: false, audio: {current: running}, article: {current: running}});

    const after = await (await POST(request('diag-secret'))).json();
    const snapshot = {previous: running, stopped: true, current: stopped};
    expect(after).toMatchObject({stopped: true, audio: snapshot, article: snapshot});
});
