import {renderToStaticMarkup} from 'react-dom/server';
import {afterEach, describe, expect, test, vi} from 'vitest';

import {Image} from './Image';

describe('markdown Image fallback', () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    test('blocks protocol-relative URLs when no Strapi base URL is configured', () => {
        vi.stubEnv('STRAPI_URL', '');
        vi.stubEnv('NEXT_PUBLIC_STRAPI_URL', '');

        const html = renderToStaticMarkup(<Image src="//evil.example/p.jpg" alt="x" />);

        expect(html).not.toContain('<img');
        expect(html).toContain('nicht autorisiert');
    });

    test('still renders same-origin paths when no Strapi base URL is configured', () => {
        vi.stubEnv('STRAPI_URL', '');
        vi.stubEnv('NEXT_PUBLIC_STRAPI_URL', '');

        const html = renderToStaticMarkup(<Image src="/uploads/a.jpg" alt="a" />);

        expect(html).toContain('<img src="/uploads/a.jpg"');
    });

    test.each(['/\\\\evil.example/p.jpg', '/\t/evil.example/p.jpg', '/\n/evil.example/p.jpg'])(
        'blocks same-origin bypass variant %j',
        (src) => {
            vi.stubEnv('STRAPI_URL', '');
            vi.stubEnv('NEXT_PUBLIC_STRAPI_URL', '');

            const html = renderToStaticMarkup(<Image src={src} alt="x" />);

            expect(html).not.toContain('<img');
            expect(html).toContain('nicht autorisiert');
        },
    );
});
