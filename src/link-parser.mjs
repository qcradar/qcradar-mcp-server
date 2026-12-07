/**
 * Zero-dependency parser for Taobao, Tmall, Weidian, 1688,
 * and common cross-border shopping-agent product links.
 */

const NUMERIC_ID_RE = /^\d{5,22}$/;

const PLATFORM_ALIASES = new Map([
  ['taobao', 'taobao'],
  ['tb', 'taobao'],
  ['tmall', 'taobao'],
  ['tm', 'taobao'],
  ['ali_tb', 'taobao'],
  ['weidian', 'weidian'],
  ['wd', 'weidian'],
  ['micro', 'weidian'],
  ['1688', '1688'],
  ['ali1688', '1688'],
  ['alibaba', '1688'],
]);

/**
 * Normalize marketplace identifiers used across agent query strings and paths.
 */
export function normalizePlatform(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase();
  return PLATFORM_ALIASES.get(key) ?? null;
}

/**
 * Build the canonical marketplace URL from platform and item ID.
 */
export function canonicalProductUrl(platform, itemId) {
  switch (platform) {
    case 'taobao':
      return `https://item.taobao.com/item.htm?id=${itemId}`;
    case 'weidian':
      return `https://weidian.com/item.html?itemID=${itemId}`;
    case '1688':
      return `https://detail.1688.com/offer/${itemId}.html`;
    default:
      throw new Error(`Unsupported platform: ${String(platform)}`);
  }
}

function cleanId(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return NUMERIC_ID_RE.test(trimmed) ? trimmed : null;
}

function safeUrl(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed);
  } catch {
    if (/^[a-z0-9.-]+\.[a-z]{2,}\//i.test(trimmed)) {
      try {
        return new URL(`https://${trimmed}`);
      } catch {
        return null;
      }
    }
    return null;
  }
}

function parseDirectMarketplace(url) {
  const host = url.hostname.toLowerCase();
  const path = url.pathname;

  if (
    host === 'item.taobao.com' ||
    host === 'detail.tmall.com' ||
    host === 'detail.tmall.hk' ||
    host === 'h5.m.taobao.com' ||
    host === 'm.intl.taobao.com'
  ) {
    const id = cleanId(url.searchParams.get('id'));
    if (id) {
      return {
        platform: 'taobao',
        itemId: id,
        canonicalUrl: canonicalProductUrl('taobao', id),
      };
    }
  }

  if (host === 'world.taobao.com') {
    const m = /\/item\/(\d{5,22})\.htm/i.exec(path);
    if (m) {
      return {
        platform: 'taobao',
        itemId: m[1],
        canonicalUrl: canonicalProductUrl('taobao', m[1]),
      };
    }
  }

  if (host === 'weidian.com' || host.endsWith('.weidian.com')) {
    const id = cleanId(
      url.searchParams.get('itemID') ?? url.searchParams.get('itemId') ?? url.searchParams.get('id'),
    );
    if (id) {
      return {
        platform: 'weidian',
        itemId: id,
        canonicalUrl: canonicalProductUrl('weidian', id),
      };
    }
  }

  if (host === 'detail.1688.com' || host === 'm.1688.com') {
    const m = /\/offer\/(\d{5,22})\.html/i.exec(path);
    if (m) {
      return {
        platform: '1688',
        itemId: m[1],
        canonicalUrl: canonicalProductUrl('1688', m[1]),
      };
    }
  }

  return null;
}

function parseWrappedUrlParam(url) {
  const candidates = [
    url.searchParams.get('url'),
    url.searchParams.get('productLink'),
    url.searchParams.get('itemUrl'),
    url.searchParams.get('goodsUrl'),
  ];

  if (url.hash && url.hash.includes('?')) {
    const hashQuery = url.hash.slice(url.hash.indexOf('?') + 1);
    const hashParams = new URLSearchParams(hashQuery);
    candidates.push(
      hashParams.get('productLink'),
      hashParams.get('url'),
      hashParams.get('itemUrl'),
    );
  }

  for (const raw of candidates) {
    if (!raw) continue;
    let decoded = raw;
    for (let i = 0; i < 2; i += 1) {
      const inner = safeUrl(decoded);
      if (inner) {
        const direct = parseDirectMarketplace(inner);
        if (direct) return direct;
      }
      try {
        const next = decodeURIComponent(decoded);
        if (next === decoded) break;
        decoded = next;
      } catch {
        break;
      }
    }
  }
  return null;
}

