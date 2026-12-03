import {describe, expect, test} from 'vitest';

import {buildContentSlugMetadata} from './contentSlugMetadata';

type Entity = {
    title: string;
    cover?: {url: string; width: number; height: number} | null;
};

const entity: Entity = {
    title: 'Hello World',
    cover: {url: 'https://cms.m10z.de/uploads/cover.jpg', width: 1200, height: 630},
};

const image = {
    url: 'https://cms.m10z.de/uploads/cover.jpg',
    width: 1200,
    height: 630,
};

describe('buildContentSlugMetadata images', () => {
    test('uses the resolved cover for og:image and twitter:image', async () => {
        const metadata = await buildContentSlugMetadata<Entity>({
            params: Promise.resolve({slug: 'hello-world'}),
            canonicalPath: (slug) => `/artikel/${slug}`,
            contentLabel: 'article',
            fetchBySlug: async () => entity,
            getTitle: (value) => value.title,
            getDescription: () => undefined,
        });

        expect(metadata.openGraph?.images).toEqual([image]);
        expect(metadata.twitter?.images).toEqual([image]);
    });

    test('omits the image keys when the entity has no cover', async () => {
        const metadata = await buildContentSlugMetadata<Entity>({
            params: Promise.resolve({slug: 'hello-world'}),
            canonicalPath: (slug) => `/artikel/${slug}`,
            contentLabel: 'article',
            fetchBySlug: async () => ({title: 'No cover'}),
            getTitle: (value) => value.title,
            getDescription: () => undefined,
        });

        expect(metadata.openGraph?.images).toBeUndefined();
        expect(metadata.twitter?.images).toBeUndefined();
    });
});
