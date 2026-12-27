import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { buildDist, DIST_DIR, DIST_INDEX_PATH } from './build.mjs';

const gzipAsync = promisify(zlib.gzip);
const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.md']);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
});

/** Parse --port / -l CLI arguments or PORT env var cleanly. */
function parsePort(argv, env = process.env) {
  const parseValidPort = (raw, allowZero) => {
    if (raw === undefined || raw === null) return null;
    const trimmed = String(raw).trim();
    if (!trimmed) return null;
    const parsed = Number(trimmed);
    const minPort = allowZero ? 0 : 1;
    if (Number.isInteger(parsed) && parsed >= minPort && parsed <= 65535) return parsed;
    return null;
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if ((arg === '--port' || arg === '-p' || arg === '-l') && argv[i + 1] !== undefined) {
      const parsed = parseValidPort(argv[i + 1], true);
      if (parsed !== null) return parsed;
    }
    if (arg.startsWith('--port=')) {
      const parsed = parseValidPort(arg.slice('--port='.length), true);
      if (parsed !== null) return parsed;
    }
  }
  const envPort = parseValidPort(env.PORT, false);
  if (envPort !== null) return envPort;
  return 3000;
}

/** Resolve request pathname safely inside rootDir, rejecting dotfile/traversal/null-byte segments. */
export function resolveSafeFilePath(urlPath, rootDir = ROOT_DIR) {
  const rawPathname = String(urlPath || '/').split('?')[0];
  let decoded;
  try {
    decoded = decodeURIComponent(rawPathname);
  } catch {
    return { errorStatus: 400, filePath: null };
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    return { errorStatus: 400, filePath: null };
  }

  const rawSegments = decoded.split('/').filter(Boolean);
  if (rawSegments.some(seg => seg === '..' || seg.startsWith('.'))) {
    return { errorStatus: 403, filePath: null };
  }

  const candidate = path.resolve(rootDir, ...rawSegments);
  const relCheck = path.relative(rootDir, candidate);
  if (relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
    return { errorStatus: 403, filePath: null };
  }
  return { errorStatus: 0, filePath: candidate };
}

function getContentType(filePath) {
  const base = path.basename(filePath).toLowerCase();
  if (base === 'manifest.json') return 'application/manifest+json; charset=utf-8';
  const ext = path.extname(base);
  return MIME_TYPES[ext] || 'application/octet-stream';
}

function getCacheControlHeader(filePath, rootDir) {
  const relPosix = path.relative(rootDir, filePath).replace(/\\/g, '/').toLowerCase();
  if (
    relPosix.startsWith('assets/fonts/') ||
    relPosix.startsWith('assets/icons/') ||
    relPosix === 'js/supabase.min.js' ||
    relPosix.startsWith('assets/academy-logo') ||
    relPosix.startsWith('assets/cover-')
  ) {
    return 'public, max-age=31536000, immutable';
  }
  return 'no-cache';
}

function sendText(res, statusCode, text, extraHeaders = {}, isHead = false) {
  const body = Buffer.from(String(text), 'utf8');
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.byteLength,
    ...extraHeaders,
  });
  res.end(isHead ? undefined : body);
}

/** Create a zero-dependency static file server for local and offline usage. */
export function createStaticServer(rootDir = DIST_DIR) {
  return http.createServer(async (req, res) => {
    const method = req.method || 'GET';
    const isHead = method === 'HEAD';
    if (method !== 'GET' && !isHead) {
      sendText(res, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' }, false);
      return;
    }

    const reqUrl = req.url || '/';
    const { errorStatus, filePath: targetCandidate } = resolveSafeFilePath(reqUrl, rootDir);
    if (!targetCandidate) {
      sendText(res, errorStatus || 403, errorStatus === 400 ? 'Bad Request' : 'Forbidden', {}, isHead);
      return;
    }

    let targetPath = targetCandidate;
    try {
      const stat = await fs.promises.stat(targetPath);
      if (stat.isDirectory()) {
        const qIdx = reqUrl.indexOf('?');
        const pathname = qIdx === -1 ? reqUrl : reqUrl.slice(0, qIdx);
        const search = qIdx === -1 ? '' : reqUrl.slice(qIdx);
        if (!pathname.endsWith('/')) {
          const relDir = path.relative(rootDir, targetPath);
          const canonicalSegments = relDir
            ? relDir.split(path.sep).filter(Boolean).map(encodeURIComponent)
            : [];
          const safePathname = canonicalSegments.length > 0 ? `/${canonicalSegments.join('/')}` : '';
          const location = `${safePathname}/${search}`;
          res.writeHead(301, { Location: location, 'Content-Length': 0 });
          res.end();
          return;
        }
        targetPath = path.join(targetPath, 'index.html');
        await fs.promises.access(targetPath, fs.constants.R_OK);
      }
      const data = await fs.promises.readFile(targetPath);
      const ext = path.extname(targetPath).toLowerCase();
      const acceptEncoding = String((req.headers && req.headers['accept-encoding']) || '');
      const shouldGzip = data.byteLength >= 1024 && COMPRESSIBLE_EXTS.has(ext) && /\bgzip\b/i.test(acceptEncoding);
      const headers = {
        'Content-Type': getContentType(targetPath),
        'Cache-Control': getCacheControlHeader(targetPath, rootDir),
      };
      if (shouldGzip) {
        const compressed = await gzipAsync(data, { level: 6 });
        headers['Content-Encoding'] = 'gzip';
        headers['Vary'] = 'Accept-Encoding';
        headers['Content-Length'] = compressed.byteLength;
        res.writeHead(200, headers);
        res.end(isHead ? undefined : compressed);
      } else {
        headers['Content-Length'] = data.byteLength;
        res.writeHead(200, headers);
        res.end(isHead ? undefined : data);
      }
    } catch (err) {
      if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) {
        sendText(res, 404, 'Not Found', {}, isHead);
        return;
      }
      if (err && (err.code === 'EACCES' || err.code === 'EPERM')) {
        sendText(res, 403, 'Forbidden', {}, isHead);
        return;
      }
      sendText(res, 500, 'Internal Server Error', {}, isHead);
    }
  });
}

const resolvedArgv = process.argv[1] ? path.resolve(process.argv[1]) : '';
const isEntryPoint = Boolean(
  resolvedArgv &&
  (process.platform === 'win32'
    ? resolvedArgv.toLowerCase() === __filename.toLowerCase()
    : resolvedArgv === __filename)
);
if (isEntryPoint) {
  if (!fs.existsSync(DIST_INDEX_PATH)) {
    buildDist();
  }
  const port = parsePort(process.argv.slice(2));
  const host = process.env.HOST || '127.0.0.1';
  const server = createStaticServer(DIST_DIR);

  server.on('error', (err) => {
    console.error(`Failed to start server on http://${host}:${port}:`, err.message);
    process.exit(1);
  });

  server.listen(port, host, () => {
    const addr = server.address();
    const activePort = typeof addr === 'object' && addr ? addr.port : port;
    console.log(`Study Planner local server running at http://${host}:${activePort}/ (serving dist/)`);
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
