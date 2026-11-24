import { createRoomApi, handleRoomRequest, roomResponse } from '../room-api.mjs';
import { createTursoRoomStore } from '../turso-room-store.mjs';

let store;

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const operation = url.pathname === '/api/crew' ? url.searchParams.get('op') : url.pathname.split('/')[2];
    if (operation === 'prune') {
      const secret = process.env.CRON_SECRET;
      if (request.method !== 'GET' || !secret || request.headers.get('authorization') !== 'Bearer ' + secret) {
        return roomResponse({ error: '找不到頁面。' }, 404);
      }
    } else if (request.method !== 'POST') {
      return roomResponse({ error: '找不到頁面。' }, 404);
    }

    const { TURSO_DATABASE_URL: databaseUrl, TURSO_AUTH_TOKEN: authToken } = process.env;
    if (!databaseUrl || !authToken) return roomResponse({ error: '隊伍同步服務尚未設定。' }, 503);

    try {
      store ??= createTursoRoomStore(databaseUrl, authToken);
      if (operation === 'prune') {
        await store.initialize();
        await store.prune(Date.now());
        return roomResponse({ ok: true });
      }
      return handleRoomRequest(request, '/api/' + operation, async (path, auth, data) => {
        await store.initialize();
        return createRoomApi(store)(path, auth, data);
      });
    } catch {
      return roomResponse({ error: '隊伍同步服務暫時無法使用。' }, 503);
    }
  },
};
