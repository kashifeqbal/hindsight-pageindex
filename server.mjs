import http from 'node:http';
import { URL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const env = loadEnv();
const PORT = Number(env.PORT || 8787);
const API_TOKEN = env.API_TOKEN || '';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname));
const DATA_DIR = path.join(ROOT, 'data');
const INDEX_DIR = path.join(DATA_DIR, 'indexes');
const REGISTRY_FILE = path.join(DATA_DIR, 'registry.json');
const PAGEINDEX_HOME = path.resolve(ROOT, env.PAGEINDEX_HOME || './vendor/PageIndex');
const PAGEINDEX_PYTHON = path.resolve(ROOT, env.PAGEINDEX_PYTHON || '.venv/bin/python3');
const PAGEINDEX_MODEL = env.PAGEINDEX_MODEL || 'gpt-4o-2024-11-20';

fs.mkdirSync(INDEX_DIR, { recursive: true });
if (!fs.existsSync(REGISTRY_FILE)) fs.writeFileSync(REGISTRY_FILE, '[]\n', 'utf8');

function loadEnv() {
  const out = { ...process.env };
  const p = new URL('./.env', import.meta.url);
  if (fs.existsSync(p)) {
    const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      if (!line || line.trim().startsWith('#') || !line.includes('=')) continue;
      const idx = line.indexOf('=');
      const k = line.slice(0, idx).trim();
      const v = line.slice(idx + 1).trim();
      if (!(k in out)) out[k] = v;
    }
  }
  return out;
}

