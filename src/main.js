import { CROP, GAME } from './constants.js';
import { LEVELS, calculateLevel } from './levels.js';
import {
  plantCollection,
  addExperienceToPlant,
  collectPendingPlantReward,
  getAllPlantProgress,
  markPlantPlanted,
} from './plantCollection.js';
import {
  bindDragDrop,
  createInventoryUI,
  isDragClickSuppressed,
} from './ui.js';
import { RESOURCES, getSellPrice } from './resources.js';
import { createFarmGrid } from './world/grid.js';
import {
  loadSavedGame,
  saveGame as savePersistedGame,
  SAVE_VERSION,
  normalizeSavedItem,
  exportSaveGame,
  importSaveGame,
} from './systems/save.js';
import { createEconomy } from './systems/economy.js';
import { createNotificationCenter } from './notifications.js';
import { createOrdersUI } from './orders.js';
import {
  canCompleteOrder,
  createReplacementOrder,
  deliverOrderItems,
  getOrderSignature,
  normalizeOrders,
  ORDER_BOARD_REFRESH_MS,
  ORDER_COOLDOWN_MS,
  RECENT_ORDER_HISTORY_LIMIT,
} from './systems/orders.js';
import './style.css';

// ---------- DOM ----------
const notifications = createNotificationCenter();
const farmGrid = document.querySelector('#farm-grid');
const farmStage = document.querySelector('.farm-stage');
const playerElement = document.querySelector('#player');
const inventoryDialog = document.querySelector('#inventory-dialog');
const coordinatesElement = document.querySelector('#coordinates');
const hotbarElement = document.querySelector('#hotbar');
const moneyElement = document.querySelector('#money-value');
const levelElement = document.querySelector('#level-value');
const experienceElement = document.querySelector('#experience-value');
const cropTooltip = document.querySelector('#crop-tooltip');
const ordersDialog = document.querySelector('#orders-dialog');
const ordersBackdrop = document.querySelector('#orders-backdrop');
const orderCardsElement = document.querySelector('#order-cards');
const ordersButton = document.querySelector('#orders-button');
const avatarButton = document.querySelector('#avatar-button');
const profileDialog = document.querySelector('#profile-dialog');
const profileCloseButton = document.querySelector('#profile-close-button');
const profilePlayTimeElement = document.querySelector('#profile-stat-play-time');
const profileHarvestedElement = document.querySelector('#profile-stat-harvested');
const profileEarnedMoneyElement = document.querySelector('#profile-stat-earned-money');
const profileCompletedOrdersElement = document.querySelector('#profile-stat-completed-orders');
const profileTabs = document.querySelectorAll('[data-profile-tab]');
const profileSections = document.querySelectorAll('[data-profile-section]');
const isInventoryOpen = () => inventoryDialog.open
  || Boolean(document.querySelector('.inventory-section-dialog[open]'));

const toolCellElement = document.querySelector('#tool-cell');
const toolCellIcon = document.querySelector('#tool-cell-icon');
const toolCellShortcut = document.querySelector('#tool-cell-shortcut');
const roseMenu = document.querySelector('#rose-menu');
const roseCenter = document.querySelector('#rose-center');
const roseItems = document.querySelectorAll('.rose-item');

const plantingTooltip = document.createElement('div');
plantingTooltip.id = 'planting-tooltip';
plantingTooltip.style.position = 'fixed';
plantingTooltip.style.zIndex = '50';
plantingTooltip.style.pointerEvents = 'none';
plantingTooltip.style.display = 'none';
plantingTooltip.style.padding = '4px 8px';
plantingTooltip.style.borderRadius = '6px';
plantingTooltip.style.background = 'rgba(29, 51, 40, 0.95)';
plantingTooltip.style.color = '#ffecad';
plantingTooltip.style.fontWeight = '800';
plantingTooltip.style.fontSize = '14px';
plantingTooltip.style.border = '1px solid #ffe08a';
plantingTooltip.style.boxShadow = '0 2px 8px rgba(0,0,0,0.6)';
document.body.append(plantingTooltip);

// ---------- Состояние ----------
let inventoryUI;
let ordersUI;

let money = GAME.initialMoney;
let playerExperience = 0;
let playerLevel = 1;
const pressedKeys = new Set();
const movementKeys = {
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'up',
  w: 'up',
  ArrowDown: 'down',
  s: 'down',
  ArrowLeft: 'left',
  a: 'left',
  ArrowRight: 'right',
  d: 'right',
};

function getMovement(event) {
  return movementKeys[event.code]
    || movementKeys[event.key]
    || movementKeys[event.key.toLowerCase()];
}

let playerX = GAME.playerStart.column;
let playerY = GAME.playerStart.row;
let highlightedPlot = null;
let previousFrameTime = 0;
let lastSaveTime = 0;
let lastCropTime = Date.now();
let lastVisibilityTime = Date.now();
let selectedSlot = 0;
let selectedPlantForPlanting = null;
let lastPlantedResource = null;
let isReplacingSave = false;
let gridOriginColumn = -Math.floor(40 / 2);
let gridOriginRow = -Math.floor(40 / 2);
let viewportColumns = GAME.columns;
let viewportRows = GAME.rows;
let hoveredPlot = null;
let isMouseDown = false;
let lastPlantedPlotKey = null;
let lastPlantTime = 0;
const PLANT_THROTTLE_MS = 60;
let eHeld = false;
let rHeld = false;
let lastHarvestTime = 0;
let lastEPlantTileKey = null;
let lastOrderTimerUpdate = 0;
const TILE_SIZE = 128;

// ---------- Инструменты (ячейка слева от пояса + меню "роза") ----------
let selectedTool = ''; // 'hoe' | 'shovel' | '' (пустые руки / рука)
let roseMenuHoveredTool = null;
const TOOL_ICONS = {
  hoe: `<img src="${new URL('./images/icon/hoe.png', import.meta.url).href}" class="tool-cell-img" alt="Мотыга" />`,
  shovel: `<img src="${new URL('./images/icon/shovel.png', import.meta.url).href}" class="tool-cell-img" alt="Лопата" />`,
  empty: `<img src="${new URL('./images/icon/hand.png', import.meta.url).href}" class="tool-cell-img" alt="Рука" />`,
};
const TOOL_LABELS = {
  hoe: 'Мотыга',
  shovel: 'Лопата',
  empty: 'Рука',
};

// ---------- Сохранения ----------
const savedGame = loadSavedGame();
if (savedGame) {
  if (Number.isFinite(savedGame.money)) {
    money = savedGame.money;
  }
  if (Number.isFinite(savedGame.experience)) {
    playerExperience = savedGame.experience;
  }
  playerLevel = calculateLevel(playerExperience);
  if (Number.isFinite(savedGame.playerX)) {
    playerX = savedGame.playerX;
  }
  if (Number.isFinite(savedGame.playerY)) {
    playerY = savedGame.playerY;
  }
  if (
    Number.isInteger(savedGame.selectedSlot)
    && savedGame.selectedSlot >= 0
    && savedGame.selectedSlot <= 9
  ) {
    selectedSlot = savedGame.selectedSlot;
  }
  if (savedGame.selectedTool === 'hoe' || savedGame.selectedTool === 'shovel') {
    selectedTool = savedGame.selectedTool;
  }
  if (savedGame.plantCollection && typeof savedGame.plantCollection === 'object') {
    Object.assign(plantCollection, savedGame.plantCollection);
  }
}

