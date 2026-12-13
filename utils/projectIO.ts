import { z } from 'zod';
import { TreeNode, CamTable, NodeType, CamSector } from '../types';

export interface ProjectData {
  version: string;
  name: string;
  savedAt: string;
  data: TreeNode[];
  camTables: CamTable[];
}

export const CURRENT_PROJECT_VERSION = '3.0.0';
const AUTOSAVE_KEY = 'motion-size-autosave';

/* ------------------------------------------------------------------ */
/* Zod envelope validation (top-level structure only: version/name/...) */
/* The recursive tree is normalized in plain TypeScript below, so that  */
/* malformed legacy projects are repaired instead of rejected.          */
/* ------------------------------------------------------------------ */

const ProjectEnvelopeSchema = z.object({
  version: z.string().optional(),
  name: z.string().optional(),
  savedAt: z.string().optional(),
  data: z.array(z.record(z.string(), z.unknown())).optional(),
  camTables: z.array(z.record(z.string(), z.unknown())).optional()
});

const NODE_TYPES: NodeType[] = ['group', 'axis', 'mechanism', 'gearbox', 'motor_drive'];
const NODE_ICONS: TreeNode['icon'][] = ['group', 'axis', 'component', 'drive'];

const typeToIcon: Record<NodeType, TreeNode['icon']> = {
  group: 'group',
  axis: 'axis',
  mechanism: 'component',
  gearbox: 'component',
  motor_drive: 'drive'
};

/** Repairs a single node from an (untrusted) parsed JSON object into a valid TreeNode. */
function normalizeNode(raw: unknown): TreeNode {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawType = String(obj.type ?? 'axis');
  const type: NodeType = (NODE_TYPES as string[]).includes(rawType)
    ? (rawType as NodeType)
    : 'axis';

  const rawIcon = String(obj.icon ?? '');
  const icon: TreeNode['icon'] = (NODE_ICONS as string[]).includes(rawIcon)
    ? (rawIcon as TreeNode['icon'])
    : typeToIcon[type];

  // Legacy projects used `isExpanded`; current schema uses `expanded`.
  const expanded =
    typeof obj.expanded === 'boolean'
      ? obj.expanded
      : typeof obj.isExpanded === 'boolean'
        ? obj.isExpanded
        : true;

  const children = Array.isArray(obj.children)
    ? obj.children.map(normalizeNode)
    : undefined;

  const node: TreeNode = {
    id: typeof obj.id === 'string' && obj.id ? obj.id : `node_${crypto.randomUUID()}`,
    label: typeof obj.label === 'string' && obj.label ? obj.label : 'New Node',
    icon,
    type,
    expanded,
    parameters: (obj.parameters && typeof obj.parameters === 'object'
      ? obj.parameters
      : {}) as TreeNode['parameters']
  };
  if (children) node.children = children;
  return node;
}

const ALLOWED_CAM_LAWS = new Set<string>([
  'Straight Line',
  'Poly5',
  'Sine',
  'Modified Sine',
  'Modified Trapezoid',
  'Cycloidal',
  'Poly7'
]);

function stripDangerousKeys(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(stripDangerousKeys);
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      out[k] = stripDangerousKeys(v);
    }
    return out;
  }
  return val;
}

/** Converts a legacy v2 cam table (`points` array) into the v3 sector format. */
function normalizeCamTable(raw: unknown): CamTable {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const base: CamTable = {
    id: typeof obj.id === 'string' && obj.id ? obj.id : `cam_${crypto.randomUUID()}`,
    name: typeof obj.name === 'string' && obj.name ? obj.name : 'Cam Table',
    masterRange: typeof obj.masterRange === 'number' && obj.masterRange > 0 ? obj.masterRange : 360,
    sectors: []
  };

  if (Array.isArray(obj.sectors)) {
    base.sectors = (obj.sectors as Record<string, unknown>[])
      .map((s, i): CamSector => {
        const rawLaw = typeof s.law === 'string' ? s.law : 'Poly5';
        return {
          id: typeof s.id === 'string' ? s.id : String(i + 1),
          masterStart: Number(s.masterStart) || 0,
          masterEnd: Number(s.masterEnd) || 0,
          slaveStart: Number(s.slaveStart) || 0,
          slaveEnd: Number(s.slaveEnd) || 0,
          law: (ALLOWED_CAM_LAWS.has(rawLaw) ? rawLaw : 'Poly5') as CamSector['law']
        };
      });
    return base;
  }

  // Legacy: free point list -> consecutive sectors with a default 5th-order polynomial law.
  if (Array.isArray(obj.points) && obj.points.length >= 2) {
    const pts = (obj.points as Record<string, unknown>[]).map(p => ({
      master: Number(p.master) || 0,
      slave: Number(p.slave) || 0
    }));
    base.sectors = pts.slice(0, -1).map((p, i): CamSector => ({
      id: String(i + 1),
      masterStart: p.master,
      masterEnd: pts[i + 1].master,
      slaveStart: p.slave,
      slaveEnd: pts[i + 1].slave,
      law: 'Poly5'
    }));
    const last = pts[pts.length - 1];
    if (last.master > 0) base.masterRange = last.master;
  }

  return base;
}

