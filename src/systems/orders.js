import { RESOURCES, getSellPrice } from '../resources.js';

const ORDER_COUNT = 3;

function createOrderId() {
  return `order-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getAvailableResources(playerLevel, resources) {
  return Object.entries(resources).filter(([, resource]) => (
    Number.isInteger(resource.unlockLevel) && resource.unlockLevel <= playerLevel
  ));
}

export function generateOrders(playerLevel, count = ORDER_COUNT, resources = RESOURCES) {
  const availableResources = getAvailableResources(playerLevel, resources);
  if (availableResources.length === 0) {
    return [];
  }

  const generated = [];
  const signatures = new Set();
  for (let index = 0; index < count; index += 1) {
    const itemCount = availableResources.length > 1 && Math.random() < 0.45
      ? Math.min(availableResources.length, 2 + Math.floor(Math.random() * 2))
      : 1;
    const selected = [];
    const remaining = availableResources.slice();

    while (selected.length < itemCount) {
      const resourceIndex = Math.floor(Math.random() * remaining.length);
      selected.push(remaining.splice(resourceIndex, 1)[0]);
    }

    const items = selected.map(([resourceName]) => ({
      resourceName,
      count: 3 + Math.floor(Math.random() * 8),
    }));
    const getSignature = () => items
      .map((item) => `${item.resourceName}:${item.count}`)
      .sort()
      .join(',');
    while (signatures.has(getSignature())) {
      items[0].count = items[0].count === 10 ? 3 : items[0].count + 1;
    }
    signatures.add(getSignature());
    const totalValue = items.reduce((total, item) => (
      total + getSellPrice(resources[item.resourceName]) * item.count
    ), 0);
    const totalExperience = items.reduce((total, item) => (
      total + resources[item.resourceName].experience * item.count
    ), 0);

    generated.push({
      id: createOrderId(),
      items,
      rewardMoney: Math.max(1, Math.floor(totalValue * 1.25)),
      rewardExperience: Math.max(10, Math.floor(totalExperience * 0.5)),
      accepted: false,
    });
  }

  return generated;
}

export function normalizeOrders(savedOrders, playerLevel, resources = RESOURCES) {
  if (!Array.isArray(savedOrders) || savedOrders.length !== ORDER_COUNT) {
    return generateOrders(playerLevel, ORDER_COUNT, resources);
  }

  const normalized = savedOrders.map((order) => {
    if (
      !order
      || typeof order.id !== 'string'
      || !Array.isArray(order.items)
      || order.items.length === 0
      || !Number.isFinite(order.rewardMoney)
      || order.rewardMoney < 1
      || !Number.isFinite(order.rewardExperience)
      || order.rewardExperience < 1
      || typeof order.accepted !== 'boolean'
    ) {
      return null;
    }

    const items = order.items.map((item) => {
      const resource = resources[item?.resourceName];
      if (
        !resource
        || resource.unlockLevel > playerLevel
        || !Number.isInteger(item.count)
        || item.count < 1
      ) {
        return null;
      }
      return { resourceName: item.resourceName, count: item.count };
    });

    return items.some((item) => item === null)
      ? null
      : {
        id: order.id,
        items,
        rewardMoney: Math.floor(order.rewardMoney),
        rewardExperience: Math.floor(order.rewardExperience),
        accepted: order.accepted,
      };
  });

  if (normalized.some((order) => order === null)) {
    return generateOrders(playerLevel, ORDER_COUNT, resources);
  }
  if (new Set(normalized.map((order) => order.id)).size !== ORDER_COUNT) {
    return generateOrders(playerLevel, ORDER_COUNT, resources);
  }
  return normalized;
}

export function canCompleteOrder(order, warehouse) {
  return order.items.every((required) => {
    const available = warehouse.reduce((total, item) => (
      item?.name === required.resourceName ? total + item.count : total
    ), 0);
    return available >= required.count;
  });
}

export function deliverOrderItems(order, warehouse) {
  if (!canCompleteOrder(order, warehouse)) {
    return false;
  }

  for (const required of order.items) {
    let remaining = required.count;
    for (let index = 0; index < warehouse.length && remaining > 0;) {
      const item = warehouse[index];
      if (item?.name !== required.resourceName) {
        index += 1;
        continue;
      }

      const removed = Math.min(item.count, remaining);
      item.count -= removed;
      remaining -= removed;
      if (item.count === 0) {
        warehouse.splice(index, 1);
      } else {
        index += 1;
      }
    }
  }

  return true;
}

export function createReplacementOrder(playerLevel, resources = RESOURCES) {
  return generateOrders(playerLevel, 1, resources)[0];
}
