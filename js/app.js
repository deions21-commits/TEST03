/**
 * TODO アプリの UI 層。
 * 状態の更新は js/todo.js の純粋関数に任せ、ここでは DOM への反映・イベント処理・保存を行う。
 *
 * 使い方: TodoApp.mount(要素, オプション)
 *   options.storage   … getItem / setItem を持つオブジェクト（既定: localStorage）
 *   options.now       … 現在時刻を返す関数（既定: () => new Date()）
 *   options.confirm   … 確認ダイアログ関数（既定: window.confirm）
 *   options.autofocus … 起動時に入力欄へフォーカスするか（既定: true）
 */
(function (global) {
  'use strict';

  const T = global.Todo;
  if (!T) throw new Error('js/todo.js を js/app.js より先に読み込んでください。');

  const STORAGE_KEY = 'todo-app/v1/todos';
  const FILTER_KEY = 'todo-app/v1/filter';
  const BACKUP_KEY = 'todo-app/v1/backup';

  const FILTER_LABELS = { all: 'すべて', active: '未完了', completed: '完了済み' };
  const EMPTY_MESSAGES = {
    all: 'タスクはまだありません。上の入力欄から追加しましょう。',
    active: '未完了のタスクはありません。おつかれさまでした！',
    completed: '完了済みのタスクはまだありません。',
  };

  const SVG_ATTRS =
    'xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';
  const ICONS = {
    edit:
      '<svg ' + SVG_ATTRS + ' width="18" height="18" stroke-width="2">' +
      '<path d="M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
    delete:
      '<svg ' + SVG_ATTRS + ' width="18" height="18" stroke-width="2">' +
      '<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/>' +
      '<path d="m6 7 1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>',
    empty:
      '<svg ' + SVG_ATTRS + ' width="40" height="40" stroke-width="1.5">' +
      '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4.5V3h6v1.5"/><path d="m9 12.5 2 2 4-4"/></svg>',
  };

  const TEMPLATE =
    '<header class="app-header">' +
    '  <div>' +
    '    <h1 class="app-title">TODO</h1>' +
    '    <p class="app-date" data-ref="date"></p>' +
    '  </div>' +
    '  <div class="progress" data-ref="progress" hidden>' +
    '    <span class="progress-label" data-ref="progressLabel"></span>' +
    '    <div class="progress-track" role="progressbar" aria-label="完了したタスク" aria-valuemin="0" data-ref="progressTrack">' +
    '      <div class="progress-bar" data-ref="progressBar"></div>' +
    '    </div>' +
    '  </div>' +
    '</header>' +
    '<p class="notice" data-ref="notice" role="status" hidden></p>' +
    '<section class="card" aria-label="タスク">' +
    '  <form class="new-todo" data-ref="form" autocomplete="off">' +
    '    <input class="input new-todo-title" data-ref="title" type="text" aria-label="新しいタスク"' +
    '      placeholder="やることを入力" maxlength="' + T.MAX_TITLE_LENGTH + '" enterkeyhint="done">' +
    '    <input class="input new-todo-due" data-ref="due" type="date" aria-label="期限（任意）" title="期限（任意）">' +
    '    <button class="btn btn-primary" type="submit">追加</button>' +
    '  </form>' +
    '  <div class="toolbar" data-ref="toolbar" hidden>' +
    '    <label class="toggle-all">' +
    '      <input class="checkbox checkbox-square" type="checkbox" data-ref="toggleAll">' +
    '      <span>すべて完了</span>' +
    '    </label>' +
    '    <div class="filters" role="group" aria-label="表示するタスク">' +
    T.FILTERS.map(function (f) {
      return (
        '<button class="filter-btn" type="button" data-filter="' + f + '" aria-pressed="false">' +
        FILTER_LABELS[f] + '<span class="filter-count" data-count="' + f + '"></span></button>'
      );
    }).join('') +
    '    </div>' +
    '  </div>' +
    '  <ul class="todo-list" data-ref="list" aria-label="タスク一覧"></ul>' +
    '  <div class="empty" data-ref="empty">' + ICONS.empty + '<p data-ref="emptyText"></p></div>' +
    '  <footer class="app-footer" data-ref="footer" hidden>' +
    '    <span data-ref="count" aria-live="polite"></span>' +
    '    <button class="btn-link" type="button" data-ref="clear">完了済みを削除</button>' +
    '  </footer>' +
    '</section>' +
    '<p class="hint">ダブルクリックで編集 ・ Enter で保存 ・ Esc でキャンセル</p>';

  /** IME 変換中のキー入力か（Safari は isComposing が false でも keyCode 229 を送る） */
  function isComposing(event) {
    return event.isComposing || event.keyCode === 229;
  }

  /** 使える localStorage を返す。プライベートモード等で使えなければ null */
  function getDefaultStorage() {
    try {
      const storage = global.localStorage;
      const probe = '__todo-app-probe__';
      storage.setItem(probe, probe);
      storage.removeItem(probe);
      return storage;
    } catch (e) {
      return null;
    }
  }

  /** localStorage と同じインターフェースのメモリ上のストレージ */
  function createMemoryStorage(initial) {
    const map = new Map(Object.entries(initial || {}));
    return {
      getItem: function (key) { return map.has(key) ? map.get(key) : null; },
      setItem: function (key, value) { map.set(key, String(value)); },
      removeItem: function (key) { map.delete(key); },
    };
  }

  function mount(rootEl, options) {
    const opts = options || {};
    const doc = rootEl.ownerDocument;
    const now = opts.now || function () { return new Date(); };
    const confirmFn = opts.confirm || function (message) { return global.confirm(message); };
    let storage = opts.storage || getDefaultStorage();
    const storageAvailable = Boolean(storage);
    if (!storage) storage = createMemoryStorage();

    rootEl.innerHTML = TEMPLATE;
    const refs = {};
    rootEl.querySelectorAll('[data-ref]').forEach(function (el) { refs[el.dataset.ref] = el; });
    const filterButtons = Array.from(rootEl.querySelectorAll('[data-filter]'));

    const state = { todos: [], filter: 'all', editingId: null };
    /** 表示中のタスク id → li 要素（再描画時に要素を使い回してフォーカスを保つ） */
    const itemEls = new Map();
    const notices = new Map();
    let lastRenderedDay = null;

    /* ---------------- 保存 ---------------- */

    function readItem(key) {
      try { return storage.getItem(key); } catch (e) { return null; }
    }

    function writeItem(key, value) {
      try { storage.setItem(key, value); return true; } catch (e) { return false; }
    }

    function setNotice(key, message) {
      if (message) notices.set(key, message);
      else notices.delete(key);
      refs.notice.textContent = Array.from(notices.values()).join('\n');
      refs.notice.hidden = notices.size === 0;
    }

    function loadTodos() {
      const raw = readItem(STORAGE_KEY);
      const todos = T.deserialize(raw);
      if (todos !== null) return todos;
      // 壊れたデータは上書きされる前に退避しておく
      writeItem(BACKUP_KEY, raw);
      setNotice('recovered', '保存データを読み込めなかったため、空の状態で開始しました（元のデータは "' + BACKUP_KEY + '" に退避済みです）。');
      return [];
    }

    function persistTodos() {
      const ok = writeItem(STORAGE_KEY, T.serialize(state.todos));
      setNotice('saveFailed', ok ? null : '保存に失敗しました。ブラウザの保存容量や設定を確認してください。');
    }

    /** 状態を差し替えて保存・再描画する。変化が無ければ何もしない */
    function commit(nextTodos) {
      if (nextTodos === state.todos) return false;
      state.todos = nextTodos;
      persistTodos();
      render();
      return true;
    }

    /* ---------------- 描画 ---------------- */

    function el(tag, className, attrs) {
      const node = doc.createElement(tag);
      if (className) node.className = className;
      if (attrs) Object.keys(attrs).forEach(function (name) { node.setAttribute(name, attrs[name]); });
      return node;
    }

    function iconButton(action, label) {
      const button = el('button', 'icon-btn', { type: 'button', 'data-action': action, title: label });
      button.innerHTML = ICONS[action]; // 固定の SVG 文字列のみ（ユーザー入力は入れない）
      return button;
    }

    function buildView() {
      const check = el('label', 'todo-check');
      check.appendChild(el('input', 'checkbox todo-toggle', { type: 'checkbox' }));
      const body = el('div', 'todo-body');
      body.append(el('span', 'todo-title'), el('span', 'todo-due'));
      const actions = el('div', 'todo-actions');
      actions.append(iconButton('edit', '編集'), iconButton('delete', '削除'));
      const frag = doc.createDocumentFragment();
      frag.append(check, body, actions);
      return frag;
    }

    function buildEditor(todo) {
      const form = el('form', 'todo-edit', { autocomplete: 'off' });
      const title = el('input', 'input todo-edit-title', {
        type: 'text', 'aria-label': 'タスク名', maxlength: String(T.MAX_TITLE_LENGTH), enterkeyhint: 'done',
      });
      title.value = todo.title;
      const due = el('input', 'input todo-edit-due', { type: 'date', 'aria-label': '期限（任意）' });
      due.value = todo.due || '';
      const save = el('button', 'btn btn-primary btn-small', { type: 'submit' });
      save.textContent = '保存';
      const cancel = el('button', 'btn btn-ghost btn-small', { type: 'button', 'data-action': 'cancel' });
      cancel.textContent = 'キャンセル';
      form.append(title, due, save, cancel);
      return form;
    }

    function updateItem(li, todo, editing, today) {
      const mode = editing ? 'edit' : 'view';
      if (li.dataset.mode !== mode) {
        li.replaceChildren(editing ? buildEditor(todo) : buildView());
        li.dataset.mode = mode;
      }
      li.classList.toggle('is-completed', todo.completed);
      li.classList.toggle('is-editing', editing);
      if (editing) return; // 編集中は入力途中の内容を上書きしない

      const toggle = li.querySelector('.todo-toggle');
      toggle.checked = todo.completed;
      toggle.setAttribute('aria-label', todo.title);

      const title = li.querySelector('.todo-title');
      if (title.textContent !== todo.title) title.textContent = todo.title;

      const dueEl = li.querySelector('.todo-due');
      const due = T.describeDue(todo.due, today, todo.completed);
      dueEl.hidden = !due;
      if (due) {
        dueEl.textContent = due.text;
        dueEl.dataset.status = due.status;
        dueEl.title = '期限: ' + todo.due;
      }

      li.querySelector('[data-action="edit"]').setAttribute('aria-label', '「' + todo.title + '」を編集');
      li.querySelector('[data-action="delete"]').setAttribute('aria-label', '「' + todo.title + '」を削除');
    }

    function render() {
      const current = now();
      const today = T.toDateString(current);
      lastRenderedDay = today;

      const total = state.todos.length;
      const active = T.countActive(state.todos);
      const completed = total - active;
      const visible = T.filterTodos(state.todos, state.filter);
      if (state.editingId && !visible.some(function (t) { return t.id === state.editingId; })) {
        state.editingId = null;
      }

      // ヘッダー
      refs.date.textContent = T.formatLongDate(current);
      refs.progress.hidden = total === 0;
      refs.progressLabel.textContent = completed + ' / ' + total + ' 完了';
      refs.progressBar.style.width = total ? (completed / total) * 100 + '%' : '0%';
      refs.progressTrack.setAttribute('aria-valuemax', String(total));
      refs.progressTrack.setAttribute('aria-valuenow', String(completed));

      // ツールバー
      refs.toolbar.hidden = total === 0;
      refs.toggleAll.checked = total > 0 && active === 0;
      refs.toggleAll.indeterminate = active > 0 && completed > 0;
      const counts = { all: total, active: active, completed: completed };
      filterButtons.forEach(function (button) {
        const f = button.dataset.filter;
        button.setAttribute('aria-pressed', String(f === state.filter));
        button.querySelector('.filter-count').textContent = String(counts[f]);
      });

      // 一覧（既存の li は使い回し、順序だけ合わせる）
      const shown = new Set();
      let prev = null;
      visible.forEach(function (todo) {
        let li = itemEls.get(todo.id);
        if (!li) {
          li = el('li', 'todo-item');
          li.dataset.id = todo.id;
          itemEls.set(todo.id, li);
        }
        updateItem(li, todo, todo.id === state.editingId, today);
        const expected = prev ? prev.nextSibling : refs.list.firstChild;
        if (li !== expected) refs.list.insertBefore(li, expected);
        prev = li;
        shown.add(todo.id);
      });
      itemEls.forEach(function (li, id) {
        if (!shown.has(id)) {
          li.remove();
          itemEls.delete(id);
        }
      });

      refs.empty.hidden = visible.length > 0;
      refs.emptyText.textContent = EMPTY_MESSAGES[total === 0 ? 'all' : state.filter];

      // フッター
      refs.footer.hidden = total === 0;
      refs.count.textContent = '残り ' + active + ' 件';
      refs.clear.hidden = completed === 0;
    }

    /* ---------------- フォーカス管理 ---------------- */

    function focusToggle(id) {
      const li = itemEls.get(id);
      const toggle = li && li.querySelector('.todo-toggle');
      if (toggle) toggle.focus();
      return Boolean(toggle);
    }

    /**
     * タスクを変更する。操作した行が一覧から消えた場合（削除・フィルター外へ移動）、
     * キーボード操作が途切れないよう隣の行へフォーカスを移す。
     */
    function changeItem(id, nextTodos) {
      const li = itemEls.get(id);
      const hadFocus = Boolean(li && li.contains(doc.activeElement));
      const visibleIds = Array.from(refs.list.children, function (child) { return child.dataset.id; });
      commit(nextTodos);
      if (!hadFocus || itemEls.has(id)) return;
      const index = visibleIds.indexOf(id);
      const candidates = visibleIds.slice(index + 1).concat(visibleIds.slice(0, index).reverse());
      const target = candidates.find(function (cid) { return itemEls.has(cid); });
      if (!target || !focusToggle(target)) refs.title.focus();
    }

    /* ---------------- 編集 ---------------- */

    function startEdit(id) {
      if (state.editingId === id) return;
      if (state.editingId) finishEdit(true, false);
      state.editingId = id;
      render();
      const li = itemEls.get(id);
      const input = li && li.querySelector('.todo-edit-title');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    }

    /** 編集を終える。shouldSave が false なら変更を捨てる */
    function finishEdit(shouldSave, restoreFocus) {
      const id = state.editingId;
      if (!id) return;
      const li = itemEls.get(id);
      state.editingId = null; // 先に解除して、再描画中の focusout による二重実行を防ぐ
      let next = state.todos;
      if (shouldSave && li) {
        next = T.updateTodo(state.todos, id, {
          title: li.querySelector('.todo-edit-title').value,
          due: li.querySelector('.todo-edit-due').value,
        });
      }
      if (!commit(next)) render();
      if (restoreFocus) {
        const button = itemEls.get(id) && itemEls.get(id).querySelector('[data-action="edit"]');
        if (button) button.focus();
      }
    }

    /* ---------------- フィルター ---------------- */

    function setFilter(filter) {
      const next = T.normalizeFilter(filter);
      if (state.editingId) finishEdit(true, false);
      if (next === state.filter) return;
      state.filter = next;
      writeItem(FILTER_KEY, next);
      render();
    }

    /* ---------------- イベント ---------------- */

    refs.form.addEventListener('submit', function (event) {
      event.preventDefault();
      const title = refs.title.value;
      const due = refs.due.value;
      if (!T.normalizeTitle(title)) {
        refs.title.focus();
        return;
      }
      if (state.editingId) finishEdit(true, false);
      // 「完了済み」表示のまま追加すると新しいタスクが見えないので「すべて」に戻す
      if (state.filter === 'completed') setFilter('all');
      refs.title.value = '';
      refs.due.value = '';
      commit(T.addTodo(state.todos, title, due, now()));
      refs.title.focus();
    });

    refs.toggleAll.addEventListener('change', function () {
      commit(T.setAllCompleted(state.todos, refs.toggleAll.checked));
    });

    filterButtons.forEach(function (button) {
      button.addEventListener('click', function () { setFilter(button.dataset.filter); });
    });

    refs.clear.addEventListener('click', function () {
      const count = state.todos.length - T.countActive(state.todos);
      if (count === 0) return;
      if (!confirmFn('完了済みのタスク ' + count + ' 件を削除しますか？')) return;
      commit(T.clearCompleted(state.todos));
      refs.title.focus();
    });

    refs.list.addEventListener('change', function (event) {
      if (!event.target.matches('.todo-toggle')) return;
      const id = event.target.closest('li[data-id]').dataset.id;
      changeItem(id, T.toggleTodo(state.todos, id));
    });

    refs.list.addEventListener('click', function (event) {
      const button = event.target.closest('button[data-action]');
      if (!button) return;
      const id = button.closest('li[data-id]').dataset.id;
      switch (button.dataset.action) {
        case 'edit':
          startEdit(id);
          break;
        case 'delete':
          if (state.editingId === id) state.editingId = null;
          changeItem(id, T.removeTodo(state.todos, id));
          break;
        case 'cancel':
          finishEdit(false, true);
          break;
      }
    });

    refs.list.addEventListener('dblclick', function (event) {
      const title = event.target.closest('.todo-title');
      if (title) startEdit(title.closest('li[data-id]').dataset.id);
    });

    refs.list.addEventListener('submit', function (event) {
      if (!event.target.matches('.todo-edit')) return;
      event.preventDefault();
      finishEdit(true, true);
    });

    refs.list.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && state.editingId && !isComposing(event)) {
        event.preventDefault();
        finishEdit(false, true);
      }
    });

    // 編集フォームのボタンを押してもフォーカスが入力欄から外れないようにする
    // （Safari ではボタンにフォーカスが移らず、下の focusout で先に保存されてしまうため）
    refs.list.addEventListener('mousedown', function (event) {
      if (event.target.closest('.todo-edit button')) event.preventDefault();
    });

    // 編集中の行の外へフォーカスが移ったら保存して閉じる
    refs.list.addEventListener('focusout', function (event) {
      if (!state.editingId) return;
      const li = event.target.closest('li[data-id]');
      if (!li || li.dataset.id !== state.editingId) return;
      if (event.relatedTarget && li.contains(event.relatedTarget)) return;
      if (!doc.hasFocus()) return; // 別のウィンドウへ切り替えただけなら編集を続ける
      finishEdit(true, false);
    });

    /* ---------------- ウィンドウ単位のイベント ---------------- */

    const view = doc.defaultView;

    // 別タブでの変更を反映する
    function onStorage(event) {
      if (event.storageArea !== storage) return;
      if (event.key === STORAGE_KEY || event.key === null) {
        state.todos = loadTodos();
        render();
      }
    }

    // 閉じる直前に編集中の内容を保存する
    function onPageHide() {
      if (state.editingId) finishEdit(true, false);
    }

    // 日付が変わったら「今日まで」「期限切れ」の表示を更新する
    function refreshIfDayChanged() {
      if (T.toDateString(now()) !== lastRenderedDay) render();
    }
    function onVisibilityChange() {
      if (doc.visibilityState === 'visible') refreshIfDayChanged();
    }
    const timer = view.setInterval(refreshIfDayChanged, 60 * 1000);

    view.addEventListener('storage', onStorage);
    view.addEventListener('pagehide', onPageHide);
    doc.addEventListener('visibilitychange', onVisibilityChange);

    /* ---------------- 起動 ---------------- */

    if (!storageAvailable) {
      setNotice('storage', 'このブラウザ設定ではデータを保存できません。ページを閉じると内容は失われます。');
    }
    state.todos = loadTodos();
    state.filter = T.normalizeFilter(readItem(FILTER_KEY));
    render();
    if (opts.autofocus !== false) refs.title.focus();

    return {
      /** テスト・デバッグ用に現在の状態のコピーを返す */
      getState: function () {
        return { todos: state.todos.slice(), filter: state.filter, editingId: state.editingId };
      },
      destroy: function () {
        view.clearInterval(timer);
        view.removeEventListener('storage', onStorage);
        view.removeEventListener('pagehide', onPageHide);
        doc.removeEventListener('visibilitychange', onVisibilityChange);
        rootEl.replaceChildren();
        itemEls.clear();
      },
    };
  }

  global.TodoApp = Object.freeze({
    mount: mount,
    createMemoryStorage: createMemoryStorage,
    STORAGE_KEY: STORAGE_KEY,
    FILTER_KEY: FILTER_KEY,
    BACKUP_KEY: BACKUP_KEY,
  });
})(window);
