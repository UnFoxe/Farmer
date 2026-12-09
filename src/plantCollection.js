import { LEVELS, calculateLevel } from './levels.js';
import { RESOURCES } from './resources.js';
import { GAME } from './constants.js';

export const plantCollection = {};

function getPlantEntry(resourceName) {
  let entry = plantCollection[resourceName];
  if (!entry) {
    entry = { level: 1, experience: 0, pendingRewards: [] };
    plantCollection[resourceName] = entry;
  }
  // Миграция старых записей (сохранений без поля pendingRewards): гарантируем массив
  if (!Array.isArray(entry.pendingRewards)) {
    entry.pendingRewards = [];
  }
  return entry;
}

export function markPlantPlanted(resourceName) {
  getPlantEntry(resourceName);
}

export function addExperienceToPlant(resourceName) {
  const resource = RESOURCES[resourceName];
  const amount = resource?.experience ?? GAME.experiencePerHarvest;
  const entry = getPlantEntry(resourceName);
  entry.experience += amount;

  const newLevel = calculateLevel(entry.experience);
  const leveledUp = newLevel > entry.level;
  if (leveledUp) {
    // Награда за новый уровень не начисляется мгновенно — откладывается в коллекцию
    for (let l = entry.level + 1; l <= newLevel; l += 1) {
      const coinReward = LEVELS[l - 1]?.coin;
      if (coinReward) {
        entry.pendingRewards.push(coinReward);
      }
    }
    entry.level = newLevel;
  }
  return { entry, leveledUp, newLevel };
}

function getPendingPlantReward(resourceName) {
  const entry = plantCollection[resourceName];
  if (!entry || !entry.pendingRewards?.length) {
    return 0;
  }
  return entry.pendingRewards.reduce((sum, reward) => sum + reward, 0);
}

export function collectPendingPlantReward(resourceName) {
  const entry = plantCollection[resourceName];
  if (!entry || !entry.pendingRewards?.length) {
    return 0;
  }
  const total = entry.pendingRewards.reduce((sum, reward) => sum + reward, 0);
  entry.pendingRewards = [];
  return total;
}

function getPlantProgress(resourceName) {
  const entry = plantCollection[resourceName];
  const neverPlanted = !entry;
  if (neverPlanted) {
    return {
      level: 1,
      current: 0,
      max: LEVELS[0]?.need ?? 0,
      pendingReward: 0,
      resourceName,
      neverPlanted: true,
    };
  }
  const currentExp = entry.level > 1
    ? entry.experience - LEVELS[entry.level - 2].cumulative
    : entry.experience;
  const maxExp = LEVELS[entry.level - 1]?.need ?? 0;
  const pendingReward = entry.pendingRewards?.length
    ? entry.pendingRewards.reduce((sum, reward) => sum + reward, 0)
    : 0;
  return {
    level: entry.level,
    current: Math.max(0, currentExp),
    max: maxExp,
    pendingReward,
    resourceName,
    neverPlanted: false,
  };
}

export function getAllPlantProgress() {
  return Object.keys(RESOURCES).map((name) => getPlantProgress(name));
}
