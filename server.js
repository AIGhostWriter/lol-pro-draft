const http = require('http');
const https = require('https');
const tls = require('tls');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const PORT = 3456;
const PUBLIC_DIR = path.join(__dirname, 'public');
const BGM_DIR = path.join(__dirname, 'bgm');
const CONFIG_PATH = path.join(__dirname, 'config.json');

// Ensure BGM league folders exist
const LEAGUES = ['LCK', 'LPL', 'MSI', 'Worlds'];
for (const league of LEAGUES) {
  fs.mkdirSync(path.join(BGM_DIR, league), { recursive: true });
}

// Default config
let config = {
  lockfilePath: '',
  teamBlueName: 'BLUE',
  teamRedName: 'RED',
  enabledLeagues: ['LCK', 'LPL', 'MSI', 'Worlds'],
  youtubeTracks: [
    { id: 'yt-lck-1', league: 'LCK', title: 'LCK Champ Select Theme (Search/Custom)', youtubeId: '' },
    { id: 'yt-lpl-1', league: 'LPL', title: 'LPL Champ Select Theme (Search/Custom)', youtubeId: '' },
    { id: 'yt-msi-1', league: 'MSI', title: 'MSI Champ Select Theme (Search/Custom)', youtubeId: '' },
    { id: 'yt-worlds-1', league: 'Worlds', title: 'Worlds Champ Select Theme (Search/Custom)', youtubeId: '' }
  ]
};

if (fs.existsSync(CONFIG_PATH)) {
  try {
    config = { ...config, ...JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8')) };
  } catch (e) {
    console.warn('[Config] Failed to parse config.json, using defaults.');
  }
} else {
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
}

function saveConfig(partial) {
  config = { ...config, ...partial };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf8');
  return config;
}

// ==========================================
// LCU Discovery & Request Helper
// ==========================================
let lcuCredentials = null; // { port, password, protocol }

const COMMON_LOCKFILE_PATHS = [
  'C:\\Riot Games\\League of Legends\\lockfile',
  'D:\\Riot Games\\League of Legends\\lockfile',
  'E:\\Riot Games\\League of Legends\\lockfile',
  'C:\\Program Files\\Riot Games\\League of Legends\\lockfile',
  'C:\\Program Files (x86)\\Riot Games\\League of Legends\\lockfile'
];

function parseLockfile(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const raw = fs.readFileSync(filePath, 'utf8').trim();
    // Format: LeagueClient:PID:PORT:PASSWORD:PROTOCOL
    const parts = raw.split(':');
    if (parts.length >= 5) {
      return {
        process: parts[0],
        pid: parts[1],
        port: parseInt(parts[2], 10),
        password: parts[3],
        protocol: parts[4] || 'https',
        source: filePath
      };
    }
  } catch (e) {
    return null;
  }
  return null;
}

function findLcuFromProcess() {
  return new Promise((resolve) => {
    const cmd = 'powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"Name=\'LeagueClientUx.exe\'\\" | Select-Object -ExpandProperty CommandLine"';
    exec(cmd, { timeout: 3000 }, (err, stdout) => {
      if (err || !stdout) return resolve(null);
      const portMatch = stdout.match(/--app-port=(\d+)/);
      const tokenMatch = stdout.match(/--remoting-auth-token=([\w-]+)/);
      if (portMatch && tokenMatch) {
        return resolve({
          port: parseInt(portMatch[1], 10),
          password: tokenMatch[1],
          protocol: 'https',
          source: 'LeagueClientUx.exe'
        });
      }
      resolve(null);
    });
  });
}

let lastDetectAt = 0;
async function detectLcu() {
  // Throttle: avoid spawning PowerShell every poll when the client is closed
  const now = Date.now();
  if (now - lastDetectAt < 3000) return lcuCredentials;
  lastDetectAt = now;
  // 1. Custom lockfile path from config
  if (config.lockfilePath) {
    const cred = parseLockfile(config.lockfilePath);
    if (cred) {
      lcuCredentials = cred;
      return cred;
    }
  }
  // 2. Common Riot Games paths
  for (const p of COMMON_LOCKFILE_PATHS) {
    const cred = parseLockfile(p);
    if (cred) {
      lcuCredentials = cred;
      return cred;
    }
  }
  // 3. Running LeagueClientUx process command line
  const procCred = await findLcuFromProcess();
  if (procCred) {
    lcuCredentials = procCred;
    return procCred;
  }
  lcuCredentials = null;
  return null;
}