const inventory = Array(GAME.inventorySlots).fill(null);
const hotbar = Array(GAME.inventorySlots).fill(null);
const warehouse = [];

if (Array.isArray(savedGame?.inventory)) {
  inventory.splice(
    0,
    inventory.length,
    ...savedGame.inventory.slice(0, GAME.inventorySlots).map(normalizeSavedItem),
  );
  while (inventory.length < GAME.inventorySlots) inventory.push(null);
}

if (Array.isArray(savedGame?.belt)) {
  hotbar.fill(null);
  savedGame.belt.slice(0, GAME.inventorySlots).forEach((item, index) => {
    hotbar[index] = normalizeSavedItem(item);
  });
}

if (Array.isArray(savedGame?.warehouse)) {
  warehouse.push(
    ...savedGame.warehouse
      .map(normalizeSavedItem)
      .filter((item) => item !== null),
  );
}

const savedStatistics = savedGame?.statistics ?? {};
const statistics = {
  playTimeMs: Number.isFinite(savedStatistics.playTimeMs)
    ? Math.max(0, savedStatistics.playTimeMs)
    : 0,
  harvestedCrops: Number.isFinite(savedStatistics.harvestedCrops)
    ? Math.max(0, Math.floor(savedStatistics.harvestedCrops))
    : 0,
  earnedMoney: Number.isFinite(savedStatistics.earnedMoney)
    ? Math.max(0, savedStatistics.earnedMoney)
    : 0,
  completedOrders: Number.isFinite(savedStatistics.completedOrders)
    ? Math.max(0, Math.floor(savedStatistics.completedOrders))
    : 0,
};

const recentOrderSignatures = Array.isArray(savedGame?.recentOrderSignatures)
  ? savedGame.recentOrderSignatures.filter((signature) => typeof signature === 'string')
    .slice(-RECENT_ORDER_HISTORY_LIMIT)
  : [];
const orders = normalizeOrders(
  savedGame?.orders,
  playerLevel,
  RESOURCES,
  recentOrderSignatures,
);
let orderBoardRefreshAt = Number.isFinite(savedGame?.orderBoardRefreshAt)
  && savedGame.orderBoardRefreshAt > 0
  ? savedGame.orderBoardRefreshAt
  : Date.now() + ORDER_BOARD_REFRESH_MS;

function rememberOrder(order) {
  if (!order || order.items.length === 0) {
    return;
  }
  const signature = getOrderSignature(order);
  if (!recentOrderSignatures.includes(signature)) {
    recentOrderSignatures.push(signature);
  }
  recentOrderSignatures.splice(
    0,
    Math.max(0, recentOrderSignatures.length - RECENT_ORDER_HISTORY_LIMIT),
  );
}

orders.forEach(rememberOrder);

// ---------- Экономика ----------
const economy = createEconomy({
  RESOURCES,
  getSellPrice,
  inventory,
  hotbar,
  warehouse,
  GAME,
  getMoney: () => money,
  setMoney: (newMoney) => {
    money = newMoney;
    moneyElement.textContent = Number.isInteger(money)
      ? String(money)
      : money.toFixed(1);
  },
  onSave: persistSave,
  renderInventory,
  refreshShopStock: () => inventoryUI.refreshShopStock(),
});

// ---------- Мир (грядки) ----------
const grid = createFarmGrid({
  farmGridElement: farmGrid,
  TILE_SIZE,
  gridOriginColumn,
  gridOriginRow,
  RESOURCES,
  savedPlots: savedGame?.plots,
  worldSeed: savedGame?.worldSeed,
  onMoneyChange: (newMoney) => {
    money = newMoney;
    moneyElement.textContent = Number.isInteger(money)
      ? String(money)
      : money.toFixed(1);
  },
  onSave: persistSave,
  onAddExperience: (resourceName) => {
    addExperience(resourceName);
  },
  onAddPlantExperience: (resourceName) => {
    addPlantExperience(resourceName);
  },
  renderInventory,
  getSellPrice,
  showHarvestNotification: (resourceName, amount) => {
    showHarvestNotification(resourceName, amount);
  },
  onPlotClick: (plot) => {
    handlePlotClick(plot);
  },
  onPlotMouseEnter: (plot) => {
    hoveredPlot = plot;
    if (selectedTool === 'shovel' && !plot.crop) {
      plot.element.classList.add('cursor-can-remove');
    }
  },
  onPlotMouseLeave: () => {
    const leavingPlot = hoveredPlot;
    hoveredPlot = null;
    cropTooltip.style.display = 'none';
    if (leavingPlot) {
      leavingPlot.element.classList.remove('cursor-can-remove');
    }
    grid.getTileElements().forEach((tile) => {
      tile.classList.remove('cursor-can-remove');
    });
  },
});

  // Применить рост за время, пока игра была закрыта (офлайн-рост)
  const savedAt = savedGame?.savedAt;
  if (Number.isFinite(savedAt)) {
    const offlineMs = Date.now() - savedAt;
    const maxOfflineMs = 7 * 24 * 60 * 60 * 1000; // не более недели простоя за раз
    const applyMs = Math.min(Math.max(offlineMs, 0), maxOfflineMs);
    if (applyMs > 0) {
      grid.updateCrops(applyMs);
      persistSave();
    }
    lastCropTime = Date.now();
    lastVisibilityTime = Date.now();
  }

// ---------- Сохранение ----------
function persistSave() {
  if (isReplacingSave) {
    return;
  }

  const serialisablePlots = {};
  grid.getAllPlots().forEach((plot, key) => {
    serialisablePlots[key] = {
      isTilled: plot.isTilled,
      crop: plot.crop
        ? {
          resourceName: plot.crop.resourceName || 'wheat',
          elapsedMs: plot.crop.elapsedMs,
          stage: plot.crop.stage,
        }
        : null,
    };
  });

  savePersistedGame({
    version: SAVE_VERSION,
    savedAt: Date.now(),
    money,
    experience: playerExperience,
    level: playerLevel,
    plantCollection,
    playerX,
    playerY,
    selectedSlot,
    selectedTool,
    inventory,
    belt: hotbar,
    warehouse,
    orders,
    orderBoardRefreshAt,
    recentOrderSignatures,
    statistics,
    plots: serialisablePlots,
    worldSeed: grid.getWorldSeed(),
  });
}

// ---------- Уровень / опыт ----------
function addExperience(resourceName) {
  const resource = RESOURCES[resourceName];
  const amount = resource?.experience ?? GAME.experiencePerHarvest;
  addExperiencePoints(amount);
}

function addExperiencePoints(amount, shouldPersist = true) {
  playerExperience += amount;

  const newLevel = calculateLevel(playerExperience);
  if (newLevel > playerLevel) {
    playerLevel = newLevel;
    inventoryUI.setPlayerLevel(playerLevel);
    ordersUI?.render();
    notifications.show({
      title: 'Новый уровень персонажа',
      message: `Теперь у вас ${playerLevel}-й уровень`,
      icon: '★',
    });
  }

  renderLevel();
  if (shouldPersist) {
    persistSave();
  }
}

