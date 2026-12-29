import {feedRegistry} from '@/src/lib/rss/feedRegistry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
    return feedRegistry.article.handle(request);
}
