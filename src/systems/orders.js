import { RESOURCES, getSellPrice } from '../resources.js';

const ORDER_COUNT = 3;
export const ORDER_BOARD_REFRESH_MS = 30 * 60 * 1000;
export const ORDER_COOLDOWN_MS = 60 * 60 * 1000;
export const URGENT_ORDER_DURATION_MS = 15 * 60 * 1000;
export const RECENT_ORDER_HISTORY_LIMIT = 30;

function createOrderId() {
  return `order-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function getOrderSignature(order) {
  return order.items
    .map((item) => `${item.resourceName}:${item.count}`)
    .sort()
    .join(',');
}

function getAvailableResources(playerLevel, resources) {
  return Object.entries(resources).filter(([, resource]) => (
    Number.isInteger(resource.unlockLevel) && resource.unlockLevel <= playerLevel
  ));
}

function createRandomOrder(availableResources, resources, urgent, now) {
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
  const totalValue = items.reduce((total, item) => (
    total + getSellPrice(resources[item.resourceName]) * item.count
  ), 0);
  const totalExperience = items.reduce((total, item) => (
    total + resources[item.resourceName].experience * item.count
  ), 0);

  return {
    id: createOrderId(),
    items,
    rewardMoney: Math.max(1, Math.floor(totalValue * 1.25)),
    rewardExperience: Math.max(10, Math.floor(totalExperience * 0.5)),
    urgent,
    expiresAt: urgent ? now + URGENT_ORDER_DURATION_MS : null,
    cooldownUntil: null,
  };
}

function createUniqueOrder(availableResources, resources, excludedSignatures, urgent, now) {
  let order;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    order = createRandomOrder(availableResources, resources, urgent, now);
    if (!excludedSignatures.has(getOrderSignature(order))) {
      return order;
    }
  }
  return order;
}

export function generateOrders(
  playerLevel,
  count = ORDER_COUNT,
  resources = RESOURCES,
  recentSignatures = [],
  now = Date.now(),
) {
  const availableResources = getAvailableResources(playerLevel, resources);
  if (availableResources.length === 0) {
    return [];
  }

  const generated = [];
  const signatures = new Set(recentSignatures);
  for (let index = 0; index < count; index += 1) {
    const urgent = index === 0;
    const order = createUniqueOrder(
      availableResources,
      resources,
      signatures,
      urgent,
      now,
    );
    signatures.add(getOrderSignature(order));
    generated.push(order);
  }

  return generated;
}

export function normalizeOrders(
  savedOrders,
  playerLevel,
  resources = RESOURCES,
  recentSignatures = [],
  now = Date.now(),
) {
  if (!Array.isArray(savedOrders) || savedOrders.length !== ORDER_COUNT) {
    return generateOrders(playerLevel, ORDER_COUNT, resources, recentSignatures, now);
  }

  const normalized = savedOrders.map((order) => {
    if (
      !order
      || typeof order.id !== 'string'
    ) {
      return null;
    }

    if (Number.isFinite(order.cooldownUntil) && order.cooldownUntil > 0) {
      return {
        id: order.id,
        items: [],
        rewardMoney: 0,
        rewardExperience: 0,
        urgent: false,
        expiresAt: null,
        cooldownUntil: order.cooldownUntil,
      };
    }

    if (
      !Array.isArray(order.items)
      || order.items.length === 0
      || !Number.isFinite(order.rewardMoney)
      || order.rewardMoney < 1
      || !Number.isFinite(order.rewardExperience)
      || order.rewardExperience < 1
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
        urgent: order.urgent === true,
        expiresAt: order.urgent === true && Number.isFinite(order.expiresAt)
          ? order.expiresAt
          : null,
        cooldownUntil: null,
      };
  });

  if (normalized.some((order) => order === null)) {
    return generateOrders(playerLevel, ORDER_COUNT, resources, recentSignatures, now);
  }
  if (new Set(normalized.map((order) => order.id)).size !== ORDER_COUNT) {
    return generateOrders(playerLevel, ORDER_COUNT, resources, recentSignatures, now);
  }

  if (
    !normalized.some((order) => order.urgent)
    && normalized.some((order) => !order.cooldownUntil)
  ) {
    const urgentOrder = normalized.find((order) => !order.cooldownUntil);
    urgentOrder.urgent = true;
    urgentOrder.expiresAt = now + URGENT_ORDER_DURATION_MS;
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

export function createReplacementOrder(
  playerLevel,
  resources = RESOURCES,
  recentSignatures = [],
  urgent = false,
  now = Date.now(),
) {
  const availableResources = getAvailableResources(playerLevel, resources);
  if (availableResources.length === 0) {
    return null;
  }

  return createUniqueOrder(
    availableResources,
    resources,
    new Set(recentSignatures),
    urgent,
    now,
  );
}