function renderLevel() {
  if (levelElement) {
    levelElement.textContent = String(playerLevel);
  }
  if (experienceElement) {
    const currentExp = playerLevel > 1
      ? playerExperience - LEVELS[playerLevel - 2].cumulative
      : playerExperience;
    const maxExp = LEVELS[playerLevel - 1]?.need ?? 0;
    experienceElement.textContent = `${Math.max(0, currentExp)}/${maxExp}`;
  }
}

function renderStatistics() {
  const totalSeconds = Math.floor(statistics.playTimeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (profilePlayTimeElement) {
    profilePlayTimeElement.textContent = [
      String(hours).padStart(2, '0'),
      String(minutes).padStart(2, '0'),
      String(seconds).padStart(2, '0'),
    ].join(':');
  }
  if (profileHarvestedElement) {
    profileHarvestedElement.textContent = statistics.harvestedCrops.toLocaleString('ru-RU');
  }
  if (profileEarnedMoneyElement) {
    profileEarnedMoneyElement.textContent = statistics.earnedMoney.toLocaleString('ru-RU');
  }
  if (profileCompletedOrdersElement) {
    profileCompletedOrdersElement.textContent = statistics.completedOrders.toLocaleString('ru-RU');
  }
}

function recordMoneyEarned(amount) {
  if (!Number.isFinite(amount) || amount <= 0) {
    return;
  }
  statistics.earnedMoney += amount;
  renderStatistics();
  persistSave();
}

function addPlantExperience(resourceName) {
  const previousLevel = plantCollection[resourceName]?.level ?? 1;
  const result = addExperienceToPlant(resourceName);
  if (result.newLevel > previousLevel) {
    const resource = RESOURCES[resourceName];
    notifications.show({
      title: 'Новый уровень коллекции',
      message: `${resource?.name ?? resourceName} — уровень ${result.newLevel}`,
      image: resource?.image ?? '',
      icon: '🌱',
    });
  }
  persistSave();
  inventoryUI.updateCollectionAlerts(
    getAllPlantProgress().some((p) => (p.pendingReward ?? 0) > 0),
  );
}

// ---------- Посадка ----------
function selectPlantForPlanting(resourceName) {
  selectedPlantForPlanting = resourceName;
  inventoryUI.setSelectedPlantForPlanting(resourceName);
  // Сброс инструмента R на «руку» при выборе растения для посадки
  selectedTool = '';
  renderToolCell();
}

function collectPlantReward(resourceName, cardElement) {
  const amount = economy.collectPlantReward(
    resourceName,
    collectPendingPlantReward,
    getAllPlantProgress,
    inventoryUI.updateCollectionAlerts,
  );

  if (amount > 0) {
    recordMoneyEarned(amount);
    const resource = RESOURCES[resourceName];
    notifications.show({
      title: 'Награда коллекции',
      message: resource?.name ?? resourceName,
      detail: `+${amount} ₽`,
      image: resource?.image ?? '',
      icon: '₽',
    });
    showFloatingMoneyText(amount, cardElement);
    inventoryUI.refreshShopStock();
  }

  moneyElement.textContent = Number.isInteger(money)
    ? String(money)
    : money.toFixed(1);

  return amount;
}

function showFloatingMoneyText(amount, cardElement) {
  const el = document.createElement('div');
  el.className = 'floating-money-text';
  el.innerHTML = `<span class="floating-money-coin" aria-hidden="true">₽</span> ${amount}`;
  document.body.append(el);

  if (cardElement) {
    const rect = cardElement.getBoundingClientRect();
    el.style.left = `${rect.left + rect.width / 2}px`;
    el.style.top = `${rect.top}px`;
    el.style.transform = 'translateX(-50%)';
  } else {
    el.style.left = '50%';
    el.style.top = '130px';
    el.style.transform = 'translateX(-50%)';
  }

  let progress = 0;
  const duration = 1800;
  const start = performance.now();

  function tick(now) {
    progress = (now - start) / duration;
    if (progress > 1) progress = 1;

    const lift = progress * 50;
    el.style.transform = `translateX(-50%) translateY(${-lift}px)`;
    el.style.opacity = String(1 - progress);

    if (progress < 1) {
      requestAnimationFrame(tick);
    } else {
      el.remove();
    }
  }

  requestAnimationFrame(tick);
}

function showHarvestNotification(resourceName, amount) {
  const resource = RESOURCES[resourceName];
  if (!resource) {
    return;
  }
  notifications.show({
    title: 'Урожай собран',
    image: resource.image ?? '',
    icon: '🌾',
    stack: {
      key: `harvest:${resourceName}`,
      format: (count) => ({
        message: count > 1
          ? `${resource.name} × ${count}`
          : resource.name,
        detail: `+${amount * count} exp`,
      }),
    },
  });
}

// ---------- Позиция игрока ----------
function getPlayerTilePosition() {
  const playerRect = playerElement.getBoundingClientRect();
  const gridRect = farmGrid.getBoundingClientRect();
  const playerCenterX = playerRect.left + playerRect.width / 2;
  const playerCenterY = playerRect.top + playerRect.height / 2;
  const localColumn = Math.floor((playerCenterX - gridRect.left) / TILE_SIZE);
  const localRow = Math.floor((playerCenterY - gridRect.top) / TILE_SIZE);

  return {
    localColumn,
    localRow,
    column: gridOriginColumn + localColumn,
    row: gridOriginRow + localRow,
  };
}

// ---------- Инвентарь / предметы ----------
function renderInventory() {
  renderHotbar();
  inventoryUI.render(inventory);
  inventoryUI.renderWarehouse();
  ordersUI?.render();
}

function createNextOrder(urgent = false, now = Date.now()) {
  const order = createReplacementOrder(
    playerLevel,
    RESOURCES,
    recentOrderSignatures,
    urgent,
    now,
  );
  if (!order) {
    throw new Error('Не удалось создать заказ: для текущего уровня нет доступных ресурсов.');
  }
  rememberOrder(order);
  return order;
}

function updateOrders(now = Date.now()) {
  const replacedSlots = new Set();
  orders.forEach((order, index) => {
    if (order.cooldownUntil && order.cooldownUntil <= now) {
      orders[index] = createNextOrder(false, now);
      replacedSlots.add(index);
    } else if (order.urgent && order.expiresAt <= now) {
      orders[index] = createNextOrder(false, now);
      replacedSlots.add(index);
    }
  });

  if (orderBoardRefreshAt <= now) {
    const activeUrgentOrder = orders.some((order) => (
      order.urgent && order.expiresAt > now && !order.cooldownUntil
    ));
    let urgentAssigned = activeUrgentOrder;
    orders.forEach((order, index) => {
      if (order.cooldownUntil || replacedSlots.has(index)) {
        return;
      }
      const makeUrgent = !urgentAssigned;
      orders[index] = createNextOrder(makeUrgent, now);
      if (makeUrgent) {
        urgentAssigned = true;
      }
    });
    orderBoardRefreshAt += (
      Math.floor((now - orderBoardRefreshAt) / ORDER_BOARD_REFRESH_MS) + 1
    ) * ORDER_BOARD_REFRESH_MS;
    replacedSlots.clear();
    ordersUI?.render();
    persistSave();
    return;
  }

  if (replacedSlots.size > 0) {
    ordersUI?.render();
    persistSave();
  }
}

function completeOrder(orderId) {
  const orderIndex = orders.findIndex((entry) => entry.id === orderId);
  const order = orders[orderIndex];
  if (!order || order.cooldownUntil || !canCompleteOrder(order, warehouse)) {
    return;
  }

  if (!deliverOrderItems(order, warehouse)) {
    return;
  }

  money += order.rewardMoney;
  moneyElement.textContent = Number.isInteger(money) ? String(money) : money.toFixed(1);
  statistics.earnedMoney += order.rewardMoney;
  statistics.completedOrders += 1;
  renderStatistics();
  addExperiencePoints(order.rewardExperience, false);
  orders[orderIndex] = {
    ...order,
    urgent: false,
    expiresAt: null,
    cooldownUntil: Date.now() + ORDER_COOLDOWN_MS,
  };

  renderInventory();
  inventoryUI.refreshShopStock();
  persistSave();
  notifications.show({
    title: 'Заказ сдан',
    message: `+${order.rewardMoney} ₽ и +${order.rewardExperience} опыта`,
    icon: '★',
  });
}

function addResourceToWarehouse(resourceName) {
  const added = economy.addResourceToWarehouse(resourceName);
  if (added) {
    statistics.harvestedCrops += 1;
    renderStatistics();
  }
  return added;
}

function sellWarehouseItem(index, count = 1) {
  const item = warehouse[index];
  const result = economy.sellWarehouseItem(index, money, count);
  if (result.success) {
    money = result.money;
    recordMoneyEarned(result.totalPrice);
    moneyElement.textContent = Number.isInteger(money)
      ? String(money)
      : money.toFixed(1);
    const resource = item ? RESOURCES[item.name] : null;
    notifications.show({
      title: 'Продажа в магазине',
      message: `${resource?.name ?? item?.name ?? 'Ресурс'} × ${result.soldCount}`,
      detail: `+${result.totalPrice} ₽`,
      image: resource?.image ?? '',
      icon: '₽',
    });
  }
  return result.success;
}

function moveItem(sourceLocation, sourceIndex, destinationLocation, destinationIndex) {
  return economy.moveItem(
    sourceLocation,
    sourceIndex,
    destinationLocation,
    destinationIndex,
  );
}

// ---------- Горячая панель ----------
function createHotbar() {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];

  keys.forEach((key, slotIndex) => {
    const slot = document.createElement('button');
    slot.type = 'button';
    slot.className = `hotbar-slot${slotIndex === selectedSlot ? ' active' : ''}`;
    slot.dataset.key = key;
    slot.addEventListener('click', () => {
      if (!isDragClickSuppressed()) {
        selectHotbarSlot(slotIndex);
      }
    });
    bindDragDrop(slot, 'belt', slotIndex, moveItem);
    hotbarElement.append(slot);
  });
}

