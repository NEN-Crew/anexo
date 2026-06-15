import type { IAABB } from '@/types';

interface IVec2 {
  x: number;
  z: number;
}

/**
 * Tests whether a vertical cylinder at (cx, cz) with the given radius and
 * vertical extent [playerMinY, playerMaxY] overlaps any AABB in `obstacles`.
 * Vertical extents are checked first as a cheap reject; the horizontal test
 * compares the squared distance from the cylinder center to the closest point
 * on each box against the squared radius, avoiding a sqrt per box.
 *
 * @param cx          Cylinder center, X axis.
 * @param cz          Cylinder center, Z axis.
 * @param playerMinY  Bottom of the cylinder, world Y.
 * @param playerMaxY  Top of the cylinder, world Y.
 * @param obstacles   AABBs to test against.
 * @param radius      Cylinder radius.
 * @returns true if the cylinder overlaps any obstacle.
 */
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

/**
 * Resolves a desired XZ move against obstacles by testing each axis
 * independently: first X then Z. If a single axis is blocked, the other still
 * applies, so the player slides along walls instead of getting stuck.
 *
 * @param current     Current XZ position.
 * @param intended    Desired XZ position after this frame's input.
 * @param obstacles   AABBs the player must not enter.
 * @param radius      Player collision radius.
 * @param playerMinY  Bottom of the player's vertical extent.
 * @param playerMaxY  Top of the player's vertical extent.
 * @returns The closest safe XZ position to `intended`.
 */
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