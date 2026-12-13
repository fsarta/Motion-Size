
import { describe, it, expect } from "vitest";
import React from "react";
import { renderToString } from "react-dom/server";
import App from "./App";
import { TechnicalReportModal } from "./components/modals/TechnicalReportModal";
import { ComponentDatasheetModal } from "./components/modals/ComponentDatasheetModal";
import { CatalogExplorerModal } from "./components/modals/CatalogExplorerModal";
import { SystemCheckModal } from "./components/modals/SystemCheckModal";
import { GlobalBomModal } from "./components/modals/GlobalBomModal";
import { MaxStopModal } from "./components/modals/MaxStopModal";
import { CamTableManagerModal } from "./components/modals/CamTableManagerModal";
import { DocModal } from "./components/modals/DocModal";
import { AboutModal } from "./components/modals/AboutModal";
import { SharedDcBusModal } from "./components/modals/SharedDcBusModal";
import { MechanicalResonanceModal } from "./components/modals/MechanicalResonanceModal";
import { PlcCodeExportModal } from "./components/modals/PlcCodeExportModal";
import { ScopeTraceModal } from "./components/modals/ScopeTraceModal";
import { ThermalSimulationModal } from "./components/modals/ThermalSimulationModal";
import { GearboxOptimizerModal } from "./components/modals/GearboxOptimizerModal";
import { SingleLineDiagramModal } from "./components/modals/SingleLineDiagramModal";
import { MechanicalFatigueModal } from "./components/modals/MechanicalFatigueModal";
import { DirectDriveModal } from "./components/modals/DirectDriveModal";
import { MultiAxisSyncModal } from "./components/modals/MultiAxisSyncModal";
import { FunctionalSafetyModal } from "./components/modals/FunctionalSafetyModal";
import { OptimusCamModal } from "./components/modals/OptimusCamModal";
import { initialData } from "./initialData";
import { getFullMotorCatalog, getFullDriveCatalog, getFullGearboxCatalog } from "./catalogData";

describe("Complete UI Render Verification", () => {
  it("renders main App without crashing", () => {
    const html = renderToString(<App />);
    expect(html).toBeDefined();
    expect(html.length).toBeGreaterThan(100);
  });

  it("renders TechnicalReportModal without crashing", () => {
    const html = renderToString(<TechnicalReportModal isOpen={true} onClose={() => {}} data={initialData} />);
    expect(html).toBeDefined();
    expect(html).toContain("4. Certified Component Technical Datasheets");
  });

  it("renders ComponentDatasheetModal for motor, drive, gearbox", () => {
    const motor = getFullMotorCatalog()[0];
    const drive = getFullDriveCatalog()[0];
    const gearbox = getFullGearboxCatalog()[0];

    const motorHtml = renderToString(<ComponentDatasheetModal isOpen={true} onClose={() => {}} type="motor" motor={motor} appliedRadialForce={250} />);
    expect(motorHtml).toContain("ISO 281");

    const driveHtml = renderToString(<ComponentDatasheetModal isOpen={true} onClose={() => {}} type="drive" drive={drive} />);
    expect(driveHtml).toBeDefined();

    const gbHtml = renderToString(<ComponentDatasheetModal isOpen={true} onClose={() => {}} type="gearbox" gearbox={gearbox} appliedRadialForce={500} />);
    expect(gbHtml).toContain("ISO 281");
  });

  it("renders CatalogExplorerModal without crashing", () => {
    const html = renderToString(
      <CatalogExplorerModal
        isOpen={true}
        onClose={() => {}}
        onSelectMotor={() => {}}
        onSelectDrive={() => {}}
        onSelectGearbox={() => {}}
      />
    );
    expect(html).toBeDefined();
  });

  it("renders other auxiliary modals without crashing", () => {
    expect(renderToString(<SystemCheckModal isOpen={true} onClose={() => {}} data={initialData} />)).toBeDefined();
    expect(renderToString(<GlobalBomModal isOpen={true} onClose={() => {}} data={initialData} />)).toBeDefined();
    expect(renderToString(<MaxStopModal isOpen={true} onClose={() => {}} data={initialData} />)).toBeDefined();
    expect(renderToString(<CamTableManagerModal isOpen={true} onClose={() => {}} />)).toBeDefined();
    expect(renderToString(<DocModal isOpen={true} onClose={() => {}} />)).toBeDefined();
    expect(renderToString(<AboutModal isOpen={true} onClose={() => {}} />)).toBeDefined();
  });

  it("renders all 7 advanced mechatronics suite modals without crashing", () => {
    const axisNode = initialData[0]?.children?.[0] || initialData[0];

    expect(renderToString(<SharedDcBusModal isOpen={true} onClose={() => {}} data={initialData} />)).toContain("Shared DC Bus");
    expect(renderToString(<MechanicalResonanceModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)).toContain("2-Mass");
    expect(renderToString(<PlcCodeExportModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)).toContain("PLC Motion Code");
    expect(renderToString(<ScopeTraceModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)).toContain("Scope Trace");
    expect(renderToString(<ThermalSimulationModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)).toContain("Dynamic Thermal");
    expect(renderToString(<GearboxOptimizerModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} onApplyGearbox={() => {}} />)).toContain("Transmission Ratio Optimizer");
    expect(renderToString(<SingleLineDiagramModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)).toContain("Single-Line");
    expect(renderToString(<MechanicalFatigueModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)).toContain("Mechanical Transmission Fatigue");
    expect(renderToString(<DirectDriveModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)).toContain("Direct-Drive");
    expect(renderToString(<MultiAxisSyncModal isOpen={true} onClose={() => {}} data={initialData} />)).toContain("Multi-Axis Synchronism");
    expect(renderToString(<FunctionalSafetyModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)).toContain("Functional Safety");
    expect(renderToString(<OptimusCamModal isOpen={true} onClose={() => {}} />)).toContain("OPTIMUS-CAM");
  });
});
