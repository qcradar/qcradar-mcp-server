import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { QCRadarClient } from '../src/qcradar-client.mjs';
import { createQcradarMcpServer } from '../src/server.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI_PATH = join(HERE, '..', 'src', 'cli.mjs');

function mockFetchFactory() {
  return async (url) => {
    const u = String(url);
    if (u.endsWith('/api/platforms')) {
      return new Response(
        JSON.stringify([
          {
            slug: 'sugargoo',
            name: 'Sugargoo',
            tier: 'T1',
            isPurchasable: true,
            buyerCaution: false,
            signupClosed: false,
            priceCompareEnabled: true,
            exchangeRateMarkup: 0.31,
            couponSummary: '$110 shipping vouchers',
            affiliateCode: 'SECRET_AFF_CODE',
            baseUrl: 'https://sugargoo.com/?aff=SECRET_AFF_CODE',
          },
          {
            slug: 'loongbuy',
            name: 'LoongBuy',
            tier: 'T1',
            isPurchasable: false,
            buyerCaution: false,
            signupClosed: false,
            priceCompareEnabled: false,
            exchangeRateMarkup: 6.96,
            couponSummary: null,
            affiliateCode: 'OLD_CODE',
            baseUrl: 'https://loongbuy.com/?aff=OLD_CODE',
          },
        ]),
        { status: 200 },
      );
    }
    if (u.includes('/api/shipping/snapshot?country=US')) {
      return new Response(
        JSON.stringify({
          country: 'US',
          countryName: 'United States',
          asOf: '2026-12-08T00:00:00Z',
          fxAsOf: '2026-12-08T00:00:00Z',
          usdPerCny: 0.1498,
          agentsQueried: 33,
          agentsWithRates: 30,
          buckets: [
            {
              weightG: 500,
              agents: [{ agent: 'fsbuy', label: 'Fsbuy', line: 'EUB', feeCny: 64.5, usd: 9.66, minDays: 10, maxDays: 15 }],
            },
            {
              weightG: 2000,
              agents: [{ agent: 'sugargoo', label: 'Sugargoo', line: 'US-TaxFree', feeCny: 160, usd: 23.96, minDays: 12, maxDays: 18 }],
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (u.endsWith('/api/fulfillment')) {
      return new Response(
        JSON.stringify({
          version: '2026-11-13.1',
          windowDays: 20,
          minSample: 30,
          fresh: true,
          dataUpdatedAt: '2026-12-07T05:40:21.993Z',
          ranking: { from: '2026-10-05', through: '2026-11-15' },
          agents: [
            {
              agent: 'kakobuy',
              name: 'KakoBuy',
              status: 'ok',
              latestWeek: '2026-11-09',
              latestQcDate: '2026-12-07',
              ranking: {
                rank: 1,
                rate: 0.5957877,
                hits: 6478,
                samples: 10873,
                weeks: ['2026-10-05', '2026-10-12'],
                lag: { p50: 5, p80: 12 },
              },
            },
          ],
        }),
        { status: 200 },
      );
    }
    if (u.endsWith('/api/spreadsheet/coupons')) {
      return new Response(
        JSON.stringify([
          {
            slug: 'kakobuy',
            name: 'KakoBuy',
            isPurchasable: true,
            signupClosed: false,
            coupon: {
              asOf: '2026-06',
              headline: '$410 shipping vouchers',
              newUserBenefit: 'Threshold-gated shipping pack.',
            },
            couponAuto: { inviteCode: 'SHOULD_NOT_LEAK' },
          },
          {
            slug: 'loongbuy',
            name: 'LoongBuy',
            isPurchasable: false,
            signupClosed: false,
            coupon: { headline: 'Paused' },
          },
        ]),
        { status: 200 },
      );
    }
    return new Response('Not Found', { status: 404 });
  };
}

test('QCRadarClient strips affiliate codes and pauses inactive coupons', async () => {
  const client = new QCRadarClient({ fetchImpl: mockFetchFactory() });
  const platforms = await client.fetchPlatforms();
  assert.equal(platforms.length, 2);
  assert.equal('affiliateCode' in platforms[0], false);
  assert.equal('baseUrl' in platforms[0], false);
  assert.equal(platforms[0].exchangeRateMarkupPct, 0.31);
  assert.equal(platforms[0].spreadsheetUrl, 'https://qcradar.com/sugargoo-spreadsheet');

  const coupons = await client.fetchActiveCoupons();
  assert.equal(coupons.length, 1);
  assert.equal(coupons[0].slug, 'kakobuy');
  assert.equal(JSON.stringify(coupons).includes('SHOULD_NOT_LEAK'), false);

  await assert.rejects(() => client.fetchShippingSnapshot('ZZ'), /Unsupported country/);
});

test('In-memory MCP server handles all 4 API tools cleanly', async () => {
  const server = createQcradarMcpServer({ fetchImpl: mockFetchFactory() });
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  const cmp = await client.callTool({
    name: 'compare_shopping_agents',
    arguments: { purchasableOnly: true },
  });
  const cmpData = JSON.parse(cmp.content[0].text);
  assert.equal(cmpData.count, 1);
  assert.equal(cmpData.agents[0].slug, 'sugargoo');
  assert.equal(cmp.content[0].text.includes('SECRET_AFF_CODE'), false);

  const ship = await client.callTool({
    name: 'estimate_international_shipping',
    arguments: { country: 'US', weightG: 2000 },
  });
  const shipData = JSON.parse(ship.content[0].text);
  assert.equal(shipData.buckets.length, 1);
  assert.equal(shipData.buckets[0].weightG, 2000);
  assert.equal(shipData.buckets[0].quotes[0].agent, 'sugargoo');

  const ful = await client.callTool({
    name: 'get_agent_fulfillment_index',
    arguments: { rankedOnly: true },
  });
  const fulData = JSON.parse(ful.content[0].text);
  assert.equal(fulData.agents[0].rank, 1);
  assert.equal(fulData.agents[0].rate20d, 0.5958);
  assert.equal(fulData.agents[0].medianDaysP50, 5);

  const coup = await client.callTool({
    name: 'get_agent_coupons',
    arguments: {},
  });
  const coupData = JSON.parse(coup.content[0].text);
  assert.equal(coupData.count, 1);
  assert.equal(coupData.coupons[0].slug, 'kakobuy');

  await client.close();
  await server.close();
});

test('Real stdio CLI subprocess lists 5 read-only tools and parses links end-to-end', async () => {
  const transport = new StdioClientTransport({
    command: 'node',
    args: [CLI_PATH],
  });
  const client = new Client({ name: 'stdio-e2e-test', version: '1.0.0' });
  await client.connect(transport);

  try {
    const listed = await client.listTools();
    const names = listed.tools.map((t) => t.name).sort();
    assert.deepEqual(names, [
      'compare_shopping_agents',
      'estimate_international_shipping',
      'get_agent_coupons',
      'get_agent_fulfillment_index',
      'parse_china_shopping_link',
    ]);
    for (const tool of listed.tools) {
      assert.equal(tool.annotations?.readOnlyHint, true);
    }

    const res = await client.callTool({
      name: 'parse_china_shopping_link',
      arguments: {
        url: 'https://item2.kakobuy.com/item/details?url=https%3A%2F%2Fweidian.com%2Fitem.html%3FitemID%3D7281920341&affcode=rf8x8',
      },
    });
    const parsed = JSON.parse(res.content[0].text);
    assert.equal(parsed.ok, true);
    assert.equal(parsed.platform, 'weidian');
    assert.equal(parsed.itemId, '7281920341');
    assert.equal(parsed.agentSlug, 'kakobuy');
    assert.equal(parsed.canonicalUrl, 'https://weidian.com/item.html?itemID=7281920341');
  } finally {
    await client.close();
  }
});
