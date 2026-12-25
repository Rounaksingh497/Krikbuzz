const test = require('node:test');
const assert = require('node:assert/strict');
const { extractGroundingSources, parseCricketNewsFeed } = require('../server');

test('grounded news sources contain unique HTTPS links only', () => {
  const payload = {
    candidates: [{
      groundingMetadata: {
        groundingChunks: [
          { web: { title: 'Cricket report', uri: 'https://example.test/story' } },
          { web: { title: 'Duplicate', uri: 'https://example.test/story' } },
          { web: { title: 'Unsafe', uri: 'javascript:alert(1)' } },
          { text: 'not a web citation' }
        ]
      }
    }]
  };

  assert.deepEqual(extractGroundingSources(payload), [
    { title: 'Cricket report', uri: 'https://example.test/story' }
  ]);
});

test('RSS parser returns current-date cricket headlines with decoded descriptions and safe sources', () => {
  const xml = `
    <rss><channel>
      <item>
        <title><![CDATA[India &amp; Sri Lanka: second T20]]></title>
        <description><![CDATA[India win &amp; lead the series.]]></description>
        <link>https://news.example.test/story?ref=feed&amp;lang=en</link>
        <pubDate>Fri, 25 Dec 2026 03:21:57 GMT</pubDate>
      </item>
      <item>
        <title>Yesterday's report</title>
        <description>Old cricket news</description>
        <link>https://news.example.test/old</link>
        <pubDate>Thu, 24 Dec 2026 03:21:57 GMT</pubDate>
      </item>
      <item>
        <title>Unsafe URL</title>
        <description>Not a trusted link</description>
        <link>http://news.example.test/unsafe</link>
        <pubDate>Fri, 25 Dec 2026 03:21:57 GMT</pubDate>
      </item>
    </channel></rss>`;

  assert.deepEqual(
    parseCricketNewsFeed(xml, { name: 'Example Cricket' }, '2026-12-25'),
    [{
      title: 'India & Sri Lanka: second T20',
      summary: 'India win & lead the series.',
      publishedAt: '8:51 am IST',
      publishedAtTimestamp: Date.parse('Fri, 25 Dec 2026 03:21:57 GMT'),
      sourceName: 'Example Cricket',
      sourceUrl: 'https://news.example.test/story?ref=feed&lang=en'
    }]
  );
});
