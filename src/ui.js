import { GAME } from './constants.js';
import { RESOURCES, getSellPrice, isResourceAvailable } from './resources.js';
import { getAllPlantProgress } from './plantCollection.js';

let draggedSlot = null;
let suppressClickUntil = 0;
const INVALID_MOVE_MESSAGE = 'Этот предмет нельзя поместить в выбранный слот.';

export function isDragClickSuppressed() {
  return Date.now() < suppressClickUntil;
}

export function bindDragDrop(element, location, index, onMove) {
  element.addEventListener('dragstart', (event) => {
    if (!element.draggable) {
      event.preventDefault();
      return;
    }

    draggedSlot = { location, index };
    event.dataTransfer.effectAllowed = 'move';
    element.dataset.dragging = 'true';
    suppressClickUntil = Date.now() + 500;
  });
  element.addEventListener('dragend', () => {
    draggedSlot = null;
    element.classList.remove('drag-over');
    window.setTimeout(() => {
      delete element.dataset.dragging;
    }, 0);
  });
  element.addEventListener('dragover', (event) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    element.classList.add('drag-over');
  });
  element.addEventListener('dragleave', (event) => {
    if (!element.contains(event.relatedTarget)) {
      element.classList.remove('drag-over');
    }
  });
  element.addEventListener('drop', (event) => {
    event.preventDefault();
    element.classList.remove('drag-over');
    if (!draggedSlot) {
      return;
    }
    if (draggedSlot.location === location && draggedSlot.index === index) {
      draggedSlot = null;
      return;
    }

    const moved = onMove(draggedSlot.location, draggedSlot.index, location, index);
    const status = document.querySelector('#inventory-status');
    status.textContent = moved ? '' : INVALID_MOVE_MESSAGE;
    draggedSlot = null;
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function getDisplayName(item) {
  if (item.name === 'hoe') {
    return 'Мотыга';
  }
  const resourceName = item.name;
  const resource = RESOURCES[resourceName];
  return resource ? resource.name : item.name;
}

export function createInventoryUI(dialog, onMove, onSellWarehouse, onSelectPlant, onCollectReward, onGetWarehouseCount, playerLevel = 1, initialLastPlantedResource = null, getMoney = () => 0, warehouseStorage = []) {
  const slotsElement = dialog.querySelector('#inventory-slots');
  const closeButton = dialog.querySelector('#close-inventory');
  const inventoryButton = document.querySelector('#inventory-button');
  const profileButton = document.querySelector('#avatar-button');
  const shopButton = document.querySelector('#shop-button');
  const backdrop = document.querySelector('#inventory-backdrop');
  const tabButtons = dialog.querySelectorAll('.inventory-tab');
  const tabPanels = dialog.querySelectorAll('.inventory-tab-panel');
  const slotElements = [];
  const collectionListElement = document.querySelector('#collection-list');
  const collectionTabButton = dialog.querySelector('.inventory-tab[data-tab="collection"]');
  const profileCollectionTabButton = document.querySelector('.profile-tab[data-profile-tab="collection"]');
  const warehouseListElement = document.querySelector('#warehouse-list');
  const warehouseTabButton = dialog.querySelector('.inventory-tab[data-tab="warehouse"]');
  const collectionTabAlert = document.createElement('span');
  collectionTabAlert.className = 'collection-tab-alert';
  collectionTabAlert.textContent = '!';
  collectionTabAlert.setAttribute('aria-hidden', 'true');
  collectionTabButton?.append(collectionTabAlert);

  const profileCollectionTabAlert = document.createElement('span');
  profileCollectionTabAlert.className = 'collection-tab-alert';
  profileCollectionTabAlert.textContent = '!';
  profileCollectionTabAlert.setAttribute('aria-hidden', 'true');
  profileCollectionTabButton?.append(profileCollectionTabAlert);

  const profileButtonAlert = document.createElement('span');
  profileButtonAlert.className = 'profile-button-alert';
  profileButtonAlert.setAttribute('aria-hidden', 'true');
  profileButton.append(profileButtonAlert);

  // ---------- Состояние продажи со склада ----------
  let openSellCard = null; // resource name с открытой панелью продажи

  // ---------- Состояние поиска и сортировки склада ----------
  let warehouseSearch = '';
  let warehouseSort = 'name'; // 'name' | 'count' | 'price'
  let warehouseSortDirection = 'asc';

  // Загружаем сохраненную сортировку из localStorage
  try {
    const saved = localStorage.getItem('warehouseSort');
    if (saved && ['name', 'count', 'price'].includes(saved)) {
      warehouseSort = saved;
    }
    const savedDirection = localStorage.getItem('warehouseSortDirection');
    warehouseSortDirection = savedDirection === 'asc' || savedDirection === 'desc'
      ? savedDirection
      : warehouseSort === 'name' ? 'asc' : 'desc';
  } catch (_) {}

  function closeSellPanel() {
    openSellCard = null;
  }

  // Закрытие панели по клику вне карточки
  document.addEventListener('click', (event) => {
    if (openSellCard !== null && !event.target.closest('.warehouse-card')) {
      closeSellPanel();
      renderWarehouse();
    }
  });

  // Закрытие по Escape
  document.addEventListener('keydown', (event) => {
    if (event.code === 'Escape' && openSellCard !== null) {
      event.preventDefault();
      closeSellPanel();
      renderWarehouse();
    }
  });

  function updateSellTotal(card, resource, count) {
    const pricePerUnit = resource ? getSellPrice(resource) : 0;
    const total = pricePerUnit * count;
    const totalEl = card.querySelector('.warehouse-sell-total');
    if (totalEl) {
      totalEl.textContent = `${total} ₽`;
    }
  }

  // ---------- Inventory slots ----------
  for (let index = 0; index < GAME.inventorySlots; index += 1) {
    const slot = document.createElement('div');
    slot.className = 'inventory-slot empty';
    slot.setAttribute('aria-label', `Пустой слот ${index + 1}`);
    bindDragDrop(slot, 'inventory', index, onMove);
    slotsElement.append(slot);
    slotElements.push(slot);
  }

  function renderItemSlot(slot, item) {
    slot.classList.toggle('empty', !item);
    slot.draggable = Boolean(item);
    if (!item) {
      slot.innerHTML = '';
      return;
    }

    const resource = RESOURCES[item.name];
    const isHoe = item.name === 'hoe';
    const iconHtml = isHoe
      ? '<span class="slot-icon hoe-icon" aria-hidden="true"></span>'
      : resource && resource.image
        ? `<img src="${resource.image}" class="slot-icon" alt="${resource.name}" aria-hidden="true" />`
        : `<span class="slot-icon seed-${item.name}" aria-hidden="true"></span>`;
    const name = isHoe ? 'Мотыга' : getDisplayName(item);
    slot.innerHTML = `
      ${iconHtml}
      <span class="slot-name">${name}</span>
      <span class="slot-count">×${item.count}</span>
    `;
  }

  function renderInventory(inventory) {
    inventory.forEach((item, index) => {
      const slot = slotElements[index];
      if (item) {
        renderItemSlot(slot, item);
        const resource = RESOURCES[item.name];
        slot.onclick = null;
      } else {
        renderItemSlot(slot, null);
        slot.onclick = null;
      }
      slot.draggable = Boolean(item);
      slot.setAttribute(
        'aria-label',
        item
          ? item.name === 'hoe'
            ? 'Мотыга'
            : `${getDisplayName(item)}: ${item.count}`
          : `Пустой слот ${index + 1}`,
      );
    });
  }

  // ---------- Shop (inside inventory dialog) ----------
  const shopItemsElement = dialog.querySelector('#shop-items');
  const shopSearchInput = dialog.querySelector('#shop-search-input');
  const shopSortButtons = dialog.querySelectorAll('.shop-sort-btn');
  const shopListPanelElement = dialog.querySelector('.shop-list-panel');
  const shopContentElement = dialog.querySelector('.shop-content');
  const shopPreviewCloseButton = dialog.querySelector('#shop-preview-close');
  const previewImage = dialog.querySelector('.shop-preview-image');
  const previewName = dialog.querySelector('.shop-preview-name');
  const previewBuy = dialog.querySelector('#shop-preview-buy');
  const previewSell = dialog.querySelector('#shop-preview-sell');
  const previewGrow = dialog.querySelector('#shop-preview-grow');
  const previewExp = dialog.querySelector('#shop-preview-exp');
  const previewLevel = dialog.querySelector('#shop-preview-level');
  const previewStock = dialog.querySelector('#shop-preview-stock');
  const buyButton = dialog.querySelector('#shop-buy-button');

  let selectedResource = null;
  let selectedElement = null;
  let shopSearchQuery = '';
  let shopSort = 'name';
  let shopSortDirection = 'asc';
  let selectedPlantForPlanting = null;
  let lastPlantedResource = initialLastPlantedResource;
  const _getMoney = getMoney;
  const _warehouse = warehouseStorage;

  function setSelectedPlantForPlanting(resourceName) {
    selectedPlantForPlanting = resourceName;
    document.querySelectorAll('.shop-item').forEach((el) => {
      el.classList.toggle('selected-for-planting', el.dataset.resource === resourceName);
      el.classList.toggle('selected', el.dataset.resource === resourceName);
    });
  }

  function setLastPlantedResource(resourceName) {
    lastPlantedResource = resourceName;
  }

  function setPlayerLevel(level) {
    playerLevel = level;
    if (activeTab === 'shop') {
      renderShop();
    }
  }

  function formatGrowTime(ms) {
    const totalSeconds = Math.ceil(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const parts = [];
    if (hours > 0) parts.push(`${hours} ч`);
    if (minutes > 0 || hours > 0) parts.push(`${minutes} мин`);
    parts.push(`${seconds} сек`);
    return parts.join(' ');
  }

  function renderShopItem(resourceName, resource) {
    const available = isResourceAvailable(resource, playerLevel);
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `shop-item${available ? '' : ' locked'}`;
    item.dataset.resource = resourceName;

    if (available) {
      item.innerHTML = `
        ${resource.image ? `<img src="${resource.image}" class="shop-item-icon" alt="${resource.name}" aria-hidden="true" />` : `<span class="shop-item-icon seed-${resourceName}" aria-hidden="true"></span>`}
        <span class="shop-item-name">${resource.name}</span>
      `;
      item.addEventListener('click', () => {
        selectShopResource(resourceName, item);
      });
    } else {
      const lockIconHtml = resource.image
        ? `<img src="${resource.image}" class="shop-item-silhouette" alt="${resource.name}" aria-hidden="true" />`
        : `<span class="shop-item-silhouette seed-${resourceName}" aria-hidden="true"></span>`;
      item.innerHTML = `
        <div class="shop-locked-content" aria-hidden="true">
          ${lockIconHtml}
          <span class="shop-lock-text">Ур. <span class="shop-lock-level">${resource.unlockLevel}</span></span>
        </div>
      `;
      item.setAttribute(
        'aria-label',
        `${resource.name}, заблокировано. Ур. ${resource.unlockLevel}`,
      );
    }
    shopItemsElement.append(item);
    return item;
  }

  function selectShopResource(resourceName, element) {
    if (selectedResource === resourceName) {
      clearShopPreview();
      return;
    }
    selectedResource = resourceName;
    selectedElement = element;
    shopContentElement.classList.add('has-selection');

    document.querySelectorAll('.shop-item').forEach((el) => {
      el.classList.toggle('selected', el === element);
      el.classList.toggle('selected-for-planting', el === element);
    });

    const resource = RESOURCES[resourceName];
    const available = isResourceAvailable(resource, playerLevel);

    previewImage.innerHTML = resource.image
      ? `<img src="${resource.image}" class="shop-preview-image" alt="${resource.name}" aria-hidden="true" />`
      : `<span class="shop-preview-image seed-${resourceName}" aria-hidden="true"></span>`;
    previewName.textContent = resource.name;

    if (available) {
      previewBuy.textContent = `${resource.buyPrice}`;
      previewSell.textContent = `${getSellPrice(resource)}`;
      previewGrow.textContent = formatGrowTime(resource.growTimeMs);
      previewExp.textContent = `${resource.experience}`;
      previewLevel.textContent = `${resource.unlockLevel}`;
      previewStock.textContent = onGetWarehouseCount
        ? `${onGetWarehouseCount(resourceName)}`
        : '0';
      const hasEnoughMoney = _getMoney() >= resource.buyPrice;
      buyButton.disabled = !hasEnoughMoney;
    } else {
      previewBuy.textContent = '—';
      previewSell.textContent = '—';
      previewGrow.textContent = '—';
      previewExp.textContent = '—';
      previewLevel.textContent = '—';
      previewStock.textContent = '—';
      buyButton.disabled = true;

      selectedPlantForPlanting = null;
    }
  }

  function clearShopPreview() {
    selectedResource = null;
    selectedElement = null;
    shopItemsElement.querySelectorAll('.shop-item').forEach((item) => {
      item.classList.remove('selected', 'selected-for-planting');
    });
    shopContentElement.classList.remove('has-selection');
    previewImage.innerHTML = '';
    previewName.textContent = '';
    previewBuy.textContent = '—';
    previewSell.textContent = '—';
    previewGrow.textContent = '—';
    previewExp.textContent = '—';
    previewLevel.textContent = '—';
    previewStock.textContent = '—';
    buyButton.disabled = true;
  }

  shopPreviewCloseButton.addEventListener('click', clearShopPreview);

  shopListPanelElement.addEventListener('click', (event) => {
    if (event.target.closest('.shop-item') || event.target.closest('.shop-toolbar')) {
      return;
    }
    clearShopPreview();
  });

  function renderShop() {
    const previousSelectedResource = selectedResource;
    shopItemsElement.innerHTML = '';
    selectedResource = null;
    selectedElement = null;
    shopContentElement.classList.remove('has-selection');
    buyButton.disabled = true;

    const query = shopSearchQuery.trim().toLocaleLowerCase().replace(/ё/g, 'е');
    const resources = Object.entries(RESOURCES)
      .filter(([, resource]) => (
        resource.name.toLocaleLowerCase().replace(/ё/g, 'е').includes(query)
      ))
      .sort(([, a], [, b]) => {
        let comparison = 0;
        if (shopSort === 'price') {
          comparison = a.buyPrice - b.buyPrice;
        } else if (shopSort === 'experience') {
          comparison = a.experience - b.experience;
        } else {
          comparison = a.name.localeCompare(b.name, 'ru');
        }

        if (comparison !== 0) {
          return comparison * (shopSortDirection === 'asc' ? 1 : -1);
        }
        return a.name.localeCompare(b.name, 'ru');
      });

    resources.forEach(([resourceName, resource]) => {
      renderShopItem(resourceName, resource);
    });

    if (resources.length === 0) {
      const emptyState = document.createElement('p');
      emptyState.className = 'shop-empty';
      emptyState.textContent = 'Ничего не найдено';
      shopItemsElement.append(emptyState);
      clearShopPreview();
      return;
    }

    if (previousSelectedResource) {
      const resource = RESOURCES[previousSelectedResource];
      const item = shopItemsElement.querySelector(
        `[data-resource="${previousSelectedResource}"]`,
      );
      if (resource && item && isResourceAvailable(resource, playerLevel)) {
        selectShopResource(previousSelectedResource, item);
      }
    }

    if (!selectedResource) {
      clearShopPreview();
    }
  }

  if (shopSearchInput) {
    shopSearchInput.addEventListener('input', () => {
      shopSearchQuery = shopSearchInput.value;
      renderShop();
    });
  }

  function updateShopSortButtons() {
    const sortLabels = {
      name: { label: 'названию', ascending: 'А–Я', descending: 'Я–А' },
      price: { label: 'стоимости', ascending: 'от меньшей к большей', descending: 'от большей к меньшей' },
      experience: { label: 'опыту', ascending: 'от меньшего к большему', descending: 'от большего к меньшему' },
    };

    shopSortButtons.forEach((button) => {
      const selected = button.dataset.sort === shopSort;
      const sort = sortLabels[button.dataset.sort];
      const nextDirection = selected
        ? shopSortDirection === 'asc' ? 'desc' : 'asc'
        : 'asc';
      const tooltip = selected
        ? `Сортировка по ${sort.label}: ${shopSortDirection === 'asc' ? 'по возрастанию' : 'по убыванию'}. Нажмите, чтобы изменить порядок.`
        : `Сортировать по ${sort.label}: ${nextDirection === 'asc' ? sort.ascending : sort.descending}.`;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', tooltip);
      button.title = tooltip;
      const directionIcon = button.querySelector('.shop-sort-direction');
      directionIcon.classList.toggle('ascending', selected && shopSortDirection === 'asc');
      directionIcon.classList.toggle('descending', selected && shopSortDirection === 'desc');
    });
  }

  shopSortButtons.forEach((button) => {
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const selectedSort = button.dataset.sort;
      if (!selectedSort || !['name', 'price', 'experience'].includes(selectedSort)) {
        return;
      }

      if (selectedSort === shopSort) {
        shopSortDirection = shopSortDirection === 'asc' ? 'desc' : 'asc';
      } else {
        shopSort = selectedSort;
        shopSortDirection = 'asc';
      }
      updateShopSortButtons();
      renderShop();
    });
  });
  updateShopSortButtons();

  if (buyButton) {
    buyButton.addEventListener('click', () => {
      if (selectedResource) {
        const resource = RESOURCES[selectedResource];
        if (!isResourceAvailable(resource, playerLevel)) {
          return;
        }
        if (_getMoney() < resource.buyPrice) {
          return;
        }
        onSelectPlant(selectedResource);
        closeInventory();
      }
    });
  }

  // ---------- Tabs ----------
  let activeTab = 'inventory';

  function showTab(tabName) {
    activeTab = tabName;
    tabButtons.forEach((btn) => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });
    tabPanels.forEach((panel) => {
      const isActive = panel.id === `inventory-${tabName}-panel`;
      panel.classList.toggle('active', isActive);
      panel.setAttribute('aria-hidden', String(!isActive));
    });

    if (tabName === 'collection') {
      renderCollection();
    }
    if (tabName === 'shop') {
      renderShop();
    }
    if (tabName === 'warehouse') {
      renderWarehouse();
    }
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      showTab(btn.dataset.tab);
    });
  });

  // ---------- Dialog open/close ----------
  const sectionDialogs = {
    inventory: {
      dialog: document.querySelector('#inventory-section-dialog'),
      host: document.querySelector('#inventory-inventory-host'),
      panel: dialog.querySelector('#inventory-inventory-panel'),
    },
    warehouse: {
      dialog: document.querySelector('#warehouse-section-dialog'),
      host: document.querySelector('#inventory-warehouse-host'),
      panel: dialog.querySelector('#inventory-warehouse-panel'),
    },
    shop: {
      dialog: document.querySelector('#shop-section-dialog'),
      host: document.querySelector('#inventory-shop-host'),
      panel: dialog.querySelector('#inventory-shop-panel'),
    },
  };

  let activeSectionDialog = null;

  function openInventory(tab = 'inventory') {
    showTab(tab);
    if (dialog.open) {
      dialog.close();
    }
    if (activeSectionDialog?.open) {
      closeInventory();
    }
    const section = sectionDialogs[tab] ?? sectionDialogs.inventory;
    section.host.append(section.panel);
    section.panel.classList.add('active');
    section.panel.setAttribute('aria-hidden', 'false');
    section.dialog.showModal();
    activeSectionDialog = section.dialog;
    dialog.dataset.sectionOpen = 'true';
  }

  function closeInventory() {
    if (activeSectionDialog?.open) {
      const activeEntry = Object.values(sectionDialogs).find((entry) => entry.dialog === activeSectionDialog);
      if (activeEntry) {
        dialog.append(activeEntry.panel);
      }
      activeSectionDialog.close();
    } else if (dialog.open) {
      dialog.close();
    }
    activeSectionDialog = null;
    delete dialog.dataset.sectionOpen;
    backdrop.classList.remove('visible');
  }

  function onKeyDown(event) {
    if (event.code === 'Escape' && (dialog.open || activeSectionDialog?.open)) {
      event.preventDefault();
      closeInventory();
      return;
    }
    if (!['Tab', 'KeyC', 'KeyP'].includes(event.code)) {
      return;
    }

    event.preventDefault();
    if (activeSectionDialog?.open) {
      closeInventory();
      return;
    }

    if (event.code === 'Tab') {
      openInventory('warehouse');
    } else if (event.code === 'KeyC') {
      openInventory('inventory');
    } else if (event.code === 'KeyP') {
      openInventory('shop');
    }
  }

  document.addEventListener('keydown', onKeyDown);
  closeButton.addEventListener('click', closeInventory);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop && dialog.open) {
      closeInventory();
    }
  });
  inventoryButton.addEventListener('click', () => {
    inventoryButton.blur();
    if (dialog.open) {
      closeInventory();
    } else {
      openInventory('inventory');
    }
  });
  inventoryButton.addEventListener('keydown', (event) => {
    if (event.code === 'Space' || event.code === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
    }
  });

  const sideButtons = {
    inventory: document.querySelector('#inventory-button'),
    warehouse: document.querySelector('#warehouse-button'),
    shop: document.querySelector('#shop-button'),
  };

  Object.entries(sideButtons).forEach(([tab, button]) => {
    button?.addEventListener('click', () => {
      button.blur();
      if (activeSectionDialog?.open) {
        closeInventory();
      }
      openInventory(tab);
    });
  });

  Object.values(sectionDialogs).forEach((section) => {
    section.dialog?.querySelector('.close-inventory-section')?.addEventListener('click', closeInventory);
    section.dialog?.addEventListener('cancel', (event) => {
      event.preventDefault();
      closeInventory();
    });
    section.dialog?.addEventListener('click', (event) => {
      if (event.target === section.dialog) {
        closeInventory();
      }
    });
  });

  function renderCollection() {
    if (!collectionListElement) {
      return;
    }
    const plants = getAllPlantProgress();
    collectionListElement.innerHTML = '';

    if (plants.length === 0) {
      collectionListElement.innerHTML = '<p style="color:#8aa18e; text-align:center; padding:20px;">Растений пока нет</p>';
      collectionTabAlert.style.display = 'none';
      return;
    }

    plants.forEach((progress) => {
      const resource = RESOURCES[progress.resourceName];
      const pct = progress.max > 0 ? Math.min(100, (progress.current / progress.max) * 100) : 0;
      const pending = progress.pendingReward ?? 0;
      const hasPending = pending > 0;

      const item = document.createElement('div');
      item.className = `collection-tile${hasPending ? ' collection-tile-has-reward' : ''}${progress.neverPlanted ? ' collection-tile-not-collected' : ''}`;
      item.dataset.resource = progress.resourceName;
      item.setAttribute('role', 'button');
      item.setAttribute(
        'aria-label',
        hasPending
          ? `Собрать награду за ${resource ? resource.name : progress.resourceName}`
          : `${resource ? resource.name : progress.resourceName}, уровень ${progress.level}`,
      );

      item.innerHTML = `
        ${resource && resource.image
          ? `<img src="${resource.image}" class="collection-tile-icon" alt="${resource.name}" aria-hidden="true" />`
          : `<div class="collection-tile-icon seed-${progress.resourceName}" aria-hidden="true"></div>`}
        ${hasPending ? '<span class="collection-tile-alert" aria-hidden="true">!</span>' : ''}
        <div class="collection-tile-level">Lvl ${progress.level}</div>
        <div class="collection-tile-name">${progress.neverPlanted ? '???' : resource ? resource.name : progress.resourceName}</div>
        <div class="collection-tile-exp">${progress.current}/${progress.max} exp</div>
        <div class="collection-tile-progress">
          <div class="collection-tile-progress-bar" style="width: ${pct}%"></div>
        </div>
      `;
      collectionListElement.append(item);
    });

    collectionListElement.querySelectorAll('.collection-tile-has-reward').forEach((card) => {
      card.addEventListener('click', () => {
        const resourceName = card.dataset.resource;
        if (resourceName && onCollectReward) {
          card.classList.remove('collection-tile-has-reward');
          card.querySelector('.collection-tile-alert')?.remove();
          onCollectReward(resourceName, card);
          renderCollection();
        }
      });
    });

    const hasAnyPending = plants.some((p) => (p.pendingReward ?? 0) > 0);
    updateCollectionAlerts(hasAnyPending);
  }

  document.addEventListener('profile:collection-open', renderCollection);

  // ---------- Панель управления складом (поиск + категории + сортировка) ----------
  function renderWarehouseControls() {
    const controls = document.createElement('div');
    controls.className = 'warehouse-controls';
    controls.innerHTML = `
      <div class="warehouse-toolbar">
        <div class="warehouse-search">
          <input class="warehouse-search-input" type="text" id="warehouse-search-input" placeholder="Поиск по складу" value="${escapeHtml(warehouseSearch)}" />
        </div>
        <div class="warehouse-sort-buttons" role="group" aria-label="Сортировка склада">
          <button class="warehouse-sort-btn" type="button" data-sort="name" aria-label="Сортировать по названию">
            <span class="warehouse-sort-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20">
                <path d="M2.5 16 6.5 4l4 12M4 11h5M13 5h4l-4 5h4" />
              </svg>
            </span>
            <span class="warehouse-sort-direction" aria-hidden="true">
              <svg viewBox="0 0 12 16">
                <path class="sort-arrow-up" d="m3 7 3-3 3 3M6 4v5" />
                <path class="sort-arrow-down" d="m3 9 3 3 3-3M6 12V7" />
              </svg>
            </span>
          </button>
          <button class="warehouse-sort-btn" type="button" data-sort="count" aria-label="Сортировать по количеству">
            <span class="warehouse-sort-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20">
                <path d="m10 2.5 7.5 4L10 10.5l-7.5-4 7.5-4ZM2.5 10 10 14l7.5-4M2.5 13.5 10 17.5l7.5-4" />
              </svg>
            </span>
            <span class="warehouse-sort-direction" aria-hidden="true">
              <svg viewBox="0 0 12 16">
                <path class="sort-arrow-up" d="m3 7 3-3 3 3M6 4v5" />
                <path class="sort-arrow-down" d="m3 9 3 3 3-3M6 12V7" />
              </svg>
            </span>
          </button>
          <button class="warehouse-sort-btn" type="button" data-sort="price" aria-label="Сортировать по цене">
            <span class="warehouse-sort-icon" aria-hidden="true">
              <svg viewBox="0 0 20 20">
                <circle cx="10" cy="10" r="8" />
                <path d="M8 15V5h3.5a2.5 2.5 0 0 1 0 5H8m0 0h5" />
              </svg>
            </span>
            <span class="warehouse-sort-direction" aria-hidden="true">
              <svg viewBox="0 0 12 16">
                <path class="sort-arrow-up" d="m3 7 3-3 3 3M6 4v5" />
                <path class="sort-arrow-down" d="m3 9 3 3 3-3M6 12V7" />
              </svg>
            </span>
          </button>
        </div>
      </div>
    `;
    warehouseListElement.append(controls);

    const searchInput = controls.querySelector('.warehouse-search-input');
    const sortButtons = controls.querySelectorAll('.warehouse-sort-btn');

    searchInput.addEventListener('input', (event) => {
      warehouseSearch = event.target.value;
      renderWarehouseCards();
    });

    // Предотвращаем перехват клавиш глобальным обработчиком управления персонажем
    searchInput.addEventListener('keydown', (event) => {
      event.stopPropagation();
    });

    sortButtons.forEach((button) => {
      button.addEventListener('click', (event) => {
        event.stopPropagation();
        const selectedSort = button.dataset.sort;
        if (!selectedSort || !['name', 'count', 'price'].includes(selectedSort)) {
          return;
        }

        if (selectedSort === warehouseSort) {
          warehouseSortDirection = warehouseSortDirection === 'asc' ? 'desc' : 'asc';
        } else {
          warehouseSort = selectedSort;
          warehouseSortDirection = selectedSort === 'name' ? 'asc' : 'desc';
        }

        try {
          localStorage.setItem('warehouseSort', warehouseSort);
          localStorage.setItem('warehouseSortDirection', warehouseSortDirection);
        } catch (_) {}
        updateWarehouseSortButtons(controls);
        renderWarehouseCards();
      });
    });

    updateWarehouseSortButtons(controls);
  }

  function updateWarehouseSortButtons(controls) {
    controls.querySelectorAll('.warehouse-sort-btn').forEach((button) => {
      const selected = button.dataset.sort === warehouseSort;
      const directionLabel = warehouseSortDirection === 'asc' ? 'по возрастанию' : 'по убыванию';
      const sortLabels = {
        name: { label: 'названию', ascending: 'А–Я', descending: 'Я–А' },
        count: { label: 'количеству', ascending: 'от меньшего к большему', descending: 'от большего к меньшему' },
        price: { label: 'цене', ascending: 'от меньшей к большей', descending: 'от большей к меньшей' },
      };
      const sort = sortLabels[button.dataset.sort];
      const nextDirection = selected
        ? warehouseSortDirection === 'asc' ? 'desc' : 'asc'
        : button.dataset.sort === 'name' ? 'asc' : 'desc';
      const tooltip = selected
        ? `Сортировка по ${sort.label}: ${directionLabel}. Нажмите, чтобы изменить порядок.`
        : `Сортировать по ${sort.label}: ${nextDirection === 'asc' ? sort.ascending : sort.descending}.`;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-pressed', String(selected));
      button.setAttribute('aria-label', tooltip);
      button.title = tooltip;
      const directionIcon = button.querySelector('.warehouse-sort-direction');
      directionIcon.classList.toggle('ascending', selected && warehouseSortDirection === 'asc');
      directionIcon.classList.toggle('descending', selected && warehouseSortDirection === 'desc');
    });
  }

  // ---------- Карточки склада ----------
  function renderWarehouseCards() {
    if (!warehouseListElement) {
      return;
    }

    // Найти или создать контейнер для карточек
    let cardsContainer = warehouseListElement.querySelector('.warehouse-cards-grid');
    if (!cardsContainer) {
      cardsContainer = document.createElement('div');
      cardsContainer.className = 'warehouse-cards-grid';
      warehouseListElement.append(cardsContainer);
    }

    // Очищаем только карточки, не трогая панель управления
    cardsContainer.innerHTML = '';

    const warehouseItems = _warehouse.filter((item) => item !== null);

    if (warehouseItems.length === 0) {
      cardsContainer.innerHTML = '<p style="color:#8aa18e; text-align:center; padding:20px;">Склад пуст</p>';
      return;
    }

    // Группируем одинаковые ресурсы
    const grouped = {};
    warehouseItems.forEach((item) => {
      if (!grouped[item.name]) {
        grouped[item.name] = { ...item };
      } else {
        grouped[item.name].count += item.count;
      }
    });

    // Преобразуем в массив для сортировки и фильтрации
    let entries = Object.entries(grouped);

    // Фильтрация по поиску
    const searchLower = warehouseSearch.trim().toLocaleLowerCase().replace(/ё/g, 'е');
    if (searchLower) {
      entries = entries.filter(([resourceName]) => {
        const resource = RESOURCES[resourceName];
        const name = (resource ? resource.name : resourceName)
          .toLocaleLowerCase()
          .replace(/ё/g, 'е');
        return name.includes(searchLower);
      });
    }

    if (entries.length === 0) {
      cardsContainer.innerHTML = `<div class="warehouse-empty" style="color:#8aa18e; text-align:center; padding:20px;">Ничего не найдено</div>`;
      return;
    }

    // Сортировка
    entries.sort((a, b) => {
      const [nameA, itemA] = a;
      const [nameB, itemB] = b;
      const resA = RESOURCES[nameA];
      const resB = RESOURCES[nameB];
      const priceA = resA ? getSellPrice(resA) : 0;
      const priceB = resB ? getSellPrice(resB) : 0;
      const direction = warehouseSortDirection === 'asc' ? 1 : -1;

      if (warehouseSort === 'count') {
        return (itemA.count - itemB.count) * direction;
      }
      if (warehouseSort === 'price') {
        return (priceA - priceB) * direction;
      }
      // 'name'
      const labelA = (resA ? resA.name : nameA).toLowerCase();
      const labelB = (resB ? resB.name : nameB).toLowerCase();
      return labelA.localeCompare(labelB) * direction;
    });

    // Найти первый индекс ресурса в несортированном warehouse
    function findFirstIndex(resourceName) {
      return _warehouse.findIndex((w) => w && w.name === resourceName);
    }

    entries.forEach(([resourceName, item]) => {
      const resource = RESOURCES[resourceName];
      const name = resource ? resource.name : item.name;
      const image = resource && resource.image ? resource.image : '';
      const sellPrice = resource ? getSellPrice(resource) : 0;
      const isOpen = openSellCard === resourceName;

      const card = document.createElement('div');
      card.className = `warehouse-card ${isOpen ? 'sell-open' : ''}`;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `${name}: ${item.count} шт., ${sellPrice} ₽ за шт.`);

      card.innerHTML = `
        <div class="warehouse-card-image">
          ${image ? `<img src="${image}" class="warehouse-card-icon" alt="${name}" aria-hidden="true" />` : `<span class="warehouse-card-icon seed-${resourceName}" aria-hidden="true"></span>`}
        </div>
        <div class="warehouse-card-info">
          <div class="warehouse-card-name">${name}</div>
          <div class="warehouse-card-count">В наличии: ${item.count}</div>
          <div class="warehouse-card-price">${sellPrice} ₽ за шт.</div>
        </div>
        <div class="warehouse-sell-panel">
          <div class="warehouse-sell-controls">
            <button class="warehouse-sell-minus" type="button">−</button>
            <input class="warehouse-sell-input" type="number" min="1" max="${item.count}" value="1" />
            <button class="warehouse-sell-plus" type="button">+</button>
          </div>
          <div class="warehouse-sell-total-row">
            <span class="warehouse-sell-total-label">Итого:</span>
            <span class="warehouse-sell-total">${sellPrice} ₽</span>
          </div>
          <button class="warehouse-sell-button" type="button">Продать</button>
        </div>
      `;

      const sellInput = card.querySelector('.warehouse-sell-input');
      const sellMinus = card.querySelector('.warehouse-sell-minus');
      const sellPlus = card.querySelector('.warehouse-sell-plus');
      const sellButton = card.querySelector('.warehouse-sell-button');

      // Открыть/закрыть панель продажи при клике на карточку
      card.addEventListener('click', (event) => {
        // Игнорируем клики по внутренним элементам управления
        if (event.target.closest('.warehouse-sell-panel')) {
          return;
        }
        if (openSellCard === resourceName) {
          closeSellPanel();
        } else {
          closeSellPanel();
          openSellCard = resourceName;
        }
        renderWarehouseCards();
      });

      // Минус
      sellMinus.addEventListener('click', (event) => {
        event.stopPropagation();
        let val = parseInt(sellInput.value, 10) || 1;
        if (val > 1) {
          val -= 1;
          sellInput.value = String(val);
          updateSellTotal(card, resource, val);
        }
      });

      // Плюс
      sellPlus.addEventListener('click', (event) => {
        event.stopPropagation();
        let val = parseInt(sellInput.value, 10) || 1;
        if (val < item.count) {
          val += 1;
          sellInput.value = String(val);
          updateSellTotal(card, resource, val);
        }
      });

      // Ввод с клавиатуры
      sellInput.addEventListener('input', (event) => {
        event.stopPropagation();
        let val = parseInt(sellInput.value, 10) || 1;
        if (val < 1) val = 1;
        if (val > item.count) val = item.count;
        sellInput.value = String(val);
        updateSellTotal(card, resource, val);
      });

      sellInput.addEventListener('keydown', (event) => {
        event.stopPropagation();
        if (event.code === 'Enter') {
          event.preventDefault();
          sellButton.click();
        }
      });

      // Продать
      sellButton.addEventListener('click', (event) => {
        event.stopPropagation();
        const count = parseInt(sellInput.value, 10) || 1;
        if (onSellWarehouse) {
          const success = onSellWarehouse(findFirstIndex(resourceName), count);
          if (success) {
            closeSellPanel();
            renderWarehouseCards();
            refreshShopStock();
          }
        }
      });

      // Focus на инпут при открытии панели
      if (isOpen) {
        requestAnimationFrame(() => sellInput.focus());
      }

      cardsContainer.append(card);
    });
  }

  // renderWarehouse — точка входа: рендерит contrôles один раз, карточки — всегда
  function renderWarehouse() {
    if (!warehouseListElement) {
      return;
    }

    // Рендерим панель управления только один раз (она persistent)
    if (!warehouseListElement.querySelector('.warehouse-controls')) {
      renderWarehouseControls();
    }

    renderWarehouseCards();
  }

  function updateCollectionAlerts(show) {
    collectionTabAlert.style.display = show ? 'inline-flex' : 'none';
    profileCollectionTabAlert.style.display = show ? 'inline-flex' : 'none';
    collectionTabButton?.setAttribute(
      'aria-label',
      show ? 'Коллекция, есть не собранные награды' : 'Коллекция',
    );
    profileCollectionTabButton?.setAttribute(
      'aria-label',
      show ? 'Коллекция, есть не собранные награды' : 'Коллекция',
    );
    profileButtonAlert.style.display = show ? 'block' : 'none';
    profileButton.setAttribute(
      'aria-label',
      show
        ? 'Открыть профиль персонажа, есть не собранные награды в коллекции'
        : 'Открыть профиль персонажа',
    );
  }


  // Инициализировать значок вкладки коллекции при загрузке
  const hasAnyPending = getAllPlantProgress().some((p) => (p.pendingReward ?? 0) > 0);
  updateCollectionAlerts(hasAnyPending);

  function refreshShopStock() {
    if (selectedResource && onGetWarehouseCount && previewStock) {
      previewStock.textContent = `${onGetWarehouseCount(selectedResource)}`;
    }
    if (selectedResource && buyButton) {
      const resource = RESOURCES[selectedResource];
      if (resource && isResourceAvailable(resource, playerLevel)) {
        buyButton.disabled = _getMoney() < resource.buyPrice;
      }
    }
  }

  // Гарантировать, что диалог не остаётся открытым после перезагрузки страницы
  if (dialog.open) {
    dialog.close();
    backdrop.classList.remove('visible');
  }

  return { render: renderInventory, renderCollection, renderWarehouse, updateCollectionAlerts, setSelectedPlantForPlanting, refreshShopStock, setLastPlantedResource, setPlayerLevel };
}
