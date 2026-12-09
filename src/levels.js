function generateLevelTable(maxLevel = 100) {
  // Базовые значения для первых 6 уровней
  const needValues = [50, 150, 250, 400, 600, 950];

  // Шаг для каждого диапазона уровней (начиная с 7-го)
  // Формат: {начальный_уровень: шаг}
  const steps = {
    7: 150, 14: 250, 19: 300, 29: 300,
    34: 100, 44: 100, 51: 150, 65: 200,
    76: 250, 89: 300,
  };

  const table = [];
  let cumulative = 0;

  for (let L = 1; L <= maxLevel; L += 1) {
    let need;
    if (L <= 6) {
      need = needValues[L - 1];
    } else {
      let currentStep = 0;
      const sortedSteps = Object.entries(steps).sort((a, b) => Number(b[0]) - Number(a[0]));
      for (const [startLevel, stepVal] of sortedSteps) {
        if (L >= Number(startLevel)) {
          currentStep = stepVal;
          break;
        }
      }

      const prevNeed = needValues.length < L
        ? needValues[needValues.length - 1]
        : needValues[L - 2];

      need = prevNeed + Math.floor(currentStep * (L - 1) / 100) * 100;
    }

    if (L > 6) {
      needValues.push(need);
    }

    cumulative += need;

    const coin = 100 * L;

    table.push({
      level: L,
      need,
      cumulative,
      coin,
    });
  }

  return table;
}

export const LEVELS = generateLevelTable(100);

export function calculateLevel(experience) {
  let level = 1;
  for (const entry of LEVELS) {
    if (experience >= entry.cumulative) {
      level = entry.level + 1;
    } else {
      break;
    }
  }
  return Math.min(level, LEVELS.length);
}