function renderHotbar() {
  hotbar.forEach((item, index) => {
    const slot = hotbarElement.children[index];
    const key = index === 9 ? '0' : String(index + 1);
    slot.classList.toggle('empty', !item);
    slot.draggable = Boolean(item);
    if (!item) {
      slot.innerHTML = `<span class="hotbar-key">${key}</span>`;
      slot.setAttribute('aria-label', `Пустая ячейка пояса ${index + 1}`);
      return;
    }

    // Мотыга убрана из предметов пояса — не отрисовываем её как семя/предмет
    if (item.name === 'hoe') {
      slot.innerHTML = `<span class="hotbar-key">${key}</span>`;
      slot.setAttribute('aria-label', `Пустая ячейка пояса ${index + 1}`);
      return;
    }

    const resource = RESOURCES[item.name];
    slot.innerHTML = `
      <span class="hotbar-key">${key}</span>
      ${resource && resource.image
        ? `<img src="${resource.image}" class="seed-icon" alt="${resource.name}" aria-hidden="true" />`
        : `<span class="seed-icon seed-${item.name}" aria-hidden="true"></span>`}
      <span class="hotbar-count">×${item.count}</span>
    `;
    slot.setAttribute('aria-label', `${RESOURCES[item.name]?.name ?? item.name}: ${item.count}`);
  });
}

// ---------- Инструменты / Ячейка инструментов / Меню "роза" ----------
function renderToolCell() {
  const tool = selectedTool;
  const isRealTool = tool === 'hoe' || tool === 'shovel';
  toolCellElement.classList.toggle('tool-cell-active', isRealTool);
  toolCellIcon.innerHTML = TOOL_ICONS[tool] ?? TOOL_ICONS.empty ?? '';
  toolCellShortcut.textContent = 'R';

  const centerLabel = TOOL_LABELS[tool] ?? 'Инструменты';
  roseCenter.setAttribute('aria-label', centerLabel);

  roseItems.forEach((item) => {
    const isActive = item.dataset.tool === tool;
    item.classList.toggle('selected', isActive);
    item.style.filter = isActive ? 'drop-shadow(0 0 10px #ffe08a)' : '';
  });
}

function openRoseMenu() {
  if (roseMenu.open) return;
  roseMenu.showModal();
  renderToolCell();
}

function closeRoseMenu() {
  if (!roseMenu.open) return;
  roseMenu.close();
  roseMenuHoveredTool = null;
  renderToolCell();
}

function selectTool(toolName) {
  if (toolName === selectedTool) {
    closeRoseMenu();
    return;
  }
  selectedTool = toolName;
  closeRoseMenu();
  renderToolCell();
  persistSave();
}

function cycleToolCell() {
  const tools = ['hoe', 'shovel', ''];
  const currentIndex = tools.indexOf(selectedTool);
  const nextIndex = (currentIndex + 1) % tools.length;
  selectTool(tools[nextIndex]);
}

function getSelectedTool() {
  return selectedTool;
}

function isToolCellActive() {
  return Boolean(selectedTool);
}

// ---------- Лопата: удаление пустых грядок ----------
function removePlotUnderPlayer() {
  const tilePosition = getPlayerTilePosition();
  const plot = grid.getPlot(tilePosition.column, tilePosition.row);
  if (!plot) {
    return false;
  }
  if (plot.isTilled || plot.crop) {
    return false;
  }
  const result = grid.removePlot(tilePosition.column, tilePosition.row);
  if (result) {
    hoveredPlot = null;
    cropTooltip.style.display = 'none';
    updateInteractionTarget();
  }
  return result;
}


function selectHotbarSlot(slotIndex) {
  selectedSlot = slotIndex;
  hotbarElement.querySelectorAll('.hotbar-slot').forEach((slot, index) => {
    slot.classList.toggle('active', index === slotIndex);
  });
  persistSave();
}

function onHotbarWheel(event) {
  event.preventDefault();
  const step = event.deltaY > 0 ? 1 : -1;
  let nextIndex = selectedSlot + step;
  if (nextIndex < 0) nextIndex = GAME.inventorySlots - 1;
  if (nextIndex >= GAME.inventorySlots) nextIndex = 0;
  selectHotbarSlot(nextIndex);
}