function lcuRequest(method, endpoint, body = null) {
  return new Promise((resolve, reject) => {
    if (!lcuCredentials) {
      return reject(new Error('LCU not connected'));
    }
    const auth = Buffer.from(`riot:${lcuCredentials.password}`).toString('base64');
    const payload = body !== null ? JSON.stringify(body) : null;
    const options = {
      hostname: '127.0.0.1',
      port: lcuCredentials.port,
      path: endpoint,
      method,
      rejectUnauthorized: false,
      headers: {
        Authorization: `Basic ${auth}`,
        Accept: 'application/json'
      }
    };
    if (payload !== null) {
      options.headers['Content-Type'] = 'application/json';
      options.headers['Content-Length'] = Buffer.byteLength(payload);
    }

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => (data += chunk));
      res.on('end', () => {
        let parsed = null;
        if (data) {
          try {
            parsed = JSON.parse(data);
          } catch {
            parsed = data;
          }
        }
        resolve({ status: res.statusCode, data: parsed });
      });
    });

    req.on('error', (err) => {
      lcuCredentials = null;
      reject(err);
    });
    req.setTimeout(3000, () => {
      req.destroy(new Error('LCU request timeout'));
    });

    if (payload !== null) req.write(payload);
    req.end();
  });
}

// ==========================================
// BGM Scanner (bgm/LCK, bgm/LPL, bgm/MSI, bgm/Worlds)
// ==========================================
const AUDIO_EXTS = new Set(['.mp3', '.ogg', '.wav', '.m4a', '.flac', '.webm']);

function scanLocalBgm() {
  const tracks = [];
  function walk(dir, league) {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, entry.name);
      } else {
        const ext = path.extname(entry.name).toLowerCase();
        if (AUDIO_EXTS.has(ext)) {
          const relPath = path.relative(BGM_DIR, fullPath).replace(/\\/g, '/');
          tracks.push({
            id: `local-${relPath}`,
            type: 'local',
            league: league || 'CUSTOM',
            title: path.basename(entry.name, ext),
            url: `/bgm/${encodeURIComponent(relPath).replace(/%2F/g, '/')}`
          });
        }
      }
    }
  }
  walk(BGM_DIR, null);
  return tracks;
}

// ==========================================
// LCU WebSocket + SSE Live Stream
// Subscribes to OnJsonApiEvent_lol-champ-select_v1_session for 0ms updates
// ==========================================
const sseClients = new Set();
let lastSessionHash = '';
let lcuWsSocket = null;
let wsConnecting = false;

function pushLcuState(connected, session) {
  const statusPayload = {
    connected,
    source: lcuCredentials ? lcuCredentials.source : null,
    inChampSelect: Boolean(session),
    session: session || null
  };
  const hash = JSON.stringify(statusPayload);
  if (hash !== lastSessionHash) {
    lastSessionHash = hash;
    const msg = `data: ${hash}\n\n`;
    for (const client of sseClients) {
      client.write(msg);
    }
  }
}

function sendWsTextFrame(socket, text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  const mask = crypto.randomBytes(4);
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81;
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    return;
  }
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i++) masked[i] = payload[i] ^ mask[i % 4];
  socket.write(Buffer.concat([header, mask, masked]));
}

