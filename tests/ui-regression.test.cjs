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

console.log('ui-regression tests passed');
