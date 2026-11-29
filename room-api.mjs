import { randomBytes } from 'node:crypto';

const token = (size = 20) => randomBytes(size).toString('hex');
const fail = (code, message) => { throw Object.assign(new Error(message), { code }); };
const label = (s, max) => typeof s === 'string' && s.trim().length > 0 && s.trim().length <= max;
const validPoint = p => p && Number.isFinite(p.lat) && Math.abs(p.lat) <= 85 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180;

export function createRoomApi(store, now = Date.now) {
  const visitor = name => ({ id: token(6), key: token(), name, lease: null, pos: null });
  const view = room => ({
    title: room.title, expires: room.expires, resort: room.resort, meet: room.meet,
    members: room.members.map(({ id, name, pos, lease }) => ({ id, name, pos, sharing: Boolean(lease) }))
  });
  return async (path, auth, b) => {
    const t = now();
    if (path === '/api/create') {
      if (!label(b.name, 24) || !label(b.title, 48) || !['野澤溫泉','藏王溫泉','其他雪場'].includes(b.resort)
          || !Number.isSafeInteger(b.expires) || b.expires <= t || b.expires > t + 86400000) fail(400, '請確認團名、暱稱與結束時間。');
      const code = token(8), me = visitor(b.name.trim());
      const room = { title: b.title.trim(), resort: b.resort, expires: b.expires, members: [me], meet: null };
      await store.insert(code, room.expires, JSON.stringify(room));
      return { code, key: me.key, id: me.id, ...view(room) };
    }
    const code = String(b.code || '');
    for (let attempt = 0; attempt < 64; attempt++) {
      const row = await store.get(code, now());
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
            room.meet = { id: token(6), createdBy: me.id, lat:b.lat, lon:b.lon, time:b.time, name:b.name.trim(), replies:{} };
            break;
          case '/api/cancel-meet':
            if (!room.meet) return view(room);
            if (room.meet.id !== b.meetId) fail(409, '集合點已更新，請重新確認。');
            if (room.meet.createdBy !== me.id && room.members[0].id !== me.id) fail(403, '只有發起人或團主可以撤銷集合點。');
            room.meet = null;
            break;
          case '/api/reply':
            if (!room.meet || room.meet.id !== b.meetId || !['會到','先滑下一趟'].includes(b.reply)) fail(409, '集合點已更新，請重新確認。');
            room.meet.replies[me.id] = b.reply; break;
          default: fail(404, '找不到這個操作。');
        }
      }
      const data = JSON.stringify(room);
      if (data === row.data || await store.update(code, row.data, data, now())) {
        return { ...view(room), ...extra };
      }
    }
    fail(503, '房間更新繁忙，請稍後再試。');
  };
}

export function roomResponse(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'strict-origin-when-cross-origin' } });
}

export async function handleRoomRequest(request, path, api) {
  try {
    if (request.method !== 'POST' || !path.startsWith('/api/')) fail(404, '找不到頁面。');
    if (!request.headers.get('content-type')?.startsWith('application/json')) fail(415, '需要 JSON。');
    let size = 0;
    const chunks = [];
    for await (const chunk of request.body ?? []) {
      size += chunk.length;
      if (size > 8192) fail(413, '資料過大。');
      chunks.push(chunk);
    }
    let data;
    try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch { fail(400, '資料格式錯誤。'); }
    if (!data || typeof data !== 'object') fail(400, '資料格式錯誤。');
    const auth = request.headers.get('authorization')?.replace(/^Bearer /, '');
    return roomResponse(await api(path, auth, data));
  } catch (error) {
    const status = Number.isInteger(error.code) ? error.code : 500;
    return roomResponse({ error: status === 500 ? '服務暫時無法使用。' : error.message }, status);
  }
}
