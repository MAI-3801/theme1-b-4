const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Stock = vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../stock.js'), 'utf8') + '\nStock;');
const today = new Date(2026, 11, 2, 23, 59);
const item = (overrides = {}) => ({
    id: 1, name: '牛乳', quantity: 1, unit: '本', category: '食品',
    expiryType: '賞味期限', expiryDate: '2026-12-03', ...overrides
});
const groups = (items, category = 'all', order = 'registered') => Stock.groupItems(items, category, order, today);

test('期限警告：期限切れ・当日・残り1日・2日は赤、残り3日は通常', () => {
    for (const [date, text, urgent] of [
        ['2026-12-01', '期限切れ', true], ['2026-12-02', '本日期限', true],
        ['2026-12-03', 'あと1日', true], ['2026-12-04', 'あと2日', true],
        ['2026-12-05', 'あと3日', false]
    ]) {
        const result = Stock.expiryInfo(item({ expiryDate: date }), today);
        assert.equal(result.text, text);
        assert.equal(result.urgent, urgent);
    }
});

test('時刻・月末・年末・うるう日によって日付差がずれない', () => {
    assert.equal(Stock.daysUntil('2026-12-04', today), 2);
    assert.equal(Stock.daysUntil('2027-01-01', new Date(2026, 11, 31, 23, 59)), 1);
    assert.equal(Stock.daysUntil('2028-03-01', new Date(2028, 1, 28, 23)), 2);
});

test('0個と期限未設定の行は赤くしない', () => {
    assert.equal(Stock.expiryInfo(item({ quantity: 0 }), today).urgent, false);
    assert.equal(Stock.expiryInfo(item({ expiryDate: '' }), today).text, '期限未設定');
    assert.equal(Stock.expiryInfo(item({ expiryDate: '' }), today).urgent, false);
});

test('名前で集約し、異なる単位は別々に集計する', () => {
    const [group] = groups([item(), item({ id: 2, quantity: 2 }), item({ id: 3, unit: 'パック', quantity: 4 })]);
    assert.equal(group.items.length, 3);
    assert.equal(group.totals.get('本'), 3);
    assert.equal(group.totals.get('パック'), 4);
});

test('すべてではカテゴリをまたいで同名をまとめ、食品タブは食品分のみ集計', () => {
    const items = [item(), item({ id: 2, category: '日用品', quantity: 3 })];
    assert.equal(groups(items).length, 1);
    assert.equal(groups(items)[0].totals.get('本'), 4);
    assert.equal(groups(items, '食品')[0].totals.get('本'), 1);
    assert.equal(groups(items, 'その他').length, 0);
});

test('同じ単位・カテゴリ・期限の追加を合算する', () => {
    const result = Stock.saveItem([item()], item({ quantity: 2 }));
    assert.equal(result.items.length, 1);
    assert.equal(result.saved.quantity, 3);
});

test('異なる期限・単位・期限種類は別の内訳になる', () => {
    for (const change of [{ expiryDate: '2026-12-05' }, { unit: 'パック' }, { expiryType: '消費期限' }]) {
        const result = Stock.saveItem([item()], item(change));
        assert.equal(result.items.length, 2);
        assert.equal(groups(result.items).length, 1);
    }
});

test('期限未設定は期限種類を空にしてまとめる', () => {
    let result = Stock.saveItem([], item({ expiryDate: '' }));
    assert.equal(result.saved.expiryType, '');
    result = Stock.saveItem(result.items, item({ expiryDate: '', expiryType: '消費期限', quantity: 2 }));
    assert.equal(result.items.length, 1);
    assert.equal(result.saved.quantity, 3);
});

test('カテゴリの違いを合算で消さず、カテゴリ別の数量を維持', () => {
    const result = Stock.saveItem([item()], item({ category: '日用品', quantity: 2 }));
    assert.equal(result.items.length, 2);
    assert.equal(groups(result.items).length, 1);
    assert.equal(groups(result.items, '日用品')[0].totals.get('本'), 2);
});

test('編集は数量を上書きし、二重加算しない', () => {
    const result = Stock.saveItem([item({ quantity: 2 })], item({ quantity: 1 }), 1);
    assert.equal(result.items.length, 1);
    assert.equal(result.saved.quantity, 1);
});

test('編集で別の内訳と条件が一致した場合は合算し、IDを重複させない', () => {
    const items = [item({ id: 1, quantity: 2 }), item({ id: 2, expiryDate: '2026-12-09', quantity: 3 })];
    const result = Stock.saveItem(items, item({ quantity: 4, expiryDate: '2026-12-09' }), 1);
    assert.equal(result.items.length, 1);
    assert.equal(result.saved.quantity, 7);
    assert.equal(result.saved.id, 1);
});

test('0個の内訳を残し、全行0のときだけストックなし', () => {
    assert.equal(groups([item({ quantity: 0 }), item({ id: 2 })])[0].empty, false);
    const result = Stock.saveItem([item()], item({ quantity: 0 }), 1);
    assert.equal(result.items.length, 1);
    assert.equal(groups(result.items)[0].empty, true);
});

test('期限順は数量のある最も早い期限を使い、未設定と全行0を後ろへ', () => {
    const items = [
        item({ id: 1, name: 'お米', expiryDate: '' }),
        item({ id: 2, name: '卵', expiryDate: '2026-12-05' }),
        item({ id: 3, expiryDate: '2026-12-01', quantity: 0 }),
        item({ id: 4, expiryDate: '2026-12-04' }),
        item({ id: 5, name: 'パン', expiryDate: '2026-12-01' }),
        item({ id: 6, name: '空', expiryDate: '2026-11-01', quantity: 0 })
    ];
    assert.equal(groups(items, 'all', 'expiry').map(g => g.name).join(','), 'パン,牛乳,卵,お米,空');
    const milk = groups(items, 'all', 'expiry')[1];
    assert.equal(milk.nearest.id, 4);
    assert.equal(milk.items[0].id, 4);
    assert.equal(groups(items).map(g => g.name).join(','), 'お米,卵,牛乳,パン,空');
});

test('同じ期限の商品の順序は登録順で安定する', () => {
    const items = [item({ id: 8, name: '後' }), item({ id: 2, name: '先' })];
    assert.equal(groups(items, 'all', 'expiry').map(g => g.name).join(','), '先,後');
});
