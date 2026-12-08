const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'dist', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(root, 'dist', 'styles.css'), 'utf8');
const app = fs.readFileSync(path.join(root, 'dist', 'app.js'), 'utf8');

assert.match(css, /\.entry-form \.field-grid>label>\.money-input>input\{margin-top:0\}/,
  'money input must not inherit a second top margin');
assert.match(css, /\.entry-form \.coverage-picker>label\{display:grid!important;/,
  'coverage choices must override the legacy adjacent-label display rule');
assert.match(html, /value="第三人責任險"><span>第三人責任險<\/span>/,
  'coverage labels need a dedicated text wrapper for stable alignment');
assert.match(app, /showDetail\(card\.dataset\.recordId\)/,
  'statistics breakdown cards must open using data-record-id');
assert.match(css, /\.machine-hero::after\{content:none\}/,
  'hero watermark should be removed');
assert.match(css, /\.record-title-line strong\{[^}]*-webkit-line-clamp:2/,
  'record titles should wrap up to 2 lines for mobile readability');
assert.match(html, /id="archivedDialog"/,
  'archive vault dialog must exist');
assert.match(html, /id="openArchivedButton"/,
  'settings must expose archive vault entry');
assert.match(css, /\.reminder-card button\{margin-top:0\}/,
  'reminder action buttons must not inherit extra top margin');
assert.match(css, /\.metric-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/,
  'home KPI grid should use balanced 2x2 layout on 410px screens');
assert.match(css, /min-height:100dvh/,
  'app shell should support dynamic viewport height');

console.log('ui-regression tests passed');
