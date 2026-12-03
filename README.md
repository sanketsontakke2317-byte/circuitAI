# CircuitAI

Design • Simulate • Understand

CircuitAI is a Prompt-Based Circuit Designing and Simulation System. This application provides a modern, interactive electronic circuit laboratory designed specifically for engineering students to explore circuit analysis with AI assistance.

## Architecture

This project is built with a strictly decoupled architecture:
1. **Frontend**: React + Vite + TypeScript
2. **UI Toolkit**: TailwindCSS + `lucide-react` for polished icons
3. **Schematic Layer**: `@xyflow/react` for interactive, node-based diagrams
4. **Data Visualization**: `chart.js` & `react-chartjs-2` for oscilloscope waveforms

### Separation of Concerns
- **AI Prompt Engine (`src/services/aiService.ts`)**: Interprets natural language and returns a structured JSON `CircuitModel`.
- **Data Model (`src/circuit/model/CircuitModel.ts`)**: The single source of truth describing components and connections.
- **Schematic UI (`src/components/schematic/SchematicEditor.tsx`)**: Connects to the data model and renders the circuit using React Flow nodes.
- **Simulation Engine (`src/simulation/adapters/simulator.ts`)**: Reads the data model, computes circuit mathematics (e.g., Ohm's law, voltage division), and outputs results independently of UI updates.
- **Global State (`src/context/AppContext.tsx`)**: Bridges AI logic, the editor workspace, the properties panel, and simulation updates smoothly.

## Third-Party Libraries Used

- `react`, `react-dom` - Core web framework
- `vite` - Lightning-fast build tool
- `tailwindcss`, `postcss`, `autoprefixer` - Utility-first CSS styling
- `@xyflow/react` - Drag-and-drop schematic editor framework
- `chart.js`, `react-chartjs-2` - Dynamic simulation waveforms
- `lucide-react` - Professional icon pack

## How to Run

1. `npm install`
2. `npm run dev`
3. Visit `http://localhost:5173/` in your browser.

## Using the Demo

1. In the top "Ask AI" search bar, paste the prompt:
   `Create a voltage divider using 4.7kΩ and 10kΩ resistors with a 12V source.`
2. Press Enter.
3. The AI mock service will "generate" the circuit json and render the schematic dynamically.
4. Click the `▶ Simulate` button in the top right to execute calculations.
5. The bottom panel will update with real simulated values for Voltage, Current, and Power!
