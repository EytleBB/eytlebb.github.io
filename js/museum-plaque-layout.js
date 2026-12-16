// Consistent exhibition label height; x on the artwork plane points to its right.
export const PLAQUE_WIDTH = 0.38;
export const PLAQUE_HEIGHT = 0.24;
export const PLAQUE_HEIGHT_FROM_FLOOR = 1.37;
export const PLAQUE_FOCUS_DISTANCE = 0.48;
export const WALL_PANEL_HALF_WIDTH = 2.09; // Includes the outer shadow reveal.

// Local to the plaque face, with +Z pointing towards the viewer.
export const STAND_PARTS = [
  { finish: 'gold', size: [PLAQUE_WIDTH + 0.022, PLAQUE_HEIGHT + 0.022, 0.058], centre: [0, PLAQUE_HEIGHT_FROM_FLOOR, -0.034] },
  { finish: 'shadow', size: [0.078, PLAQUE_HEIGHT_FROM_FLOOR, 0.046], centre: [0, PLAQUE_HEIGHT_FROM_FLOOR / 2, -0.074] },
  { finish: 'gold', size: [0.32, 0.035, 0.16], centre: [0, 0.0175, -0.074] },
];
export const STAND_TOP = STAND_PARTS[0].centre[1] + STAND_PARTS[0].size[1] / 2;

export function plaquePlacement(side, artworkWidth, frameBorder, localZ, halfWidth = 3) {
  const outerEdge = Math.max(WALL_PANEL_HALF_WIDTH, artworkWidth / 2 + frameBorder);
  const offset = outerEdge + 0.12 + PLAQUE_WIDTH / 2;
  return {
    x: side * (halfWidth - 0.018),
    y: PLAQUE_HEIGHT_FROM_FLOOR,
    z: localZ + side * offset,
    rotationY: -side * Math.PI / 2,
  };
}