function send(res, code, body) {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function unauthorized(res) {
  return send(res, 401, { ok: false, error: 'unauthorized' });
}

function getToken(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

async function readJson(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function readRegistry() {
  return JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8'));
}

function writeRegistry(items) {
  fs.writeFileSync(REGISTRY_FILE, JSON.stringify(items, null, 2) + '\n', 'utf8');
}

function flattenTree(root, out = [], parentPath = []) {
  if (!root || typeof root !== 'object') return out;
  const title = root.title || 'Untitled';
  const currentPath = [...parentPath, title];
  out.push({
    nodeId: root.node_id || null,
    title,
    summary: root.summary || '',
    text: root.text || '',
    startPage: root.start_index ?? null,
    endPage: root.end_index ?? null,
    path: currentPath.join(' > ')
  });
  const nodes = Array.isArray(root.nodes) ? root.nodes : [];
  for (const n of nodes) flattenTree(n, out, currentPath);
  return out;
}

function tokenize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

function stem(t) {
  return t
    .replace(/(ing|edly|edly|ed|tion|s)$/g, '')
    .trim();
}

function scoreNode(queryTokens, node) {
  const hay = `${node.title} ${node.summary} ${node.text} ${node.path}`.toLowerCase();
  let score = 0;
  for (const t of queryTokens) {
    const s = stem(t);
    if (hay.includes(t)) score += 1;
    else if (s && s.length >= 4 && hay.includes(s)) score += 0.8;
  }
  if (node.summary) score += 0.25;
  return score;
}

function parseIsoMs(v) {
  const n = Date.parse(v || '');
  return Number.isFinite(n) ? n : 0;
}

function recencyBoost(indexedAt) {
  const ts = parseIsoMs(indexedAt);
  if (!ts) return 0;
  const ageHours = (Date.now() - ts) / 36e5;
  if (ageHours <= 24) return 0.6;
  if (ageHours <= 72) return 0.35;
  if (ageHours <= 7 * 24) return 0.2;
  return 0;
}

function pathBoost(pathText = '') {
  const p = String(pathText).toLowerCase();
  let b = 0;
  if (p.includes('mission control')) b += 0.25;
  if (p.includes('to-dos') || p.includes('tasks') || p.includes('standup')) b += 0.2;
  if (p.includes('reports') || p.includes('recent')) b += 0.2;
  return b;
}

function diversifyByDoc(sortedHits, topK) {
  const perDocCap = Math.max(2, Math.ceil(topK / 2));
  const counts = new Map();
  const out = [];
  for (const h of sortedHits) {
    const c = counts.get(h.docId) || 0;
    if (c >= perDocCap) continue;
    out.push(h);
    counts.set(h.docId, c + 1);
    if (out.length >= topK) break;
  }
  return out;
}

function runIndex({ inputPath, isPdf }) {
  return new Promise((resolve, reject) => {
    const abs = path.resolve(inputPath);
    if (!fs.existsSync(abs)) return reject(new Error(`Input not found: ${abs}`));

    const fileBase = path.basename(abs, path.extname(abs));
    const outputPath = path.join(PAGEINDEX_HOME, 'results', `${fileBase}_structure.json`);
    try { fs.rmSync(outputPath, { force: true }); } catch {}

    const args = [
      'run_pageindex.py',
      isPdf ? '--pdf_path' : '--md_path',
      abs,
      '--model', PAGEINDEX_MODEL,
      '--if-add-node-summary', 'yes',
      '--if-add-node-id', 'yes'
    ];

    const py = spawn(PAGEINDEX_PYTHON, args, {
      cwd: PAGEINDEX_HOME,
      env: {
        ...process.env,
        CHATGPT_API_KEY: env.CHATGPT_API_KEY || process.env.CHATGPT_API_KEY || ''
      }
    });

    let stdout = '';
    let stderr = '';
    py.stdout.on('data', d => (stdout += d.toString()));
    py.stderr.on('data', d => (stderr += d.toString()));

    py.on('close', code => {
      if (code !== 0) {
        return reject(new Error(`PageIndex failed (${code}): ${stderr || stdout}`));
      }
      if (!fs.existsSync(outputPath)) {
        return reject(new Error(`Expected output missing: ${outputPath}`));
      }
      resolve({ outputPath, stdout });
    });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, `http://${req.headers.host}`);

    if (u.pathname === '/health') {
      const checks = {
        pageIndexHomeExists: fs.existsSync(PAGEINDEX_HOME),
        pythonExists: fs.existsSync(path.join(ROOT, PAGEINDEX_PYTHON)) || !!process.env.PAGEINDEX_PYTHON,
        chatgptApiKeySet: !!(env.CHATGPT_API_KEY || process.env.CHATGPT_API_KEY)
      };
      return send(res, 200, { ok: true, service: 'hindsight-local-pageindex', checks });
    }

    if (!API_TOKEN || getToken(req) !== API_TOKEN) return unauthorized(res);

    if (req.method === 'POST' && u.pathname === '/index') {
      const body = await readJson(req);
      const sourcePath = body.pdfPath || body.mdPath;
      const isPdf = !!body.pdfPath;
      if (!sourcePath) return send(res, 400, { ok: false, error: 'pdfPath or mdPath required' });

      const docId = body.docId || path.basename(sourcePath, path.extname(sourcePath));
      const r = await runIndex({ inputPath: sourcePath, isPdf });
      const dest = path.join(INDEX_DIR, `${docId}.json`);
      fs.copyFileSync(r.outputPath, dest);

      const reg = readRegistry().filter(x => x.docId !== docId);
      reg.push({ docId, sourcePath: path.resolve(sourcePath), indexedAt: new Date().toISOString(), file: dest });
      writeRegistry(reg);

      return send(res, 200, { ok: true, docId, file: dest });
    }

    if (req.method === 'POST' && u.pathname === '/query') {
      const body = await readJson(req);
      const query = String(body.query || '').trim();
      const docId = body.docId;
      const topK = Number(body.topK || 8);
      const preferRecent = body.preferRecent !== false;
      const scope = String(body.scope || 'all'); // all | recent
      const preferDocs = Array.isArray(body.preferDocIds)
        ? body.preferDocIds
        : ['recent-session-main', 'recent-vault-hotlist'];
      if (!query) return send(res, 400, { ok: false, error: 'query required' });

      const reg = readRegistry();
      let targets = docId ? reg.filter(x => x.docId === docId) : reg;
      if (scope === 'recent' && !docId) {
        const cutoff = Date.now() - 7 * 24 * 3600 * 1000;
        const preferred = new Set(preferDocs);
        targets = targets.filter(t => preferred.has(t.docId) || parseIsoMs(t.indexedAt) >= cutoff);
      }
      if (!targets.length) return send(res, 404, { ok: false, error: 'no indexed documents' });
      const regByDoc = new Map(reg.map(r => [r.docId, r]));

      const qTokens = tokenize(query);
      const qSet = new Set(qTokens);
      const genericDocIds = new Set(['agents-md', 'tools-md', 'soul-md', 'identity-md', 'user-md']);
      const genericIntent = ['agent', 'tools', 'memory', 'persona', 'identity', 'user'];
      const asksGeneric = genericIntent.some(k => qSet.has(k));

      const hits = [];
      for (const t of targets) {
        const tree = JSON.parse(fs.readFileSync(t.file, 'utf8'));
        const roots = Array.isArray(tree.structure) ? tree.structure : [tree];
        const nodes = roots.flatMap(r => flattenTree(r)).map(n => ({ ...n, docId: t.docId }));
        for (const n of nodes) {
          let score = scoreNode(qTokens, n);
          if (score <= 0) continue;
          if (preferRecent) score += recencyBoost(t.indexedAt);
          score += pathBoost(n.path);
          if (preferDocs.includes(t.docId)) score += 1.0;
          if (!asksGeneric && genericDocIds.has(t.docId)) score -= 0.8;
          hits.push({ ...n, score });
        }
      }

      hits.sort((a, b) => b.score - a.score);
      const selected = diversifyByDoc(hits, topK).map(h => {
        const meta = regByDoc.get(h.docId) || {};
        return {
          ...h,
          indexedAt: meta.indexedAt || null,
          sourcePath: meta.sourcePath || null
        };
      });
      return send(res, 200, {
        ok: true,
        query,
        retrieval: {
          scope,
          preferRecent,
          preferDocIds: preferDocs,
          candidateCount: hits.length
        },
        results: selected
      });
    }

    if (req.method === 'GET' && u.pathname === '/docs') {
      return send(res, 200, { ok: true, docs: readRegistry() });
    }

    return send(res, 404, { ok: false, error: 'not_found' });
  } catch (err) {
    return send(res, 500, { ok: false, error: String(err?.message || err) });
  }
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[hindsight-local-pageindex] listening on http://127.0.0.1:${PORT}`);
});
