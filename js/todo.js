/**
 * TODO アプリのロジック層（DOM に依存しない純粋関数）。
 *
 * - 渡された todos 配列は変更せず、常に新しい配列を返す。
 * - 変更が無い場合は元の配列をそのまま返す（参照比較で変更を検知できる）。
 *
 * ブラウザでは window.Todo、CommonJS 環境では module.exports として公開する。
 *
 * タスクの形:
 *   { id: string, title: string, completed: boolean, due: "YYYY-MM-DD" | null, createdAt: string | null }
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module && module.exports) {
    module.exports = api;
  } else {
    root.Todo = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /** タスク名の最大文字数 */
  const MAX_TITLE_LENGTH = 200;
  /** 表示フィルター */
  const FILTERS = Object.freeze(['all', 'active', 'completed']);
  const WEEKDAYS = Object.freeze(['日', '月', '火', '水', '木', '金', '土']);
  const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
  const STORAGE_VERSION = 1;

  /* ------------------------------------------------------------------
   * 値の正規化
   * ------------------------------------------------------------------ */

  /** 前後の空白（全角スペース含む）を除去し、連続する空白・改行を 1 つにまとめる */
  function normalizeTitle(value) {
    const text = String(value == null ? '' : value).replace(/\s+/g, ' ').trim();
    const chars = Array.from(text); // サロゲートペア（絵文字など）を途中で切らない
    return chars.length > MAX_TITLE_LENGTH ? chars.slice(0, MAX_TITLE_LENGTH).join('').trim() : text;
  }

  /** "YYYY-MM-DD" 形式かつ実在する日付か */
  function isValidDate(value) {
    if (typeof value !== 'string') return false;
    const match = DATE_PATTERN.exec(value);
    if (!match) return false;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function normalizeDue(value) {
    return isValidDate(value) ? value : null;
  }

  function normalizeFilter(value) {
    return FILTERS.indexOf(value) >= 0 ? value : 'all';
  }

  /* ------------------------------------------------------------------
   * 日付
   * ------------------------------------------------------------------ */

  /** ローカル時刻での "YYYY-MM-DD"（toISOString は UTC なので日本時間の午前中にずれる） */
  function toDateString(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function parseDate(value) {
    const parts = value.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function addDays(value, days) {
    const date = parseDate(value);
    date.setDate(date.getDate() + days);
    return toDateString(date);
  }

  /** 期限の状態: 'overdue' | 'today' | 'tomorrow' | 'upcoming'（期限なしは null） */
  function getDueStatus(due, today) {
    if (!isValidDate(due)) return null;
    if (due < today) return 'overdue';
    if (due === today) return 'today';
    if (due === addDays(today, 1)) return 'tomorrow';
    return 'upcoming';
  }

  /** "11/30(月)"。今日と年が違う場合は "2027/1/5(火)" */
  function formatShortDate(value, today) {
    const date = parseDate(value);
    const sameYear = typeof today === 'string' && today.slice(0, 4) === value.slice(0, 4);
    const prefix = sameYear ? '' : date.getFullYear() + '/';
    return prefix + (date.getMonth() + 1) + '/' + date.getDate() + '(' + WEEKDAYS[date.getDay()] + ')';
  }

  /** "2026年11月29日(日)" */
  function formatLongDate(date) {
    return date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日(' + WEEKDAYS[date.getDay()] + ')';
  }

  /** 期限の表示用情報。完了済みタスクは期限切れ扱いにしない */
  function describeDue(due, today, completed) {
    if (!isValidDate(due)) return null;
    const label = formatShortDate(due, today);
    if (completed) return { status: 'done', text: label };
    switch (getDueStatus(due, today)) {
      case 'overdue':
        return { status: 'overdue', text: label + ' 期限切れ' };
      case 'today':
        return { status: 'today', text: '今日まで' };
      case 'tomorrow':
        return { status: 'tomorrow', text: '明日まで' };
      default:
        return { status: 'upcoming', text: label + 'まで' };
    }
  }

  /* ------------------------------------------------------------------
   * タスク操作
   * ------------------------------------------------------------------ */

  function generateId() {
    const c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  /** 新しいタスクを作る。タスク名が空なら null */
  function createTodo(title, due, now) {
    const normalized = normalizeTitle(title);
    if (!normalized) return null;
    return {
      id: generateId(),
      title: normalized,
      completed: false,
      due: normalizeDue(due),
      createdAt: (now || new Date()).toISOString(),
    };
  }

  function addTodo(todos, title, due, now) {
    const todo = createTodo(title, due, now);
    return todo ? todos.concat([todo]) : todos;
  }

  /** id が一致するタスクだけ update で置き換える。変化が無ければ元の配列を返す */
  function mapTodo(todos, id, update) {
    let changed = false;
    const next = todos.map(function (todo) {
      if (todo.id !== id) return todo;
      const updated = update(todo);
      if (updated !== todo) changed = true;
      return updated;
    });
    return changed ? next : todos;
  }

  function toggleTodo(todos, id) {
    return mapTodo(todos, id, function (todo) {
      return Object.assign({}, todo, { completed: !todo.completed });
    });
  }

  function setAllCompleted(todos, completed) {
    const flag = Boolean(completed);
    if (todos.every(function (todo) { return todo.completed === flag; })) return todos;
    return todos.map(function (todo) {
      return todo.completed === flag ? todo : Object.assign({}, todo, { completed: flag });
    });
  }

  /** タスク名・期限を更新する。タスク名が空になる変更は無視する */
  function updateTodo(todos, id, changes) {
    return mapTodo(todos, id, function (todo) {
      const title = 'title' in changes ? normalizeTitle(changes.title) : todo.title;
      if (!title) return todo;
      const due = 'due' in changes ? normalizeDue(changes.due) : todo.due;
      if (title === todo.title && due === todo.due) return todo;
      return Object.assign({}, todo, { title: title, due: due });
    });
  }

  function removeTodo(todos, id) {
    const next = todos.filter(function (todo) { return todo.id !== id; });
    return next.length === todos.length ? todos : next;
  }

  function clearCompleted(todos) {
    const next = todos.filter(function (todo) { return !todo.completed; });
    return next.length === todos.length ? todos : next;
  }

  function filterTodos(todos, filter) {
    switch (normalizeFilter(filter)) {
      case 'active':
        return todos.filter(function (todo) { return !todo.completed; });
      case 'completed':
        return todos.filter(function (todo) { return todo.completed; });
      default:
        return todos.slice();
    }
  }

  function countActive(todos) {
    return todos.reduce(function (n, todo) { return n + (todo.completed ? 0 : 1); }, 0);
  }

  /* ------------------------------------------------------------------
   * 保存・復元
   * ------------------------------------------------------------------ */

  /** 保存データを検証し、壊れた項目は捨て、重複 id は振り直す */
  function sanitizeTodos(data) {
    let list = [];
    if (Array.isArray(data)) list = data;
    else if (data && Array.isArray(data.todos)) list = data.todos;

    const seen = new Set();
    const result = [];
    list.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      const title = normalizeTitle(item.title);
      if (!title) return;
      let id = typeof item.id === 'string' && item.id ? item.id : generateId();
      while (seen.has(id)) id = generateId();
      seen.add(id);
      result.push({
        id: id,
        title: title,
        completed: item.completed === true,
        due: normalizeDue(item.due),
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : null,
      });
    });
    return result;
  }

  function serialize(todos) {
    return JSON.stringify({ version: STORAGE_VERSION, todos: todos });
  }

  /** 保存文字列を復元する。未保存なら []、壊れていれば null */
  function deserialize(text) {
    if (text == null || text === '') return [];
    try {
      return sanitizeTodos(JSON.parse(text));
    } catch (e) {
      return null;
    }
  }

  return Object.freeze({
    MAX_TITLE_LENGTH: MAX_TITLE_LENGTH,
    FILTERS: FILTERS,
    normalizeTitle: normalizeTitle,
    isValidDate: isValidDate,
    normalizeDue: normalizeDue,
    normalizeFilter: normalizeFilter,
    toDateString: toDateString,
    addDays: addDays,
    getDueStatus: getDueStatus,
    formatShortDate: formatShortDate,
    formatLongDate: formatLongDate,
    describeDue: describeDue,
    createTodo: createTodo,
    addTodo: addTodo,
    toggleTodo: toggleTodo,
    setAllCompleted: setAllCompleted,
    updateTodo: updateTodo,
    removeTodo: removeTodo,
    clearCompleted: clearCompleted,
    filterTodos: filterTodos,
    countActive: countActive,
    sanitizeTodos: sanitizeTodos,
    serialize: serialize,
    deserialize: deserialize,
  });
});