// ---------- Взаимодействие с грядкой ----------
function handlePlotClick(plot) {
  const tilePosition = getPlayerTilePosition();
  const result = grid.handlePlotClick(
    plot,
    tilePosition.column,
    tilePosition.row,
    selectedPlantForPlanting,
    money,
    addResourceToWarehouse,
    playerLevel,
  );
  if (result.money !== undefined) {
    money = result.money;
    moneyElement.textContent = Number.isInteger(money)
      ? String(money)
      : money.toFixed(1);
  }
  if (result.success && selectedPlantForPlanting) {
    showPlantPurchaseNotification(selectedPlantForPlanting);
    lastPlantedResource = selectedPlantForPlanting;
    inventoryUI.setLastPlantedResource(lastPlantedResource);
    markPlantPlanted(selectedPlantForPlanting);
  }
  return result;
}

function plantAtHighlightedPlot() {
  if (!selectedPlantForPlanting || selectedTool) {
    return false;
  }

  const resource = RESOURCES[selectedPlantForPlanting];
  if (!resource || playerLevel < resource.unlockLevel || money < resource.buyPrice) {
    return false;
  }

  const tilePosition = getPlayerTilePosition();
  const tileKey = `${tilePosition.column},${tilePosition.row}`;
  if (tileKey === lastEPlantTileKey) {
    return null;
  }
  lastEPlantTileKey = tileKey;

  const plot = grid.getPlot(tilePosition.column, tilePosition.row);
  if (!plot || !plot.isTilled || plot.crop) {
    return null;
  }

  return handlePlotClick(plot).success;
}

function showPlantPurchaseNotification(resourceName) {
  const resource = RESOURCES[resourceName];
  if (!resource) {
    return;
  }
  notifications.show({
    title: 'Покупка в магазине',
    image: resource.image ?? '',
    icon: '₽',
    stack: {
      key: `plant-purchase:${resourceName}`,
      format: (count) => ({
        message: count > 1
          ? `Посадка: ${resource.name} × ${count}`
          : `Посадка: ${resource.name}`,
        detail: `−${resource.buyPrice * count} ₽`,
      }),
    },
  });
}

function updateInteractionTarget() {
  const tilePosition = getPlayerTilePosition();
  const plotUnderPlayer = grid.getPlot(tilePosition.column, tilePosition.row);
  const isToolSelected = selectedTool === 'hoe' || selectedTool === 'shovel';

  tileSelection.style.left = `${tilePosition.localColumn * TILE_SIZE}px`;
  tileSelection.style.top = `${tilePosition.localRow * TILE_SIZE}px`;

  if (plotUnderPlayer || isToolSelected) {
    tileSelection.classList.add('visible');
  } else {
    tileSelection.classList.remove('visible');
  }

  const nearestPlot = getNearestPlot();
  highlightedPlot?.element.classList.remove('interactable');
  highlightedPlot = nearestPlot;
}

function getNearestPlot() {
  let nearestPlot = null;
  const playerRect = playerElement.getBoundingClientRect();
  const playerCenterX = playerRect.left + playerRect.width / 2;
  const playerCenterY = playerRect.top + playerRect.height / 2;
  const tileWidth = TILE_SIZE;
  const tileHeight = TILE_SIZE;
  let nearestDistance = Math.max(tileWidth, tileHeight) * 0.75;

  grid.getAllPlots().forEach((plot) => {
    const plotRect = plot.element.getBoundingClientRect();
    const plotCenterX = plotRect.left + plotRect.width / 2;
    const plotCenterY = plotRect.top + plotRect.height / 2;
    const distance = Math.hypot(playerCenterX - plotCenterX, playerCenterY - plotCenterY);

    if (distance <= nearestDistance) {
      nearestDistance = distance;
      nearestPlot = plot;
    }
  });

  return nearestPlot;
}

function interactWithSelectedPlot() {
  const plot = getSelectedPlot();
  if (!plot?.crop || !grid.isCropReady(plot)) {
    return false;
  }

  grid.harvestPlot(plot, GAME.inventoryStackSize, addResourceToWarehouse);
  return true;
}

function getSelectedPlot() {
  const tilePosition = getPlayerTilePosition();
  return grid.getPlot(tilePosition.column, tilePosition.row);
}

function createPlotUnderPlayer() {
  const tilePosition = getPlayerTilePosition();
  const column = tilePosition.column;
  const row = tilePosition.row;

  grid.createPlotUnderPlayer(
    column,
    row,
    GAME.coordinateMin,
    GAME.coordinateMax,
  );
  updateInteractionTarget();
}

// ---------- Рост ----------
function updateCrops(deltaMs) {
  grid.updateCrops(deltaMs);
}

// ---------- Игрок / камера ----------
function updatePlayer(deltaSeconds) {
  let deltaX = Number(pressedKeys.has('right')) - Number(pressedKeys.has('left'));
  let deltaY = Number(pressedKeys.has('down')) - Number(pressedKeys.has('up'));
  const isMoving = deltaX !== 0 || deltaY !== 0;

  if (isMoving) {
    const length = Math.hypot(deltaX, deltaY);
    deltaX /= length;
    deltaY /= length;
    playerX += deltaX * GAME.playerSpeed * deltaSeconds;
    playerY += deltaY * GAME.playerSpeed * deltaSeconds;
  }

  playerX = Math.max(GAME.coordinateMin + 0.3, Math.min(GAME.coordinateMax + 0.7, playerX));
  playerY = Math.max(GAME.coordinateMin + 0.3, Math.min(GAME.coordinateMax + 0.7, playerY));

  playerElement.style.left = `${(playerX - gridOriginColumn + 0.5) * TILE_SIZE}px`;
  playerElement.style.top = `${(playerY - gridOriginRow + 0.5) * TILE_SIZE}px`;
  playerElement.classList.toggle('is-walking', isMoving);
  if (isMoving) {
    let direction;
    if (Math.abs(deltaX) > Math.abs(deltaY)) {
      direction = deltaX < 0 ? 'left' : 'right';
    } else {
      direction = deltaY < 0 ? 'up' : 'down';
    }
    playerElement.classList.remove(
      'direction-down',
      'direction-left',
      'direction-right',
      'direction-up',
    );
    playerElement.classList.add(`direction-${direction}`);
  }
  const coordinateX = Math.floor(playerX - 0);
  const coordinateY = Math.floor(playerY - 0);
  coordinatesElement.textContent = `X: ${coordinateX} Y: ${coordinateY}`;
  updateCamera();
}

function updateCamera() {
  const stageBounds = farmStage.getBoundingClientRect();
  const playerWorldX = (playerX - gridOriginColumn + 0.5) * TILE_SIZE;
  const playerWorldY = (playerY - gridOriginRow + 0.5) * TILE_SIZE;
  let cameraX = stageBounds.width / 2 - playerWorldX;
  let cameraY = stageBounds.height / 2 - playerWorldY;

  farmGrid.style.transform = `translate3d(${cameraX}px, ${cameraY}px, 0)`;
}

