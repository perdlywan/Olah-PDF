import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ALL_TOOLS, getToolById } from '../js/catalog.js';
import { escapeHtml, parsePageRanges, isPdfMagicBytes, formatBytes } from '../js/libs.js';
import { registerCompressConvertTools } from '../js/tools/compress-convert.js';
import { registerOfficeDocTools } from '../js/tools/office-docs.js';
import { registerOrganizeTools } from '../js/tools/organize.js';
import { registerEditAnnotateTools } from '../js/tools/edit-annotate.js';
import { registerSignProtectTools } from '../js/tools/sign-protect.js';

// 1. Test HTML escaping covers all 5 critical characters (& < > " ')
const xssRaw = `<script>alert("xss" & 'test')</script>`;
const escaped = escapeHtml(xssRaw);
assert.equal(escaped.includes('<'), false, 'escapeHtml must escape <');
assert.equal(escaped.includes('>'), false, 'escapeHtml must escape >');
assert.equal(escaped.includes('"'), false, 'escapeHtml must escape "');
assert.equal(escaped.includes("'"), false, "escapeHtml must escape '");

// 2. Test Prototype Pollution resistance on tool routing / handlers
const handlers = Object.create(null);
registerOfficeDocTools(handlers);
registerCompressConvertTools(handlers, (k) => handlers[k]);
registerOrganizeTools(handlers);
registerEditAnnotateTools(handlers);
registerSignProtectTools(handlers);

for (const protoKey of ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty']) {
  assert.equal(getToolById(protoKey), null, `getToolById must return null for ${protoKey}`);
  assert.equal(Object.prototype.hasOwnProperty.call(handlers, protoKey), false, `handlers must not expose ${protoKey}`);
}
assert.equal(ALL_TOOLS.length, 40, 'Expected exactly 40 tools');

// 3. Test PDF magic-byte validation rejects disguised HTML/JS payloads
const fakeHtmlBuf = new TextEncoder().encode('<html><script>alert(1)</script></html>').buffer;
const validPdfBuf = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n').buffer;
assert.equal(await isPdfMagicBytes(fakeHtmlBuf), false, 'Must reject HTML disguised as PDF');
assert.equal(await isPdfMagicBytes(validPdfBuf), true, 'Must accept valid %PDF- header');

// 4. Test parsePageRanges DoS protection against huge range / comma floods
const hugeCommaExpr = Array.from({ length: 5000 }, (_, i) => String((i % 5) + 1)).join(',');
const parsedHuge = parsePageRanges(hugeCommaExpr, 10);
assert.equal(parsedHuge.length <= 10, true, 'parsePageRanges must deduplicate & bound results');
const clampedRange = parsePageRanges('1-999999999', 5);
assert.deepEqual(clampedRange, [1, 2, 3, 4, 5], 'parsePageRanges must clamp upper bound');
assert.equal(formatBytes(NaN), '0 B', 'formatBytes handles NaN safely');

// 5. Static security checks across HTML & JS files
const indexHtml = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
assert.match(indexHtml, /http-equiv="Content-Security-Policy"/, 'CSP meta tag must exist in index.html');
assert.match(indexHtml, /object-src 'none'/, 'CSP must set object-src none');
assert.match(indexHtml, /name="referrer" content="no-referrer"/, 'Referrer policy must be no-referrer');

const jsFiles = [
  '../js/app.js',
  '../js/catalog.js',
  '../js/libs.js',
  '../js/ui-helpers.js',
  '../js/tools/compress-convert.js',
  '../js/tools/office-docs.js',
  '../js/tools/organize.js',
  '../js/tools/edit-annotate.js',
  '../js/tools/sign-protect.js',
];

for (const rel of jsFiles) {
  const src = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
  assert.equal(/\beval\s*\(/.test(src), false, `No eval() allowed in ${rel}`);
  assert.equal(/\bnew Function\s*\(/.test(src), false, `No new Function() allowed in ${rel}`);
  assert.equal(/\bdocument\.write\s*\(/.test(src), false, `No document.write() allowed in ${rel}`);
}

const libsSrc = fs.readFileSync(new URL('../js/libs.js', import.meta.url), 'utf8');
assert.match(libsSrc, /const safeHtml = sanitizeSafeHtml\(htmlString\)/, 'renderHtmlToPdfBytes must sanitize HTML unconditionally');

console.log('ALL SECURITY CHECKS PASSED');
