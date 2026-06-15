import { Building } from "@/buildingAPI";

/**
 * Defines the museum's room layout: each room with its dimensions and any
 * containment or alignment relationship to its neighbors, then connects
 * them with doors.
 *
 * @returns The finalized building, ready for rendering and collision.
 */
export const createBuildings = () => {
  const building = new Building();

  const hangar = building.addRoom('hangar', {
    width: 12.52,
    depth: 49.30,
    playerSpawn: { x: 2.91, z: 21.65 },
    floor: { color: 'white', grid: { color: 'black' } },
    roof: { color: 'white', grid: { color: 'black' } },
  });

  const entrance = building.addRoom('entrance', {
    width: 6.70,
    depth: 6,
    inside: hangar,
    attach: hangar.south,
    align: 'east',
    floor: { color: 'white', grid: { color: 'black' } },
    roof: { color: 'white', grid: { color: 'black' } },
  });

  const basement = building.addRoom('basement', {
    width: 2.8,
    depth: 9.6,
    inside: hangar,
    attach: entrance.north,
    align: 'east',
  });

  const studio = building.addRoom('studio', {
    width: 8.96,
    depth: 11.36,
    inside: hangar,
    attach: hangar.north,
    align: 'east',
  });

  building.addDoor(entrance.north, { width: 1.2, flush: 'west' });
  building.addDoor(basement.west, { width: 1.2, offset: 1.5 });
  building.addDoor(studio.west, { width: 1.2, offset: -2 });

  return building.build();
};