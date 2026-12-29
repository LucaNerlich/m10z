import '../src/styles/global.css';
import Header from '@/src/components/Header';
import Footer from '@/src/components/Footer';
import UmamiAnalytics from '@/src/components/UmamiAnalytics';
import {ScrollRestoration} from '@/src/components/ScrollRestoration';
import {ContentLayout} from '@/src/components/ContentLayout';
import {generateOrganizationJsonLd} from '@/src/lib/jsonld/organization';
import {generateWebsiteJsonLd} from '@/src/lib/jsonld/website';
import {JsonLdScripts} from '@/src/components/JsonLdScripts';
import {argon, krypton, neon, poppins, radon, xenon} from '@/src/styles/fonts';
import {type Metadata, type Viewport} from 'next';
import {routes} from '@/src/lib/routes';
import {FEED_ALTERNATES_TYPES, OG_LOCALE, OG_SITE_NAME} from '@/src/lib/metadata/constants';
import {getStaleChunkListenerScript} from '@/src/lib/staleChunkReload';
import {getPreferenceInitScript} from '@/src/lib/theme/initTheme';
import React from 'react';

export const metadata: Metadata = {
    metadataBase: new URL(routes.siteUrl),
    title: {
        template: '%s | Mindestens 10 Zeichen',
        default: 'Mindestens 10 Zeichen',
    },
    description: 'Ein offener Kanal für Videospielcontent und das Drumherum – unentgeltlich, unabhängig, ungezwungen.',
    robots: {
        index: true,
        follow: true,
    },
    alternates: {
        types: FEED_ALTERNATES_TYPES,
    },
    openGraph: {
        type: 'website',
        locale: OG_LOCALE,
        siteName: OG_SITE_NAME,
        url: routes.siteUrl,
        title: 'Mindestens 10 Zeichen',
        description: 'Ein offener Kanal für Videospielcontent und das Drumherum – unentgeltlich, unabhängig, ungezwungen.',
    },
    twitter: {
        card: 'summary_large_image',
        title: 'Mindestens 10 Zeichen',
        description: 'Ein offener Kanal für Videospielcontent und das Drumherum – unentgeltlich, unabhängig, ungezwungen.',
        site: routes.twitter,
    },
};

const STALE_CHUNK_LISTENER_SCRIPT = getStaleChunkListenerScript();
const PREFERENCE_INIT_SCRIPT = getPreferenceInitScript();

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    maximumScale: 5,
    themeColor: '#ff6b35',
};

/**
 * Root layout component that provides the application's top-level HTML structure and embeds organization and website JSON-LD.
 *
 * Renders <html> with configured fonts and a <body> that includes ScrollRestoration, Header, a <main> containing ContentLayout wrapping `children`, Footer, UmamiAnalytics, and two `application/ld+json` scripts with organization and website JSON-LD.
 *
 * @param children - The page content to render inside ContentLayout
 * @returns The complete HTML element tree for the application, including embedded JSON-LD scripts
 */
export default function RootLayout({
                                       children,
                                   }: Readonly<{
    children: React.ReactNode;
}>) {
    const orgJsonLd = generateOrganizationJsonLd();
    const websiteJsonLd = generateWebsiteJsonLd();

    return (
        <html
            lang="de"
            className={`${poppins.variable} ${argon.variable} ${krypton.variable} ${neon.variable} ${radon.variable} ${xenon.variable}`}
            suppressHydrationWarning
            data-scroll-behavior='smooth'
        >
        <head>
            {/* Inline (not next/script) so it runs before any Next.js chunk: recovers from stale-chunk
                failures that break hydration or never reach an error boundary. */}
            <script id='stale-chunk-reload' dangerouslySetInnerHTML={{__html: STALE_CHUNK_LISTENER_SCRIPT}} />
            {/* Plain script, not next/script: `beforeInteractive` is queued in __next_s and
                runs after first paint, so the stored theme/font would still flash. */}
            <script id='theme-init' dangerouslySetInnerHTML={{__html: PREFERENCE_INIT_SCRIPT}} />
        </head>
        <body>
        <a href="#main-content" className="skip-to-content">Zum Inhalt springen</a>
        <ScrollRestoration />
        <Header />
        <main id="main-content">
            <ContentLayout>{children}</ContentLayout>
        </main>
        <Footer />
        <UmamiAnalytics />
        <JsonLdScripts
            entries={[
                {id: 'jsonld-organization', jsonLd: orgJsonLd},
                {id: 'jsonld-website', jsonLd: websiteJsonLd},
            ]}
        />
        </body>
        </html>
    );
}
