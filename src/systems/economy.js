/**
 * Доменная логика экономики: покупка/посадка культур, продажа из инвентаря/склада,
 * перемещение предметов между ячейками, получение денег за урожай и за
 * награды коллекции растений.
 *
 * Состояние (деньги, инвентарь, пояс, склад) хранится вне модуля и передаётся через
 * аргументы/коллбэки, чтобы economy.js оставался независимым от main.js.
 *
 * Урожай с грядок теперь попадает на склад, а не в инвентарь.
 */
export function createEconomy({
  RESOURCES,
  getSellPrice,
  inventory,
  hotbar,
  warehouse,
  GAME,
  getMoney,      // () => number
  setMoney,      // (newMoney) => void
  onMoneyChange, // (newMoney) => void
  onSave,        // () => void
  renderInventory, // () => void
  refreshShopStock, // () => void
}) {
  /**
   * Считает общее количество ресурса в инвентаре.
   */
  function getInventoryCount(resourceName) {
    let total = 0;
    for (const item of inventory) {
      if (item && item.name === resourceName) {
        total += item.count;
      }
    }
    return total;
  }

  /**
   * Считает общее количество ресурса на складе.
   */
  function getWarehouseCount(resourceName) {
    let total = 0;
    for (const item of warehouse) {
      if (item && item.name === resourceName) {
        total += item.count;
      }
    }
    return total;
  }

  /**
   * Добавляет единицу ресурса на склад (например, после сбора урожая).
   * Стаки на складе убраны: каждый ресурс occupies свою отдельную ячейку
   * (count = 1), вместимость склада не ограничена.
   */
  function addResourceToWarehouse(resourceName) {
    warehouse.push({ name: resourceName, count: 1 });
    renderInventory();
    refreshShopStock();
    if (onSave) onSave();
    return true;
  }

  /**
   * Добавляет единицу ресурса в инвентарь (оставлено для обратной совместимости,
   * но урожай больше туда не попадает).
   * Возвращает false, если инвентарь полон.
   */
  function addResourceToInventory(resourceName) {
    let slot = inventory.find(
      (item) =>
        item && item.name === resourceName && item.count < GAME.inventoryStackSize,
    );

    if (!slot) {
      const emptySlot = inventory.findIndex((item) => item === null);
      if (emptySlot === -1) {
        return false;
      }
      slot = { name: resourceName, count: 0 };
      inventory[emptySlot] = slot;
    }

    slot.count += 1;
    renderInventory();
    refreshShopStock();
    if (onSave) onSave();
    return true;
  }

  /**
   * Продаёт указанное количество ресурса со склада по индексу.
   * count — количество единиц для продажи (по умолчанию 1).
   * Возвращает { success, money, soldCount, totalPrice }.
   */
  function sellWarehouseItem(index, money, count = 1) {
    const item = warehouse[index];
    if (!item) {
      return { success: false, money, soldCount: 0, totalPrice: 0 };
    }

    const resource = RESOURCES[item.name];
    if (!resource) {
      return { success: false, money, soldCount: 0, totalPrice: 0 };
    }

    const matchingSlots = warehouse
      .map((warehouseItem, warehouseIndex) => ({ warehouseItem, warehouseIndex }))
      .filter(({ warehouseItem }) => warehouseItem?.name === item.name);
    const availableCount = matchingSlots.reduce(
      (total, { warehouseItem }) => total + warehouseItem.count,
      0,
    );
    const sellCount = Math.min(count, availableCount);
    const pricePerUnit = getSellPrice(resource);
    const totalPrice = pricePerUnit * sellCount;

    let remaining = sellCount;
    while (remaining > 0) {
      const warehouseIndex = warehouse.findIndex(
        (warehouseItem) => warehouseItem?.name === item.name,
      );
      if (warehouseIndex === -1) break;

      const warehouseItem = warehouse[warehouseIndex];
      const removed = Math.min(remaining, warehouseItem.count);
      warehouseItem.count -= removed;
      remaining -= removed;
      if (warehouseItem.count === 0) {
        warehouse.splice(warehouseIndex, 1);
      }
    }

    const newMoney = money + totalPrice;
    if (onMoneyChange) onMoneyChange(newMoney);
    renderInventory();
    refreshShopStock();
    if (onSave) onSave();
    return { success: true, money: newMoney, soldCount: sellCount, totalPrice };
  }

  /**
   * Перемещает предмет между инвентарем и поясом.
   */
  function moveItem(sourceLocation, sourceIndex, destinationLocation, destinationIndex) {
    if (
      !['inventory', 'belt'].includes(sourceLocation)
      || !['inventory', 'belt'].includes(destinationLocation)
    ) {
      return false;
    }
    const source = sourceLocation === 'inventory' ? inventory : hotbar;
    const destination = destinationLocation === 'inventory' ? inventory : hotbar;
    const item = source[sourceIndex];
    if (
      !item
      || !Number.isInteger(sourceIndex)
      || !Number.isInteger(destinationIndex)
      || sourceIndex < 0
      || sourceIndex >= source.length
      || destinationIndex < 0
      || destinationIndex >= destination.length
      || (sourceLocation === destinationLocation && sourceIndex === destinationIndex)
    ) {
      return false;
    }

    const displacedItem = destination[destinationIndex];
    source[sourceIndex] = displacedItem;
    destination[destinationIndex] = item;
    renderInventory();
    if (onSave) onSave();
    return true;
  }

  // Замыкание на текущие деньги через setter/getter извне.
  let money = null;

  /**
   * Собирает все PendingRewards для растения, начисляет деньги.
   * Возвращает начисленную сумму.
   */
  function collectPlantReward(resourceName, collectPendingPlantReward, getAllPlantProgress, updateCollectionAlerts) {
    const amount = collectPendingPlantReward(resourceName);
    if (amount > 0) {
      const currentMoney = getMoney ? getMoney() : money;
      const newMoney = currentMoney + amount;
      if (onMoneyChange) onMoneyChange(newMoney);
      if (setMoney) setMoney(newMoney);
      updateCollectionAlerts(
        getAllPlantProgress().some((p) => (p.pendingReward ?? 0) > 0),
      );
      if (onSave) onSave();
    }
    updateCollectionAlerts(
      getAllPlantProgress().some((p) => (p.pendingReward ?? 0) > 0),
    );
    return amount;
  }

  return {
    setMoney(value) {
      money = value;
    },
    getMoney() {
      return money;
    },
    getInventoryCount,
    getWarehouseCount,
    addResourceToInventory,
    addResourceToWarehouse,
    sellWarehouseItem,
    moveItem,
    collectPlantReward,
  };
}
