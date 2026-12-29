// @vitest-environment jsdom
import {act} from 'react';
import {describe, expect, test, vi} from 'vitest';

import {container, render as renderNode, setupRender} from '@/src/test/render';
import type {PodloveEpisodeConfig, PodlovePlayerConfig} from '@/src/lib/podlove/types';

vi.mock('next/script', async () => {
    const React = await import('react');
    return {
        // Fire onReady once so the test drives the real script-ready transition.
        default: ({onReady}: {onReady?: () => void}) => {
            React.useEffect(() => {
                onReady?.();
            }, []);
            return null;
        },
    };
});

import {PodcastPlayer} from './Player';

const EPISODE = {
    audio: [{url: 'https://example.com/episode.mp3', mimeType: 'audio/mpeg'}],
} as PodloveEpisodeConfig;
const CONFIG = {} as PodlovePlayerConfig;

setupRender({
    before: () => delete window.podlovePlayer,
    after: () => delete window.podlovePlayer,
});

async function render(episode: PodloveEpisodeConfig | null = EPISODE): Promise<void> {
    await renderNode(<PodcastPlayer episode={episode} config={CONFIG} />);
}

async function settle(): Promise<void> {
    await act(async () => {
        await Promise.resolve();
    });
}

function embedMock() {
    return vi.fn(
        async (_element: string | HTMLElement, _episode: unknown, _config: unknown) => ({} as never),
    );
}

describe('PodcastPlayer', () => {
    test('renders nothing without an episode', async () => {
        await render(null);

        expect(container.innerHTML).toBe('');
    });

    test('falls back when the script loads without the embed global', async () => {
        await render();
        await settle();

        expect(container.querySelector('audio')).not.toBeNull();
        expect(container.querySelector('[aria-busy]')).toBeNull();
    });

    test('mounts the embed and marks the player ready', async () => {
        const embed = embedMock();
        window.podlovePlayer = embed;

        await render();
        await settle();

        expect(embed).toHaveBeenCalledTimes(1);
        expect(embed.mock.calls[0]?.[0]).toBeInstanceOf(HTMLElement);
        expect(container.querySelector('[aria-busy="false"]')).not.toBeNull();
        expect(container.querySelector('audio')).toBeNull();
    });

    test('remounts the embed when the episode changes', async () => {
        const embed = embedMock();
        window.podlovePlayer = embed;

        await render();
        await settle();
        expect(embed).toHaveBeenCalledTimes(1);

        await render({...EPISODE, audio: [{url: 'https://example.com/next.mp3', mimeType: 'audio/mpeg'}]});
        await settle();

        expect(embed).toHaveBeenCalledTimes(2);
        expect(container.querySelector('[aria-busy="false"]')).not.toBeNull();
    });

    test('falls back when the embed bootstrap rejects', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        window.podlovePlayer = vi.fn(async () => {
            throw new Error('bootstrap failed');
        });

        await render();
        await settle();
        await settle();

        expect(container.querySelector('audio')).not.toBeNull();
        expect(consoleError).toHaveBeenCalled();
        consoleError.mockRestore();
    });
});
