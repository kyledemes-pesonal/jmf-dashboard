const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = process.env.PORT || 3000;

// Only these files are served; everything is loaded once at startup and gzipped.
const FILES = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/index.html': ['index.html', 'text/html; charset=utf-8'],
    '/jmf-centre-affiliations.csv': ['jmf-centre-affiliations.csv', 'text/csv; charset=utf-8'],
};

const cache = {};
for (const [route, [file, type]] of Object.entries(FILES)) {
    const raw = fs.readFileSync(path.join(__dirname, file));
    cache[route] = { type, raw, gz: zlib.gzipSync(raw, { level: 9 }) };
}

const server = http.createServer((req, res) => {
    const route = new URL(req.url, 'http://localhost').pathname;
    const hit = cache[route];
    if (!hit || (req.method !== 'GET' && req.method !== 'HEAD')) {
        res.writeHead(404, { 'Content-Type': 'text/plain' });
        res.end('Not Found');
        return;
    }
    const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    const body = gzip ? hit.gz : hit.raw;
    res.writeHead(200, {
        'Content-Type': hit.type,
        'Content-Length': body.length,
        'Cache-Control': 'no-cache',
        'X-Robots-Tag': 'noindex',
        'Vary': 'Accept-Encoding',
        ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
});

server.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
