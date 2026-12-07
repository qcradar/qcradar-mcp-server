#!/usr/bin/env node
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createQcradarMcpServer } from './server.mjs';

async function main() {
  const server = createQcradarMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('Fatal error in qcradar-mcp-server:', err);
  process.exit(1);
});
