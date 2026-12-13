import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { useI18n } from '../../i18n/I18nContext';

interface DocModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'theory' | 'guidelines' | 'shortcuts';
}

export const DocModal: React.FC<DocModalProps> = ({ isOpen, onClose, initialTab = 'theory' }) => {
  const [activeTab, setActiveTab] = useState<'theory' | 'guidelines' | 'shortcuts'>(initialTab);
  const { t } = useI18n();

  useEffect(() => {
    if (isOpen) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Motion-Size Documentation & Engineering Reference"
      icon={<BookOpen size={18} />}
      iconBgClass="bg-blue-600 text-white"
      maxWidthClass="max-w-4xl"
      bodyClassName="flex-1 flex flex-col overflow-hidden p-0"
      footer={
        <div className="flex justify-end w-full">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-md shadow"
          >
            {t('common.close')}
          </button>
        </div>
      }
    >
      {/* Tab Header */}
      <div className="flex border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-4 pt-2 space-x-2 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('theory')}
          className={`px-3 py-1.5 font-bold border-b-2 text-xs transition-colors ${
            activeTab === 'theory'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900 rounded-t'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          Physical Equations & Laws
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('guidelines')}
          className={`px-3 py-1.5 font-bold border-b-2 text-xs transition-colors ${
            activeTab === 'guidelines'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900 rounded-t'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          Servo Sizing Guidelines
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('shortcuts')}
          className={`px-3 py-1.5 font-bold border-b-2 text-xs transition-colors ${
            activeTab === 'shortcuts'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900 rounded-t'
              : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          Shortcuts & Navigation
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {activeTab === 'theory' && (
          <div className="space-y-4 text-slate-700 dark:text-slate-300 leading-relaxed">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1">
              1. Translating Load to Rotary Inertia Reflection
            </h3>
            <p>
              When a mass m moves linearly, its equivalent reflected inertia at the load shaft is determined by:
            </p>
            <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded font-mono border border-slate-200 dark:border-slate-700 text-center font-bold text-slate-800 dark:text-slate-100">
              {'J_mass = m · r_eff² = m · (feedConstant / 2π)² [kg·m²]'}
            </div>
            <p>
              Reflected through a speed reducer with ratio i (i = motor_speed / load_speed):
            </p>
            <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded font-mono border border-slate-200 dark:border-slate-700 text-center font-bold text-slate-800 dark:text-slate-100">
              {'J_reflected = J_load / i²   |   J_total = J_reflected + J_gearbox + J_motor'}
            </div>

            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1 mt-4">
              2. 4-Quadrant Dynamic Torque Equations
            </h3>
            <p>
              Motor torque separates rotor+gearbox acceleration from drivetrain-transmitted load torque in motoring vs. regenerating modes:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Motoring Mode (P_trans &ge; 0):</strong> T_motor = (J_m + J_gb) · &alpha; + (J_L,ref · &alpha; + T_load) / &eta;</li>
              <li><strong>Regenerating Mode (P_trans &lt; 0):</strong> T_motor = (J_m + J_gb) · &alpha; + (J_L,ref · &alpha; + T_load) · &eta;</li>
            </ul>

            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1 mt-4">
              3. VDI 2143 Cam Motion Laws
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Poly5 (5th Order Polynomial):</strong> Continuous velocity and acceleration, zero jerk jump at dwell boundaries.</li>
              <li><strong>Cycloidal / Sine:</strong> Smooth trigonometric profile with low peak jerk.</li>
              <li><strong>Modified Trapezoid (VDI 2143):</strong> Minimizes peak acceleration (A &approx; 4.888) for high inertia transfers.</li>
              <li><strong>Modified Sine (VDI 2143):</strong> C³-continuous profile with low peak velocity and smooth torque distribution.</li>
            </ul>
          </div>
        )}

        {activeTab === 'guidelines' && (
          <div className="space-y-4 text-slate-700 dark:text-slate-300 leading-relaxed">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1">
              Industry Sizing Rules of Thumb
            </h3>
            <div className="space-y-3">
              <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded">
                <div className="font-bold text-blue-900 dark:text-blue-200 mb-1">1. Inertia Ratio (J_L / J_M) Selection:</div>
                <p className="text-blue-800 dark:text-blue-300">
                  - High precision / dynamic contouring (CNC, robotics): J_L / J_M &le; 3:1<br/>
                  - Standard automation, pick-and-place, conveyors: J_L / J_M &le; 10:1<br/>
                  - Heavy machinery with compliant mechanics: J_L / J_M &le; 20:1
                </p>
              </div>

              <div className="p-3 bg-green-50 dark:bg-green-950/40 border border-green-200 dark:border-green-800 rounded">
                <div className="font-bold text-green-900 dark:text-green-200 mb-1">2. Continuous Thermal Verification (T_RMS):</div>
                <p className="text-green-800 dark:text-green-300">
                  The time-weighted root-mean-square torque over the complete machine cycle must remain below the derated continuous motor rating (T_RMS &le; T_rated · k_thermal).
                </p>
              </div>

              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded">
                <div className="font-bold text-amber-900 dark:text-amber-200 mb-1">3. Peak Torque & Voltage Boundary:</div>
                <p className="text-amber-800 dark:text-amber-300">
                  Peak torque must remain below 80% of motor peak capability (Safety Factor &ge; 1.25) AND below the DC-bus Back-EMF voltage ceiling at peak operating speed.
                </p>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'shortcuts' && (
          <div className="space-y-3">
            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1">
              Keyboard & Mouse Navigation
            </h3>
            <table className="w-full text-left border-collapse border border-slate-200 dark:border-slate-700">
              <thead className="bg-slate-100 dark:bg-slate-800 font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-2 border border-slate-200 dark:border-slate-700">Shortcut / Gesture</th>
                  <th className="p-2 border border-slate-200 dark:border-slate-700">Action</th>
                </tr>
              </thead>
              <tbody>
                <tr><td className="p-2 border border-slate-200 dark:border-slate-700 font-mono">Ctrl + K / Cmd + K</td><td className="p-2 border border-slate-200 dark:border-slate-700">Open Quick Search & Tool Launcher</td></tr>
                <tr><td className="p-2 border border-slate-200 dark:border-slate-700 font-mono">F1</td><td className="p-2 border border-slate-200 dark:border-slate-700">Open Help & Documentation</td></tr>
                <tr><td className="p-2 border border-slate-200 dark:border-slate-700 font-mono">Ctrl + S</td><td className="p-2 border border-slate-200 dark:border-slate-700">Save Project (.msp.json)</td></tr>
                <tr><td className="p-2 border border-slate-200 dark:border-slate-700 font-mono">Ctrl + Z</td><td className="p-2 border border-slate-200 dark:border-slate-700">Undo last project modification</td></tr>
                <tr><td className="p-2 border border-slate-200 dark:border-slate-700 font-mono">Ctrl + Y / Ctrl + Shift + Z</td><td className="p-2 border border-slate-200 dark:border-slate-700">Redo undone modification</td></tr>
                <tr><td className="p-2 border border-slate-200 dark:border-slate-700 font-mono">Esc</td><td className="p-2 border border-slate-200 dark:border-slate-700">Close active dialog or command palette</td></tr>
                <tr><td className="p-2 border border-slate-200 dark:border-slate-700 font-mono">Right Click</td><td className="p-2 border border-slate-200 dark:border-slate-700">Context menu on Axis or Group (Cut, Copy, Delete, Paste)</td></tr>
                <tr><td className="p-2 border border-slate-200 dark:border-slate-700 font-mono">Drag & Drop</td><td className="p-2 border border-slate-200 dark:border-slate-700">Move axes between power groups</td></tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </ModalShell>
  );
};
