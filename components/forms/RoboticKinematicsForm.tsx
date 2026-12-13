import React, { useEffect } from 'react';
import { Select } from '../Common';
import { TreeNode, NodeParameters } from '../../types';
import { Plus, X } from 'lucide-react';

interface DynAxis {
  id: string;
  type: 'main' | 'prime' | 'aux';
  logicalJoint: string;
  physicalAxisId: string;
  isFixed?: boolean;
}

interface RobotConfigItem {
  allowedDof?: number[];
  defaultDof?: number;
  isDynamic?: boolean;
  getJoints: (d: number) => string[];
  image: React.ReactNode;
  desc: string;
}

const DynamicKinematicsBuilder = ({
  params,
  onUpdate,
  axes,
  robotType,
  currentDof,
  config
}: {
  params: NodeParameters;
  onUpdate: (p: Record<string, unknown>) => void;
  axes: TreeNode[];
  robotType: string;
  currentDof: number;
  config: RobotConfigItem;
}) => {
  const configList: DynAxis[] = Array.isArray(params.dynamicAxes) ? (params.dynamicAxes as DynAxis[]) : [];

  // Initialize or re-initialize dynamicAxes when robot type or DOF changes
  useEffect(() => {
    if (params._lastRobotType !== robotType || params._lastDof !== currentDof) {
      const joints = config.getJoints(currentDof);
      const initialAxes: DynAxis[] = joints.map((j: string) => ({
        id: crypto.randomUUID(),
        type: 'main',
        logicalJoint: j,
        physicalAxisId: '',
        isFixed: true
      }));
      onUpdate({ dynamicAxes: initialAxes, _lastRobotType: robotType, _lastDof: currentDof });
    }
  }, [robotType, currentDof, params._lastRobotType, params._lastDof, config, onUpdate]);

  if (params._lastRobotType !== robotType || params._lastDof !== currentDof) {
    return null; // Wait for useEffect to sync state before rendering
  }

  const updateList = (newList: DynAxis[]) => {
    const jointMapping: Record<string, string> = {};
    newList.forEach((ax, idx) => {
      if (ax.physicalAxisId) {
        jointMapping[ax.logicalJoint] = ax.physicalAxisId;
        jointMapping[`J${idx + 1}`] = ax.physicalAxisId;
      }
    });
    onUpdate({ dynamicAxes: newList, jointMapping });
  };

  const autoMapAll = () => {
    const newList = configList.map((ax, idx) => {
      const matchAxis = axes[idx];
      return {
        ...ax,
        physicalAxisId: matchAxis ? matchAxis.id : ax.physicalAxisId
      };
    });
    updateList(newList);
  };

  const addAxis = (type: 'main' | 'prime' | 'aux', logicalJoint: string = 'J1 (X)', parentIndex?: number) => {
    const newAxis: DynAxis = {
      id: crypto.randomUUID(),
      type,
      logicalJoint,
      physicalAxisId: '',
      isFixed: false
    };

    if (type === 'prime' && parentIndex !== undefined) {
      const newList = [...configList];
      newList.splice(parentIndex + 1, 0, newAxis);
      updateList(newList);
    } else {
      updateList([...configList, newAxis]);
    }
  };

  const removeAxis = (id: string) => {
    updateList(configList.filter(a => a.id !== id));
  };

  const updateAxis = (id: string, field: keyof DynAxis, value: string) => {
    const newList = [...configList];
    const index = newList.findIndex(a => a.id === id);
    if (index === -1) return;
    
    const oldLogical = newList[index].logicalJoint;
    newList[index] = { ...newList[index], [field]: value };
    
    if (field === 'logicalJoint' && newList[index].type === 'main') {
      for (let i = index + 1; i < newList.length; i++) {
        if (newList[i].type === 'prime' && newList[i].logicalJoint === oldLogical) {
          newList[i] = { ...newList[i], logicalJoint: value };
        } else if (newList[i].type !== 'prime') {
          break;
        }
      }
    }
    
    updateList(newList);
  };

  const getAvailableAxes = (currentId: string) => {
    const assigned = configList.map(a => a.physicalAxisId).filter(Boolean);
    return axes.filter(ax => !assigned.includes(ax.id) || currentId === ax.id);
  };

  return (
    <div className="space-y-4">
      {axes.length > 0 && (
        <div className="flex justify-end">
          <button 
            type="button"
            onClick={autoMapAll}
            className="text-xs px-2.5 py-1 bg-sky-50 dark:bg-sky-950/60 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/60 rounded font-medium"
          >
            Auto-Map Group Axes to Robot Joints
          </button>
        </div>
      )}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded p-4 space-y-3">
        {configList.map((ax, idx) => (
          <div key={ax.id} className={`flex items-center space-x-2 ${ax.type === 'prime' ? 'pl-8 border-l-2 border-sky-200 dark:border-sky-800' : ''} ${ax.type === 'aux' ? '-mx-2 px-2 py-1.5 bg-slate-50 dark:bg-slate-800/70 rounded border border-slate-200 dark:border-slate-700' : ''}`}>
            
            <div className="w-32 shrink-0">
              {ax.type === 'prime' ? (
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">{ax.logicalJoint}' (Prime)</div>
              ) : ax.type === 'aux' ? (
                <div className="text-xs font-bold text-slate-500 dark:text-slate-400">Auxiliary</div>
              ) : (
                <div className="text-sm font-medium text-slate-700 dark:text-slate-200">{ax.logicalJoint}</div>
              )}
            </div>

            <div className="flex-1">
              <select 
                className="w-full border border-slate-300 dark:border-slate-600 rounded p-1 text-sm bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100"
                value={ax.physicalAxisId}
                onChange={(e) => updateAxis(ax.id, 'physicalAxisId', e.target.value)}
              >
                <option value="">-- Assign Physical Axis --</option>
                {getAvailableAxes(ax.physicalAxisId).map(a => (
                  <option key={a.id} value={a.id}>{a.label}</option>
                ))}
              </select>
            </div>

            {ax.type === 'main' && (
              <button 
                type="button"
                aria-label="Add Prime (Slave) Axis"
                onClick={() => addAxis('prime', ax.logicalJoint, idx)}
                className="p-1 hover:bg-sky-50 dark:hover:bg-sky-900/50 text-sky-600 dark:text-sky-400 rounded"
                title="Add Prime (Slave) Axis"
              >
                <Plus size={16} />
              </button>
            )}

            {!ax.isFixed && (
              <button 
                type="button"
                aria-label="Remove Axis"
                onClick={() => removeAxis(ax.id)}
                className="p-1 hover:bg-rose-50 dark:hover:bg-rose-900/50 text-rose-500 dark:text-rose-400 rounded"
                title="Remove Axis"
              >
                <X size={16} />
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="flex space-x-2">
        <button 
          type="button"
          onClick={() => addAxis('aux', 'Aux')}
          className="flex-1 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded text-xs font-medium text-slate-700 dark:text-slate-200"
        >
          Add Auxiliary Axis
        </button>
      </div>
    </div>
  );
};

export const RoboticKinematicsForm = ({ params, onUpdate, groupNode }: { params: NodeParameters, onUpdate: (p: Record<string, unknown>) => void, groupNode: TreeNode }) => {
  const robotType = String(params.robotType || 'Scara');
  const dof = typeof params.dof === 'number' ? params.dof : undefined;

  const handleRobotTypeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onUpdate({ robotType: e.target.value, dof: undefined });
  };

  const handleDofChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onUpdate({ dof: Number(e.target.value) });
  };

  const axes = groupNode.children?.filter(c => c.type === 'axis') || [];

  const robotConfigs: Record<string, { allowedDof?: number[], defaultDof?: number, isDynamic?: boolean, getJoints: (d: number) => string[], image: React.ReactNode, desc: string }> = {
    'Scara': {
      getJoints: () => ['J1 (Shoulder)', 'J2 (Elbow)', 'J3 (Z-Axis)', 'J4 (Roll)'],
      desc: 'Selective Compliance Assembly Robot Arm. Excellent for fast pick and place.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-2 fill-none"><path d="M50 90 L50 70 L20 40 L60 20 L60 10" /><circle cx="50" cy="70" r="4"/><circle cx="20" cy="40" r="4"/><circle cx="60" cy="20" r="4"/></svg>
    },
    'Delta': {
      allowedDof: [2, 3, 4, 5],
      defaultDof: 4,
      getJoints: (d) => {
        if (d === 2) return ['J1 (Base 1)', 'J2 (Base 2)'];
        if (d === 3) return ['J1 (Base 1)', 'J2 (Base 2)', 'J3 (Base 3)'];
        if (d === 5) return ['J1 (Base 1)', 'J2 (Base 2)', 'J3 (Base 3)', 'J4 (Rotary)', 'J5 (Tilt)'];
        return ['J1 (Base 1)', 'J2 (Base 2)', 'J3 (Base 3)', 'J4 (Rotary)'];
      },
      desc: 'Parallel robot for very fast top-down picking operations.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-2 fill-none"><path d="M20 20 L50 50 L80 20" /><path d="M50 20 L50 50" /><rect x="40" y="50" width="20" height="5" /></svg>
    },
    'Stewart Platform': {
      allowedDof: [4, 6],
      defaultDof: 6,
      getJoints: (d) => Array.from({ length: d }).map((_, i) => `Actuator ${i + 1}`),
      desc: 'Parallel manipulator using prismatic actuators for high-rigidity multi-DOF motion.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-1 fill-none"><polygon points="30,80 70,80 80,40 20,40" /><line x1="30" y1="80" x2="50" y2="20" /><line x1="70" y1="80" x2="50" y2="20" /></svg>
    },
    'Gantry': {
      allowedDof: [2, 3, 4, 5, 6],
      defaultDof: 3,
      getJoints: (d) => ['J1 (X)', 'J2 (Y)', 'J3 (Z)', 'J4 (Rx)', 'J5 (Ry)', 'J6 (Rz)'].slice(0, d),
      desc: 'Cartesian coordinate robot operating on a gantry structure. Supports dynamic prime (slave) and auxiliary axes.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-2 fill-none"><rect x="10" y="10" width="80" height="80" /><line x1="10" y1="30" x2="90" y2="30" /><circle cx="50" cy="30" r="4" /></svg>
    },

    'H-Bot': {
      getJoints: () => ['Motor A', 'Motor B'],
      desc: 'XY planar robot utilizing a single continuous belt.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-2 fill-none"><rect x="20" y="20" width="60" height="60" /><line x1="20" y1="50" x2="80" y2="50" /><circle cx="50" cy="50" r="4" /></svg>
    },
    'T-Bot': {
      getJoints: () => ['Motor A', 'Motor B'],
      desc: 'CoreXY variant forming a T-shape belt routing.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-2 fill-none"><path d="M20 20 L80 20 L50 80 Z" /></svg>
    },

    'Articulated (6 DOF)': {
      getJoints: () => ['J1 (Base)', 'J2 (Shoulder)', 'J3 (Elbow)', 'J4 (Pitch)', 'J5 (Yaw)', 'J6 (Roll)'],
      desc: 'Standard 6-axis industrial robot arm.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-2 fill-none"><path d="M50 90 L50 70 L30 40 L60 20 L80 20" /><circle cx="50" cy="70" r="4"/><circle cx="30" cy="40" r="4"/><circle cx="60" cy="20" r="4"/></svg>
    },
    'Cylindrical': {
      getJoints: () => ['J1 (Rotary Base)', 'J2 (Z-Lift)', 'J3 (Radial Extend)'],
      desc: 'Robot operating in cylindrical coordinates.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-2 fill-none"><ellipse cx="50" cy="80" rx="30" ry="10" /><line x1="50" y1="80" x2="50" y2="20" /><line x1="50" y1="40" x2="90" y2="40" /></svg>
    },
    'Spherical': {
      getJoints: () => ['J1 (Polar)', 'J2 (Elevation)', 'J3 (Radial)'],
      desc: 'Robot operating in spherical coordinates.',
      image: <svg viewBox="0 0 100 100" className="w-full h-full stroke-blue-800 stroke-2 fill-none"><path d="M50 90 L50 70 L80 40" /><circle cx="50" cy="70" r="4"/></svg>
    }
  };

  const config = robotConfigs[robotType] || robotConfigs['Scara'];
  const currentDof = dof ?? (config.defaultDof || config.getJoints(0).length);



  return (
    <div className="flex space-x-6 h-full p-4">
      <div className="w-1/2 space-y-4">
        <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 pb-2">Kinematics Configuration</h3>
        
        <div>
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Robot Type</label>
          <div className="flex space-x-2">
            <div className="flex-1">
              <Select 
                value={robotType} 
                onChange={handleRobotTypeChange} 
                options={Object.keys(robotConfigs)} 
              />
            </div>
            {config.allowedDof && (
              <div className="w-20 shrink-0">
                <Select 
                  value={currentDof.toString()} 
                  onChange={handleDofChange} 
                  options={config.allowedDof.map((d: number) => d.toString())}
                />
              </div>
            )}
          </div>
        </div>
        
        <div className="p-3 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 text-sm text-sky-900 dark:text-sky-200 rounded">
          {config.desc}
        </div>

        <div className="mt-4 border border-slate-200 dark:border-slate-700 rounded p-4 flex justify-center items-center bg-white dark:bg-slate-900 [&_svg]:dark:stroke-sky-400" style={{ height: '250px' }}>
          <div className="w-48 h-48">
            {config.image}
          </div>
        </div>
      </div>

      <div className="w-1/2">
        <h3 className="text-sm font-bold text-slate-700 dark:text-slate-200 border-b border-slate-200 dark:border-slate-700 pb-2 mb-4">Map Joints to Project Axes</h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
          Assign a physical axis from this group to each mechanical joint of the selected robot.
        </p>

        {axes.length === 0 ? (
          <div className="p-4 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200 border border-amber-200 dark:border-amber-800 rounded text-sm">
            There are no axes in this group. Add axes to map them to robot joints.
          </div>
        ) : (
          <DynamicKinematicsBuilder 
            params={params} 
            onUpdate={onUpdate} 
            axes={axes} 
            robotType={robotType}
            currentDof={currentDof}
            config={config}
          />
        )}
      </div>
    </div>
  );
};
