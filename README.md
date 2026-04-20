## Quick Start

### 1. Clone and install dependencies

​```bash
git clone https://github.com/NEN-Crew/anexo.git
cd anexo
npm install
​```

### 2. Start the development server

​```bash
npm run dev
​```

Open `http://localhost:5173` in your browser.

## Project Structure

​```
src/
  assets/          # Static assets (Vite default)
  bodies/          # Rapier rigid body setup, one folder per physical object
    FloorBody/
    MarkerBody/
    PlayerBody/
    index.ts
  controls/        # Input handling
    applyMovement/
    createKeyboardControl/
    createMouseControl/
    index.ts
  physics/         # Rapier world initialization and physics loop
    applyPhysics/
    index.ts
    types.ts
  scenes/          # Three.js scene objects
    Grid/
    PlayerMarker/
    index.ts
  App.tsx          # Root component, render loop, screen state
  App.css          # Component styles (title screen, WASD HUD)
  constants.ts     # Global constants (gravity, camera height)
  types.ts         # Shared TypeScript interfaces
  main.tsx         # Entry point
​```