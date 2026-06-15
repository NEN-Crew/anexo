import { Building } from "@/buildingAPI";

/**
 * Defines the building's room layout: each room with its dimensions and any
 * containment or alignment relationship to its neighbors, then connects
 * them with doors.
 *
 * @returns The finalized building, ready for rendering and collision.
 */
export const createBuildings = () => {
  const building = new Building();
  
  const hangar = building.addRoom('hangar', {
    width: 6.26,
    depth: 24.65,
    playerSpawn: { x: 1.455, z: 10.825 },
    floor: { color: 'white', grid: { color: 'black' } },
    roof: { color: 'white', grid: { color: 'black' } },
  });
  
  const entrance = building.addRoom('entrance', {
    width: 3.35,
    depth: 3,
    inside: hangar,
    attach: hangar.south,
    align: 'east',
    floor: { color: 'white', grid: { color: 'black' } },
    roof: { color: 'white', grid: { color: 'black' } },
  });
  
  const basement = building.addRoom('basement', {
    width: 1.4,
    depth: 4.8,
    inside: hangar,
    attach: entrance.north,
    align: 'east',
  });
  
  const studio = building.addRoom('studio', {
    width: 4.48,
    depth: 5.68,
    inside: hangar,
    attach: hangar.north,
    align: 'east',
  });
  
  const bathroomArea = building.addRoom('bathroomArea', {
    width: 3.15,
    depth: 3.44,
    attach: hangar.west,
    align: 'north',
    floor: { color: 'white', grid: { color: 'black' } },
    roof: { color: 'white', grid: { color: 'black' } },
  });
  
  const bathroom1 = building.addRoom('bathroom1', {
    width: 1.64,
    depth: 1.82,
    inside: bathroomArea,
    attach: bathroomArea.north,
    align: 'east',
  });
  
  const bathroom2 = building.addRoom('bathroom2', {
    width: 1.51,
    depth: 1.82,
    inside: bathroomArea,
    attach: bathroomArea.north,
    align: 'west',
  });
  
  const externalArea = building.addRoom('externalArea', {
    width: 3.39,
    depth: 4.37,
    attach: bathroomArea.west,
    align: 'north',
    floor: { color: 'white', grid: { color: 'black' } },
    roof: { color: 'white', grid: { color: 'black' } },
  });
  
  building.addDoor(entrance.north, { width: 1.2, flush: 'west' });
  building.addDoor(basement.west, { width: 1.2, offset: 1.5 });
  building.addDoor(studio.west, { width: 1.2, offset: -2 });
  building.addDoor(hangar.west, bathroomArea.east, { width: 1.2, flush: 'south' });
  building.addDoor(bathroomArea.west, externalArea.east, { width: 1.2, flush: 'south' });
  building.addDoor(bathroom1.south, { width: 1, flush: 'east' });
  building.addDoor(bathroom2.south, { width: 1, flush: 'west' });
  
  return building.build();
};