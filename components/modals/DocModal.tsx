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
      title={t('doc.title')}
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
              {'J_mass = m · r_eff² = m · ((feedConstant_mm / 1000) / 2π)² [kg·m²]'}
            </div>
            <p>
              Reflected through a speed reducer with ratio i (i = motor_speed / load_speed):
            </p>
            <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded font-mono border border-slate-200 dark:border-slate-700 text-center font-bold text-slate-800 dark:text-slate-100">
              {'J_reflected = J_load / i²   |   J_total = J_reflected + J_gearbox + J_motor + J_brake'}
            </div>

            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1 mt-4">
              2. 4-Quadrant Dynamic Torque Equations
            </h3>
            <p>
              Motor torque separates rotor+brake+gearbox acceleration from drivetrain-transmitted load torque in motoring vs. regenerating modes:
            </p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Motoring Mode (P_trans ≥ 0):</strong> T_motor = (J_m + J_brake + J_gb) · α + (J_L,ref · α + T_load) / η</li>
              <li><strong>Regenerating Mode (P_trans &lt; 0):</strong> T_motor = (J_m + J_brake + J_gb) · α + (J_L,ref · α + T_load) · η</li>
              <li><strong>Static Holding (ω = 0):</strong> T_hold = sign(T_static) · max(0, |T_static| − T_friction)</li>
            </ul>

            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1 mt-4">
              3. Motion Profile &amp; VDI 2143 Cam Laws
            </h3>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Trapezoid / Triangle:</strong> Constant acceleration/deceleration segments (supports asymmetric a, d).</li>
              <li><strong>7-Segment S-Curve:</strong> Finite-jerk piecewise polynomial limiting peak velocity, acceleration, and jerk.</li>
              <li><strong>Poly5 (5th Order Polynomial):</strong> C²-continuous with zero jerk jump at dwell boundaries.</li>
              <li><strong>Poly7 (7th Order Polynomial):</strong> C³-continuous (zero snap jump at dwell boundaries).</li>
              <li><strong>Sine (SHM) / Cycloidal (Bestehorn):</strong> Trigonometric profiles; Cycloidal provides smooth zero-accel dwell transitions.</li>
              <li><strong>Modified Trapezoid (VDI 2143):</strong> Minimizes peak acceleration (A ≈ 4.888) for high-inertia transfers.</li>
              <li><strong>Modified Sine (VDI 2143):</strong> C² at dwell boundaries, C³ internally, with low peak velocity and smooth torque distribution.</li>
            </ul>

            <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100 border-b border-slate-200 dark:border-slate-700 pb-1 mt-4">
              4. Additional Engineering Physics Domains
            </h3>
            <ul className="list-disc pl-5 space-y-1 text-xs">
              <li><strong>Thermal Derating (IEC 60034-1):</strong> k_amb = √((T_rated − T_amb) / (T_rated − 40)) combined with altitude derating above 1,000 m, plus 2-body winding/frame ODE and symmetric I²t accumulator.</li>
              <li><strong>Efficiency &amp; LCC (IEC 60034-30-1/2):</strong> Power-dependent log-interpolated IE1–IE5 classification and 10-year total cost of ownership.</li>
              <li><strong>Voltage-Speed Envelope:</strong> Exact SPMSM I_d = 0 quadratic solution incorporating DC bus voltage, R_phase, L_phase, K_e, K_t, and cable resistance.</li>
              <li><strong>Shared DC Bus &amp; Braking Resistor:</strong> Two-pass periodic energy sharing simulation with capacitor bank energy buffering and single-pulse resistor overload check.</li>
              <li><strong>Bearing Fatigue Life (ISO 281 L₁₀ₕ):</strong> Monotonic combined radial/axial load factor P_eq = max(F_r, X·F_r + Y·F_a) with p = 3 (ball) or 10/3 (roller).</li>
              <li><strong>Ball Screw (ISO 3408), Belt &amp; Rack (ISO 6336):</strong> Whirling critical speed (43.4 / 121.9 / 190.4 / 276.3), Euler buckling with yield cap, DN limit, acoustic belt preload, and tooth root/pitting safety factors.</li>
              <li><strong>2-Mass Torsional Resonance:</strong> Anti-resonance and resonance frequencies with normalized Bode magnitude and ZV/ZVD/ZVDD/EI input shaping.</li>
              <li><strong>Functional Safety (EN ISO 13849-1 / IEC 62061):</strong> Gravity-aware STO coasting, SS1 active stop, STO+SBC brake thermal energy, SLS speed supervision, and Max-Stop runaway detection.</li>
              <li><strong>CAM Synthesis (VDI 2143) &amp; 4-Bar Linkages:</strong> Prime-circle roller offset, exact signed surface curvature, Hertzian contact stress, Grashof classification, and transmission angle analysis.</li>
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
