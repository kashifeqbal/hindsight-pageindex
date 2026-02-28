const env = process.env;
const port = env.PORT || 8787;
const token = env.API_TOKEN || 'change-me-long-random-token';

const mdPath = env.TEST_MD_PATH || '/tmp/hindsight-sample.md';

const payload = {
  docId: 'sample-doc',
  mdPath
};

const r = await fetch(`http://127.0.0.1:${port}/index`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify(payload)
});
console.log(await r.text());
