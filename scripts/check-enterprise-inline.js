'use strict';
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const htmlPath = path.join(__dirname, '..', 'public', 'enterprise.html');
const cssPath = path.join(__dirname, '..', 'public', 'enterprise.css');
const jsPath = path.join(__dirname, '..', 'public', 'enterprise.js');

const html = fs.readFileSync(htmlPath, 'utf8');
const css = fs.readFileSync(cssPath, 'utf8');
const js = fs.readFileSync(jsPath, 'utf8');

if (!html.includes('/enterprise.css?v=') || !html.includes('/enterprise.js?v=')) {
  console.error('Enterprise HTML must reference /enterprise.css and /enterprise.js.');
  process.exit(1);
}
if (!css.trim() || !js.trim()) {
  console.error('Enterprise CSS and JS files must be non-empty.');
  process.exit(1);
}

const headClose = html.indexOf('</head>');
const inlineStyles = [...html.matchAll(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi)];
const largeStyles = inlineStyles.filter(m => m[2].trim().length > 1000);
if (largeStyles.length > 0) {
  console.error(`Expected no monolithic inline <style> in Enterprise HTML; found ${largeStyles.length}.`);
  process.exit(1);
}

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
if (appScripts.length !== 0) {
  console.error(`Expected main Enterprise script to live in public/enterprise.js, found ${appScripts.length} large inline script(s).`);
  process.exit(1);
}

try {
  for (const script of inlineScripts) {
    if (script[2].trim()) new vm.Script(script[2], { filename: htmlPath });
  }
  new vm.Script(js, { filename: jsPath });
  console.log('Enterprise modular HTML/CSS/JS syntax & bundle checks passed.');
} catch (error) {
  console.error(error.stack || error.message);
  process.exit(1);
}
