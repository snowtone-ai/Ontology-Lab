export function labClient(base = '', request = fetch) {
  async function send(path, data) {
    const response = await request(base + '/api/' + path, data ? {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    } : undefined);
    const value = await response.json();
    if (!response.ok) throw Object.assign(new Error(value.error ?? 'リクエストを完了できませんでした'),
      { status: response.status, trace: value.trace });
    return value;
  }
  return {
    request: send,
    read: (resource, query = {}) => send(resource + '?' + new URLSearchParams(query)),
    object: (type, id) => send(type + '/' + encodeURIComponent(id)),
    action: async (role, command) => {
      const { revision } = await send('summary');
      return send('command', { ...command, role, revision });
    },
  };
}
