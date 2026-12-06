// Vercel runs this small build step to expose its environment variables to the
// static browser app. The generated file is ignored by git.
const fs = require('node:fs');
const path = require('node:path');

const python = process.env.CALCULATOR_PYTHON_API_URL;
const go = process.env.CALCULATOR_GO_API_URL;
if (!python || !go) {
  throw new Error('Set CALCULATOR_PYTHON_API_URL and CALCULATOR_GO_API_URL in Vercel.');
}
for (const [name, value] of [['CALCULATOR_PYTHON_API_URL', python], ['CALCULATOR_GO_API_URL', go]]) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${name} must be an absolute URL.`); }
  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${name} must be an HTTPS origin, without a path, query, or fragment.`);
  }
}

const config = {
  python: python.replace(/\/$/, ''),
  go: go.replace(/\/$/, ''),
};
const output = `window.CALCULATOR_API_URLS = ${JSON.stringify(config)};\n`;
fs.writeFileSync(path.join(__dirname, 'deployment-config.js'), output);
