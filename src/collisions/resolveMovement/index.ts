import type { IAABB } from '@/types';

interface IVec2 {
  x: number;
  z: number;
}

const collides = (
  cx: number,
  cz: number,
  playerMinY: number,
  playerMaxY: number,
  obstacles: IAABB[],
  radius: number,
): boolean => {
  for (const aabb of obstacles) {
    if (playerMaxY < aabb.minY || playerMinY > aabb.maxY) continue;

    // find the closest point on the AABB to the circle center
    const closestX = Math.max(aabb.minX, Math.min(cx, aabb.maxX));
    const closestZ = Math.max(aabb.minZ, Math.min(cz, aabb.maxZ));

    // squared distance from circle center to that closest point
    const dx = cx - closestX;
    const dz = cz - closestZ;

    // compare squared distance to squared radius to skip a sqrt
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
};

export const resolveMovement = (
  current: IVec2,
  intended: IVec2,
  obstacles: IAABB[],
  radius: number,
  playerMinY: number,
  playerMaxY: number,
): IVec2 => {
  let safeX = current.x;
  let safeZ = current.z;

  if (!collides(intended.x, current.z, playerMinY, playerMaxY, obstacles, radius)) {
    safeX = intended.x;
  }

  if (!collides(safeX, intended.z, playerMinY, playerMaxY, obstacles, radius)) {
    safeZ = intended.z;
  }

  return { x: safeX, z: safeZ };
};