/**
 * Migrates older project schemas (v1/v2) to v3 with sane defaults.
 */
function migrateProjectToV3(raw: Record<string, unknown>): Record<string, unknown> {
  const migrated: Record<string, unknown> = { ...raw };
  migrated.version = CURRENT_PROJECT_VERSION;
  if (!migrated.name) migrated.name = 'Migrated Project';
  if (!migrated.savedAt) migrated.savedAt = new Date().toISOString();
  if (!Array.isArray(migrated.data)) migrated.data = [];
  if (!Array.isArray(migrated.camTables)) migrated.camTables = [];

  // Deep traversal to ensure all axis parameters have essential defaults
  const sanitizeNodes = (nodes: unknown[]) => {
    for (const rawNode of nodes) {
      if (!rawNode || typeof rawNode !== 'object') continue;
      const node = rawNode as Record<string, unknown>;
      if (!node.parameters || typeof node.parameters !== 'object') node.parameters = {};
      const p = node.parameters as Record<string, unknown>;
      if (node.type === 'axis') {
        if (p.ambientTemp === undefined) p.ambientTemp = 40;
        if (p.supplyVoltage === undefined) p.supplyVoltage = 400;
        if (p.allowableInertiaRatio === undefined) p.allowableInertiaRatio = 10;
        if (p.feedConstant === undefined) {
          p.feedConstant = p.axisUsage === 'Rotary' ? 360 : 10;
        }
      }
      if (node.children && Array.isArray(node.children)) {
        sanitizeNodes(node.children);
      }
    }
  };
  sanitizeNodes(migrated.data as unknown[]);

  return migrated;
}

export const exportProject = (data: TreeNode[], camTables: CamTable[], name: string = 'Untitled'): string => {
  const project: ProjectData = {
    version: CURRENT_PROJECT_VERSION,
    name,
    savedAt: new Date().toISOString(),
    data,
    camTables,
  };
  return JSON.stringify(project, null, 2);
};

export const importProject = (jsonString: string): ProjectData => {
  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(jsonString);
  } catch {
    throw new Error('Invalid JSON format in project file');
  }

  if (rawParsed === null || typeof rawParsed !== 'object') {
    throw new Error('Invalid project file: expected JSON object or node array');
  }
  const stripped = stripDangerousKeys(rawParsed);

  // Handle legacy array format if someone exported raw node tree
  let parsedRecord: Record<string, unknown> = Array.isArray(stripped)
    ? {
        version: '1.0.0',
        name: 'Imported Legacy Project',
        savedAt: new Date().toISOString(),
        data: stripped,
        camTables: []
      }
    : (stripped as Record<string, unknown>);

  // Automatic Migration from legacy versions
  if (parsedRecord.version !== CURRENT_PROJECT_VERSION || !parsedRecord.data) {
    parsedRecord = migrateProjectToV3(parsedRecord);
  }

  const envelope = ProjectEnvelopeSchema.safeParse(parsedRecord);
  if (!envelope.success) {
    console.warn('Project envelope validation failed, recovering with defaults:', envelope.error);
  }
  const src = (envelope.success ? envelope.data : parsedRecord) as Record<string, unknown>;

  return {
    version: CURRENT_PROJECT_VERSION,
    name: typeof src.name === 'string' && src.name ? src.name : 'Recovered Project',
    savedAt: typeof src.savedAt === 'string' ? src.savedAt : new Date().toISOString(),
    data: Array.isArray(src.data) ? src.data.map(normalizeNode) : [],
    camTables: Array.isArray(src.camTables) ? src.camTables.map(normalizeCamTable) : []
  };
};

export const downloadProjectFile = (data: TreeNode[], camTables: CamTable[], name: string = 'Untitled') => {
  const json = exportProject(data, camTables, name);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/\s+/g, '_')}.msp.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const openProjectFile = (): Promise<ProjectData> => {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.msp.json';
    let settled = false;
    input.oncancel = () => {
      if (!settled) {
        settled = true;
        reject(new Error('File selection cancelled'));
      }
    };
    input.onchange = (e) => {
      if (settled) return;
      settled = true;
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) { reject(new Error('File selection cancelled')); return; }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read selected file'));
      reader.onload = (ev) => {
        try {
          const data = importProject(ev.target?.result as string);
          resolve(data);
        } catch (err) {
          reject(err);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  });
};

export const autoSave = (data: TreeNode[], camTables: CamTable[]) => {
  try {
    const json = exportProject(data, camTables, 'AutoSave');
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(AUTOSAVE_KEY, json);
    }
  } catch (e) {
    console.warn('AutoSave failed:', e);
  }
};

export const loadAutoSave = (): ProjectData | null => {
  try {
    if (typeof localStorage === 'undefined') return null;
    const json = localStorage.getItem(AUTOSAVE_KEY);
    if (!json) return null;
    return importProject(json);
  } catch {
    return null;
  }
};

/** True when a previous autosaved session exists in this browser. */
export const hasAutoSave = (): boolean => {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(AUTOSAVE_KEY);
  } catch {
    return false;
  }
};

/** Removes the autosave entry (after the user declines recovery or discards it). */
export const clearAutoSave = (): void => {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* storage unavailable */
  }
};
