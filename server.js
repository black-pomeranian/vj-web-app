// Minimal static file server (no dependencies) + generative-AI proxy.
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = process.env.PORT || 8420;

function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 8e6) req.destroy(); });
    req.on('end', () => resolve(data));
    req.on('error', () => resolve(''));
  });
}

// Per-provider request shaping. The browser never talks to the providers
// directly (CORS + key exposure) — it POSTs {provider, apiKey, model, system,
// messages} here and the server forwards over https and normalizes the reply.
// Messages arrive with `content` as a plain string OR an array of normalized
// attachment parts the browser built: { type:'text', text }, { type:'image',
// mediaType, data } and { type:'document', mediaType, data, name } (data is
// base64). Each provider wants a different shape, so we normalize then map.
function partsOf(content) {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  return Array.isArray(content) ? content : [];
}

function toAnthropic(parts) {
  return parts.map((p) => {
    if (p.type === 'image') return { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } };
    if (p.type === 'document') return { type: 'document', source: { type: 'base64', media_type: p.mediaType, data: p.data } };
    return { type: 'text', text: p.text || '' };
  });
}
function toOpenAI(parts) {
  return parts.map((p) => {
    if (p.type === 'image') return { type: 'image_url', image_url: { url: `data:${p.mediaType};base64,${p.data}` } };
    if (p.type === 'document') return { type: 'file', file: { filename: p.name || 'file', file_data: `data:${p.mediaType};base64,${p.data}` } };
    return { type: 'text', text: p.text || '' };
  });
}
function toGemini(parts) {
  return parts.map((p) => {
    if (p.type === 'image' || p.type === 'document') return { inline_data: { mime_type: p.mediaType, data: p.data } };
    return { text: p.text || '' };
  });
}

function providerRequest({ provider, apiKey, model, system, messages }) {
  const msgs = Array.isArray(messages) ? messages : [];
  if (provider === 'anthropic') {
    return {
      host: 'api.anthropic.com', path: '/v1/messages',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: { model, max_tokens: 8192, system, messages: msgs.map((m) => ({ role: m.role, content: toAnthropic(partsOf(m.content)) })) },
      pick: (j) => (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join(''),
    };
  }
  if (provider === 'openai') {
    return {
      host: 'api.openai.com', path: '/v1/chat/completions',
      headers: { authorization: 'Bearer ' + apiKey },
      body: { model, messages: [{ role: 'system', content: system }, ...msgs.map((m) => ({ role: m.role, content: toOpenAI(partsOf(m.content)) }))] },
      pick: (j) => (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '',
    };
  }
  if (provider === 'gemini') {
    return {
      host: 'generativelanguage.googleapis.com',
      path: `/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      headers: {},
      body: {
        system_instruction: { parts: [{ text: system || '' }] },
        contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: toGemini(partsOf(m.content)) })),
      },
      pick: (j) => ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [])
        .map((p) => p.text || '').join(''),
    };
  }
  return null;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ico': 'image/x-icon',
};

http.createServer((req, res) => {
  let urlPath = decodeURIComponent(req.url.split('?')[0]);

  // node auto-discovery: list every *.js in js/nodes/ (skip files starting with _).
  // Drop a new node file into that folder and it appears in the app on reload.
  if (urlPath === '/api/nodes') {
    fs.readdir(path.join(ROOT, 'js', 'nodes'), (err, files) => {
      const list = err ? [] : files.filter((f) => f.endsWith('.js') && !f.startsWith('_')).sort();
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(list));
    });
    return;
  }

  // AI proxy: forward a chat request to the selected provider.
  if (urlPath === '/api/chat' && req.method === 'POST') {
    readBody(req).then((raw) => {
      let payload;
      try { payload = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'bad request' }); }
      if (!payload.apiKey) return sendJson(res, 400, { error: 'No API key set (add one on the settings page)' });
      if (!payload.model) return sendJson(res, 400, { error: 'No model selected' });
      const spec = providerRequest(payload);
      if (!spec) return sendJson(res, 400, { error: 'Unknown provider: ' + payload.provider });
      const bodyStr = JSON.stringify(spec.body);
      const upstream = https.request({
        hostname: spec.host, path: spec.path, method: 'POST',
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(bodyStr), ...spec.headers },
        timeout: 120000,
      }, (up) => {
        let out = '';
        up.on('data', (c) => { out += c; });
        up.on('end', () => {
          let j;
          try { j = JSON.parse(out); } catch { return sendJson(res, 502, { error: 'Could not parse the provider response' }); }
          if (up.statusCode >= 400) {
            const msg = (j.error && (j.error.message || j.error)) || ('HTTP ' + up.statusCode);
            return sendJson(res, up.statusCode, { error: String(msg) });
          }
          sendJson(res, 200, { text: spec.pick(j) });
        });
      });
      upstream.on('timeout', () => { upstream.destroy(); sendJson(res, 504, { error: 'The provider response timed out' }); });
      upstream.on('error', (e) => sendJson(res, 502, { error: e.message }));
      upstream.end(bodyStr);
    });
    return;
  }

  // Permanently delete a node file from js/nodes/ (the sidebar "delete").
  if (urlPath === '/api/nodes/delete' && req.method === 'POST') {
    readBody(req).then((raw) => {
      let payload;
      try { payload = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'bad request' }); }
      const { filename } = payload;
      if (!/^[a-zA-Z0-9_-]+\.js$/.test(filename || '')) return sendJson(res, 400, { error: 'Invalid filename' });
      fs.unlink(path.join(ROOT, 'js', 'nodes', filename), (err) => {
        if (err && err.code === 'ENOENT') return sendJson(res, 200, { ok: true, filename, note: 'not found' });
        if (err) return sendJson(res, 500, { error: err.message });
        sendJson(res, 200, { ok: true, filename });
      });
    });
    return;
  }

  // Persist a generated node file into js/nodes/ so it loads immediately and survives reload.
  if (urlPath === '/api/nodes/save' && req.method === 'POST') {
    readBody(req).then((raw) => {
      let payload;
      try { payload = JSON.parse(raw); } catch { return sendJson(res, 400, { error: 'bad request' }); }
      const { filename, code } = payload;
      if (!/^[a-zA-Z0-9_-]+\.js$/.test(filename || '')) return sendJson(res, 400, { error: 'Invalid filename' });
      if (typeof code !== 'string' || !code.length) return sendJson(res, 400, { error: 'Code is empty' });
      fs.writeFile(path.join(ROOT, 'js', 'nodes', filename), code, (err) => {
        if (err) return sendJson(res, 500, { error: err.message });
        sendJson(res, 200, { ok: true, filename });
      });
    });
    return;
  }

  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(ROOT, path.normalize(urlPath));
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403); res.end('Forbidden'); return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404); res.end('Not Found'); return; }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(PORT, () => {
  console.log(`Spanditur running at http://localhost:${PORT}`);
});
