export function createTursoRoomStore(databaseUrl, authToken) {
  const url = new URL(databaseUrl.replace(/^libsql:/, 'https:'));
  if (url.protocol !== 'https:') throw new Error('Turso requires HTTPS');
  const endpoint = new URL('/v2/pipeline', url);

  async function execute(sql, ...params) {
    const args = params.map(value => typeof value === 'number'
      ? { type: 'integer', value: String(value) }
      : { type: 'text', value });
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + authToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests: [{ type: 'execute', stmt: { sql, args } }, { type: 'close' }] }),
      redirect: 'error',
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error('Turso HTTP ' + response.status);
    const { results } = await response.json();
    const result = results?.[0];
    if (result?.type !== 'ok') throw new Error('Turso query failed');
    return result.response.result;
  }

  let schema;
  function initialize() {
    schema ??= execute('CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, expires INTEGER, data TEXT)')
      .catch(error => { schema = undefined; throw error; });
    return schema;
  }

  return {
    initialize,
    insert: (id, expires, data) => execute('INSERT INTO rooms VALUES(?,?,?)', id, expires, data),
    async get(id, time) {
      const result = await execute('SELECT data FROM rooms WHERE id=? AND expires>?', id, time);
      const data = result.rows[0]?.[0]?.value;
      return data === undefined ? undefined : { data };
    },
    async update(id, previous, data, time) {
      const result = await execute('UPDATE rooms SET data=? WHERE id=? AND data=? AND expires>?', data, id, previous, time);
      return result.affected_row_count === 1;
    },
    prune: time => execute('DELETE FROM rooms WHERE expires<=?', time),
  };
}
