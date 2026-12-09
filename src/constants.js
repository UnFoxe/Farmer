export const GAME = {
  columns: 100,
  rows: 100,
  coordinateMin: -50,
  coordinateMax: 49,
  initialMoney: 100,
  inventorySlots: 10,
  // Лимит размера стопки убран: без этого со склада можно было продать
  // не более 99 единиц за раз (стопка не разрасталась выше 99).
  inventoryStackSize: Infinity,
  inventoryColumns: 5,
  playerSpeed: 4.7,
  interactionRange: 1.7,
  playerStart: { column: -4, row: 1 },
  experiencePerHarvest: 10,
  plotPositions: [
    { column: 0, row: 0 },
    { column: 1, row: 0 },
    { column: 2, row: 0 },
    { column: 0, row: 1 },
    { column: 1, row: 1 },
    { column: 2, row: 1 },
    { column: 0, row: 2 },
    { column: 1, row: 2 },
    { column: 2, row: 2 },
  ],
};

export const CROP = {
  wheatStageTimesMs: [4000, 12000],
};
