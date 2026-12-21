# QCRadar MCP Server

[![QCRadar MCP Server on Glama](https://glama.ai/mcp/servers/qcradar/qcradar-mcp-server/badges/score.svg)](https://glama.ai/mcp/servers/qcradar/qcradar-mcp-server)

Read-only [Model Context Protocol (MCP)](https://modelcontextprotocol.io/) server providing AI assistants with live cross-border shopping-agent benchmarks, 11-country international parcel freight quotes, 20-day warehouse QC turnaround metrics, active shipping voucher summaries, and 100% local marketplace link normalization.

> **Read-only & Privacy-safe**: Exposes only public cached aggregate endpoints on `api.qcradar.com` and zero-network URL parsing. Referral codes and tracking parameters are stripped; no user credentials, private accounts, or bulk QC media endpoints are accessed.

## Tools Provided

| Tool | Description | Network |
|---|---|---|
| `parse_china_shopping_link` | Normalize Taobao, Tmall, Weidian, 1688, or 40+ wrapped shopping-agent URLs into canonical item IDs | None (100% local) |
| `compare_shopping_agents` | Compare 30+ shopping agents by live FX recharge markup %, active/paused status, and buyer caution flags | Read-only (`GET /api/platforms`) |
| `estimate_international_shipping` | Live freight quotes across 11 destination countries (`US`, `GB`, `DE`, `FR`, `IT`, `ES`, `NL`, `BE`, `PL`, `CA`, `SA`) and weight buckets (`250g`–`5000g`) | Read-only (`GET /api/shipping/snapshot`) |
| `get_agent_fulfillment_index` | Rolling 20-day post-purchase QC turnaround rate and P50/P80 lead-time benchmarks with methodology caveats | Read-only (`GET /api/fulfillment`) |
| `get_agent_coupons` | Verified new-user shipping voucher packs for currently active, purchasable shopping agents | Read-only (`GET /api/spreadsheet/coupons`) |

## Try Online on Glama

You can inspect this server before installing it on the [QCRadar MCP Server Glama listing](https://glama.ai/mcp/servers/qcradar/qcradar-mcp-server):
- Browse the server's 5 read-only tools and check its Glama quality score
- Test the server interactively online using [MCP Inspector](https://glama.ai/mcp/inspector)

## Quick Start

### Run via npx (Node.js >= 20)

```sh
npx -y @qcradar/mcp-server
```

### Run from Source (Node.js >= 20)

```sh
git clone https://github.com/qcradar/qcradar-mcp-server.git
cd qcradar-mcp-server
npm install
npm start
```

### Claude Desktop / Cursor / Windsurf Configuration

Add to your MCP client configuration (`claude_desktop_config.json`, `.cursor/mcp.json`, or `mcp.json`):

```json
{
  "mcpServers": {
    "qcradar": {
      "command": "node",
      "args": ["/path/to/qcradar-mcp-server/src/cli.mjs"]
    }
  }
}
```

### Run via Docker

```sh
docker build -t qcradar-mcp-server .
docker run --rm -i qcradar-mcp-server
```

## Live Tools & Open Data

- **QC Photo Finder**: [https://qcradar.com/qc](https://qcradar.com/qc)
- **Shopping Agent Link Converter**: [https://qcradar.com/link-converter](https://qcradar.com/link-converter) (browser UI matching parse_china_shopping_link, clean raw links & 100-line CSV export)
- **Agent Fulfillment Index**: [https://qcradar.com/agent-fulfillment](https://qcradar.com/agent-fulfillment)
- **International Shipping Cost Estimator**: [https://qcradar.com/shipping-cost](https://qcradar.com/shipping-cost)
- **Total Landed Cost Comparison**: [https://qcradar.com/cheapest-shopping-agent](https://qcradar.com/cheapest-shopping-agent)
- **Verified Agent Spreadsheets**: [https://qcradar.com/spreadsheet](https://qcradar.com/spreadsheet) ([KakoBuy](https://qcradar.com/kakobuy-spreadsheet) · [OopBuy](https://qcradar.com/oopbuy-spreadsheet) · [LitBuy](https://qcradar.com/litbuy-spreadsheet) · [USFans](https://qcradar.com/usfans-spreadsheet) · [Sugargoo](https://qcradar.com/sugargoo-spreadsheet) · [Boonbuy](https://qcradar.com/boonbuy-spreadsheet))
- **Haul Planner & Volumetric Weight Calculator**: [https://qcradar.com/haul-planner](https://qcradar.com/haul-planner)
- **Shopping Agent Coupons**: [https://qcradar.com/coupons](https://qcradar.com/coupons)
- **Open Methodology & Benchmarks**: [https://qcradar.github.io/](https://qcradar.github.io/) · [Zenodo Dataset (DOI: 10.5281/zenodo.24944148)](https://zenodo.org/records/24944148)
- **Official Browser Extensions**: [Chrome Web Store](https://chromewebstore.google.com/detail/qcradar-qc-finder-%E2%80%94-qc-ph/enoklfaobjnbgmjpkofcpfkdkcfpenne) · [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/qcradar-qc-finder-%E2%80%94-qc-ph/nimijaiopcjkgdaandemhachfngonapa) · [Firefox Add-ons (AMO)](https://addons.mozilla.org/en-US/firefox/addon/qcradar-qc-finder/)

## Data Caveats

- **Fulfillment turnaround**: Reflects observed eligible outbound product referrals that yielded a new warehouse QC inspection batch within 20 days, not every private order placed on an agent platform.
- **Shipping quotes**: Standard weight-tier carrier quotes prior to recharge FX markups, coupons, or volumetric surcharges.

## License

MIT ([`LICENSE`](LICENSE))
