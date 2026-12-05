'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const file = path.join(__dirname, '..', 'public', 'index-redesign.html');
const html = fs.readFileSync(file, 'utf8');
const headClose = html.indexOf('</head>');
const inlineScripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]));
const bootScripts = inlineScripts.filter(match => /\bdata-nexos-boot-script\b/i.test(match[1]));
if (bootScripts.length > 1) {
  console.error(`Expected at most one data-nexos-boot-script inline script; found ${bootScripts.length}.`);
  process.exit(1);
}
for (const boot of bootScripts) {
  if (headClose < 0 || boot.index > headClose) {
    console.error('data-nexos-boot-script must live inside <head>.');
    process.exit(1);
  }
  if (boot[2].trim().length > 4096) {
    console.error(`Boot script is too large (${boot[2].trim().length} chars > 4096).`);
    process.exit(1);
  }
}
const appScripts = inlineScripts.filter(
  match => !/\bdata-nexos-boot-script\b/i.test(match[1]) && match[2].trim().length > 1000
);
if (appScripts.length !== 1) {
  console.error(`Expected one application inline script; found ${appScripts.length}.`);
  process.exit(1);
}
try {
  for (const script of inlineScripts) {
    if (script[2].trim()) new vm.Script(script[2], { filename: file });
  }
  console.log('Enterprise inline JavaScript syntax passed.');
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
