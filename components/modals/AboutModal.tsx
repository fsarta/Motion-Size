import React from 'react';
import { Activity, Cpu } from 'lucide-react';
import { ModalShell } from '../ui/ModalShell';
import { useI18n } from '../../i18n/I18nContext';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({ isOpen, onClose }) => {
  const { t } = useI18n();

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="About Motion-Size"
      icon={<Activity size={18} />}
      iconBgClass="bg-blue-600 text-white"
      maxWidthClass="max-w-lg"
      bodyClassName="p-6 text-center space-y-4 overflow-y-auto"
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
      <div className="w-16 h-16 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-full flex items-center justify-center mx-auto shadow-inner">
        <Cpu size={32} />
      </div>

      <div>
        <h3 className="text-lg font-black text-slate-800 dark:text-slate-100 tracking-tight">
          Motion-Size Suite
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
          Version 2.5.0 — Professional Electromechanical Sizing
        </p>
      </div>

      <p className="text-slate-600 dark:text-slate-300 text-xs leading-relaxed max-w-sm mx-auto">
        High-fidelity electromechanical motion sizing and simulation platform. Featuring 4-quadrant dynamics simulation, Back-EMF voltage ceiling checks, VDI 2143 electronic camming, 3D robotics path planning, and multi-vendor catalog selection.
      </p>

      <div className="bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-md p-3 text-left space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
        <div><strong>Physics Engine:</strong> 4-Quadrant Machine Dynamics & Reflected Inertia</div>
        <div><strong>Camming Solver:</strong> VDI 2143 (Poly5, Modified Sine, Modified Trapezoid)</div>
        <div><strong>Kinematics:</strong> Closed-Form Analytical SCARA & Cartesian IK</div>
        <div><strong>Standards:</strong> IEC 60034 Thermal/Voltage, ISO 281, ISO 3408, ISO 6336 & ISO 13849</div>
      </div>
    </ModalShell>
  );
};
