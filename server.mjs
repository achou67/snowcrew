import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const token = (size = 20) => randomBytes(size).toString('hex');
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const label = (s, max) => typeof s === 'string' && s.trim().length > 0 && s.trim().length <= max;
const validPoint = p => p && Number.isFinite(p.lat) && Math.abs(p.lat) <= 85 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;
const page = new URL('./snowcrew.html', import.meta.url);

export function createService(file = 'snowcrew.sqlite', now = Date.now) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, expires INTEGER, data TEXT)');
  const prune = () => db.prepare('DELETE FROM rooms WHERE expires <= ?').run(now());
  prune();
  const timer = setInterval(prune, 60000).unref();
  const visitor = name => ({ id: token(6), key: token(), name, lease: null, pos: null });
  const view = room => ({
    title: room.title, expires: room.expires, resort: room.resort, meet: room.meet,
    members: room.members.map(({ id, name, pos }) => ({ id, name, pos }))
  });
  const api = (path, auth, b) => {
    const t = now();
    if (path === '/api/create') {
      if (!label(b.name, 24) || !label(b.title, 48) || !['野澤溫泉','藏王溫泉','其他雪場'].includes(b.resort)
          || !Number.isSafeInteger(b.expires) || b.expires <= t || b.expires > t + 86400000) fail(400, '請確認團名、暱稱與結束時間。');
      const code = token(8), me = visitor(b.name.trim());
      const room = { title: b.title.trim(), resort: b.resort, expires: b.expires, members: [me], meet: null };
      db.prepare('INSERT INTO rooms VALUES(?,?,?)').run(code, room.expires, JSON.stringify(room));
      return { code, key: me.key, id: me.id, ...view(room) };
    }
    const row = db.prepare('SELECT data FROM rooms WHERE id=? AND expires>?').get(String(b.code || ''), t);
    if (!row) fail(410, '雪團不存在或已結束。');
    const room = JSON.parse(row.data);
    let me = room.members.find(m => m.key === auth);
    let extra = {};
    if (path === '/api/join') {
      if (!label(b.name, 24)) fail(400, '請輸入暱稱。');
      if (room.members.length >= 40) fail(409, '這個雪團已滿。');
      me = visitor(b.name.trim());
      room.members.push(me);
      extra = { id: me.id, key: me.key, code: b.code };
    } else {
      if (!me) fail(403, '請重新加入雪團。');
      switch (path) {
        case '/api/state': return view(room);
        case '/api/share': me.lease = token(); me.pos = null; me.fixTime = null; extra.lease = me.lease; break;
        case '/api/hide':
          if (b.lease === me.lease) { me.lease = null; me.pos = null; me.fixTime = null; }
          break;
        case '/api/position':
          if (!me.lease || b.lease !== me.lease) fail(409, '位置分享已停止。');
          if (!validPoint(b.pos) || !Number.isSafeInteger(b.pos.t) || b.pos.t > t + 30000 || b.pos.t < t - 86400000) fail(400, '定位資料無效。');
          // Compare device times for ordering; the time visible to the group cannot be in the future.
          if (!me.pos || b.pos.t > (me.fixTime ?? me.pos.t)) {
            me.fixTime = b.pos.t;
            me.pos = { lat: b.pos.lat, lon: b.pos.lon, t: Math.min(t,b.pos.t) };
          }
          break;
        case '/api/meet':
          if (!validPoint(b) || !label(b.name, 40) || !Number.isSafeInteger(b.time) || b.time < t - 60000 || b.time > room.expires) fail(400, '集合時間須在雪團結束前。');
          room.meet = { id: token(6), lat:b.lat, lon:b.lon, time:b.time, name:b.name.trim(), replies:{} };
          break;
        case '/api/reply':
          if (!room.meet || room.meet.id !== b.meetId || !['會到','先滑下一趟'].includes(b.reply)) fail(409, '集合點已更新，請重新確認。');
          room.meet.replies[me.id] = b.reply; break;
        default: fail(404, '找不到這個操作。');
      }
    }
    db.prepare('UPDATE rooms SET data=? WHERE id=?').run(JSON.stringify(room), b.code);
    return { ...view(room), ...extra };
  };
  const server = http.createServer(async (req,res) => {
    try {
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
      if (req.method === 'GET' && req.url.split('?')[0] === '/') {
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}); return res.end(readFileSync(page));
      }
      if (req.method !== 'POST' || !req.url.startsWith('/api/')) fail(404,'找不到頁面。');
      if (!req.headers['content-type']?.startsWith('application/json')) fail(415,'需要 JSON。');
      let size=0; const chunks=[];
      for await (const chunk of req) { size+=chunk.length; if(size>8192) fail(413,'資料過大。'); chunks.push(chunk); }
      let data; try { data=JSON.parse(Buffer.concat(chunks).toString()); } catch { fail(400,'資料格式錯誤。'); }
      if (!data || typeof data !== 'object') fail(400,'資料格式錯誤。');
      const result=api(req.url,req.headers.authorization?.replace(/^Bearer /,''),data);
      res.writeHead(200,{'Content-Type':'application/json'}); res.end(JSON.stringify(result));
    } catch(e) {
      const status=Number.isInteger(e.code)?e.code:500;
      res.writeHead(status,{'Content-Type':'application/json'}); res.end(JSON.stringify({ error:status===500?'服務暫時無法使用。':e.message }));
    }
  });
  server.on('close',()=>{ clearInterval(timer); db.close(); });
  return server;
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url)
  createService(process.env.DB_FILE).listen(Number(process.env.PORT||4173),process.env.HOST||'0.0.0.0',()=>console.log('Snowcrew listening on port '+(process.env.PORT||4173)));

