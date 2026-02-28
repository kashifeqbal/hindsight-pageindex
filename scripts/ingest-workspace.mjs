import fs from 'node:fs';
import path from 'node:path';

const env = process.env;
const port = env.PORT || 8787;
const token = env.API_TOKEN;
const root = '/root/.openclaw/workspace';

if (!token) {
  console.error('Missing API_TOKEN in environment');
  process.exit(1);
}

const include = [
  'USER.md',
  'SOUL.md',
  'IDENTITY.md',
  'AGENTS.md',
  'TOOLS.md'
];

async function indexOne(file) {
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return { file, ok: false, error: 'missing' };
  const docId = file.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const r = await fetch(`http://127.0.0.1:${port}/index`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`
    },
    body: JSON.stringify({ docId, mdPath: full })
  });
  const txt = await r.text();
  return { file, status: r.status, body: txt };
}

const out = [];
for (const f of include) out.push(await indexOne(f));
console.log(JSON.stringify(out, null, 2));
