/* js/todo.js（ロジック層）のテスト */
(function () {
  'use strict';
  const test = TestRunner.test;
  const assert = TestRunner.assert;
  const T = Todo;

  function sample() {
    return [
      { id: 'a', title: '牛乳を買う', completed: false, due: null, createdAt: null },
      { id: 'b', title: '請求書を送る', completed: true, due: '2026-11-30', createdAt: null },
      { id: 'c', title: '部屋の掃除', completed: false, due: null, createdAt: null },
    ];
  }

  /* ---------- 正規化 ---------- */

  test('normalizeTitle: 前後の空白（全角含む）を除き、連続する空白を 1 つにする', function () {
    assert.equal(T.normalizeTitle('  牛乳を　　買う\n\t '), '牛乳を 買う');
    assert.equal(T.normalizeTitle('　　'), '');
    assert.equal(T.normalizeTitle(null), '');
    assert.equal(T.normalizeTitle(undefined), '');
  });

  test('normalizeTitle: 最大文字数で切り詰め、絵文字を壊さない', function () {
    assert.equal(T.normalizeTitle('あ'.repeat(250)).length, T.MAX_TITLE_LENGTH);
    const emoji = T.normalizeTitle('😀'.repeat(250));
    assert.equal(Array.from(emoji).length, T.MAX_TITLE_LENGTH);
    assert.ok(emoji.endsWith('😀'), '末尾がサロゲートペアの途中で切れていない');
  });

  test('isValidDate: 実在する日付だけを受け付ける', function () {
    assert.ok(T.isValidDate('2026-11-29'));
    assert.ok(T.isValidDate('2028-02-29'), 'うるう年');
    assert.ok(!T.isValidDate('2026-02-29'), 'うるう年でない');
    assert.ok(!T.isValidDate('2026-13-01'));
    assert.ok(!T.isValidDate('2026-1-5'));
    assert.ok(!T.isValidDate(''));
    assert.ok(!T.isValidDate(null));
    assert.ok(!T.isValidDate(20261129));
  });

  test('normalizeFilter: 不明な値は all', function () {
    assert.equal(T.normalizeFilter('active'), 'active');
    assert.equal(T.normalizeFilter('completed'), 'completed');
    assert.equal(T.normalizeFilter('foo'), 'all');
    assert.equal(T.normalizeFilter(null), 'all');
  });

  /* ---------- 日付 ---------- */

  test('toDateString: UTC ではなくローカル日付を返す', function () {
    assert.equal(T.toDateString(new Date(2026, 0, 5, 0, 30)), '2026-01-05');
    assert.equal(T.toDateString(new Date(2026, 11, 31, 23, 59)), '2026-12-31');
  });

  test('addDays: 月末・年末をまたぐ', function () {
    assert.equal(T.addDays('2026-11-30', 1), '2026-12-01');
    assert.equal(T.addDays('2026-12-31', 1), '2027-01-01');
    assert.equal(T.addDays('2028-02-28', 1), '2028-02-29');
  });

  test('getDueStatus: 期限切れ / 今日 / 明日 / それ以降', function () {
    const today = '2026-11-29';
    assert.equal(T.getDueStatus('2026-11-28', today), 'overdue');
    assert.equal(T.getDueStatus('2026-11-29', today), 'today');
    assert.equal(T.getDueStatus('2026-11-30', today), 'tomorrow');
    assert.equal(T.getDueStatus('2026-12-01', today), 'upcoming');
    assert.equal(T.getDueStatus(null, today), null);
  });

  test('describeDue: 表示文言（曜日付き・年が違えば年も表示）', function () {
    const today = '2026-11-29';
    assert.deepEqual(T.describeDue('2026-11-28', today, false), { status: 'overdue', text: '11/28(土) 期限切れ' });
    assert.deepEqual(T.describeDue('2026-11-29', today, false), { status: 'today', text: '今日まで' });
    assert.deepEqual(T.describeDue('2026-11-30', today, false), { status: 'tomorrow', text: '明日まで' });
    assert.deepEqual(T.describeDue('2026-12-01', today, false), { status: 'upcoming', text: '12/1(火)まで' });
    assert.deepEqual(T.describeDue('2027-01-05', today, false), { status: 'upcoming', text: '2027/1/5(火)まで' });
    assert.equal(T.describeDue(null, today, false), null);
  });

  test('describeDue: 完了済みは期限切れ扱いにしない', function () {
    assert.deepEqual(T.describeDue('2026-11-28', '2026-11-29', true), { status: 'done', text: '11/28(土)' });
  });

  test('formatLongDate: 年月日と曜日', function () {
    assert.equal(T.formatLongDate(new Date(2026, 10, 29)), '2026年11月29日(日)');
  });

  /* ---------- タスク操作 ---------- */

  test('createTodo: 正規化した値で作成し、空のタスク名は null', function () {
    const todo = T.createTodo('  レポート提出 ', '2026-12-01', new Date(2026, 10, 29, 9));
    assert.equal(todo.title, 'レポート提出');
    assert.equal(todo.completed, false);
    assert.equal(todo.due, '2026-12-01');
    assert.equal(typeof todo.id, 'string');
    assert.ok(todo.id.length > 0);
    assert.equal(T.createTodo('   ', null), null);
  });

  test('createTodo: 不正な期限は null にする', function () {
    assert.equal(T.createTodo('a', '2026-02-30').due, null);
    assert.equal(T.createTodo('a', 'あした').due, null);
    assert.equal(T.createTodo('a', '').due, null);
  });

  test('createTodo: id は重複しない', function () {
    const ids = new Set();
    for (let i = 0; i < 500; i += 1) ids.add(T.createTodo('x').id);
    assert.equal(ids.size, 500);
  });

  test('addTodo: 末尾に追加し、元の配列は変更しない', function () {
    const todos = sample();
    const next = T.addTodo(todos, '新しいタスク', null);
    assert.equal(todos.length, 3);
    assert.equal(next.length, 4);
    assert.equal(next[3].title, '新しいタスク');
  });

  test('addTodo: 空のタスク名なら同じ配列を返す', function () {
    const todos = sample();
    assert.equal(T.addTodo(todos, ' 　 ', null), todos);
  });

  test('toggleTodo: 対象だけを反転し、不明な id なら同じ配列', function () {
    const todos = sample();
    const next = T.toggleTodo(todos, 'a');
    assert.equal(next[0].completed, true);
    assert.equal(todos[0].completed, false, '元のタスクは変更しない');
    assert.equal(next[1], todos[1], '他のタスクは同じ参照のまま');
    assert.equal(T.toggleTodo(todos, 'zzz'), todos);
  });

  test('setAllCompleted: すべて完了 / すべて未完了', function () {
    const todos = sample();
    const done = T.setAllCompleted(todos, true);
    assert.ok(done.every(function (t) { return t.completed; }));
    assert.equal(done[1], todos[1], 'すでに完了のものは同じ参照');
    assert.equal(T.setAllCompleted(done, true), done, '変化なしなら同じ配列');
    assert.ok(T.setAllCompleted(done, false).every(function (t) { return !t.completed; }));
  });

  test('updateTodo: タスク名と期限を更新する', function () {
    const next = T.updateTodo(sample(), 'a', { title: ' 豆乳を買う ', due: '2026-12-24' });
    assert.equal(next[0].title, '豆乳を買う');
    assert.equal(next[0].due, '2026-12-24');
  });

  test('updateTodo: 期限を消せる', function () {
    const next = T.updateTodo(sample(), 'b', { due: '' });
    assert.equal(next[1].due, null);
    assert.equal(next[1].title, '請求書を送る');
  });

  test('updateTodo: 空のタスク名・変化なしの場合は同じ配列', function () {
    const todos = sample();
    assert.equal(T.updateTodo(todos, 'a', { title: '   ' }), todos);
    assert.equal(T.updateTodo(todos, 'a', { title: '牛乳を買う', due: '' }), todos);
    assert.equal(T.updateTodo(todos, 'zzz', { title: 'x' }), todos);
  });

  test('removeTodo / clearCompleted', function () {
    const todos = sample();
    assert.deepEqual(T.removeTodo(todos, 'a').map(function (t) { return t.id; }), ['b', 'c']);
    assert.equal(T.removeTodo(todos, 'zzz'), todos);
    assert.deepEqual(T.clearCompleted(todos).map(function (t) { return t.id; }), ['a', 'c']);
    const active = T.clearCompleted(todos);
    assert.equal(T.clearCompleted(active), active, '完了済みが無ければ同じ配列');
  });

  test('filterTodos / countActive', function () {
    const todos = sample();
    const ids = function (list) { return list.map(function (t) { return t.id; }); };
    assert.deepEqual(ids(T.filterTodos(todos, 'all')), ['a', 'b', 'c']);
    assert.deepEqual(ids(T.filterTodos(todos, 'active')), ['a', 'c']);
    assert.deepEqual(ids(T.filterTodos(todos, 'completed')), ['b']);
    assert.deepEqual(ids(T.filterTodos(todos, 'unknown')), ['a', 'b', 'c']);
    assert.equal(T.countActive(todos), 2);
    assert.equal(T.countActive([]), 0);
  });

  /* ---------- 保存・復元 ---------- */

  test('serialize → deserialize で元に戻る', function () {
    const todos = sample();
    assert.deepEqual(T.deserialize(T.serialize(todos)), todos);
  });

  test('deserialize: 未保存は []、壊れたデータは null', function () {
    assert.deepEqual(T.deserialize(null), []);
    assert.deepEqual(T.deserialize(''), []);
    assert.equal(T.deserialize('{not json'), null);
  });

  test('sanitizeTodos: 不正な項目を捨て、値を補正する', function () {
    const result = T.sanitizeTodos({
      version: 1,
      todos: [
        null,
        'text',
        { id: 'x', title: '   ' },
        { id: 'ok', title: ' 有効 ', completed: 'yes', due: '2026-02-30' },
        { title: 'id なし', completed: true, due: '2026-12-01' },
      ],
    });
    assert.equal(result.length, 2);
    assert.deepEqual(result[0], { id: 'ok', title: '有効', completed: false, due: null, createdAt: null });
    assert.equal(result[1].title, 'id なし');
    assert.equal(result[1].completed, true);
    assert.equal(result[1].due, '2026-12-01');
    assert.ok(result[1].id.length > 0, 'id が補われる');
  });

  test('sanitizeTodos: 配列形式も受け付け、重複 id は振り直す', function () {
    const result = T.sanitizeTodos([{ id: 'dup', title: '1' }, { id: 'dup', title: '2' }]);
    assert.equal(result.length, 2);
    assert.notEqual(result[0].id, result[1].id);
    assert.deepEqual(T.sanitizeTodos(42), []);
  });
})();
