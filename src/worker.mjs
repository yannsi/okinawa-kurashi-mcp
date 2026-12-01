/* Cloudflare Workers の入口。https://（公開したアドレス）/mcp に Claude がつなぐ。
   覚えておく情報はない（1回ごとに計算して返すだけ）。 */
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { buildServer } from './server.mjs';

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8' },
});

/** options はテスト用（fetch の差しかえ・今日の日付の固定） */
export async function handle(request, options = {}) {
  const url = new URL(request.url);
  if (url.pathname === '/' && request.method === 'GET') {
    return new Response('沖縄の暮らし情報（旧暦・行事・日の出入り・潮・天気・警報・台風）の MCP サーバーです。Claude のカスタムコネクタに「このアドレス/mcp」を入れて使います。\n',
      { headers: { 'content-type': 'text/plain; charset=utf-8' } });
  }
  if (url.pathname !== '/mcp') return json(404, { error: 'not found' });
  if (request.method !== 'POST') {
    return json(405, { jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed.' }, id: null });
  }
  const server = buildServer(options);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export default { fetch: (request) => handle(request) };
