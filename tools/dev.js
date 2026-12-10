/**
 * Local preview: build, then serve dist/. Re-run after editing files.
 *
 * Netlify Functions are not part of this server. To use the deployed API
 * while developing the UI, opt in with its origin:
 *
 *     $env:API_PROXY = "https://your-site.netlify.app"; npm.cmd run dev     (PowerShell)
 *     API_PROXY=https://your-site.netlify.app npm.cmd run dev               (bash)
 *
 * Only /.netlify/functions/* is forwarded; everything else is local. If the
 * deployed server cannot list lectures yet, name the ones to show:
 *
 *     $env:API_PROXY_LECTURES = "lectureId1,lectureId2"
 */
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

await import('./build.js');

const dist = fileURLToPath(new URL('../dist', import.meta.url));
const TYPES = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
};
const PORT = process.env.PORT || 8000;
const API_PROXY = (process.env.API_PROXY || '').replace(/\/+$/, '');
// The deployed server may not know the lecture list yet; name the lectures the
// local UI should show so the player can be developed against real media.
const LECTURE_IDS = (process.env.API_PROXY_LECTURES || '')
  .split(',').map((id) => id.trim()).filter(Boolean);

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return Buffer.concat(chunks);
}

function forwardHeaders(request) {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (!['host', 'connection', 'content-length', 'accept-encoding'].includes(name) && value) {
      headers.set(name, Array.isArray(value) ? value.join(', ') : value);
    }
  }
  return headers;
}

/**
 * Build a lecture list from the deployed single-lecture endpoint. Only used
 * when API_PROXY_LECTURES names lectures; the real list lives in the function.
 */
async function proxyLectureList(request, response) {
  const headers = forwardHeaders(request);
  const lectures = [];
  for (const id of LECTURE_IDS) {
    const upstream = await fetch(
      `${API_PROXY}/.netlify/functions/student-lecture?lectureId=${encodeURIComponent(id)}`,
      { headers },
    );
    if (!upstream.ok) continue;
    const body = await upstream.json();
    if (body.lecture) lectures.push(body.lecture);
  }
  response.writeHead(200, { 'Content-Type': 'application/json' });
  response.end(JSON.stringify({ lectures, serverTime: new Date().toISOString() }));
}

/** Forward a Netlify Function call to the deployed site (dev only). */
async function proxyFunction(request, response) {
  const headers = forwardHeaders(request);
  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await readBody(request);
  const upstream = await fetch(new URL(request.url, API_PROXY), {
    method: request.method,
    headers,
    body,
    redirect: 'manual',
  });
  const outgoing = Object.fromEntries(upstream.headers);
  delete outgoing['content-encoding'];
  delete outgoing['content-length'];
  delete outgoing['transfer-encoding'];
  response.writeHead(upstream.status, outgoing);
  response.end(Buffer.from(await upstream.arrayBuffer()));
}

createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://x');
    let path = decodeURIComponent(url.pathname);
    if (API_PROXY && path.startsWith('/.netlify/functions/')) {
      const isLectureList = LECTURE_IDS.length
        && request.method === 'GET'
        && path.endsWith('/student-lecture')
        && !url.searchParams.get('lectureId');
      if (isLectureList) await proxyLectureList(request, response);
      else await proxyFunction(request, response);
      return;
    }
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(dist, path));
    if (!file.startsWith(dist + sep)) throw new Error('outside dist');
    const body = await readFile(file);
    response.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    response.end(body);
  } catch (error) {
    if (API_PROXY && !response.headersSent && request.url.startsWith('/.netlify/functions/')) {
      response.writeHead(502).end(`Proxy failed: ${error.message}`);
      return;
    }
    response.writeHead(404).end('Not found');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Open http://localhost:${PORT}`);
  if (API_PROXY) console.log(`Function calls are proxied to ${API_PROXY}`);
});
