/* js/app.js（UI 層）のテスト。実際の DOM に描画し、イベントを発生させて確認する */
(function () {
  'use strict';
  const test = TestRunner.test;
  const assert = TestRunner.assert;

  const FIXED_NOW = function () { return new Date(2026, 10, 29, 10, 0); }; // 2026-11-29(日) 10:00

  function setup(seed, extra) {
    const host = document.createElement('div');
    document.getElementById('fixture').appendChild(host);
    const storage = TodoApp.createMemoryStorage(seed);
    const options = Object.assign(
      { storage: storage, now: FIXED_NOW, confirm: function () { return true; }, autofocus: false },
      extra
    );
    const app = TodoApp.mount(host, options);
    const $ = function (selector) { return host.querySelector(selector); };
    const $$ = function (selector) { return Array.from(host.querySelectorAll(selector)); };
    return {
      host: host,
      app: app,
      storage: storage,
      $: $,
      $$: $$,
      titles: function () { return $$('.todo-title').map(function (el) { return el.textContent; }); },
      saved: function () { return Todo.deserialize(storage.getItem(TodoApp.STORAGE_KEY)); },
      add: function (title, due) {
        $('.new-todo-title').value = title;
        $('.new-todo-due').value = due || '';
        $('.new-todo').requestSubmit();
      },
      item: function (title) {
        return $$('.todo-item').find(function (li) {
          const t = li.querySelector('.todo-title');
          return t && t.textContent === title;
        });
      },
      cleanup: function () {
        app.destroy();
        host.remove();
      },
    };
  }

  function seedOf(todos) {
    const seed = {};
    seed[TodoApp.STORAGE_KEY] = Todo.serialize(todos);
    return seed;
  }

  function withApp(seed, extra, fn) {
    if (typeof extra === 'function') {
      fn = extra;
      extra = undefined;
    }
    const ctx = setup(seed, extra);
    try {
      fn(ctx);
    } finally {
      ctx.cleanup();
    }
  }

  const THREE = [
    { id: 'a', title: '牛乳を買う', completed: false, due: null, createdAt: null },
    { id: 'b', title: '請求書を送る', completed: true, due: '2026-11-30', createdAt: null },
    { id: 'c', title: '部屋の掃除', completed: false, due: '2026-11-27', createdAt: null },
  ];

  test('UI: 初期状態では空のメッセージだけを表示する', function () {
    withApp({}, function (ctx) {
      assert.equal(ctx.$$('.todo-item').length, 0);
      assert.ok(!ctx.$('.empty').hidden, '空のメッセージ');
      assert.ok(ctx.$('.toolbar').hidden, 'ツールバーは非表示');
      assert.ok(ctx.$('.app-footer').hidden, 'フッターは非表示');
      assert.equal(ctx.$('.app-date').textContent, '2026年11月29日(日)');
    });
  });

  test('UI: タスクを追加すると一覧に出て、保存され、入力欄が空になる', function () {
    withApp({}, function (ctx) {
      ctx.add('  牛乳を買う ');
      assert.deepEqual(ctx.titles(), ['牛乳を買う']);
      assert.equal(ctx.$('.new-todo-title').value, '');
      assert.equal(ctx.saved().length, 1);
      assert.equal(ctx.saved()[0].title, '牛乳を買う');
      assert.equal(ctx.$('[data-ref="count"]').textContent, '残り 1 件');
      assert.ok(ctx.$('.empty').hidden);
    });
  });

  test('UI: 空白だけのタスクは追加しない', function () {
    withApp({}, function (ctx) {
      ctx.add('　 ');
      assert.equal(ctx.$$('.todo-item').length, 0);
      assert.equal(ctx.storage.getItem(TodoApp.STORAGE_KEY), null, '保存も行わない');
    });
  });

  test('UI: 期限付きで追加すると期限が表示される', function () {
    withApp({}, function (ctx) {
      ctx.add('レポート', '2026-11-29');
      const due = ctx.$('.todo-due');
      assert.ok(!due.hidden);
      assert.equal(due.textContent, '今日まで');
      assert.equal(due.dataset.status, 'today');
      assert.equal(ctx.saved()[0].due, '2026-11-29');
    });
  });

  test('UI: 保存済みのデータを復元し、期限切れを強調する', function () {
    withApp(seedOf(THREE), function (ctx) {
      assert.deepEqual(ctx.titles(), ['牛乳を買う', '請求書を送る', '部屋の掃除']);
      assert.ok(ctx.item('請求書を送る').classList.contains('is-completed'));
      assert.equal(ctx.item('部屋の掃除').querySelector('.todo-due').dataset.status, 'overdue');
      assert.equal(ctx.item('請求書を送る').querySelector('.todo-due').dataset.status, 'done');
      assert.ok(ctx.item('牛乳を買う').querySelector('.todo-due').hidden, '期限なしは非表示');
      assert.equal(ctx.$('.progress-label').textContent, '1 / 3 完了');
    });
  });

  test('UI: チェックで完了・未完了を切り替えて保存する', function () {
    withApp(seedOf(THREE), function (ctx) {
      const li = ctx.item('牛乳を買う');
      li.querySelector('.todo-toggle').click();
      assert.ok(li.classList.contains('is-completed'));
      assert.equal(ctx.item('牛乳を買う'), li, '同じ要素を使い回す（フォーカスが外れない）');
      assert.equal(ctx.saved()[0].completed, true);
      assert.equal(ctx.$('[data-ref="count"]').textContent, '残り 1 件');
      li.querySelector('.todo-toggle').click();
      assert.equal(ctx.saved()[0].completed, false);
    });
  });

  test('UI: フィルターで表示を切り替え、選択を保存する', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.$('[data-filter="active"]').click();
      assert.deepEqual(ctx.titles(), ['牛乳を買う', '部屋の掃除']);
      assert.equal(ctx.$('[data-filter="active"]').getAttribute('aria-pressed'), 'true');
      assert.equal(ctx.$('[data-filter="all"]').getAttribute('aria-pressed'), 'false');
      assert.equal(ctx.storage.getItem(TodoApp.FILTER_KEY), 'active');

      ctx.$('[data-filter="completed"]').click();
      assert.deepEqual(ctx.titles(), ['請求書を送る']);
      assert.equal(ctx.$('[data-count="completed"]').textContent, '1');
      assert.equal(ctx.$('[data-count="active"]').textContent, '2');
    });
  });

  test('UI: 保存したフィルターで起動する', function () {
    const seed = seedOf(THREE);
    seed[TodoApp.FILTER_KEY] = 'completed';
    withApp(seed, function (ctx) {
      assert.deepEqual(ctx.titles(), ['請求書を送る']);
    });
  });

  test('UI: 「未完了」表示中に完了にすると一覧から消える', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.$('[data-filter="active"]').click();
      ctx.item('牛乳を買う').querySelector('.todo-toggle').click();
      assert.deepEqual(ctx.titles(), ['部屋の掃除']);
    });
  });

  test('UI: 「完了済み」表示中に追加すると「すべて」に戻る', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.$('[data-filter="completed"]').click();
      ctx.add('新しいタスク');
      assert.equal(ctx.app.getState().filter, 'all');
      assert.ok(ctx.titles().indexOf('新しいタスク') >= 0);
    });
  });

  test('UI: 該当するタスクが無いフィルターではメッセージを出す', function () {
    withApp(seedOf([THREE[0]]), function (ctx) {
      ctx.$('[data-filter="completed"]').click();
      assert.ok(!ctx.$('.empty').hidden);
      assert.equal(ctx.$('.empty p').textContent, '完了済みのタスクはまだありません。');
    });
  });

  test('UI: 編集ボタン → 変更 → 保存', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.item('牛乳を買う').querySelector('[data-action="edit"]').click();
      const editor = ctx.$('.todo-edit');
      assert.ok(editor, '編集フォームが出る');
      assert.equal(editor.querySelector('.todo-edit-title').value, '牛乳を買う');
      editor.querySelector('.todo-edit-title').value = '豆乳を買う';
      editor.querySelector('.todo-edit-due').value = '2026-12-01';
      editor.requestSubmit();
      assert.equal(ctx.$('.todo-edit'), null, '編集フォームが閉じる');
      assert.equal(ctx.titles()[0], '豆乳を買う');
      assert.equal(ctx.saved()[0].title, '豆乳を買う');
      assert.equal(ctx.saved()[0].due, '2026-12-01');
      assert.equal(ctx.item('豆乳を買う').querySelector('.todo-due').textContent, '12/1(火)まで');
    });
  });

  test('UI: ダブルクリックで編集を始め、Esc で取り消す', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.item('牛乳を買う').querySelector('.todo-title').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      const input = ctx.$('.todo-edit-title');
      assert.ok(input, '編集フォームが出る');
      input.value = '別の名前';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      assert.equal(ctx.$('.todo-edit'), null);
      assert.equal(ctx.titles()[0], '牛乳を買う');
      assert.equal(ctx.saved()[0].title, '牛乳を買う', '保存内容も変わらない');
    });
  });

  test('UI: IME 変換中の Esc では編集を取り消さない', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.item('牛乳を買う').querySelector('[data-action="edit"]').click();
      ctx.$('.todo-edit-title').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: true })
      );
      assert.ok(ctx.$('.todo-edit'), '編集フォームは開いたまま');
    });
  });

  test('UI: キャンセルボタンで取り消す', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.item('牛乳を買う').querySelector('[data-action="edit"]').click();
      ctx.$('.todo-edit-title').value = '変更';
      ctx.$('[data-action="cancel"]').click();
      assert.equal(ctx.$('.todo-edit'), null);
      assert.equal(ctx.titles()[0], '牛乳を買う');
    });
  });

  test('UI: タスク名を空にして保存しても元のまま', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.item('牛乳を買う').querySelector('[data-action="edit"]').click();
      ctx.$('.todo-edit-title').value = '   ';
      ctx.$('.todo-edit').requestSubmit();
      assert.equal(ctx.$('.todo-edit'), null);
      assert.equal(ctx.titles()[0], '牛乳を買う');
    });
  });

  test('UI: 別のタスクの編集を始めると、編集中の内容は保存される', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.item('牛乳を買う').querySelector('[data-action="edit"]').click();
      ctx.$('.todo-edit-title').value = '牛乳を2本買う';
      ctx.item('部屋の掃除').querySelector('.todo-title').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      assert.equal(ctx.$$('.todo-edit').length, 1, '編集フォームは常に 1 つ');
      assert.equal(ctx.saved()[0].title, '牛乳を2本買う');
      assert.equal(ctx.$('.todo-edit-title').value, '部屋の掃除');
    });
  });

  test('UI: 削除ボタンで削除する', function () {
    withApp(seedOf(THREE), function (ctx) {
      ctx.item('請求書を送る').querySelector('[data-action="delete"]').click();
      assert.deepEqual(ctx.titles(), ['牛乳を買う', '部屋の掃除']);
      assert.equal(ctx.saved().length, 2);
    });
  });

  test('UI: 削除後は次のタスクへフォーカスが移る', function () {
    withApp(seedOf(THREE), function (ctx) {
      const button = ctx.item('牛乳を買う').querySelector('[data-action="delete"]');
      button.focus();
      button.click();
      assert.equal(document.activeElement, ctx.item('請求書を送る').querySelector('.todo-toggle'));
    });
  });

  test('UI: 「すべて完了」の切り替えと中間状態', function () {
    withApp(seedOf(THREE), function (ctx) {
      const toggleAll = ctx.$('[data-ref="toggleAll"]');
      assert.ok(toggleAll.indeterminate, '一部完了なら中間状態');
      toggleAll.click();
      assert.ok(ctx.saved().every(function (t) { return t.completed; }));
      assert.ok(toggleAll.checked && !toggleAll.indeterminate);
      assert.equal(ctx.$('.progress-label').textContent, '3 / 3 完了');
      toggleAll.click();
      assert.ok(ctx.saved().every(function (t) { return !t.completed; }));
    });
  });

  test('UI: 「完了済みを削除」は確認して実行する', function () {
    let answer = false;
    let asked = '';
    const confirmStub = function (message) { asked = message; return answer; };
    withApp(seedOf(THREE), { confirm: confirmStub }, function (ctx) {
      const clear = ctx.$('[data-ref="clear"]');
      assert.ok(!clear.hidden);
      clear.click();
      assert.equal(asked, '完了済みのタスク 1 件を削除しますか？');
      assert.equal(ctx.$$('.todo-item').length, 3, 'キャンセルなら削除しない');
      answer = true;
      clear.click();
      assert.deepEqual(ctx.titles(), ['牛乳を買う', '部屋の掃除']);
      assert.ok(clear.hidden, '完了済みが無くなればボタンを隠す');
    });
  });

  test('UI: タスク名は HTML として解釈しない（XSS 対策）', function () {
    withApp({}, function (ctx) {
      window.__xss = false;
      ctx.add('<img src=x onerror="window.__xss=true">');
      assert.equal(ctx.$('.todo-list img'), null);
      assert.equal(ctx.titles()[0], '<img src=x onerror="window.__xss=true">');
      assert.equal(window.__xss, false);
    });
  });

  test('UI: 壊れた保存データは退避して空で起動し、お知らせを出す', function () {
    const seed = {};
    seed[TodoApp.STORAGE_KEY] = '{broken';
    withApp(seed, function (ctx) {
      assert.equal(ctx.$$('.todo-item').length, 0);
      assert.equal(ctx.storage.getItem(TodoApp.BACKUP_KEY), '{broken');
      assert.ok(!ctx.$('.notice').hidden);
    });
  });

  test('UI: 保存に失敗してもアプリは動き、お知らせを出す', function () {
    const storage = TodoApp.createMemoryStorage();
    storage.setItem = function () { throw new Error('QuotaExceededError'); };
    withApp({}, { storage: storage }, function (ctx) {
      ctx.add('保存できないタスク');
      assert.deepEqual(ctx.titles(), ['保存できないタスク']);
      assert.ok(!ctx.$('.notice').hidden);
      assert.ok(ctx.$('.notice').textContent.indexOf('保存に失敗') >= 0);
    });
  });

  test('UI: 日付が変わると期限表示が更新される', function () {
    let current = new Date(2026, 10, 29, 23, 59);
    withApp(seedOf([{ id: 'x', title: '提出', completed: false, due: '2026-11-30', createdAt: null }]),
      { now: function () { return current; } },
      function (ctx) {
        assert.equal(ctx.$('.todo-due').textContent, '明日まで');
        current = new Date(2026, 10, 30, 0, 1);
        document.dispatchEvent(new Event('visibilitychange'));
        assert.equal(ctx.$('.todo-due').textContent, '今日まで');
      });
  });
})();
