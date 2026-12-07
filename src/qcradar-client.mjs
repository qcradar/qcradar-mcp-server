export const DEFAULT_API_BASE = 'https://api.qcradar.com';
export const DEFAULT_SITE_BASE = 'https://qcradar.com';
export const SHIPPING_COUNTRIES = [
  'US',
  'GB',
  'DE',
  'FR',
  'IT',
  'ES',
  'NL',
  'BE',
  'PL',
  'CA',
  'SA',
];
export const SHIPPING_WEIGHT_TIERS_G = [250, 500, 1000, 2000, 5000];

const COUNTRY_SET = new Set(SHIPPING_COUNTRIES);
const REQUEST_TIMEOUT_MS = 15_000;
const USER_AGENT =
  'qcradar-mcp-server/1.0 (+https://github.com/qcradar/qcradar-mcp-server)';

function resolveApiBase(override) {
  const raw = (override || process.env.QCRADAR_API_BASE || DEFAULT_API_BASE).trim();
  return raw.replace(/\/+$/, '');
}

export class QCRadarClient {
  /**
   * @param {{ apiBase?: string, fetchImpl?: typeof fetch }} [options]
   */
  constructor(options = {}) {
    this.apiBase = resolveApiBase(options.apiBase);
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    if (typeof this.fetchImpl !== 'function') {
      throw new Error('Global fetch is unavailable; Node.js >= 20 is required.');
    }
  }

  /**
   * Fetch a public read-only JSON endpoint from QCRadar.
   * @param {string} path
   */
  async fetchJson(path) {
    const url = `${this.apiBase}${path.startsWith('/') ? path : `/${path}`}`;
    const res = await this.fetchImpl(url, {
      method: 'GET',
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(`QCRadar API ${path} returned HTTP ${res.status}`);
    }
    return res.json();
  }

  /**
   * Fetch shopping-agent directory metadata with referral codes and tracking URLs stripped.
   */
  async fetchPlatforms() {
    const raw = await this.fetchJson('/api/platforms');
    const list = Array.isArray(raw) ? raw : [];
    return list.map((p) => ({
      slug: p.slug,
      name: p.name,
      tier: p.tier ?? null,
      isPurchasable: Boolean(p.isPurchasable),
      buyerCaution: Boolean(p.buyerCaution),
      signupClosed: Boolean(p.signupClosed),
      priceCompareEnabled: Boolean(p.priceCompareEnabled),
      exchangeRateMarkupPct:
        typeof p.exchangeRateMarkup === 'number' ? p.exchangeRateMarkup : null,
      couponSummary: p.couponSummary ?? null,
      spreadsheetUrl: `${DEFAULT_SITE_BASE}/${p.slug}-spreadsheet`,
      couponUrl: p.couponSummary ? `${DEFAULT_SITE_BASE}/${p.slug}-coupon` : null,
    }));
  }

  /**
   * Fetch empirical 11-country shipping freight snapshot for one destination country.
   * @param {string} country
   */
  async fetchShippingSnapshot(country) {
    const iso = String(country || '').trim().toUpperCase();
    if (!COUNTRY_SET.has(iso)) {
      throw new Error(
        `Unsupported country "${country}". Supported: ${SHIPPING_COUNTRIES.join(', ')}`,
      );
    }
    const data = await this.fetchJson(
      `/api/shipping/snapshot?country=${encodeURIComponent(iso)}`,
    );
    return {
      country: data.country ?? iso,
      countryName: data.countryName ?? iso,
      asOf: data.asOf ?? null,
      fxAsOf: data.fxAsOf ?? null,
      usdPerCny: typeof data.usdPerCny === 'number' ? data.usdPerCny : null,
      agentsQueried: data.agentsQueried ?? null,
      agentsWithRates: data.agentsWithRates ?? null,
      buckets: Array.isArray(data.buckets) ? data.buckets : [],
      sourceUrl: `${DEFAULT_SITE_BASE}/shipping-cost`,
      totalLandedCostUrl: `${DEFAULT_SITE_BASE}/cheapest-shopping-agent`,
    };
  }

  /**
   * Fetch the public 20-day post-purchase QC fulfillment benchmark index.
   */
  async fetchFulfillmentIndex() {
    const data = await this.fetchJson('/api/fulfillment');
    const rawAgents = Array.isArray(data.agents) ? data.agents : [];
    const agents = rawAgents.map((a) => {
      const r = a.ranking ?? {};
      const lag = r.lag ?? {};
      const ranked = r.rank !== null && r.rank !== undefined;
      return {
        agent: a.agent,
        name: a.name,
        status: a.status ?? null,
        rank: ranked ? r.rank : null,
        rate20d:
          ranked && typeof r.rate === 'number'
            ? Number(r.rate.toFixed(4))
            : null,
        hits: typeof r.hits === 'number' ? r.hits : null,
        samples: typeof r.samples === 'number' ? r.samples : null,
        includedWeeks: Array.isArray(r.weeks) ? r.weeks.length : 0,
        medianDaysP50: ranked && typeof lag.p50 === 'number' ? lag.p50 : null,
        p80Days: ranked && typeof lag.p80 === 'number' ? lag.p80 : null,
        latestWeek: a.latestWeek ?? null,
        latestQcDate: a.latestQcDate ?? null,
      };
    });

    return {
      version: data.version ?? null,
      windowDays: data.windowDays ?? 20,
      windowFrom: data.ranking?.from ?? null,
      windowThrough: data.ranking?.through ?? null,
      minSample: data.minSample ?? 30,
      dataUpdatedAt: data.dataUpdatedAt ?? null,
      fresh: Boolean(data.fresh),
      agents,
      caveat:
        'Measures observed eligible outbound product referrals that produced a new warehouse QC inspection batch within 20 days; reflects indexed feed observations rather than every private order placed on an agent platform.',
      sourceUrl: `${DEFAULT_SITE_BASE}/agent-fulfillment`,
      methodologyUrl: 'https://qcradar.github.io/fulfillment-methodology.html',
    };
  }

  /**
   * Fetch active new-user shipping voucher summaries for purchasable agents only.
   */
  async fetchActiveCoupons() {
    const raw = await this.fetchJson('/api/spreadsheet/coupons');
    const list = Array.isArray(raw) ? raw : [];
    return list
      .filter((p) => p.isPurchasable && !p.signupClosed && p.coupon)
      .map((p) => ({
        slug: p.slug,
        name: p.name,
        asOf: p.coupon.asOf ?? null,
        headline: p.coupon.headline ?? null,
        newUserBenefit: p.coupon.newUserBenefit ?? null,
        couponUrl: `${DEFAULT_SITE_BASE}/${p.slug}-coupon`,
      }));
  }
}
