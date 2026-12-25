import React, { useState, useMemo } from 'react';
import { Plus, Trash2, Clock, PlayCircle } from 'lucide-react';
import { TreeNode, NodeParameters } from '../../types';
import { useProjectStore } from '../../store/useProjectStore';
import { IsometricTrajectory } from './IsometricTrajectory';
import { solveScaraIK } from '../../utils/physics';
import { useToast } from '../ui/Toast';

interface PathWaypoint {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
  vel: number;
  acc: number;
  blend: number;
  dwell: number;
}

interface DynamicAxisMapping {
  logicalJoint: string;
  physicalAxisId?: string;
}

export const PathPlannerForm = ({ params, onUpdate, groupNode }: { params: NodeParameters, onUpdate: (p: Record<string, unknown>) => void, groupNode: TreeNode }) => {
  const { updateNode } = useProjectStore();
  const toast = useToast();

  const defaultPath: PathWaypoint[] = [
    { id: '1', name: 'P1 (Pick)', x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0, vel: 500, acc: 2000, blend: 0, dwell: 100 },
    { id: '2', name: 'P2', x: 0, y: 0, z: 50, rx: 0, ry: 0, rz: 0, vel: 1000, acc: 4000, blend: 10, dwell: 0 },
    { id: '3', name: 'P3', x: 300, y: 0, z: 50, rx: 0, ry: 0, rz: 90, vel: 1000, acc: 4000, blend: 10, dwell: 0 },
    { id: '4', name: 'P4 (Place)', x: 300, y: 0, z: 0, rx: 0, ry: 0, rz: 90, vel: 500, acc: 2000, blend: 0, dwell: 100 }
  ];

  const pathData: PathWaypoint[] = Array.isArray(params.pathPlannerData)
    ? (params.pathPlannerData as unknown as PathWaypoint[])
    : defaultPath;

  const speedOverride = typeof params.speedOverride === 'number' ? params.speedOverride : 100;
  const tcpOffset = (params.tcpOffset && typeof params.tcpOffset === 'object')
    ? (params.tcpOffset as { x: number; y: number; z: number })
    : { x: 0, y: 0, z: 0 };
  const payload = typeof params.robotPayloadKg === 'number' ? params.robotPayloadKg : 0;
  const envelope = (params.workEnvelope && typeof params.workEnvelope === 'object')
    ? (params.workEnvelope as { x: number; y: number; z: number })
    : { x: 500, y: 500, z: 500 };
  const setSpeedOverride = (v: number) => onUpdate({ speedOverride: v });
  const setTcpOffset = (v: { x: number; y: number; z: number }) => onUpdate({ tcpOffset: v });
  const setPayload = (v: number) => onUpdate({ robotPayloadKg: v });
  const setEnvelope = (v: { x: number; y: number; z: number }) => onUpdate({ workEnvelope: v });
  const [scrubTime, setScrubTime] = useState(0);

  const updatePath = (newData: PathWaypoint[]) => {
    onUpdate({ pathPlannerData: newData });
  };

  const addPoint = () => {
    const newPoint: PathWaypoint = { 
      id: crypto.randomUUID(), 
      name: `P${pathData.length + 1}`, 
      x: 0, y: 0, z: 0, rx: 0, ry: 0, rz: 0,
      vel: 500, acc: 2000, blend: 0, dwell: 0 
    };
    updatePath([...pathData, newPoint]);
  };

  const removePoint = (id: string) => {
    updatePath(pathData.filter((p) => p.id !== id));
  };

  const updatePoint = (id: string, field: keyof PathWaypoint, value: string | number) => {
    updatePath(pathData.map((p) => p.id === id ? { ...p, [field]: value } : p));
  };

  const cycleEstimation = useMemo(() => {
    if (pathData.length < 2) return { time: 0, segments: [], actualBlends: [] };
    
    const dist3D = (p1: PathWaypoint, p2: PathWaypoint) =>
      Math.sqrt(((p1.x || 0) - (p2.x || 0)) ** 2 + ((p1.y || 0) - (p2.y || 0)) ** 2 + ((p1.z || 0) - (p2.z || 0)) ** 2);
    
    let totalTime = 0;
    const segments = [];

    // Precalculate mathematically valid blend radii
    const actualBlends = pathData.map((p, i) => {
      if (i === 0 || i === pathData.length - 1) return 0;
      const d1 = dist3D(pathData[i - 1], p);
      const d2 = dist3D(p, pathData[i + 1]);
      return Math.min(Number(p.blend) || 0, d1 / 2, d2 / 2);
    });

    for (let i = 1; i < pathData.length; i++) {
      const p0 = pathData[i - 1];
      const p1 = pathData[i];
      
      const dist = dist3D(p0, p1) || 0.1;
      
      const rawV = Number(p1.vel) || 500;
      const rawA = Number(p1.acc) || 2000;
      
      const overrideRatio = speedOverride / 100;
      const v = Math.max(0.1, rawV * overrideRatio);
      const a = Math.max(0.1, rawA * overrideRatio);
      const dwell = Number(p1.dwell) || 0;
      
      let moveTime = 0;
      if (dist > 0 && v > 0 && a > 0) {
        const d_accel = (v * v) / (2 * a);
        const d_decel = d_accel; 
        
        if (dist > d_accel + d_decel) {
          const d_const = dist - d_accel - d_decel;
          moveTime = (v / a) * 2 + (d_const / v);
        } else {
          moveTime = Math.sqrt(dist / a) * 2;
        }
      }
      
      const actualBlend = actualBlends[i];
      let blendSavings = 0;
      if (actualBlend > 0 && v > 0) {
         blendSavings = (actualBlend / v); 
      }
      
      moveTime = Math.max(0.01, moveTime - blendSavings);
      const segmentTime = moveTime + (dwell / 1000);
      totalTime += segmentTime;
      
      segments.push({ moveTime, dwell });
    }
    
    return { time: totalTime, segments, actualBlends };
  }, [pathData, speedOverride]);

  const handleBuildProfiles = () => {
    // Resolve mapping from params.jointMapping or params.dynamicAxes or fallback to group children
    let jointMapping: Record<string, string> =
      params.jointMapping && typeof params.jointMapping === 'object'
        ? { ...(params.jointMapping as Record<string, string>) }
        : {};
    
    if (Object.keys(jointMapping).length === 0 && Array.isArray(params.dynamicAxes)) {
      jointMapping = {};
      (params.dynamicAxes as DynamicAxisMapping[]).forEach((ax, idx) => {
        if (ax.physicalAxisId) {
          jointMapping[ax.logicalJoint] = ax.physicalAxisId;
          jointMapping[`J${idx + 1}`] = ax.physicalAxisId;
        }
      });
    }

    const childAxes = groupNode.children?.filter(c => c.type === 'axis') || [];
    if (Object.keys(jointMapping).length === 0 && childAxes.length > 0) {
      // Auto fallback to child axes
      childAxes.forEach((ax, idx) => {
        jointMapping[`J${idx + 1}`] = ax.id;
      });
    }

    if (Object.keys(jointMapping).length === 0) {
      toast.warning("No physical axes found. Please add axes to this group or map them in the 'Robotic Kinematics' tab first.");
      return;
    }

    const robotType = params.robotType || 'Scara';
    const isScara = robotType === 'Scara';
    const l1 = Number(params.scaraL1 || 250);
    const l2 = Number(params.scaraL2 || 250);

    // Compute joint trajectories for each waypoint
    const jointPoints: Record<string, number[]> = {};
    const coordinateKeys = ['x', 'y', 'z', 'rx', 'ry', 'rz'];

    const targetJoints = Array.from(new Set(Object.values(jointMapping))) as string[];

    let unreachableCount = 0;
    targetJoints.forEach((axisId, idx) => {
      jointPoints[axisId] = [];
      
      for (let i = 0; i < pathData.length; i++) {
        const p = pathData[i];
        if (isScara) {
          const ik = solveScaraIK(p.x || 0, p.y || 0, p.z || 0, p.rz || 0, l1, l2);
          if (idx === 0 && !ik.reachable) unreachableCount++;
          if (idx === 0) jointPoints[axisId].push(ik.theta1Deg);
          else if (idx === 1) jointPoints[axisId].push(ik.theta2Deg);
          else if (idx === 2) jointPoints[axisId].push(ik.zMm);
          else if (idx === 3) jointPoints[axisId].push(ik.rollDeg);
          else jointPoints[axisId].push(0);
        } else {
          // Gantry / Cartesian direct mapping
          const k = (coordinateKeys[idx] || 'x') as 'x' | 'y' | 'z';
          jointPoints[axisId].push(p[k] || 0);
        }
      }
    });

    if (unreachableCount > 0) {
      toast.warning(`${unreachableCount} waypoint(s) exceed SCARA arm reach (${l1 + l2} mm). Clamped to workspace boundary.`);
    }

    targetJoints.forEach((axisId) => {
      const positions = jointPoints[axisId] || [];
      const motionProfile = [];

      for (let i = 1; i < pathData.length; i++) {
        const p0Pos = positions[i - 1] ?? 0;
        const p1Pos = positions[i] ?? 0;
        const delta = p1Pos - p0Pos;
        const seg = cycleEstimation.segments[i - 1];

        if (seg && seg.moveTime > 0) {
          motionProfile.push({
            id: crypto.randomUUID(),
            type: "S-Curve",
            duration: Number(seg.moveTime.toFixed(3)),
            distance: Number(delta.toFixed(3)),
            velocity: 0,
            accel: 0, decel: 0, jerk: 0, payload: 0,
            calcTarget: "velocity"
          });
        }

        if (seg && seg.dwell > 0) {
          motionProfile.push({
            id: crypto.randomUUID(),
            type: "Dwell/Traverse",
            duration: Number((seg.dwell / 1000).toFixed(3)),
            distance: 0,
            velocity: 0,
            accel: 0, decel: 0, jerk: 0, payload: 0,
            calcTarget: "velocity"
          });
        }
      }

      updateNode(axisId, { motionProfileData: JSON.stringify(motionProfile), profileType: 'Time Based', massLoad: payload });
    });

    toast.success("Motion profiles generated for all mapped axes! Check each axis's 'Motion Profile' tab.");
  };

  const [showVelocityHeatmap, setShowVelocityHeatmap] = useState(true);

  return (
    <div className="flex h-full font-sans text-xs select-none space-x-4">
      {/* Left Column: 3D Visualization & Metrics */}
      <div className="w-1/3 flex flex-col bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-sm overflow-hidden">
        <div className="p-4 bg-sky-50 dark:bg-sky-950/40 border-b border-sky-200 dark:border-sky-800 flex justify-between items-start shrink-0">
          <div>
            <div className="flex items-center space-x-2">
              <h3 className="text-sm font-bold text-sky-900 dark:text-sky-200">3D Trajectory</h3>
              <label className="flex items-center space-x-1 cursor-pointer bg-white dark:bg-slate-800 px-2 py-0.5 rounded shadow-sm border border-sky-200 dark:border-sky-700 ml-2">
                <input type="checkbox" checked={showVelocityHeatmap} onChange={e => setShowVelocityHeatmap(e.target.checked)} className="rounded text-sky-600 focus:ring-sky-500" />
                <span className="text-[9px] uppercase font-bold text-slate-600 dark:text-slate-300">Heatmap</span>
              </label>
            </div>
            <p className="text-xs text-sky-600 dark:text-sky-400">Kinematic path preview</p>
          </div>
          <div className="flex items-center space-x-2 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-lg border border-sky-200 dark:border-sky-700 shadow-sm">
            <Clock className="text-sky-500 dark:text-sky-400" size={18} />
            <div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 font-bold leading-none uppercase">Est. Time</div>
              <div className="text-sm font-black text-slate-800 dark:text-slate-100 leading-none">{cycleEstimation.time.toFixed(3)}s</div>
            </div>
          </div>
        </div>
        
        <div className="flex-1 relative bg-slate-50 dark:bg-slate-950 flex flex-col min-h-[300px]">
          <div className="flex-1 flex items-center justify-center p-4">
            <IsometricTrajectory 
              pathData={pathData} 
              showVelocityHeatmap={showVelocityHeatmap}
              scrubTime={scrubTime}
              envelope={envelope}
              tcpOffset={tcpOffset}
            />
          </div>
          <div className="bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-700 p-2 shrink-0 flex items-center space-x-3">
             <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase whitespace-nowrap">Playback</div>
             <input 
               type="range" min="0" max="100" step="0.1" value={scrubTime} 
               onChange={e => setScrubTime(Number(e.target.value))}
               aria-label="Trajectory playback scrub"
               className="flex-1 h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-sky-600" 
             />
             <div className="text-xs font-bold text-slate-700 dark:text-slate-200 w-12 text-right">{scrubTime.toFixed(1)}%</div>
          </div>
        </div>
      </div>

      {/* Right Column: Waypoint Table & Actions */}
      <div className="w-2/3 flex flex-col space-y-4">
        
        {/* Global Settings Panel */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-sm p-3 grid grid-cols-4 gap-4">
           {/* Speed Override */}
           <div>
             <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase flex justify-between">
                Speed Override <span>{speedOverride}%</span>
             </label>
             <input 
               type="range" min="1" max="100" value={speedOverride} 
               onChange={e => setSpeedOverride(Number(e.target.value))}
               aria-label="Speed override percent"
               className="w-full h-1.5 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-sky-600 mt-2" 
             />
           </div>
           
           {/* TCP Offset */}
           <div>
             <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1 block">TCP Offset (X,Y,Z)</label>
             <div className="flex space-x-1">
               <input type="number" value={tcpOffset.x} onChange={e => setTcpOffset({...tcpOffset, x: Number(e.target.value)})} className="w-1/3 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded text-xs p-1 text-center" placeholder="X" />
               <input type="number" value={tcpOffset.y} onChange={e => setTcpOffset({...tcpOffset, y: Number(e.target.value)})} className="w-1/3 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded text-xs p-1 text-center" placeholder="Y" />
               <input type="number" value={tcpOffset.z} onChange={e => setTcpOffset({...tcpOffset, z: Number(e.target.value)})} className="w-1/3 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded text-xs p-1 text-center" placeholder="Z" />
             </div>
           </div>

           {/* Work Envelope */}
           <div>
             <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1 block">Work Env. (X,Y,Z Max)</label>
             <div className="flex space-x-1">
               <input type="number" value={envelope.x} onChange={e => setEnvelope({...envelope, x: Number(e.target.value)})} className="w-1/3 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded text-xs p-1 text-center" />
               <input type="number" value={envelope.y} onChange={e => setEnvelope({...envelope, y: Number(e.target.value)})} className="w-1/3 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded text-xs p-1 text-center" />
               <input type="number" value={envelope.z} onChange={e => setEnvelope({...envelope, z: Number(e.target.value)})} className="w-1/3 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded text-xs p-1 text-center" />
             </div>
           </div>

           {/* Payload */}
           <div>
             <label className="text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1 block">Payload (kg)</label>
             <input type="number" value={payload} onChange={e => setPayload(Number(e.target.value))} className="w-full border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded text-xs p-1 text-center" />
           </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-sm overflow-hidden flex-1 flex flex-col">
          <div className="bg-slate-100 dark:bg-slate-800 p-2 border-b border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-700 dark:text-slate-200 uppercase flex justify-between items-center shrink-0">
            <span>Waypoint Sequence</span>
            <button type="button" onClick={addPoint} className="flex items-center text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-2 py-1 rounded text-sky-600 dark:text-sky-400 hover:bg-sky-50 dark:hover:bg-slate-700 transition-colors">
              <Plus size={14} className="mr-1" /> Add Point
            </button>
          </div>
          <div className="overflow-x-auto overflow-y-auto flex-1">
            <table className="w-full text-sm text-left whitespace-nowrap">
              <thead className="bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-[10px] uppercase border-b border-slate-200 dark:border-slate-700 sticky top-0 z-10">
                <tr>
                  <th className="p-2 w-8"></th>
                  <th className="p-2 min-w-[100px]">Point Name</th>
                  <th className="p-2 text-center">X</th>
                  <th className="p-2 text-center">Y</th>
                  <th className="p-2 text-center border-r border-slate-200 dark:border-slate-700">Z</th>
                  <th className="p-2 text-center">Rx</th>
                  <th className="p-2 text-center">Ry</th>
                  <th className="p-2 text-center border-r border-slate-200 dark:border-slate-700">Rz</th>
                  <th className="p-2 text-center bg-sky-50/50 dark:bg-sky-950/30">Vel</th>
                  <th className="p-2 text-center bg-sky-50/50 dark:bg-sky-950/30 border-r border-slate-200 dark:border-slate-700">Acc</th>
                  <th className="p-2 text-center bg-orange-50/50 dark:bg-orange-950/30">Blend</th>
                  <th className="p-2 text-center bg-emerald-50/50 dark:bg-emerald-950/30 border-r border-slate-200 dark:border-slate-700">Dwell</th>
                  <th className="p-2 text-right"></th>
                </tr>
              </thead>
              <tbody>
                {pathData.map((p, idx) => (
                  <tr key={p.id} className="border-b border-slate-200 dark:border-slate-800 hover:bg-sky-50/30 dark:hover:bg-sky-950/20 transition-colors group text-slate-800 dark:text-slate-100">
                    <td className="p-1 font-bold text-slate-400 text-center text-[10px]">{idx + 1}</td>
                    <td className="p-1">
                      <input type="text" value={p.name} onChange={(e) => updatePoint(p.id, 'name', e.target.value)} className="w-full border border-transparent hover:border-slate-300 dark:hover:border-slate-600 focus:border-sky-500 p-1 rounded text-xs bg-transparent focus:bg-white dark:focus:bg-slate-800 outline-none" />
                    </td>
                    <td className="p-1"><input type="number" value={p.x || 0} onChange={(e) => updatePoint(p.id, 'x', Number(e.target.value))} className="w-12 border border-slate-200 dark:border-slate-700 p-1 rounded text-xs text-center mx-auto block bg-transparent hover:bg-white dark:hover:bg-slate-800" /></td>
                    <td className="p-1"><input type="number" value={p.y || 0} onChange={(e) => updatePoint(p.id, 'y', Number(e.target.value))} className="w-12 border border-slate-200 dark:border-slate-700 p-1 rounded text-xs text-center mx-auto block bg-transparent hover:bg-white dark:hover:bg-slate-800" /></td>
                    <td className="p-1 border-r border-slate-200 dark:border-slate-700"><input type="number" value={p.z || 0} onChange={(e) => updatePoint(p.id, 'z', Number(e.target.value))} className="w-12 border border-slate-200 dark:border-slate-700 p-1 rounded text-xs text-center mx-auto block bg-transparent hover:bg-white dark:hover:bg-slate-800" /></td>
                    
                    <td className="p-1"><input type="number" value={p.rx || 0} onChange={(e) => updatePoint(p.id, 'rx', Number(e.target.value))} className="w-10 border border-slate-200 dark:border-slate-700 p-1 rounded text-[10px] text-center mx-auto block text-slate-500 dark:text-slate-400 bg-transparent hover:bg-white dark:hover:bg-slate-800" /></td>
                    <td className="p-1"><input type="number" value={p.ry || 0} onChange={(e) => updatePoint(p.id, 'ry', Number(e.target.value))} className="w-10 border border-slate-200 dark:border-slate-700 p-1 rounded text-[10px] text-center mx-auto block text-slate-500 dark:text-slate-400 bg-transparent hover:bg-white dark:hover:bg-slate-800" /></td>
                    <td className="p-1 border-r border-slate-200 dark:border-slate-700"><input type="number" value={p.rz || 0} onChange={(e) => updatePoint(p.id, 'rz', Number(e.target.value))} className="w-10 border border-slate-200 dark:border-slate-700 p-1 rounded text-[10px] text-center mx-auto block text-slate-500 dark:text-slate-400 bg-transparent hover:bg-white dark:hover:bg-slate-800" /></td>
                    
                    <td className="p-1 bg-sky-50/20 dark:bg-sky-950/20"><input type="number" min="0" value={p.vel} onChange={(e) => updatePoint(p.id, 'vel', Math.max(0, Number(e.target.value)))} className="w-14 border border-sky-200 dark:border-sky-800 p-1 rounded text-xs text-center mx-auto block bg-white dark:bg-slate-800" /></td>
                    <td className="p-1 bg-sky-50/20 dark:bg-sky-950/20 border-r border-slate-200 dark:border-slate-700"><input type="number" min="0" value={p.acc} onChange={(e) => updatePoint(p.id, 'acc', Math.max(0, Number(e.target.value)))} className="w-14 border border-sky-200 dark:border-sky-800 p-1 rounded text-xs text-center mx-auto block bg-white dark:bg-slate-800" /></td>
                    
                    <td className={`p-1 ${idx > 0 && idx < pathData.length - 1 && p.blend > cycleEstimation.actualBlends[idx] ? 'bg-rose-50 dark:bg-rose-950/30' : 'bg-orange-50/20 dark:bg-orange-950/20'}`}>
                      <input 
                        type="number" 
                        min="0"
                        value={p.blend} 
                        onChange={(e) => updatePoint(p.id, 'blend', Math.max(0, Number(e.target.value)))} 
                        className={`w-12 border p-1 rounded text-xs text-center mx-auto block bg-white dark:bg-slate-800 ${(idx > 0 && idx < pathData.length - 1 && p.blend > cycleEstimation.actualBlends[idx]) ? 'border-rose-400 text-rose-600 focus:border-rose-500 focus:ring-1 focus:ring-rose-500' : 'border-orange-200 dark:border-orange-800'}`} 
                        title={(idx > 0 && idx < pathData.length - 1 && p.blend > cycleEstimation.actualBlends[idx]) ? `Max allowed blend is ${cycleEstimation.actualBlends[idx].toFixed(1)} mm` : ''}
                      />
                    </td>
                    <td className="p-1 bg-emerald-50/20 dark:bg-emerald-950/20 border-r border-slate-200 dark:border-slate-700"><input type="number" min="0" value={p.dwell} onChange={(e) => updatePoint(p.id, 'dwell', Math.max(0, Number(e.target.value)))} className="w-14 border border-emerald-200 dark:border-emerald-800 p-1 rounded text-xs text-center mx-auto block bg-white dark:bg-slate-800" /></td>
                    
                    <td className="p-1 text-center">
                      <button type="button" aria-label="Remove waypoint" onClick={() => removePoint(p.id)} className="text-rose-400 hover:text-rose-600 p-1 opacity-0 group-hover:opacity-100 transition-opacity"><Trash2 size={14} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        
        <div className="flex justify-end shrink-0">
           <button type="button" onClick={handleBuildProfiles} className="flex items-center px-4 py-2 bg-sky-600 text-white rounded hover:bg-sky-700 shadow-sm font-medium transition-colors">
              <PlayCircle size={18} className="mr-2"/> Build Motion Profiles
           </button>
        </div>
      </div>
    </div>
  );
};
