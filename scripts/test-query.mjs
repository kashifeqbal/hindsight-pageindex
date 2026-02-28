const env = process.env;
const port = env.PORT || 8787;
const token = env.API_TOKEN || 'change-me-long-random-token';

const payload = {
  query: 'Where is Kashif located?',
  topK: 5
};

const r = await fetch(`http://127.0.0.1:${port}/query`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify(payload)
});
console.log(await r.text());
