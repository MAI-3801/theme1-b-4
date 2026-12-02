// 画面から独立した、期限・集計・登録の処理。
const Stock = {
    daysUntil(date, today = new Date()) {
        if (!date) return Infinity;
        const [year, month, day] = date.split('-').map(Number);
        // 端末の「今日」を暦の日付にしてから比較し、時刻や夏時間の影響を避ける。
        return (Date.UTC(year, month - 1, day) -
            Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86400000;
    },

    expiryInfo(item, today = new Date()) {
        if (!item.expiryDate) return { text: '期限未設定', urgent: false };
        const days = Stock.daysUntil(item.expiryDate, today);
        const text = days < 0 ? '期限切れ' : days === 0 ? '本日期限' : `あと${days}日`;
        return { text, urgent: item.quantity > 0 && days <= 2 };
    },

    groupItems(items, category, sortOrder, today = new Date()) {
        const groups = new Map();
        items.forEach(item => {
            if (category !== 'all' && item.category !== category) return;
            if (!groups.has(item.name)) {
                groups.set(item.name, {
                    name: item.name, order: item.id, items: [], totals: new Map(),
                    nearest: null, days: Infinity, empty: true
                });
            }
            const group = groups.get(item.name);
            group.order = Math.min(group.order, item.id);
            group.items.push(item);
            group.totals.set(item.unit, (group.totals.get(item.unit) || 0) + item.quantity);
            if (item.quantity > 0) {
                group.empty = false;
                const days = Stock.daysUntil(item.expiryDate, today);
                if (days < group.days) {
                    group.nearest = item;
                    group.days = days;
                }
            }
        });
        const result = [...groups.values()];
        result.forEach(group => {
            group.items.sort((a, b) => sortOrder === 'expiry'
                ? ((a.quantity > 0 ? Stock.daysUntil(a.expiryDate, today) : Infinity) -
                    (b.quantity > 0 ? Stock.daysUntil(b.expiryDate, today) : Infinity)) || a.id - b.id
                : a.id - b.id);
        });
        result.sort((a, b) =>
            (sortOrder === 'expiry' ? a.days - b.days : 0) || a.order - b.order);
        return result;
    },

    saveItem(items, draft, editingId = null) {
        const item = {
            ...draft,
            id: editingId ?? Math.max(0, ...items.map(entry => entry.id)) + 1,
            // 日付未設定の行は、期限の種類によらずまとめる。
            expiryType: draft.expiryDate ? draft.expiryType : ''
        };
        const other = items.find(entry => entry.id !== editingId &&
            entry.name === item.name && entry.unit === item.unit &&
            entry.category === item.category && entry.expiryDate === item.expiryDate &&
            entry.expiryType === item.expiryType);
        if (other) {
            other.quantity += item.quantity;
            other.id = Math.min(other.id, item.id);
            return {
                items: items.filter(entry => entry.id !== editingId || entry === other),
                saved: other
            };
        }
        return {
            items: [...items.filter(entry => entry.id !== editingId), item].sort((a, b) => a.id - b.id),
            saved: item
        };
    }
};
