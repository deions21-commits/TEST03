/**
 * 依存ライブラリなしの小さなテストランナー（ブラウザで実行）。
 * 結果は #results に一覧表示し、#summary の data-status と document.title に PASS / FAIL を出す。
 */
(function (global) {
  'use strict';

  const tests = [];

  function test(name, fn) {
    tests.push({ name: name, fn: fn });
  }

  function format(value) {
    try {
      return JSON.stringify(value);
    } catch (e) {
      return String(value);
    }
  }

  function isDeepEqual(a, b) {
    if (Object.is(a, b)) return true;
    if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
    if (Array.isArray(a) !== Array.isArray(b)) return false;
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;
    return keysA.every(function (key) {
      return Object.prototype.hasOwnProperty.call(b, key) && isDeepEqual(a[key], b[key]);
    });
  }

  function fail(message, detail) {
    throw new Error((message ? message + ': ' : '') + detail);
  }

  const assert = {
    ok: function (value, message) {
      if (!value) fail(message, '真になるはずが ' + format(value));
    },
    equal: function (actual, expected, message) {
      if (!Object.is(actual, expected)) fail(message, '期待値 ' + format(expected) + ' / 実際 ' + format(actual));
    },
    notEqual: function (actual, unexpected, message) {
      if (Object.is(actual, unexpected)) fail(message, format(unexpected) + ' 以外になるはず');
    },
    deepEqual: function (actual, expected, message) {
      if (!isDeepEqual(actual, expected)) fail(message, '期待値 ' + format(expected) + ' / 実際 ' + format(actual));
    },
  };

  function run() {
    const results = document.getElementById('results');
    const summary = document.getElementById('summary');
    let passed = 0;
    let failed = 0;

    tests.forEach(function (t) {
      const item = document.createElement('li');
      try {
        t.fn();
        passed += 1;
        item.className = 'pass';
        item.textContent = '✓ ' + t.name;
      } catch (error) {
        failed += 1;
        item.className = 'fail';
        item.textContent = '✗ ' + t.name + ' — ' + (error && error.message);
        console.error(t.name, error);
      }
      results.appendChild(item);
    });

    summary.textContent = passed + ' 件成功 / ' + failed + ' 件失敗（全 ' + tests.length + ' 件）';
    summary.dataset.status = failed ? 'fail' : 'pass';
    document.title = (failed ? 'FAIL' : 'PASS') + ' - TODO テスト';
  }

  global.TestRunner = { test: test, assert: assert, run: run };
})(window);
