# Motion-Size v2.5.0

Professional electromechanical motion sizing suite for industrial servo axes, mechanical transmissions, electronic cams, multi-axis synchronism, shared DC bus energy recovery, thermal simulation, torsional resonance, and functional safety verification.

## Capabilities

- **Project Architecture & Persistence**: Hierarchical Power Groups, Axes, Motors/Drives, Gearboxes, and Mechanisms backed by Zustand + Immer undo/redo history, JSON schema validation (`zod`), and `localStorage` autosave.
- **Physics & Simulation Engine**: Web Worker-accelerated trapezoidal/S-curve/cam/custom-trace profile simulation (`utils/motionSimulation.ts`), 4-quadrant motoring/regeneration efficiency, 2-mass torsional resonance, thermal node RC model, bearing $L_{10h}$ fatigue, voltage-speed back-EMF envelope, drive RMS/peak current verification, and cable voltage-drop sizing (`utils/physics.ts`).
- **Cam Synthesis & Optimization**: Interactive electronic cam editor (`CamEditor.tsx`), multi-axis synchronism, and **OptimusCAM** (rotary knife & flying shear synthesis, ZV/ZVD input shaping FFT analysis, DC bus phase shift optimization).
- **Industrial Imports & Exports**: CSV/DXF/scope trace ingestion, Siemens TIA Portal (`TO_PositioningAxis`), Beckhoff TwinCAT 3, Rockwell Studio 5000, PLCopen XML, STEP AP242, IGES 5.3, Heidenhain/ISO G-code, printable PDF/HTML technical dossier, and global BOM.
- **CAD/CAE UI**: Light & Dark workspaces (`theme` persisted), tabbed ribbon, `Ctrl+K` command palette, interactive synchronized charts, and 3D isometric multi-axis kinematics visualizer.

## Development

```bash
npm install
npm run dev
```

## Scripts

- `npm run dev` — Start Vite development server on port `3000`.
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`).
- `npm run test` — Run Vitest unit and UI regression tests (`vitest run`).
- `npm run lint` — Run ESLint across the repository (`eslint .`).
- `npm run lint:fix` — Run ESLint with automatic fixes.
- `npm run format` / `npm run format:check` — Format or verify formatting with Prettier.
- `npm run build` — Run typecheck and build production bundle (`vite build`).