// ---------- Главный цикл ----------
function frame(time) {
  const deltaMs = previousFrameTime
    ? Math.min(time - previousFrameTime, 100)
    : 0;
  previousFrameTime = time;
  if (!document.hidden) {
    statistics.playTimeMs += deltaMs;
  }

  if (isInventoryOpen() || roseMenu.open) {
    pressedKeys.clear();
    eHeld = false;
    rHeld = false;
  } else {
    updatePlayer(deltaMs / 1000);
  }

  const now = Date.now();
  const cropDeltaMs = lastCropTime ? now - lastCropTime : 0;
  lastCropTime = now;
  updateCrops(cropDeltaMs);
  updateOrders(now);

  if (ordersUI?.isOpen() && now - lastOrderTimerUpdate >= 1000) {
    lastOrderTimerUpdate = now;
    ordersUI.updateTimers();
  }

  if (eHeld && !isInventoryOpen() && !roseMenu.open) {
    const plot = getSelectedPlot();

    if (plot?.crop && grid.isCropReady(plot)) {
      if (now - lastHarvestTime > 200) {
        lastHarvestTime = now;
        const result = grid.harvestPlot(plot, GAME.inventoryStackSize, addResourceToWarehouse);
        if (!result) {
          eHeld = false;
        }
      }
    } else if (selectedPlantForPlanting && !selectedTool) {
      if (plantAtHighlightedPlot() === false) {
        eHeld = false;
      }
    }
  }

  if (hoveredPlot && hoveredPlot.crop) {
    const resource = RESOURCES[hoveredPlot.crop.resourceName || 'wheat'];
    const remaining = grid.formatRemainingTime(hoveredPlot);
    cropTooltip.innerHTML = resource ? `${resource.name}<br>${remaining}` : remaining;
    const rect = hoveredPlot.element.getBoundingClientRect();
    cropTooltip.style.left = `${rect.left + rect.width / 2}px`;
    cropTooltip.style.top = `${rect.top - 28}px`;
    cropTooltip.style.display = 'block';
  } else {
    cropTooltip.style.display = 'none';
  }

  updateInteractionTarget();
  if (time - lastSaveTime >= 1000) {
    lastSaveTime = time;
    renderStatistics();
    persistSave();
  }
  requestAnimationFrame(frame);
}

// ---------- Ввод ----------
function isTextEntryTarget(target) {
  return target instanceof HTMLElement
    && (
      target.isContentEditable
      || target.tagName === 'INPUT'
      || target.tagName === 'TEXTAREA'
      || target.tagName === 'SELECT'
    );
}

function onKeyDown(event) {
  if (isTextEntryTarget(event.target)) {
    return;
  }

  if (event.code === 'KeyJ' && !event.repeat && !isInventoryOpen()) {
    event.preventDefault();
    pressedKeys.clear();
    ordersUI.toggle();
    return;
  }

  if (ordersUI.isOpen()) {
    pressedKeys.clear();
    return;
  }

  if (event.code === 'Escape' && roseMenu.open) {
    event.preventDefault();
    closeRoseMenu();
    return;
  }

  const hotbarCodes = [
    'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5',
    'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0',
  ];
  const hotbarIndex = hotbarCodes.indexOf(event.code);
  if (hotbarIndex !== -1) {
    event.preventDefault();
    selectHotbarSlot(hotbarIndex);
  }

  const movement = getMovement(event);
  if (movement) {
    event.preventDefault();
    pressedKeys.add(movement);
  }

  if (
    event.code === 'KeyE'
    && !event.repeat
    && !isInventoryOpen()
  ) {
    eHeld = true;
    lastEPlantTileKey = null;
    const tilePosition = getPlayerTilePosition();
    const plot = grid.getPlot(tilePosition.column, tilePosition.row);

    if (plot?.crop && grid.isCropReady(plot)) {
      interactWithSelectedPlot();
      eHeld = false;
      return;
    }

    if (selectedTool === 'hoe') {
      if (!plot) {
        createPlotUnderPlayer();
      } else if (!plot.isTilled) {
        plot.isTilled = true;
        grid.renderPlot(plot);
        persistSave();
      }
      return;
    }

    if (selectedTool === 'shovel') {
      if (plot && !plot.crop) {
        grid.removePlot(tilePosition.column, tilePosition.row);
        hoveredPlot = null;
        cropTooltip.style.display = 'none';
        updateInteractionTarget();
      }
      return;
    }

    if (!selectedTool) {
      if (selectedPlantForPlanting) {
        if (plantAtHighlightedPlot() === false) {
          eHeld = false;
        }
      }
      return;
    }

    if (!plot) {
      return;
    }

    if (!plot.isTilled) {
      plot.isTilled = true;
      grid.renderPlot(plot);
      persistSave();
      return;
    }
  }

  if (
    event.code === 'KeyR'
    && !event.repeat
    && !isInventoryOpen()
  ) {
    rHeld = true;
    openRoseMenu();
  }
}

function onKeyUp(event) {
  const movement = getMovement(event);
  if (movement) {
    pressedKeys.delete(movement);
  }
  if (event.code === 'KeyE') {
    eHeld = false;
    lastEPlantTileKey = null;
  }
  if (event.code === 'KeyR') {
    rHeld = false;
    if (roseMenu.open) {
      if (roseMenuHoveredTool !== null) {
        selectTool(roseMenuHoveredTool);
      } else {
        closeRoseMenu();
      }
    }
  }
}

// ---------- Инициализация ----------
const tileSelection = document.createElement('div');
tileSelection.className = 'tile-selection';
tileSelection.setAttribute('aria-hidden', 'true');
farmGrid.append(tileSelection);

createHotbar();
renderToolCell();
inventoryUI = createInventoryUI(
  inventoryDialog,
  moveItem,
  sellWarehouseItem,
  selectPlantForPlanting,
  collectPlantReward,
  (resourceName) => economy.getWarehouseCount(resourceName),
  playerLevel,
  lastPlantedResource,
  () => money,
  warehouse,
);
ordersUI = createOrdersUI({
  dialog: ordersDialog,
  backdrop: ordersBackdrop,
  cardsElement: orderCardsElement,
  getOrders: () => orders,
  getWarehouseCount: (resourceName) => economy.getWarehouseCount(resourceName),
  resources: RESOURCES,
  getPlayerLevel: () => playerLevel,
  getBoardRefreshAt: () => orderBoardRefreshAt,
  onDeliver: completeOrder,
});
updateOrders();
ordersButton.addEventListener('click', () => {
  if (isInventoryOpen()) {
    return;
  }
  ordersButton.blur();
  ordersUI.toggle();
});

renderInventory();
moneyElement.textContent = Number.isInteger(money)
  ? String(money)
  : money.toFixed(1);
renderLevel();
renderStatistics();
selectHotbarSlot(selectedSlot);
updatePlayer(0);
hotbarElement.addEventListener('wheel', onHotbarWheel, { passive: false });

// ---------- Ячейка инструментов ----------
toolCellElement.addEventListener('click', () => {
  if (roseMenu.open) {
    closeRoseMenu();
  } else {
    cycleToolCell();
  }
});

toolCellElement.addEventListener('keydown', (event) => {
  if (event.code === 'Space' || event.code === 'Enter') {
    event.preventDefault();
    if (roseMenu.open) {
      closeRoseMenu();
    } else {
      cycleToolCell();
    }
  }
});

// ---------- Меню "роза" ----------
function getToolFromAngle(angleDeg) {
  // angleDeg: 0 = верх, 90 = право, 180 = низ, 270 = лево (conic-система)
  // Сектора по 1/3 (120° каждый):
  // Мотыга: 300°-60° (через 0°/верх), центр 0°
  // Рука: 60°-180°, центр 120°
  // Лопата: 180°-300°, центр 240°
  if (angleDeg >= 300 || angleDeg < 60) return 'hoe';
  if (angleDeg >= 60 && angleDeg < 180) return '';
  return 'shovel';
}

