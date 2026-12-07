import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { parseProductLink } from './link-parser.mjs';
import {
  DEFAULT_SITE_BASE,
  QCRadarClient,
  SHIPPING_COUNTRIES,
  SHIPPING_WEIGHT_TIERS_G,
} from './qcradar-client.mjs';

function jsonResult(payload) {
  return {
    content: [
      {
        type: 'text',
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

/**
 * Create a read-only QCRadar MCP Server exposing local link parsing and
 * public benchmark / freight comparison tools.
 *
 * @param {{ client?: QCRadarClient, apiBase?: string, fetchImpl?: typeof fetch }} [options]
 */
export function createQcradarMcpServer(options = {}) {
  const client =
    options.client ??
    new QCRadarClient({
      apiBase: options.apiBase,
      fetchImpl: options.fetchImpl,
    });

  const server = new McpServer({
    name: 'qcradar-mcp-server',
    version: '1.0.0',
  });

  server.registerTool(
    'parse_china_shopping_link',
    {
      title: 'Parse China Shopping Link',
      description:
        'Normalize a Taobao, Tmall, Weidian, 1688, or cross-border shopping-agent product URL 100% locally (zero network calls) into its canonical marketplace, numeric item ID, and QCRadar QC lookup page.',
      inputSchema: {
        url: z
          .string()
          .min(1)
          .describe(
            'A direct Taobao/Tmall/Weidian/1688 URL or wrapped shopping-agent product link.',
          ),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ url }) => {
      const parsed = parseProductLink(url);
      if (!parsed) {
        return jsonResult({
          ok: false,
          input: url,
          error:
            'Could not extract a supported marketplace (taobao, weidian, 1688) and numeric item ID from the URL.',
          qcFinderUrl: `${DEFAULT_SITE_BASE}/qc`,
        });
      }
      return jsonResult({
        ok: true,
        ...parsed,
        qcFinderUrl: `${DEFAULT_SITE_BASE}/qc`,
      });
    },
  );

  server.registerTool(
    'compare_shopping_agents',
    {
      title: 'Compare Shopping Agents',
      description:
        'Compare cross-border shopping agents by live FX recharge markup percentage, active/paused purchasable status, buyer caution flags, and coupon headlines using QCRadar public benchmarks.',
      inputSchema: {
        purchasableOnly: z
          .boolean()
          .optional()
          .describe(
            'When true (default), only return currently active & purchasable agents.',
          ),
        slug: z
          .string()
          .optional()
          .describe('Optional agent slug filter (e.g. kakobuy, sugargoo, oopbuy).'),
        sortBy: z
          .enum(['fx_markup', 'name'])
          .optional()
          .describe(
            'Sort order: "fx_markup" (lowest FX spread first, default) or "name".',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(50)
          .optional()
          .describe('Maximum number of agents to return (default 20).'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ purchasableOnly = true, slug, sortBy = 'fx_markup', limit = 20 }) => {
      let rows = await client.fetchPlatforms();
      const targetSlug = slug?.trim().toLowerCase();
      if (targetSlug) {
        rows = rows.filter((r) => r.slug === targetSlug);
      } else if (purchasableOnly) {
        rows = rows.filter((r) => r.isPurchasable && !r.signupClosed);
      }

      if (sortBy === 'name') {
        rows.sort((a, b) => a.name.localeCompare(b.name));
      } else {
        rows.sort((a, b) => {
          const fa = a.exchangeRateMarkupPct ?? Number.POSITIVE_INFINITY;
          const fb = b.exchangeRateMarkupPct ?? Number.POSITIVE_INFINITY;
          if (fa !== fb) return fa - fb;
          return a.name.localeCompare(b.name);
        });
      }

      return jsonResult({
        count: Math.min(rows.length, limit),
        totalMatching: rows.length,
        agents: rows.slice(0, limit),
        sourceUrl: `${DEFAULT_SITE_BASE}/cheapest-shopping-agent`,
        platformsDirectoryUrl: `${DEFAULT_SITE_BASE}/platforms`,
      });
    },
  );

  server.registerTool(
    'estimate_international_shipping',
    {
      title: 'Estimate International Shipping',
      description:
        'Fetch live parcel shipping quotes from QCRadar across 30+ shopping agents for 11 destination countries (US, GB, DE, FR, IT, ES, NL, BE, PL, CA, SA) and standard weight tiers (250g, 500g, 1000g, 2000g, 5000g).',
      inputSchema: {
        country: z
          .enum(SHIPPING_COUNTRIES)
          .describe('Destination ISO2 country code (e.g. US, GB, DE, PL).'),
        weightG: z
          .union([z.number().int().positive(), z.string()])
          .optional()
          .describe(
            'Optional parcel weight in grams (exact buckets: 250, 500, 1000, 2000, 5000; closest bucket is matched or all buckets returned if omitted).',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(35)
          .optional()
          .describe('Max agents to return per weight bucket (default 10).'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ country, weightG, limit = 10 }) => {
      const snap = await client.fetchShippingSnapshot(country);
      let buckets = snap.buckets;

      if (weightG !== undefined && weightG !== null && String(weightG).trim() !== '') {
        const numeric = Number(weightG);
        if (!Number.isFinite(numeric) || numeric <= 0) {
          throw new Error(`Invalid weightG: ${String(weightG)}`);
        }
        let bestTier = SHIPPING_WEIGHT_TIERS_G[0];
        let bestDiff = Math.abs(numeric - bestTier);
        for (const tier of SHIPPING_WEIGHT_TIERS_G) {
          const diff = Math.abs(numeric - tier);
          if (diff < bestDiff) {
            bestDiff = diff;
            bestTier = tier;
          }
        }
        const matched = buckets.filter((b) => b.weightG === bestTier);
        if (matched.length > 0) buckets = matched;
      }

      return jsonResult({
        country: snap.country,
        countryName: snap.countryName,
        asOf: snap.asOf,
        fxAsOf: snap.fxAsOf,
        usdPerCny: snap.usdPerCny,
        agentsQueried: snap.agentsQueried,
        agentsWithRates: snap.agentsWithRates,
        note: 'Quotes reflect standard route snapshots prior to recharge FX markups, coupons, or volumetric surcharges.',
        buckets: buckets.map((b) => ({
          weightG: b.weightG,
          quotes: (Array.isArray(b.agents) ? b.agents : []).slice(0, limit),
        })),
        sourceUrl: snap.sourceUrl,
        totalLandedCostUrl: snap.totalLandedCostUrl,
      });
    },
  );

  server.registerTool(
    'get_agent_fulfillment_index',
    {
      title: 'Get Agent Fulfillment Index',
      description:
        'Retrieve QCRadar 20-day post-purchase warehouse QC arrival rates and P50/P80 lead-time benchmarks across tracked shopping agents.',
      inputSchema: {
        agentSlug: z
          .string()
          .optional()
          .describe('Optional agent slug filter (e.g. kakobuy, oopbuy, sugargoo).'),
        rankedOnly: z
          .boolean()
          .optional()
          .describe('When true, return only agents meeting the minimum sample threshold for ranking.'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ agentSlug, rankedOnly = false }) => {
      const index = await client.fetchFulfillmentIndex();
      let agents = index.agents;
      const target = agentSlug?.trim().toLowerCase();
      if (target) {
        agents = agents.filter((a) => a.agent === target);
      } else if (rankedOnly) {
        agents = agents.filter((a) => a.rank !== null);
      }
      return jsonResult({
        ...index,
        agents,
      });
    },
  );

  server.registerTool(
    'get_agent_coupons',
    {
      title: 'Get Active Agent Coupons',
      description:
        'List verified new-user shipping voucher packs and discounts for active, purchasable cross-border shopping agents on QCRadar.',
      inputSchema: {
        agentSlug: z
          .string()
          .optional()
          .describe('Optional agent slug filter (e.g. kakobuy, usfans, sugargoo).'),
      },
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
    },
    async ({ agentSlug }) => {
      let coupons = await client.fetchActiveCoupons();
      const target = agentSlug?.trim().toLowerCase();
      if (target) {
        coupons = coupons.filter((c) => c.slug === target);
      }
      return jsonResult({
        count: coupons.length,
        coupons,
        sourceUrl: `${DEFAULT_SITE_BASE}/coupons`,
      });
    },
  );

  return server;
}
