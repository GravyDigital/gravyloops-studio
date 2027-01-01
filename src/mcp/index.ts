import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createGravyMcpServer, type McpDawBackend } from './registerTools.js';

const BASE_URL = (process.env.GRAVYLOOPS_URL || process.env.FLUXSTUDIO_URL || 'http://127.0.0.1:4321').replace(/\/$/, '');

const httpBackend: McpDawBackend = {
  async call(endpoint: string, method = 'GET', body?: unknown) {
    const url = `${BASE_URL}${endpoint}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Gravy-Source': 'Claude (MCP)',
        },
        body: body !== undefined && method !== 'GET' ? JSON.stringify(body) : undefined,
      });
    } catch (err) {
      throw new Error(
        `Cannot reach GravyLoops Studio server at ${BASE_URL}. Make sure GravyLoops Studio is running (npm run dev). Details: ${err instanceof Error ? err.message : String(err)}`
      );
    }

    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = { raw: text };
    }

    if (!res.ok) {
      const msg =
        typeof parsed === 'object' && parsed && 'error' in parsed
          ? String((parsed as { error: unknown }).error)
          : `HTTP ${res.status}: ${text}`;
      throw new Error(msg);
    }
    return parsed;
  },
};

async function main() {
  const server = createGravyMcpServer(httpBackend);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(`[GravyLoops MCP] Connected via stdio -> ${BASE_URL}`);
}

main().catch((err) => {
  console.error('[GravyLoops MCP] Fatal error:', err);
  process.exit(1);
});
