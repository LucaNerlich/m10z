// Single endpoint-name registry shared by the k6 helpers and the Node HTML report.
export const ENDPOINT_NAMES = [
    'home',
    'articles',
    'podcasts',
    'api_contentfeed',
    'api_search',
    'audiofeed_xml',
];

export function failureMetricKey(name) {
    return `m10z_fail_${name}`;
}