function highlightRoseItem(toolName) {
  roseItems.forEach((item) => {
    const isActive = item.dataset.tool === toolName;
    item.classList.toggle('selected', isActive);
  });
}

roseMenu.addEventListener('mousedown', (event) => {
  if (event.target.closest('.rose-item, .rose-center')) return;
  const rect = roseMenu.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const dx = event.clientX - centerX;
  const dy = event.clientY - centerY;
  // conic-система: 0° = верх, по часовой стрелке
  let angle = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360;
  const toolName = getToolFromAngle(angle);
  selectTool(toolName);
});

roseMenu.addEventListener('mousemove', (event) => {
  if (!roseMenu.open) return;
  const rect = roseMenu.getBoundingClientRect();
  const centerX = rect.left + rect.width / 2;
  const centerY = rect.top + rect.height / 2;
  const dx = event.clientX - centerX;
  const dy = event.clientY - centerY;
  let angle = (Math.atan2(dy, dx) * 180 / Math.PI + 90 + 360) % 360;
  const toolName = getToolFromAngle(angle);
  roseMenuHoveredTool = toolName;
  highlightRoseItem(toolName);
});

roseMenu.addEventListener('mouseleave', () => {
  highlightRoseItem(selectedTool);
  document.querySelectorAll('.rose-sector').forEach((s) => s.classList.remove('active'));
});

// Наведение на отдельный сектор розы — подсветка и запоминание hovered-инструмента
roseItems.forEach((item) => {
  item.addEventListener('mouseenter', () => {
    const toolName = item.dataset.tool;
    roseMenuHoveredTool = toolName;
    highlightRoseItem(toolName);
    document.querySelectorAll('.rose-sector').forEach((s) => {
      s.classList.toggle('active', s.dataset.sector === item.dataset.angle);
    });
  });
  item.addEventListener('mouseleave', () => {
    roseMenuHoveredTool = null;
    highlightRoseItem(selectedTool);
    document.querySelectorAll('.rose-sector').forEach((s) => s.classList.remove('active'));
  });
  // Клик по иконке розы — выбор инструмента
  item.addEventListener('click', () => {
    selectTool(item.dataset.tool);
    closeRoseMenu();
  });
});

// Наведение на пустую часть сектора (без иконки) тоже активирует clip-path
document.querySelectorAll('.rose-sector').forEach((sector) => {
  sector.addEventListener('mouseenter', () => {
    const toolName = sector.dataset.tool;
    roseMenuHoveredTool = toolName;
    highlightRoseItem(toolName);
    document.querySelectorAll('.rose-sector').forEach((s) => s.classList.remove('active'));
    sector.classList.add('active');
  });
  sector.addEventListener('mouseleave', () => {
    roseMenuHoveredTool = null;
    highlightRoseItem(selectedTool);
    sector.classList.remove('active');
  });
  // Клик по сектору — выбор инструмента
  sector.addEventListener('click', () => {
    selectTool(sector.dataset.tool);
    closeRoseMenu();
  });
});

roseMenu.addEventListener('click', (event) => {
  if (event.target === roseMenu || event.target === roseCenter) {
    closeRoseMenu();
  }
});

window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);
window.addEventListener('blur', () => pressedKeys.clear());
window.addEventListener('pagehide', () => {
  if (!isReplacingSave) {
    persistSave();
  }
});
const resetSaveButton = document.querySelector('#reset-save-button');
const exportSaveButton = document.querySelector('#export-save-button');
const importSaveButton = document.querySelector('#import-save-button');
const importSaveFileInput = document.querySelector('#import-save-file');
const saveTransferStatus = document.querySelector('#save-transfer-status');

exportSaveButton?.addEventListener('click', () => {
  try {
    persistSave();
    const blob = new Blob([exportSaveGame()], { type: 'application/json' });
    const downloadUrl = URL.createObjectURL(blob);
    const downloadLink = document.createElement('a');
    downloadLink.href = downloadUrl;
    downloadLink.download = `farmer-save-${new Date().toISOString().slice(0, 10)}.json`;
    downloadLink.click();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0);
    if (saveTransferStatus) {
      saveTransferStatus.textContent = 'Сохранение экспортировано.';
    }
  } catch (error) {
    if (saveTransferStatus) {
      saveTransferStatus.textContent = `Не удалось экспортировать сохранение: ${error.message}`;
    }
  }
});

importSaveButton?.addEventListener('click', () => {
  importSaveFileInput?.click();
});

importSaveFileInput?.addEventListener('change', async () => {
  const file = importSaveFileInput.files?.[0];
  if (!file) {
    return;
  }

  if (!window.confirm('Импорт заменит текущее сохранение. Продолжить?')) {
    importSaveFileInput.value = '';
    return;
  }

  try {
    const raw = await file.text();
    isReplacingSave = true;
    importSaveGame(raw);
    window.location.reload();
  } catch (error) {
    isReplacingSave = false;
    if (saveTransferStatus) {
      saveTransferStatus.textContent = `Не удалось импортировать сохранение: ${error.message}`;
    }
    importSaveFileInput.value = '';
  }
});

resetSaveButton?.addEventListener('click', () => {
  isReplacingSave = true;
  localStorage.removeItem('farm-game-save-v1');
  window.location.reload();
});

avatarButton?.addEventListener('click', () => {
  if (profileDialog && !profileDialog.open) {
    profileDialog.showModal();
  }
});

profileCloseButton?.addEventListener('click', () => {
  const collectionPanel = document.querySelector('#inventory-collection-panel');
  if (collectionPanel?.parentElement?.id === 'profile-collection-host') {
    inventoryDialog?.querySelector('.inventory-panel')?.append(collectionPanel);
  }
  profileDialog?.close();
});

profileDialog?.addEventListener('close', () => {
  const collectionPanel = document.querySelector('#inventory-collection-panel');
  if (collectionPanel?.parentElement?.id === 'profile-collection-host') {
    inventoryDialog?.querySelector('.inventory-panel')?.append(collectionPanel);
  }
});

profileDialog?.addEventListener('click', (event) => {
  if (event.target === profileDialog) {
    profileDialog.close();
  }
});

profileTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const selectedTab = tab.dataset.profileTab;
    profileTabs.forEach((item) => {
      const active = item === tab;
      item.classList.toggle('active', active);
      item.setAttribute('aria-selected', String(active));
    });
    profileSections.forEach((section) => {
      section.classList.toggle('active', section.dataset.profileSection === selectedTab);
    });
    if (selectedTab === 'collection') {
      const collectionPanel = document.querySelector('#inventory-collection-panel');
      const collectionHost = document.querySelector('#profile-collection-host');
      if (collectionPanel && collectionHost) {
        collectionHost.append(collectionPanel);
        collectionPanel.classList.add('active');
        collectionPanel.setAttribute('aria-hidden', 'false');
      }
      document.dispatchEvent(new CustomEvent('profile:collection-open'));
    }
  });
});

