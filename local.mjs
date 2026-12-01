// 手元のパソコンで試すためのサーバー（http://localhost:8787/mcp）。
// Cloudflare に置くものと同じ src/worker.mjs を、Node.js で動かすだけ。
import { createServer } from 'node:http';
import { handle } from './src/worker.mjs';

const PORT = Number(process.env.PORT ?? 8787);
createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = chunks.length ? Buffer.concat(chunks) : undefined;
  const request = new Request(`http://localhost:${PORT}${req.url}`, {
    method: req.method, headers: req.headers, body: req.method === 'GET' || req.method === 'HEAD' ? undefined : body,
  });
  const r = await handle(request);
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}/mcp で待っています`));
