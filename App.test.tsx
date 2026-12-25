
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
import { ScenarioCompareModal } from "./components/modals/ScenarioCompareModal";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { InteractiveChart } from "./components/ui/InteractiveChart";
import { I18nProvider } from "./i18n/I18nContext";
import { UnitSystemProvider } from "./utils/unitSystem";
import { ToastProvider } from "./components/ui/Toast";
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
    expect(html).toContain("4. Detailed Component Verification &amp; Datasheets");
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

  it("renders UI and technical modals without raw LaTeX leaks", () => {
    const axisNode = initialData[0]?.children?.[0] || initialData[0];
    const motor = getFullMotorCatalog()[0];
    const samples = [
      renderToString(<App />),
      renderToString(<TechnicalReportModal isOpen={true} onClose={() => {}} data={initialData} />),
      renderToString(<ComponentDatasheetModal isOpen={true} onClose={() => {}} type="motor" motor={motor} appliedRadialForce={250} />),
      renderToString(<CatalogExplorerModal isOpen={true} onClose={() => {}} />),
      renderToString(<SharedDcBusModal isOpen={true} onClose={() => {}} data={initialData} />),
      renderToString(<MechanicalResonanceModal isOpen={true} onClose={() => {}} selectedAxis={axisNode} />)
    ];
    const rawLatexRe = /\$[^{}\s$][^$]*\$|\\(?:varnothing|mu|Omega|eta|times|phi|tau|omega|alpha|beta|gamma|delta|sigma|pi|theta|lambda|sqrt|frac|O)\b/;
    for (const html of samples) {
      const visibleMarkup = html.replace(/<!--[\s\S]*?-->/g, '');
      expect(visibleMarkup).not.toMatch(rawLatexRe);
    }
  });

  it("renders ScenarioCompareModal, ErrorBoundary, and oscilloscope InteractiveChart cleanly", () => {
    const axisNode = initialData[0]?.children?.[0] || initialData[0];

    const compareHtml = renderToString(
      <I18nProvider>
        <UnitSystemProvider>
          <ToastProvider>
            <ScenarioCompareModal
              isOpen={true}
              onClose={() => {}}
              selectedAxis={axisNode}
              data={initialData}
              camTables={[]}
            />
          </ToastProvider>
        </UnitSystemProvider>
      </I18nProvider>
    );
    expect(compareHtml).toContain("A: Current Axis Config");
    expect(compareHtml).toContain("Direct-Drive");

    const healthyHtml = renderToString(
      <I18nProvider>
        <ErrorBoundary>
          <div>Healthy Workspace Child</div>
        </ErrorBoundary>
      </I18nProvider>
    );
    expect(healthyHtml).toContain("Healthy Workspace Child");
    expect(ErrorBoundary.getDerivedStateFromError(new Error("Boom"))).toEqual({
      hasError: true,
      errorMessage: "Boom"
    });

    const chartHtml = renderToString(
      <InteractiveChart
        xLabel="Time"
        xValues={[0, 0.5, 1.0]}
        series={[{ id: "vel", label: "Velocity", color: "#2563eb", unit: "mm/s", values: [0, 100, 0] }]}
      />
    );
    expect(chartHtml).toContain("Cursors A/B");
    expect(chartHtml).toContain("SVG");
  });
});
