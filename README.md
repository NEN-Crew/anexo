# Anexo

A first-person walkthrough of a virtual gallery built with Three.js.

The player moves around with WASD and the mouse, walks up to an exhibit, presses `E`, and gets a side panel with the exhibit's information alongside an orbitable 3D preview of the piece.

## Quick Start

### 1. Clone and install dependencies

```bash
git clone https://github.com/NEN-Crew/anexo.git
cd anexo
npm install
```

### 2. Start the development server

```bash
npm run dev
```

Open `http://localhost:5173` in your browser.

## Controls

- **WASD** to move
- **Mouse** to look around
- **E** to open an exhibit's panel when the hint appears, and again to close it

## Tech Stack

- **Vite** + **React 19** + **TypeScript**
- **Three.js** (r0.183) for rendering, the `GLTFLoader` and `DRACOLoader` for Draco-compressed GLBs, `OrbitControls` for the menu's model preview
- Custom collision (AABB-based) — Rapier integration is planned

The `@/` alias maps to `src/` (configured in `tsconfig.app.json` and resolved by Vite).

## Project Structure

```
src/
  assets/                  # Static assets
  buildingAPI/             # Author-time API for declaring rooms, doors, windows
    entities/              # Building, Room, Wall
    graph/                 # BuildingGraph: resolves coordinates, merges edges
    mesh/                  # generateMeshes: produces Three.js geometry
    constants.ts
    errors.ts
    types.ts
    index.ts
  collisions/              # Movement-vs-AABB collision resolution
    resolveMovement/
    index.ts
  components/              # React components
    InteractionMenu/       # Side panel shown on E
      ModelPreview/        # 3D model viewer inside the menu
      index.tsx
    index.ts
  input/                   # Pointer-lock and keyboard event wiring
    createKeyboardControl/
    createMouseControl/
    index.ts
  player/                  # Per-frame player movement
    applyMovement/
    index.ts
  scenes/                  # Scene authoring
    Interactable/          # Generic exhibit class (loads GLB, exposes AABB)
    createBuildings/       # Authors the gallery via the buildingAPI
    createInteractables/   # Authors the exhibits placed in the gallery
    modelCache.ts          # Memoized GLTF loader, shared by scene + preview
    index.ts
  App.tsx                  # Root component, main render loop, screen state
  App.css                  # Component styles
  constants.ts             # CAMERA_HEIGHT, PLAYER_RADIUS, WALL_HEIGHT
  index.css                # Reset
  main.tsx                 # Entry point
  models.ts                # Model URL registry
  types.ts                 # Shared TypeScript interfaces
```

## The buildingAPI

Rooms, doors, and windows are declared through `buildingAPI` rather than positioned by hand. The author describes adjacency (which wall a new room attaches to, which side it aligns with) and the API resolves world coordinates, merges shared walls, places openings, and generates the meshes.

Authoring happens in two phases:

1. **Declaration.** `addRoom`, `addDoor`, and `addWindow` collect specifications. These calls only validate what's checkable in isolation (room name uniqueness, positive dimensions, walls belonging to the building).
2. **Resolution.** `build()` resolves centers, builds the corner-and-edge graph, places openings, and returns the scene group, collision obstacles, and player spawn point.

A `Room` returned from `addRoom` is a handle. Its `north`, `south`, `east`, and `west` walls are anchors used by subsequent calls.

### Adding a new room

Rooms live in `src/scenes/createBuildings/createBuildings.ts`. Every building must have exactly one room that declares a `playerSpawn`; every other room attaches to an existing wall.

```ts
// 1. The spawn room: no `attach`, has `playerSpawn`.
const hangar = building.addRoom('hangar', {
  width: 6.26,
  depth: 24.65,
  playerSpawn: { x: 1.455, z: 10.825 },
  floor: { color: 'white', grid: { color: 'black' } },
  roof: { color: 'white', grid: { color: 'black' } },
});

// 2. A second room attached to the hangar's south wall, aligned east.
//    `align` says which end of the parent wall the new room snaps to.
const entrance = building.addRoom('entrance', {
  width: 3.35,
  depth: 3,
  inside: hangar,        // share the parent's interior; no separating wall
  attach: hangar.south,
  align: 'east',
});

// 3. A door connecting the entrance's north wall to the hangar,
//    flush with the west edge of the opening.
building.addDoor(entrance.north, { width: 1.2, flush: 'west' });

// 4. Resolve.
const { group, obstacles, spawnPoint } = building.build();
```

A few rules worth knowing:

- **`align` follows the parent wall's axis.** A north/south wall runs east-west, so the new room aligns `east` or `west`. An east/west wall aligns `north` or `south`.
- **`inside`** marks the new room as part of the parent's interior. Use it for sub-rooms inside a larger space; omit it for adjacent rooms that need a separating wall.
- **`flush` and `offset` are mutually exclusive** on doors and windows. `flush` snaps to a wall edge; `offset` positions the opening relative to the wall's midpoint.
- **Doors and windows can span two rooms** by passing two walls: `building.addDoor(roomA.east, roomB.west, options)`.

Validation errors thrown from `addRoom`/`addDoor`/`addWindow` fire at declaration time. Geometry-dependent errors (overlapping rooms, ambiguous walls, invalid opening placement) fire from `build()`.

## Adding a new Interactable

An `Interactable` is a placed 3D exhibit with collision, a proximity check, and an `IExhibitInfo` payload that drives the menu.

**1. Register the model URL** in `src/models.ts`:

```ts
export const Model = {
  Buddha: '/models/buddha.glb',
  // Add new entries here. The value is the public URL of the GLB.
  YourPiece: '/models/your-piece.glb',
} as const;
```

Drop the corresponding `.glb` in `public/models/`.

**2. Add the Interactable** in `src/scenes/createInteractables/createInteractables.ts`:

```ts
yourPiece: new Interactable({
  model: Model.YourPiece,
  position: { x: 2, z: -1 },     // world position (Y is computed from targetHeight)
  targetHeight: 1.5,             // model is scaled so its bounding box height matches
  interactionRange: 2,           // how close the player must be (in metres)
  collisionSize: { width: 1, depth: 1 },
  exhibitInfo: {
    model: Model.YourPiece,      // same URL; the menu loads from the cache
    title: 'Your Piece',
    artist: 'Artist name',
    year: '...',
    origin: '...',
    medium: '...',
    dimensions: '...',
    description: '...',
    // Optional: if the GLB's authoring axes don't match a +Y-up world,
    // supply a basis here. The scene and the menu preview both use it,
    // so the player sees the same orientation in both places.
    rotation: new THREE.Matrix4().makeBasis(
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(0, 0, -1),
      new THREE.Vector3(0, 1, 0),
    ),
  },
}),
```

**3. Register it in `App.tsx`.** The render loop iterates over the array of interactables for the look-and-proximity raycast:

```ts
const { buddha, yourPiece } = Scenes.createInteractables();
const interactables = [buddha, yourPiece];
```

The model is fetched once and cached. The scene `Interactable` and the menu `ModelPreview` both clone from the same cached GLTF, so there's no second download and no second copy of the geometry in GPU memory.

## Planned

- Rapier-based collision (replacing the current AABB resolver)
- Wall occlusion for the look raycast (so exhibits hidden behind walls don't pop the hint)
- Additional exhibits