const AGENT_HOST_SLUGS = [
  ['kakobuy.com', 'kakobuy'],
  ['oopbuy.com', 'oopbuy'],
  ['superbuy.com', 'superbuy'],
  ['cssbuy.com', 'cssbuy'],
  ['sugargoo.com', 'sugargoo'],
  ['cnfans.com', 'cnfans'],
  ['mulebuy.com', 'mulebuy'],
  ['joyagoo.com', 'joyagoo'],
  ['allchinabuy.com', 'allchinabuy'],
  ['acbuy.com', 'acbuy'],
  ['loongbuy.com', 'loongbuy'],
  ['basetao.com', 'basetao'],
  ['hoobuy.com', 'hoobuy'],
  ['orientdig.com', 'orientdig'],
  ['litbuy.com', 'litbuy'],
  ['usfans.com', 'usfans'],
  ['lovegobuy.com', 'lovegobuy'],
  ['itaobuy.com', 'itaobuy'],
  ['hubbuycn.com', 'hubbuy'],
];

function detectAgentSlug(hostname) {
  const host = hostname.toLowerCase();
  for (const [domain, slug] of AGENT_HOST_SLUGS) {
    if (host === domain || host.endsWith(`.${domain}`)) return slug;
  }
  return null;
}

/**
 * Parse a direct marketplace URL or supported shopping-agent product URL.
 * Returns null when the input cannot be resolved to a known marketplace + numeric item ID.
 */
export function parseProductLink(input) {
  const url = safeUrl(input);
  if (!url) return null;

  const direct = parseDirectMarketplace(url);
  if (direct) return direct;

  const agentSlug = detectAgentSlug(url.hostname);
  if (!agentSlug) return null;

  const wrapped = parseWrappedUrlParam(url);
  if (wrapped) {
    return { ...wrapped, agentSlug };
  }

  // Path-based formats like oopbuy.com/product/weidian/123456 or /item-micro-123456.html
  if (agentSlug === 'cssbuy') {
    const cssMatch = /\/item-(?:(micro|1688)-)?(\d{5,22})\.html/i.exec(url.pathname);
    if (cssMatch) {
      const platform = normalizePlatform(cssMatch[1] ?? 'taobao');
      const itemId = cssMatch[2];
      if (platform) {
        return {
          platform,
          itemId,
          canonicalUrl: canonicalProductUrl(platform, itemId),
          agentSlug,
        };
      }
    }
  }

  const pathMatch = /\/product\/([a-z0-9_]+)\/(\d{5,22})/i.exec(url.pathname);
  if (pathMatch) {
    const platform = normalizePlatform(pathMatch[1]);
    const itemId = pathMatch[2];
    if (platform) {
      return {
        platform,
        itemId,
        canonicalUrl: canonicalProductUrl(platform, itemId),
        agentSlug,
      };
    }
  }

  // Query-based formats like cnfans.com/product?id=123456&platform=WEIDIAN
  const qPlatform = normalizePlatform(
    url.searchParams.get('platform') ??
      url.searchParams.get('source') ??
      url.searchParams.get('shop_type') ??
      url.searchParams.get('tp'),
  );
  const qId = cleanId(
    url.searchParams.get('id') ?? url.searchParams.get('itemId') ?? url.searchParams.get('itemID'),
  );
  if (qPlatform && qId) {
    return {
      platform: qPlatform,
      itemId: qId,
      canonicalUrl: canonicalProductUrl(qPlatform, qId),
      agentSlug,
    };
  }

  return null;
}
