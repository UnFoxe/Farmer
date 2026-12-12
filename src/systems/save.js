const SAVE_KEY = 'farm-game-save-v1';
export const SAVE_VERSION = 5;

/**
 * Дефолтная структура сохранения. Новые поля добавляются сюда вместе с
 * увеличением SAVE_VERSION; старые сохранения дополняются значениями по
 * умолчанию в migrateSave().
 */
const DEFAULT_STATE = {
  version: SAVE_VERSION,
  money: null,
  experience: 0,
  level: 1,
  plantCollection: {},
  playerX: null,
  playerY: null,
  selectedSlot: 0,
  inventory: [],
  belt: [],
  warehouse: [],
  orders: [],
  orderBoardRefreshAt: 0,
  recentOrderSignatures: [],
  statistics: {
    playTimeMs: 0,
    harvestedCrops: 0,
    earnedMoney: 0,
    completedOrders: 0,
  },
  plots: {},
  worldSeed: null,
};

/**
 * Приводит сохранённый предмет к канонической форме { name, count }.
 * Возвращает null для невалидных/устаревших записей (например, семена в инвентаре).
 */
export function normalizeSavedItem(item) {
  if (!item || typeof item !== 'object' || typeof item.name !== 'string') {
    return null;
  }
  // Мотыга убрана из предметов пояса/инвентаря — отсеиваем при загрузке сохранений
  if (item.name === 'hoe') {
    return null;
  }
  if (!Number.isInteger(item.count) || item.count < 1) {
    return null;
  }
  return { name: item.name, count: item.count };
}

/**
 * Миграция сохранения любой версии на текущую SAVE_VERSION.
 * - Добавляет поле version, если отсутствует (считаем таким сохранение v1).
 * - Дополняет отсутствующие поля значениями по умолчанию, чтобы новые фичи
 *   не ломали старые сохранения.
 * - Очищает битые записи инвентаря.
 * Не мутирует исходный объект.
 */
export function migrateSave(saved) {
  if (!saved || typeof saved !== 'object') {
    return null;
  }

  const migrated = { ...saved, version: SAVE_VERSION };

  // Числовые поля с защитой от отсутствия/битых значений
  if (!Number.isFinite(migrated.money)) {
    migrated.money = DEFAULT_STATE.money;
  }
  if (!Number.isFinite(migrated.experience)) {
    migrated.experience = DEFAULT_STATE.experience;
  }
  if (!Number.isFinite(migrated.level) || migrated.level < 1) {
    migrated.level = DEFAULT_STATE.level;
  }
  if (!Number.isInteger(migrated.selectedSlot) || migrated.selectedSlot < 0) {
    migrated.selectedSlot = DEFAULT_STATE.selectedSlot;
  }

  // Объектные/массивные поля
  if (!migrated.plantCollection || typeof migrated.plantCollection !== 'object') {
    migrated.plantCollection = { ...DEFAULT_STATE.plantCollection };
  }
  if (!Array.isArray(migrated.inventory)) {
    migrated.inventory = [];
  } else {
    migrated.inventory = migrated.inventory
      .slice(0)
      .map(normalizeSavedItem)
      .filter((item) => item !== null);
  }
  if (!Array.isArray(migrated.belt)) {
    migrated.belt = [];
  } else {
    migrated.belt = migrated.belt.slice(0).map(normalizeSavedItem).filter((item) => item !== null);
  }
  if (!Array.isArray(migrated.warehouse)) {
    migrated.warehouse = [];
  } else {
    migrated.warehouse = migrated.warehouse.map(normalizeSavedItem).filter((item) => item !== null);
  }
  if (!Array.isArray(migrated.orders)) {
    migrated.orders = DEFAULT_STATE.orders.slice();
  }
  if (!Number.isFinite(migrated.orderBoardRefreshAt) || migrated.orderBoardRefreshAt < 0) {
    migrated.orderBoardRefreshAt = DEFAULT_STATE.orderBoardRefreshAt;
  }
  if (!Array.isArray(migrated.recentOrderSignatures)) {
    migrated.recentOrderSignatures = DEFAULT_STATE.recentOrderSignatures.slice();
  } else {
    migrated.recentOrderSignatures = migrated.recentOrderSignatures
      .filter((signature) => typeof signature === 'string')
      .slice(-30);
  }
  const statistics = migrated.statistics
    && typeof migrated.statistics === 'object'
    && !Array.isArray(migrated.statistics)
    ? migrated.statistics
    : {};
  migrated.statistics = {
    playTimeMs: Number.isFinite(statistics.playTimeMs)
      ? Math.max(0, statistics.playTimeMs)
      : 0,
    harvestedCrops: Number.isFinite(statistics.harvestedCrops)
      ? Math.max(0, Math.floor(statistics.harvestedCrops))
      : 0,
    earnedMoney: Number.isFinite(statistics.earnedMoney)
      ? Math.max(0, statistics.earnedMoney)
      : 0,
    completedOrders: Number.isFinite(statistics.completedOrders)
      ? Math.max(0, Math.floor(statistics.completedOrders))
      : 0,
  };
  if (!migrated.plots || typeof migrated.plots !== 'object') {
    migrated.plots = { ...DEFAULT_STATE.plots };
  }

  // Координаты игрока — опциональны, но если есть, должны быть числами
  if (!Number.isFinite(migrated.playerX)) {
    migrated.playerX = DEFAULT_STATE.playerX;
  }
  if (!Number.isFinite(migrated.playerY)) {
    migrated.playerY = DEFAULT_STATE.playerY;
  }

  return migrated;
}

/**
 * Загружает сохранение из localStorage и прогоняет через миграцию.
 * Возвращает мигрированное состояние или null, если сохранения нет/оно битое.
 */
export function loadSavedGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      return null;
    }
    const saved = JSON.parse(raw);
    return migrateSave(saved);
  } catch {
    return null;
  }
}

/**
 * Сохраняет состояние игры. Добавляет/обновляет поле version.
 * state — текущее состояние игры (denormalized, готовое к JSON).
 */
export function saveGame(state) {
  const payload = { ...state, version: SAVE_VERSION };
  localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
}

export function exportSaveGame() {
  const raw = localStorage.getItem(SAVE_KEY);
  if (!raw) {
    throw new Error('Сохранение не найдено.');
  }
  return JSON.stringify(JSON.parse(raw), null, 2);
}

export function importSaveGame(raw) {
  const saved = JSON.parse(raw);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('Файл не содержит сохранение игры.');
  }

  const version = saved.version ?? 1;
  if (!Number.isInteger(version) || version < 1 || version > SAVE_VERSION) {
    throw new Error('Версия сохранения не поддерживается.');
  }
  if (!Number.isFinite(saved.money) || !Number.isFinite(saved.experience)) {
    throw new Error('В сохранении отсутствуют корректные данные персонажа.');
  }

  const migrated = migrateSave(saved);
  if (!migrated) {
    throw new Error('Не удалось прочитать сохранение.');
  }
  localStorage.setItem(SAVE_KEY, JSON.stringify(migrated));
}
