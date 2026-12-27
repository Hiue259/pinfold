const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pluralize } = require('../utils/storage.js');

const source = fs.readFileSync(path.join(__dirname, '..', 'dashboard', 'dashboard.js'), 'utf8');

function setup({ activeFilter = 'all', searchQuery = '', approve = true, groups = [
  { id: 'shown', folderId: 'work', locked: false },
  { id: 'hidden', locked: false },
  { id: 'protected', folderId: 'work', locked: true }
] } = {}) {
  const elements = new Map();
  const getElementById = (id) => {
    if (!elements.has(id)) {
      elements.set(id, {
        listeners: {},
        addEventListener(type, handler) { this.listeners[type] = handler; }
      });
    }
    return elements.get(id);
  };
  const calls = { confirmations: [], deletes: 0, refreshes: 0, toasts: [] };
  const sandbox = {
    console,
    pluralize,
    document: { addEventListener() {}, getElementById, querySelectorAll: () => [] },
    window: { addEventListener() {} },
    confirm(message) {
      calls.confirmations.push(message);
      return approve;
    },
    PinfoldStorage: {
      async deleteUnlockedGroups() {
        calls.deletes++;
        return groups.filter(g => !g.locked).length;
      }
    },
    fixture: { groups, activeFilter, searchQuery }
  };
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox, { filename: 'dashboard/dashboard.js' });
  vm.runInContext('Object.assign(state, fixture); bindEventListeners();', sandbox);
  sandbox.showToast = message => calls.toasts.push(message);
  sandbox.refreshData = async () => { calls.refreshes++; };
  return { calls, click: () => getElementById('btnDeleteAllUnlocked').listeners.click() };
}

for (const [name, options] of [
  ['folder', { activeFilter: 'folder:work' }],
  ['favorites', { activeFilter: 'favorites' }],
  ['one group', { activeFilter: 'group:shown' }],
  ['search', { searchQuery: 'shown' }],
  ['folder plus search', { activeFilter: 'folder:work', searchQuery: 'shown' }]
]) {
  test('Delete all warns about global scope when viewing ' + name, async () => {
    const h = setup(options);
    await h.click();
    assert.deepEqual(h.calls.confirmations, [
      'Delete all 2 unlocked groups everywhere (all folders and unfiled groups), not just the ones shown here?'
    ]);
    assert.equal(h.calls.deletes, 1);
    assert.equal(h.calls.refreshes, 1);
    assert.deepEqual(h.calls.toasts, ['2 unlocked groups deleted']);
  });
}

test('Delete all retains its concise prompt in unfiltered All Tabs', async () => {
  const h = setup();
  await h.click();
  assert.deepEqual(h.calls.confirmations, ['Delete all 2 unlocked groups?']);
  assert.equal(h.calls.deletes, 1);
});

test('Delete all cancellation in a filtered view never deletes anything', async () => {
  const h = setup({ activeFilter: 'folder:work', approve: false });
  await h.click();
  assert.match(h.calls.confirmations[0], /all folders and unfiled groups/);
  assert.equal(h.calls.deletes, 0);
  assert.equal(h.calls.refreshes, 0);
  assert.deepEqual(h.calls.toasts, []);
});

test('Delete all with only locked groups skips confirmation and storage write', async () => {
  const h = setup({ activeFilter: 'favorites', groups: [{ id: 'locked', locked: true }] });
  await h.click();
  assert.deepEqual(h.calls.confirmations, []);
  assert.equal(h.calls.deletes, 0);
  assert.deepEqual(h.calls.toasts, ['All groups are locked']);
});
