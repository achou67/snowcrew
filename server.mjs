import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { createRoomApi, handleRoomRequest } from './room-api.mjs';

const page = new URL('./snowcrew.html', import.meta.url);

export function createService(file = 'snowcrew.sqlite', now = Date.now) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, expires INTEGER, data TEXT)');
  const prune = () => db.prepare('DELETE FROM rooms WHERE expires <= ?').run(now());
  prune();
  const timer = setInterval(prune, 60000).unref();
  const api = createRoomApi({
    insert: (id, expires, data) => db.prepare('INSERT INTO rooms VALUES(?,?,?)').run(id, expires, data),
    get: (id, time) => db.prepare('SELECT data FROM rooms WHERE id=? AND expires>?').get(id, time),
    update: (id, previous, data, time) => db.prepare('UPDATE rooms SET data=? WHERE id=? AND data=? AND expires>?')
      .run(data, id, previous, time).changes === 1,
  }, now);
  const server = http.createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && path === '/') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
        'Referrer-Policy': 'strict-origin-when-cross-origin' });
      return res.end(readFileSync(page));
    }
    const request = { method: req.method, headers: new Headers(req.headers), body: Readable.toWeb(req) };
    const response = await handleRoomRequest(request, req.url, api);
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(await response.text());
  });
  server.on('close', () => { clearInterval(timer); db.close(); });
  return server;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  createService(process.env.DB_FILE).listen(Number(process.env.PORT||4173),process.env.HOST||'0.0.0.0',()=>console.log('Snowcrew listening on port '+(process.env.PORT||4173)));

