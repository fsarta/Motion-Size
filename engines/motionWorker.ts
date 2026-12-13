import { simulateMotion, SimulationParams } from '../utils/motionSimulation';

export { simulateMotion };
export type { SimulationParams };

// Only attach Web Worker listener inside a real DedicatedWorkerGlobalScope (never on main-thread window)
if (typeof window === 'undefined' && typeof self !== 'undefined' && typeof self.postMessage === 'function') {
  self.onmessage = (e: MessageEvent<SimulationParams>) => {
    const {
      segments,
      totalInertia,
      profileType,
      gearRatio,
      masterProfileData,
      friction,
      efficiency,
      gravityForce,
      camTable,
      axisUsage,
      feedConstant,
      mechanicalGearboxRatio,
      loadReflectedInertiaKgM2,
      motorAndGearboxInertiaKgM2
    } = e.data;

    const result = simulateMotion(
      segments,
      totalInertia,
      profileType,
      gearRatio,
      masterProfileData,
      friction,
      efficiency,
      gravityForce,
      camTable,
      axisUsage,
      feedConstant,
      {
        mechanicalGearboxRatio,
        loadReflectedInertiaKgM2,
        motorAndGearboxInertiaKgM2
      }
    );

    self.postMessage(result);
  };
}
