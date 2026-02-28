# Hindsight + local PageIndex runtime

Local-only memory retrieval bridge (no vector DB, no external PageIndex API).

## 1) Setup

```bash
cd hindsight-pageindex
npm run setup:local
cp .env.example .env
# set CHATGPT_API_KEY and API_TOKEN in .env
```

## 2) Start service

```bash
npm run start
```

Listens on `127.0.0.1:${PORT}` (default `8787`).

## 3) Health

```bash
curl -s http://127.0.0.1:8787/health
```

## 4) Index a markdown doc (quick test)

```bash
cat >/tmp/hindsight-sample.md <<'MD'
# User Profile
## Location
Kashif is currently in Gurgaon, India.
## Preference
Kashif prefers concise, direct answers.
MD

export API_TOKEN='change-me-long-random-token'
node scripts/test-index.mjs
node scripts/test-query.mjs
```

## API

Auth header on protected routes:

`Authorization: Bearer <API_TOKEN>`

### POST /index

Body:

```json
{
  "docId": "user-profile",
  "mdPath": "/absolute/path/file.md"
}
```

(Or use `pdfPath` for PDF.)

### POST /query

```json
{
  "query": "Where is Kashif located?",
  "docId": "user-profile",
  "topK": 5
}
```

### GET /docs

Lists indexed docs.

## Notes

- PageIndex repo is vendored under `vendor/PageIndex`.
- Current retrieval scorer is lexical+structure based (simple and fast).
- If you want deeper reasoning retrieval, next step is LLM-guided tree search in `/query`.
