import { CROP, GAME } from '../constants.js';
import { isResourceAvailable } from '../resources.js';

/**
 * Доменная логика грядок (world): хранение состояния тайлов, посадка, рост,
 * сбор урожая, обработка клика, рендер визуального представления.
 *
 * Побочные эффекты (деньги, опыт, сохранение, DOM за пределами грядки)
 * передаются через коллбэки, чтобы модуль оставался независимым от main.js.
 */
export function createFarmGrid({
  farmGridElement,
  TILE_SIZE = 128,
  gridOriginColumn = 0,
  gridOriginRow = 0,
  RESOURCES,
  savedPlots = null,
  worldSeed = null,
  onMoneyChange,
  onSave,
  onAddExperience,
  onAddPlantExperience,
  renderInventory,
  getSellPrice,
  showHarvestNotification,
  onPlotClick,
  onPlotMouseEnter,
  onPlotMouseLeave,
}) {
  const plots = new Map();
  const tileElements = [];

  /**
   * Текстуры поля. При генерации мира каждая плитка получает случайную текстуру
   * из трёх файлов, так что поле заполняется мозаикой world / world_2 / world_3.
   * Генерация детерминирована по сиду — поле не меняется при перезагрузке.
   */
  const WORLD_BACKGROUNDS = [
    new URL('../images/tile/world.png', import.meta.url).href,
    new URL('../images/tile/world_2.png', import.meta.url).href,
    new URL('../images/tile/world_3.png', import.meta.url).href,
    new URL('../images/tile/world_4.png', import.meta.url).href,
    new URL('../images/tile/world_5.png', import.meta.url).href,
  ];

  const resolvedWorldSeed = worldSeed || `seed-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  /**
   * Простой детерминированный ГСЧ (LCG) на основе строкового сида.
   */
  function createSeededRandom(seed) {
    let state = 0;
    for (let i = 0; i < seed.length; i += 1) {
      state = ((state << 5) - state + seed.charCodeAt(i)) | 0;
    }
    state = state || 1;
    return () => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state / 0x7fffffff;
    };
  }

  const seededRandom = createSeededRandom(resolvedWorldSeed);

  function randomWorldBackground() {
    const index = Math.floor(seededRandom() * WORLD_BACKGROUNDS.length);
    return `url(${WORLD_BACKGROUNDS[index]})`;
  }

  function getWorldSeed() {
    return resolvedWorldSeed;
  }

  const FIRST_PLOT_COLUMN = 0;
  const FIRST_PLOT_ROW = 0;

  function resourceNameFor(plot) {
    return plot.crop ? (plot.crop.resourceName || 'wheat') : null;
  }

  function stageTimesFor(plot) {
    return plot.crop
      ? plot.crop.stageTimesMs || CROP.wheatStageTimesMs
      : null;
  }

  function isCropReady(plot) {
    const stageTimes = stageTimesFor(plot);
    return !!plot.crop && !!stageTimes && plot.crop.stage >= stageTimes.length;
  }

  /**
   * Заполняет всё поле фоновой мозаикой: каждая 64×64 ячейка получает случайную
   * текстуру из world.png / world_2.png / world_3.png. Мозаика лежит под
   * игровыми грядками (z-index: -1), так что не мешает gameplay.
   */
  function createWorldMosaic(columns, rows) {
    const fragment = document.createDocumentFragment();
    const startCol = -Math.floor(columns / 2);
    const startRow = -Math.floor(rows / 2);
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < columns; col += 1) {
        const worldCol = startCol + col;
        const worldRow = startRow + row;
        const tile = document.createElement('div');
        tile.className = 'world-tile';
        tile.style.position = 'absolute';
        tile.style.left = `${(worldCol - gridOriginColumn + 0.5) * TILE_SIZE - TILE_SIZE / 2}px`;
        tile.style.top = `${(worldRow - gridOriginRow + 0.5) * TILE_SIZE - TILE_SIZE / 2}px`;
        tile.style.width = `${TILE_SIZE}px`;
        tile.style.height = `${TILE_SIZE}px`;
        tile.style.backgroundImage = randomWorldBackground();
        tile.style.backgroundSize = '100% 100%';
        tile.style.backgroundPosition = 'center';
        tile.style.backgroundRepeat = 'no-repeat';
        tile.style.zIndex = '-1';
        tile.style.pointerEvents = 'none';
        fragment.append(tile);
      }
    }
    farmGridElement.append(fragment);
  }

  /**
   * Создаёт все тайлы грядок, применяя сохранённое состояние.
   */
  function createFarm() {
    const columns = 40;
    const rows = 40;
    farmGridElement.style.width = `${columns * TILE_SIZE}px`;
    farmGridElement.style.height = `${rows * TILE_SIZE}px`;

    createWorldMosaic(columns, rows);

    const positions = [
      { column: 0, row: 0 },
      { column: 1, row: 0 },
      { column: 2, row: 0 },
      { column: 0, row: 1 },
      { column: 1, row: 1 },
      { column: 2, row: 1 },
      { column: 0, row: 2 },
      { column: 1, row: 2 },
      { column: 2, row: 2 },
    ];

    if (savedPlots) {
      Object.keys(savedPlots).forEach((key) => {
        const [column, row] = key.split(',').map(Number);
        if (!positions.some((p) => p.column === column && p.row === row)) {
          positions.push({ column, row });
        }
      });
    }

    positions.forEach(({ column, row }) => {
      const localColumn = column - gridOriginColumn;
      const localRow = row - gridOriginRow;
      const tile = document.createElement('div');
      tile.className = 'tile plot unworked';
      tile.style.position = 'absolute';
      tile.style.left = `${(localColumn + 0.5) * TILE_SIZE - TILE_SIZE / 2}px`;
      tile.style.top = `${(localRow + 0.5) * TILE_SIZE - TILE_SIZE / 2}px`;
      tile.style.width = `${TILE_SIZE}px`;
      tile.style.height = `${TILE_SIZE}px`;
      tile.style.backgroundImage = randomWorldBackground();
      tile.style.backgroundSize = '100% 100%';
      tile.style.backgroundPosition = 'center';
      tile.style.backgroundRepeat = 'no-repeat';
      tile.setAttribute('role', 'gridcell');
      tile.dataset.column = column;
      tile.dataset.row = row;
      farmGridElement.append(tile);

      const saved = savedPlots?.[`${column},${row}`];
      const savedCrop = saved?.crop;
      const resource = savedCrop ? RESOURCES[savedCrop.resourceName] : null;
      const isStartPlot = GAME.plotPositions.some(
        (p) => p.column === column && p.row === row,
      );
      const plot = {
        column,
        row,
        isTilled: saved?.isTilled ?? isStartPlot,
        crop: savedCrop
          ? {
              resourceName: savedCrop.resourceName,
              elapsedMs: savedCrop.elapsedMs ?? 0,
              stage: savedCrop.stage ?? 0,
              stageTimesMs: resource?.stageTimesMs,
            }
          : null,
        element: tile,
      };

    plots.set(`${column},${row}`, plot);
    tileElements.push(tile);
    renderPlot(plot);

    plot.element.addEventListener('click', (event) => {
      event.stopPropagation();
      if (onPlotClick) onPlotClick(plot);
    });
    plot.element.addEventListener('mouseenter', () => {
      if (onPlotMouseEnter) onPlotMouseEnter(plot);
    });
    plot.element.addEventListener('mouseleave', () => {
      if (onPlotMouseLeave) onPlotMouseLeave();
    });
  });
}

  /**
   * Отрисовывает одно грядку (классы, aria-label, спрайт культуры).
   * Если у ресурса есть загруженный спрайт текущей стадии — показывает картинку,
   * иначе — классическая SVG-анимация роста (ствол / листья / зерно).
   */
  function renderPlot(plot) {
    plot.element.classList.toggle('tilled', plot.isTilled);
    plot.element.classList.toggle('unworked', !plot.isTilled);

    const resourceName = resourceNameFor(plot);
    const resource = resourceName ? RESOURCES[resourceName] : null;
    const stageTimes = stageTimesFor(plot);

    plot.element.setAttribute(
      'aria-label',
      plot.crop
        ? isCropReady(plot)
          ? `Созревшая ${resource ? resource.name.toLowerCase() : resourceName}`
          : `Растущая ${resource ? resource.name.toLowerCase() : resourceName}`
        : plot.isTilled
          ? 'Вспаханная грядка'
          : 'Необработанная грядка',
    );

    if (!plot.crop) {
      const old = plot.element.querySelector('.crop');
      old?.remove();
      return;
    }

    // Определить спрайт текущей стадии (если есть)
    const stageImages = resource?.stageImages;
    const hasSprites = Array.isArray(stageImages) && stageImages.length > 0;
    const stageIndex = hasSprites ? Math.min(plot.crop.stage, stageImages.length - 1) : -1;
    const currentSprite = stageIndex >= 0 ? stageImages[stageIndex] : '';
    const useSprites = hasSprites && Boolean(currentSprite);

    let cropElement = plot.element.querySelector('.crop');

    // Если тип элемента не совпадает с нужным (img ↔ span) — заменить
    if (
      cropElement
      && ((useSprites && cropElement.tagName !== 'IMG')
        || (!useSprites && cropElement.tagName === 'IMG'))
    ) {
      cropElement.remove();
      cropElement = null;
    }

    if (!cropElement) {
      if (useSprites) {
        cropElement = document.createElement('img');
        cropElement.className = 'crop crop-sprite';
        cropElement.setAttribute('aria-hidden', 'true');
        cropElement.style.objectFit = 'contain';
      } else {
        cropElement = document.createElement('span');
        cropElement.className = 'crop';
        cropElement.setAttribute('aria-hidden', 'true');
        cropElement.innerHTML = [
          '<span class="crop-stalk"></span>',
          '<span class="crop-leaf crop-leaf-left"></span>',
          '<span class="crop-leaf crop-leaf-right"></span>',
          '<span class="crop-grain"></span>',
        ].join('');
      }
      plot.element.append(cropElement);
    }

    if (useSprites) {
      cropElement.src = currentSprite;
      cropElement.alt = '';
    }
    cropElement.className = `crop crop-stage-${plot.crop.stage}${useSprites ? ' crop-sprite' : ''}`;
  }

  /**
   * Форматирует время до созревания для тултипа.
   */
  function formatRemainingTime(plot) {
    if (!plot.crop) {
      return null;
    }
    const stageTimes = stageTimesFor(plot);
    const remainingMs = stageTimes[stageTimes.length - 1] - plot.crop.elapsedMs;
    if (plot.crop.stage >= stageTimes.length || remainingMs <= 0) {
      return 'Готово к сбору';
    }
    const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    const parts = [];
    if (hours > 0) parts.push(`${hours} ч`);
    if (minutes > 0 || hours > 0) parts.push(`${minutes} мин`);
    parts.push(`${seconds} сек`);
    return `До созревания: ${parts.join(' ')}`;
  }

  /**
   * Обновляет стадии роста всех культур за deltaMs.
   */
  function updateCrops(deltaMs) {
    plots.forEach((plot) => {
      const stageTimes = stageTimesFor(plot);
      if (!plot.crop || !stageTimes || plot.crop.stage >= stageTimes.length) {
        return;
      }

      plot.crop.elapsedMs += deltaMs;
      let stage = stageTimes.length;
      for (let index = 0; index < stageTimes.length; index += 1) {
        if (plot.crop.elapsedMs < stageTimes[index]) {
          stage = index;
          break;
        }
      }

      if (stage > plot.crop.stage) {
        plot.crop.stage = stage;
        renderPlot(plot);
      }
    });
  }

  /**
   * Пытается посадить выбранную культуру на грядку. Возвращает true при успехе.
   * Вызывает onMoneyChange и onSave.
   */
  function plantAtPlot(plot, resourceName, playerColumn, playerRow, money, playerLevel, shouldSave = true) {
    if (!resourceName || !plot.isTilled || plot.crop) {
      return { success: false, money };
    }

    const inRange = Math.max(
      Math.abs(plot.column - playerColumn),
      Math.abs(plot.row - playerRow),
    ) <= 2;
    if (!inRange) {
      return { success: false, money };
    }

    const resource = RESOURCES[resourceName];
    if (!resource || money < resource.buyPrice) {
      return { success: false, money };
    }

    if (!isResourceAvailable(resource, playerLevel)) {
      return { success: false, money };
    }

    const newMoney = money - resource.buyPrice;
    plot.crop = {
      resourceName,
      elapsedMs: 0,
      stage: 0,
      stageTimesMs: resource.stageTimesMs,
    };
    renderPlot(plot);
    if (onMoneyChange) onMoneyChange(newMoney);
    if (shouldSave && onSave) onSave();
    return { success: true, money: newMoney };
  }

  /**
   * Собирает зрелый урожай с грядки. Возвращает объект с наградой или null.
   */
  function harvestPlot(plot, inventoryStackSize, addResourceToInventory) {
    if (!plot.crop || !isCropReady(plot)) {
      return null;
    }
    const resourceName = resourceNameFor(plot);
    const resource = RESOURCES[resourceName];
    if (!resource) {
      return null;
    }

    if (!addResourceToInventory(resourceName)) {
      return null;
    }

    const exp = resource.experience ?? 0;
    plot.crop = null;
    renderPlot(plot);
    if (onAddExperience) onAddExperience(resourceName);
    if (onAddPlantExperience) onAddPlantExperience(resourceName);
    if (showHarvestNotification) {
      showHarvestNotification(resourceName, exp);
    }
    if (onSave) onSave();
    return { resourceName, exp };
  }

  /**
   * Обработка клика по грядке: вспашка / посадка / сбор.
   * playerColumn/playerRow — текущая плитка игрока (для проверки дистанции).
   */
  function handlePlotClick(plot, playerColumn, playerRow, selectedPlantForPlanting, money, addResourceToInventory, playerLevel) {
    if (!plot.isTilled) {
      plot.isTilled = true;
      renderPlot(plot);
      if (onSave) onSave();
      return { money };
    }

    if (plot.crop && !isCropReady(plot)) {
      return { money };
    }

    if (plot.crop) {
      const result = harvestPlot(plot, 99, addResourceToInventory);
      return { money, harvested: Boolean(result), resource: result?.resourceName };
    }

    if (selectedPlantForPlanting) {
      return plantAtPlot(
        plot,
        selectedPlantForPlanting,
        playerColumn,
        playerRow,
        money,
        playerLevel,
      );
    }

    return { money };
  }

  /**
   * Вспахивает или создаёт грядку под игроком (мотыга).
   */
  function createPlotUnderPlayer(column, row, coordinateMin, coordinateMax) {
    if (
      column < coordinateMin
      || column > coordinateMax
      || row < coordinateMin
      || row > coordinateMax
    ) {
      return null;
    }

    const existingPlot = plots.get(`${column},${row}`);
    if (existingPlot) {
      existingPlot.isTilled = true;
      renderPlot(existingPlot);
      return existingPlot;
    }

    const localColumn = column - gridOriginColumn;
    const localRow = row - gridOriginRow;
    const tile = document.createElement('div');
    tile.className = 'tile plot unworked';
    tile.style.position = 'absolute';
    tile.style.left = `${(localColumn + 0.5) * TILE_SIZE - TILE_SIZE / 2}px`;
    tile.style.top = `${(localRow + 0.5) * TILE_SIZE - TILE_SIZE / 2}px`;
    tile.style.width = `${TILE_SIZE}px`;
    tile.style.height = `${TILE_SIZE}px`;
    tile.style.backgroundImage = randomWorldBackground();
    tile.style.backgroundSize = '100% 100%';
    tile.style.backgroundPosition = 'center';
    tile.style.backgroundRepeat = 'no-repeat';
    tile.setAttribute('role', 'gridcell');
    tile.dataset.column = column;
    tile.dataset.row = row;
    tile.setAttribute('aria-label', 'Необработанная грядка');
    farmGridElement.append(tile);

    const plot = { column, row, isTilled: true, crop: null, element: tile };
    plots.set(`${column},${row}`, plot);
    tileElements.push(tile);
    renderPlot(plot);
    if (onSave) onSave();
    return plot;
  }

  /**
   * Удаляет пустую грядку (без урожая) полностью.
   * Возвращает true если грядка была удалена, false если не найдена или на ней растёт культура.
   */
  function removePlot(column, row) {
    const plot = plots.get(`${column},${row}`);
    if (!plot) {
      return false;
    }
    if (plot.crop) {
      return false;
    }

    plot.element.remove();
    const index = tileElements.indexOf(plot.element);
    if (index !== -1) {
      tileElements.splice(index, 1);
    }
    plots.delete(`${column},${row}`);

    if (onSave) onSave();
    return true;
  }

  /**
   * Привязывает обработчики тултипа культуры к элементу грядки.
   */
  function bindCropTooltip(plot, cropTooltipElement, showCropTooltip, hideCropTooltip) {
    if (plot.element.dataset.tooltipBound === 'true') {
      return;
    }
    plot.element.dataset.tooltipBound = 'true';
    plot.element.addEventListener('mouseenter', (event) => showCropTooltip(plot, event));
    plot.element.addEventListener('mousemove', (event) => {
      cropTooltipElement.style.left = `${event.clientX + 12}px`;
      cropTooltipElement.style.top = `${event.clientY + 12}px`;
    });
    plot.element.addEventListener('mouseleave', hideCropTooltip);
  }

  /**
   * Привязывает обработчик клика к элементу грядки.
   */
  function bindPlotClick(plot, onClick) {
    plot.element.addEventListener('click', (event) => {
      event.stopPropagation();
      onClick(plot);
    });
  }

  function getPlot(column, row) {
    return plots.get(`${column},${row}`);
  }

  function getAllPlots() {
    return plots;
  }

  function getTileElements() {
    return tileElements;
  }

  createFarm();

  return {
    getPlot,
    getAllPlots,
    getTileElements,
    getWorldSeed,
    renderPlot,
    formatRemainingTime,
    updateCrops,
    plantAtPlot,
    harvestPlot,
    handlePlotClick,
    createPlotUnderPlayer,
    bindCropTooltip,
    bindPlotClick,
    isCropReady,
    removePlot,
  };
}
