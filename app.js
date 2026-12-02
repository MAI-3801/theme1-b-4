document.addEventListener('DOMContentLoaded', () => {
    const itemList = document.querySelector('#itemlist');
    const popup = document.querySelector('#pop-up');
    const form = document.querySelector('#item-form');
    const addButton = document.querySelector('#btn-add');
    const sortSelect = document.querySelector('#sort-order');
    const status = document.querySelector('#stock-status');
    const nameInput = document.querySelector('#input-name');
    const numInput = document.querySelector('#input-num');
    const unitInput = document.querySelector('#input-unit');
    const typeInput = document.querySelector('#input-type');
    const expiryTypeInput = document.querySelector('#input-expiry-type');
    const expiryDateInput = document.querySelector('#input-expiry-date');
    let editingItem = null;
    let currentTab = 'all';
    const expandedNames = new Set(['牛乳']);

    // HTMLの見本を初期データにする。表示用の要素とは別に数量や期限を保持する。
    let items = [...itemList.querySelectorAll('.item')].map((item, index) => ({
        id: index + 1,
        name: item.querySelector('.item-name').textContent.trim(),
        quantity: Number(item.querySelector('.item-num').value),
        unit: item.querySelector('.item-unit').textContent.trim(),
        category: item.dataset.type,
        expiryType: item.dataset.expiryDate ? item.dataset.expiryType || '賞味期限' : '',
        expiryDate: item.dataset.expiryDate || ''
    }));

    function element(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function openPopup(item = null) {
        editingItem = item;
        form.reset();
        form.querySelectorAll('input').forEach(input => input.setCustomValidity(''));
        document.querySelector('#popup-title').textContent = item ? 'アイテムを編集' : 'アイテムを追加';
        nameInput.value = item ? item.name : '';
        numInput.value = item ? item.quantity : '';
        unitInput.value = item ? item.unit : '';
        typeInput.value = item ? item.category : currentTab === 'all' ? '食品' : currentTab;
        expiryTypeInput.value = item?.expiryType || '賞味期限';
        expiryDateInput.value = item?.expiryDate || '';
        popup.hidden = false;
        nameInput.focus();
    }

    function closePopup() {
        const id = editingItem?.id;
        editingItem = null;
        popup.hidden = true;
        const editButton = itemList.querySelector(`[data-item-id="${id}"] .btn-edit`);
        (editButton || addButton).focus();
    }

    function updateSummary(group, details) {
        details.classList.toggle('is-empty', group.empty);
        const heading = details.querySelector('.stock-heading');
        heading.replaceChildren(element('span', 'item-name', group.name));
        if (group.empty) {
            heading.append(element('span', 'stock-empty-label', 'ストックなし'));
        } else if (group.nearest) {
            const info = Stock.expiryInfo(group.nearest);
            heading.append(element('span', info.urgent ? 'expiry-note is-urgent' : 'expiry-note',
                `${group.nearest.expiryType}：${info.urgent ? info.text : group.nearest.expiryDate}`));
        }
        const total = details.querySelector('.stock-total');
        total.replaceChildren();
        group.totals.forEach((quantity, unit) => {
            if (total.childNodes.length) total.append(document.createTextNode('・'));
            const amount = element('span', 'stock-amount');
            amount.append(document.createTextNode(String(quantity)), element('span', 'item-unit', unit));
            total.append(amount);
        });
    }

    function render() {
        const groups = Stock.groupItems(items, currentTab, sortSelect.value);
        itemList.replaceChildren();
        if (!groups.length) {
            itemList.append(element('li', 'empty-list', 'このカテゴリのストックはありません。'));
        }
        groups.forEach(group => {
            const listItem = element('li', 'stock-group');
            listItem.dataset.name = group.name;
            const details = element('details', group.empty ? 'stock-details is-empty' : 'stock-details');
            details.open = expandedNames.has(group.name);
            const summary = element('summary', 'stock-summary');
            const heading = element('div', 'stock-heading');
            const total = element('span', 'stock-total');
            summary.append(heading, total);
            const branches = element('div', 'stock-branches');
            group.items.forEach(item => {
                const row = element('div', 'stock-batch');
                row.dataset.itemId = item.id;
                const info = Stock.expiryInfo(item);
                const expiry = element('div', info.urgent ? 'batch-expiry is-urgent' : 'batch-expiry');
                expiry.append(element('span', 'expiry-date', item.expiryDate
                    ? `${item.expiryType} ${item.expiryDate}` : '期限未設定'));
                if (item.expiryDate) expiry.append(element('span', 'expiry-note', info.text));
                expiry.append(element('span', 'batch-category', item.category));
                const quantityInput = element('input', 'item-num');
                quantityInput.type = 'number';
                quantityInput.min = '0';
                quantityInput.step = '1';
                quantityInput.required = true;
                quantityInput.value = item.quantity;
                quantityInput.setAttribute('aria-label', `${item.name} ${item.expiryDate || '期限未設定'} ${item.unit}の数量`);
                quantityInput.addEventListener('change', () => {
                    if (!quantityInput.reportValidity()) return;
                    item.quantity = Number(quantityInput.value);
                    // 入力欄を作り直さず更新し、入力直後の編集ボタンクリックを失わないようにする。
                    Stock.groupItems(items, currentTab, sortSelect.value).forEach((updated, index) => {
                        const node = [...itemList.children].find(child => child.dataset.name === updated.name);
                        updateSummary(updated, node.querySelector('details'));
                        const branchList = node.querySelector('.stock-branches');
                        updated.items.forEach((batch, batchIndex) => {
                            const branch = [...branchList.children].find(child => Number(child.dataset.itemId) === batch.id);
                            if (branchList.children[batchIndex] !== branch) branchList.insertBefore(branch, branchList.children[batchIndex]);
                        });
                        if (itemList.children[index] !== node) itemList.insertBefore(node, itemList.children[index]);
                    });
                    expiry.classList.toggle('is-urgent', Stock.expiryInfo(item).urgent);
                    status.textContent = `${item.name}の数量を${item.quantity}${item.unit}に変更しました。`;
                });
                const editButton = element('button', 'btn-edit', '編集');
                editButton.type = 'button';
                editButton.setAttribute('aria-label', `${item.name} ${item.expiryDate || '期限未設定'}を編集`);
                editButton.addEventListener('click', () => openPopup(item));
                row.append(expiry, quantityInput, element('span', 'item-unit', item.unit), editButton);
                branches.append(row);
            });
            details.append(summary, branches);
            updateSummary(group, details);
            details.addEventListener('toggle', () => {
                if (!details.isConnected) return;
                if (details.open) expandedNames.add(group.name);
                else expandedNames.delete(group.name);
            });
            listItem.append(details);
            itemList.append(listItem);
        });
    }

    addButton.addEventListener('click', () => openPopup());
    document.querySelector('#btn-cancel').addEventListener('click', closePopup);
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && !popup.hidden) closePopup();
    });
    form.querySelectorAll('input').forEach(input => {
        input.addEventListener('input', () => input.setCustomValidity(''));
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        for (const input of [nameInput, numInput, unitInput]) {
            input.setCustomValidity(input.value.trim() ? '' : 'この項目を入力してください。');
        }
        if (!form.reportValidity()) return;
        const result = Stock.saveItem(items, {
            name: nameInput.value.trim(),
            quantity: Number(numInput.value),
            unit: unitInput.value.trim(),
            category: typeInput.value,
            expiryType: expiryTypeInput.value,
            expiryDate: expiryDateInput.value
        }, editingItem?.id ?? null);
        items = result.items;
        expandedNames.add(result.saved.name);
        render();
        closePopup();
        const visible = currentTab === 'all' || result.saved.category === currentTab;
        status.textContent = `${result.saved.name}を保存しました。` +
            (visible ? '' : `${result.saved.category}タブで確認できます。`);
    });

    document.querySelectorAll('.unit-options button').forEach(button => {
        button.addEventListener('click', () => {
            unitInput.value = button.textContent;
            unitInput.setCustomValidity('');
            unitInput.focus();
        });
    });
    document.querySelectorAll('.item-tab button').forEach(button => {
        button.addEventListener('click', () => {
            currentTab = button.dataset.type;
            document.querySelectorAll('.item-tab button').forEach(tab => {
                tab.setAttribute('aria-pressed', String(tab === button));
            });
            document.querySelector('.stock-panel').dataset.category = currentTab;
            render();
            status.textContent = '';
        });
    });
    sortSelect.addEventListener('change', () => {
        render();
        status.textContent = sortSelect.value === 'expiry' ? '期限が近い順に並び替えました。' : '登録順に戻しました。';
    });
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden && popup.hidden) render();
    });
    render();
});
