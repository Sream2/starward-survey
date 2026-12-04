// A tiny static server for game/ (Node 22, standard library only), so the
// entry can be played locally without a build step:
//   node serve.ts        →  http://localhost:8080
// It sends the MIME types a browser game needs, refuses any path that
// escapes game/, and otherwise does nothing clever. This is a development
// convenience, not a web server for the internet.
import { createReadStream, statSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME_ROOT = resolve(fileURLToPath(new URL('./game', import.meta.url)));
const DEFAULT_PORT = 8080;

function parsePort(argv: string[]): number {
  const flagAt = argv.indexOf('--port');
  const requested = flagAt === -1 ? DEFAULT_PORT : Number(argv[flagAt + 1]);
  return Number.isInteger(requested) && requested > 0 && requested < 65536
    ? requested
    : DEFAULT_PORT;
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
};

function fail(response: ServerResponse, status: number, message: string): void {
  response.writeHead(status).end(message);
}

// Map a request URL to a file inside game/, or explain why not. Directory
// URLs land on their index.html; anything resolving outside the root is
// refused before the filesystem is touched.
function resolveRequestPath(rawUrl: string | undefined): { file: string } | { status: number; message: string } {
  const url = new URL(rawUrl ?? '/', 'http://localhost');
  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return { status: 400, message: 'bad request' };
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  const file = resolve(join(GAME_ROOT, normalize(pathname)));
  if (file !== GAME_ROOT && !file.startsWith(GAME_ROOT + sep)) {
    return { status: 403, message: 'forbidden' };
  }
  return { file };
}

const port = parsePort(process.argv.slice(2));

createServer((request, response) => {
  const resolved = resolveRequestPath(request.url);
  if (!('file' in resolved)) {
    fail(response, resolved.status, resolved.message);
    return;
  }
  let size: number;
  try {
    const stats = statSync(resolved.file);
    if (!stats.isFile()) throw new Error('not a file');
    size = stats.size;
  } catch {
    fail(response, 404, 'not found');
    return;
  }
  response.writeHead(200, {
    'content-type': CONTENT_TYPES[extname(resolved.file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(resolved.file).pipe(response);
}).listen(port, '127.0.0.1', () => {
  console.log(`game/ is on http://localhost:${port}`);
});