function connectLcuWebSocket() {
  if (!lcuCredentials || lcuWsSocket || wsConnecting) return;
  wsConnecting = true;

  const auth = Buffer.from(`riot:${lcuCredentials.password}`).toString('base64');
  const wsKey = crypto.randomBytes(16).toString('base64');
  const sock = tls.connect({
    host: '127.0.0.1',
    port: lcuCredentials.port,
    rejectUnauthorized: false
  });

  let handshakeDone = false;
  let buf = Buffer.alloc(0);

  sock.on('connect', () => {
    const reqLines = [
      'GET / HTTP/1.1',
      `Host: 127.0.0.1:${lcuCredentials.port}`,
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Authorization: Basic ${auth}`,
      `Sec-WebSocket-Key: ${wsKey}`,
      'Sec-WebSocket-Version: 13',
      '', ''
    ];
    sock.write(reqLines.join('\r\n'));
  });

  sock.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    if (!handshakeDone) {
      const idx = buf.indexOf('\r\n\r\n');
      if (idx === -1) return;
      handshakeDone = true;
      wsConnecting = false;
      lcuWsSocket = sock;
      buf = buf.slice(idx + 4);
      // Subscribe to Champion Select session events (WAMP opcode 5)
      sendWsTextFrame(sock, JSON.stringify([5, 'OnJsonApiEvent_lol-champ-select_v1_session']));
    }

    // Parse WebSocket frames
    while (buf.length >= 2) {
      const opcode = buf[0] & 0x0f;
      let payloadLen = buf[1] & 0x7f;
      let offset = 2;
      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        payloadLen = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }
      if (buf.length < offset + payloadLen) return;
      const frameData = buf.slice(offset, offset + payloadLen);
      buf = buf.slice(offset + payloadLen);

      if (opcode === 0x8) { // Close
        sock.destroy();
        return;
      }
      if (opcode === 0x1) { // Text
        try {
          const msg = JSON.parse(frameData.toString('utf8'));
          // WAMP Event: [8, "OnJsonApiEvent_lol-champ-select_v1_session", { eventType, data }]
          if (Array.isArray(msg) && msg[0] === 8 && msg[2]) {
            const ev = msg[2];
            if (ev.eventType === 'Delete') {
              pushLcuState(true, null);
            } else if (ev.data) {
              pushLcuState(true, ev.data);
            }
          }
        } catch {}
      }
    }
  });

  const cleanup = () => {
    wsConnecting = false;
    if (lcuWsSocket === sock) lcuWsSocket = null;
  };
  sock.on('error', cleanup);
  sock.on('close', cleanup);
}

async function pollLcuLoop() {
  if (sseClients.size === 0) return;

  if (!lcuCredentials) {
    await detectLcu();
  }

  if (lcuCredentials && !lcuWsSocket) {
    connectLcuWebSocket();
  }

  let session = null;
  let connected = Boolean(lcuCredentials);

  if (lcuCredentials) {
    try {
      const res = await lcuRequest('GET', '/lol-champ-select/v1/session');
      if (res.status === 200 && res.data) {
        session = res.data;
      }
    } catch {
      connected = false;
      lcuCredentials = null;
      if (lcuWsSocket) {
        lcuWsSocket.destroy();
        lcuWsSocket = null;
      }
    }
  }

  pushLcuState(connected, session);
}

setInterval(pollLcuLoop, 1200);

// ==========================================
// HTTP Server & Static File Serving
// ==========================================
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.webm': 'audio/webm'
};

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch (e) {
        reject(e);
      }
    });
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function serveFile(res, filePath, req) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    return res.end('Not Found');
  }
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  const stat = fs.statSync(filePath);

  // Support Range requests for smooth audio seeking/looping
  const range = req.headers.range;
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-');
    const start = parseInt(parts[0], 10);
    const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1;
    const chunkSize = end - start + 1;
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': mime
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
  } else {
    res.writeHead(200, {
      'Content-Length': stat.size,
      'Content-Type': mime
    });
    fs.createReadStream(filePath).pipe(res);
  }
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://localhost:${PORT}`);
  const pathname = urlObj.pathname;

  try {
    // 1. SSE stream for real-time LCU session
    if (pathname === '/api/lcu/stream') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      sseClients.add(res);
      lastSessionHash = ''; // Force immediate push
      pollLcuLoop();
      req.on('close', () => sseClients.delete(res));
      return;
    }

    // 2. LCU status & pickable/bannable lists
    if (pathname === '/api/lcu/status' && req.method === 'GET') {
      if (!lcuCredentials) await detectLcu();
      return sendJson(res, 200, {
        connected: Boolean(lcuCredentials),
        source: lcuCredentials ? lcuCredentials.source : null
      });
    }

    if (pathname === '/api/lcu/pickable' && req.method === 'GET') {
      if (!lcuCredentials) return sendJson(res, 503, { error: 'LCU not connected' });
      const [pickRes, banRes] = await Promise.all([
        lcuRequest('GET', '/lol-champ-select/v1/pickable-champion-ids'),
        lcuRequest('GET', '/lol-champ-select/v1/bannable-champion-ids')
      ]);
      return sendJson(res, 200, {
        pickable: Array.isArray(pickRes.data) ? pickRes.data : [],
        bannable: Array.isArray(banRes.data) ? banRes.data : []
      });
    }

    // 3. Interactive LCU Champ Select Actions (Hover / Complete / Spells)
    if (pathname === '/api/lcu/action/hover' && req.method === 'POST') {
      const { actionId, championId } = await readJsonBody(req);
      const r = await lcuRequest('PATCH', `/lol-champ-select/v1/session/actions/${actionId}`, {
        championId: Number(championId)
      });
      return sendJson(res, r.status, { ok: r.status < 300, data: r.data });
    }

    if (pathname === '/api/lcu/action/complete' && req.method === 'POST') {
      const { actionId, championId } = await readJsonBody(req);
      if (championId) {
        await lcuRequest('PATCH', `/lol-champ-select/v1/session/actions/${actionId}`, {
          championId: Number(championId)
        });
      }
      const r = await lcuRequest('POST', `/lol-champ-select/v1/session/actions/${actionId}/complete`, {});
      return sendJson(res, r.status, { ok: r.status < 300, data: r.data });
    }

    if (pathname === '/api/lcu/spells' && req.method === 'POST') {
      const { spell1Id, spell2Id } = await readJsonBody(req);
      const r = await lcuRequest('PATCH', '/lol-champ-select/v1/session/my-selection', {
        spell1Id: Number(spell1Id),
        spell2Id: Number(spell2Id)
      });
      return sendJson(res, r.status, { ok: r.status < 300, data: r.data });
    }

    // 4. BGM list & open folder
    if (pathname === '/api/bgm/list' && req.method === 'GET') {
      const localTracks = scanLocalBgm();
      return sendJson(res, 200, {
        bgmDir: BGM_DIR,
        leagues: LEAGUES,
        localTracks,
        youtubeTracks: config.youtubeTracks || []
      });
    }

    if (pathname === '/api/bgm/open-folder' && req.method === 'POST') {
      exec(`explorer "${BGM_DIR}"`);
      return sendJson(res, 200, { ok: true, path: BGM_DIR });
    }

    // 5. Config GET / POST
    if (pathname === '/api/config' && req.method === 'GET') {
      return sendJson(res, 200, config);
    }
    if (pathname === '/api/config' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const updated = saveConfig(body);
      return sendJson(res, 200, updated);
    }

    // 6. Serve local BGM audio files
    if (pathname.startsWith('/bgm/')) {
      const rel = decodeURIComponent(pathname.slice('/bgm/'.length));
      const safePath = path.normalize(path.join(BGM_DIR, rel));
      if (!safePath.startsWith(BGM_DIR)) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      return serveFile(res, safePath, req);
    }

    // 7. Serve static frontend files
    const target = pathname === '/' ? 'index.html' : pathname.slice(1);
    const filePath = path.normalize(path.join(PUBLIC_DIR, target));
    if (!filePath.startsWith(PUBLIC_DIR)) {
      res.writeHead(403);
      return res.end('Forbidden');
    }
    return serveFile(res, filePath, req);
  } catch (err) {
    console.error('[Server Error]', err.message);
    sendJson(res, 500, { error: err.message });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n==================================================`);
  console.log(`  LCK PRO DRAFT - SoloQ Tournament Ban/Pick App`);
  console.log(`  URL: http://localhost:${PORT}`);
  console.log(`  BGM Folder: ${BGM_DIR}`);
  console.log(`==================================================\n`);
});