window.addEventListener('click', (event) => {
  if (
    selectedPlantForPlanting
    && !event.target.closest('.tile.plot')
    && !event.target.closest('#inventory-dialog')
    && !event.target.closest('.inventory-section-dialog')
  ) {
    selectedPlantForPlanting = null;
    inventoryUI.setSelectedPlantForPlanting(null);
    selectedTool = '';
    renderToolCell();
  }
});

window.addEventListener('mousedown', (event) => {
  isMouseDown = true;
  if (event.target.closest('#inventory-dialog')) {
    return;
  }
  if (roseMenu.open && !event.target.closest('#rose-menu')) {
    closeRoseMenu();
    return;
  }
  if (selectedTool === 'shovel' && !isInventoryOpen() && !roseMenu.open) {
    const plotElement = event.target.closest('.tile.plot');
    if (plotElement) {
      const column = Number(plotElement.dataset.column);
      const row = Number(plotElement.dataset.row);
      const plot = grid.getPlot(column, row);
      if (plot && !plot.crop) {
        grid.removePlot(column, row);
        hoveredPlot = null;
        cropTooltip.style.display = 'none';
        updateInteractionTarget();
        return;
      }
    }
  }
  const plotElement = event.target.closest('.tile.plot');
  if (plotElement && selectedPlantForPlanting) {
    const column = Number(plotElement.dataset.column);
    const row = Number(plotElement.dataset.row);
    const plot = grid.getPlot(column, row);
    if (plot) {
      const tilePosition = getPlayerTilePosition();
      const result = grid.plantAtPlot(
        plot,
        selectedPlantForPlanting,
        tilePosition.column,
        tilePosition.row,
        money,
        playerLevel,
      );
      if (result.success) {
        money = result.money;
        moneyElement.textContent = Number.isInteger(money)
          ? String(money)
          : money.toFixed(1);
        showPlantPurchaseNotification(selectedPlantForPlanting);
        lastPlantedResource = selectedPlantForPlanting;
        inventoryUI.setLastPlantedResource(lastPlantedResource);
        markPlantPlanted(selectedPlantForPlanting);
        lastPlantedPlotKey = `${column},${row}`;
      }
    }
  }
});

window.addEventListener('mousemove', (event) => {
  if (!isMouseDown || !selectedPlantForPlanting) {
    return;
  }
  if (event.target.closest('#inventory-dialog')) {
    return;
  }
  const plotElement = event.target.closest('.tile.plot');
  if (!plotElement) {
    return;
  }
  const column = Number(plotElement.dataset.column);
  const row = Number(plotElement.dataset.row);
  if (!Number.isInteger(column) || !Number.isInteger(row)) {
    return;
  }
  const key = `${column},${row}`;
  if (key === lastPlantedPlotKey) {
    return;
  }
  const now = Date.now();
  if (now - lastPlantTime < PLANT_THROTTLE_MS) {
    return;
  }
  const plot = grid.getPlot(column, row);
  if (plot) {
    const tilePosition = getPlayerTilePosition();
    const result = grid.plantAtPlot(
      plot,
      selectedPlantForPlanting,
      tilePosition.column,
      tilePosition.row,
      money,
      playerLevel,
      false, // не сохранять на каждую грядку при перетаскивании — сохраним по mouseup и автосохранением
    );
    if (result.success) {
      money = result.money;
      moneyElement.textContent = Number.isInteger(money)
        ? String(money)
        : money.toFixed(1);
      showPlantPurchaseNotification(selectedPlantForPlanting);
      lastPlantedPlotKey = key;
      lastPlantTime = now;
    }
  }
});

window.addEventListener('mouseup', () => {
  isMouseDown = false;
  lastPlantedPlotKey = null;
  persistSave();
});

window.addEventListener('mousemove', (event) => {
  if (selectedPlantForPlanting && !isInventoryOpen()) {
    const resource = RESOURCES[selectedPlantForPlanting];
    const name = resource ? resource.name : selectedPlantForPlanting;
    const element = document.elementFromPoint(event.clientX, event.clientY);
    if (element?.closest('#player')) {
      plantingTooltip.style.display = 'none';
      document.body.style.cursor = '';
      grid.getTileElements().forEach((tile) => {
        tile.classList.remove('cursor-can-plant', 'cursor-cannot-plant');
      });
      return;
    }

    grid.getTileElements().forEach((tile) => {
      tile.classList.remove('cursor-can-plant', 'cursor-cannot-plant');
    });

    const plotElement = element?.closest('.tile.plot');
    if (!plotElement) {
      plantingTooltip.style.display = 'none';
      document.body.style.cursor = '';
      return;
    }
    let isOutsideRange = false;
    if (plotElement) {
      const column = Number(plotElement.dataset.column);
      const row = Number(plotElement.dataset.row);
      const plot = grid.getPlot(column, row);
      if (plot) {
        const tilePosition = getPlayerTilePosition();
        const isInRange = Math.max(Math.abs(column - tilePosition.column), Math.abs(row - tilePosition.row)) <= 2;
        const canPlant = plot.isTilled && !plot.crop && isInRange;
        plotElement.classList.add(canPlant ? 'cursor-can-plant' : 'cursor-cannot-plant');
        if (!isInRange) {
          isOutsideRange = true;
        }
      }
    }

    const hasEnoughMoney = money >= resource.buyPrice;

    plantingTooltip.textContent = isOutsideRange
      ? 'Слишком далеко'
      : hasEnoughMoney
        ? `Посадить: ${name}`
        : 'Недостаточно денег';
    plantingTooltip.style.background = isOutsideRange
      ? 'rgba(120, 30, 30, 0.95)'
      : hasEnoughMoney
        ? 'rgba(29, 51, 40, 0.95)'
        : 'rgba(120, 30, 30, 0.95)';
    plantingTooltip.style.color = '#ffecad';
    plantingTooltip.style.border = isOutsideRange
      ? '1px solid #ff4444'
      : hasEnoughMoney
        ? '1px solid #ffe08a'
        : '1px solid #ff4444';
    plantingTooltip.style.display = 'block';
    const tipTop = event.clientY < 40 ? event.clientY + 12 : event.clientY - 36;
    plantingTooltip.style.left = `${event.clientX + 12}px`;
    plantingTooltip.style.top = `${tipTop}px`;
    document.body.style.cursor = 'pointer';
  } else {
    plantingTooltip.style.display = 'none';
    document.body.style.cursor = '';
    grid.getTileElements().forEach((tile) => {
      tile.classList.remove('cursor-can-plant', 'cursor-cannot-plant');
    });
  }
});

window.addEventListener('blur', () => {
  isMouseDown = false;
  lastPlantedPlotKey = null;
  pressedKeys.clear();
  eHeld = false;
  rHeld = false;
  closeRoseMenu();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    lastVisibilityTime = Date.now();
    return;
  }

  const now = Date.now();
  const idleMs = now - lastVisibilityTime;
  const maxIdleMs = 24 * 60 * 60 * 1000; // не более суток простоя за раз
  const applyMs = Math.min(idleMs, maxIdleMs);
  if (applyMs > 0) {
    updateCrops(applyMs);
  }

  lastCropTime = now;
  lastVisibilityTime = now;
  previousFrameTime = 0;

  if (!isResettingSave) {
    persistSave();
  }
});

requestAnimationFrame(frame);
