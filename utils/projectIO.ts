import { z } from 'zod';
import { TreeNode, CamTable } from '../types';

export interface ProjectData {
  version: string;
  name: string;
  savedAt: string;
  data: TreeNode[];
  camTables: CamTable[];
}

export const CURRENT_PROJECT_VERSION = '3.0.0';
const AUTOSAVE_KEY = 'motion-size-autosave';

export const CamTablePointSchema = z.object({
  master: z.number().default(0),
  slave: z.number().default(0)
});

export const CamTableSchema = z.object({
  id: z.string(),
  name: z.string().default('Cam Table'),
  points: z.array(CamTablePointSchema).default([])
});

export const TreeNodeSchema: z.ZodType<TreeNode> = z.lazy(() =>
  z.object({
    id: z.string(),
    label: z.string().default('New Node'),
    type: z.string().default('axis') as any,
    parameters: z.record(z.any()).default({}),
    children: z.array(TreeNodeSchema).optional(),
    isExpanded: z.boolean().default(true),
    status: z.enum(['ok', 'warning', 'error']).optional()
  })
);

export const ProjectDataSchema = z.object({
  version: z.string().default(CURRENT_PROJECT_VERSION),
  name: z.string().default('Untitled Project'),
  savedAt: z.string().default(() => new Date().toISOString()),
  data: z.array(TreeNodeSchema).default([]),
  camTables: z.array(CamTableSchema).default([])
});

/**
 * Migrates older project schemas (v1/v2) to v3 with sane defaults.
 */
function migrateProjectToV3(raw: any): any {
  const migrated = { ...raw };
  migrated.version = CURRENT_PROJECT_VERSION;
  if (!migrated.name) migrated.name = 'Migrated Project';
  if (!migrated.savedAt) migrated.savedAt = new Date().toISOString();
  if (!Array.isArray(migrated.data)) migrated.data = [];
  if (!Array.isArray(migrated.camTables)) migrated.camTables = [];

  // Deep traversal to ensure all axis parameters have essential defaults
  const sanitizeNodes = (nodes: any[]) => {
    for (const node of nodes) {
      if (!node.parameters) node.parameters = {};
      const p = node.parameters;
      if (node.type === 'axis') {
        if (!p.ambientTemp) p.ambientTemp = 40;
        if (!p.supplyVoltage) p.supplyVoltage = 400;
        if (!p.allowableInertiaRatio) p.allowableInertiaRatio = 10;
        if (!p.feedConstant) p.feedConstant = 10;
      }
      if (node.children && Array.isArray(node.children)) {
        sanitizeNodes(node.children);
      }
    }
  };
  sanitizeNodes(migrated.data);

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
  let parsed: any;
  try {
    parsed = JSON.parse(jsonString);
  } catch (e) {
    throw new Error('Invalid JSON format in project file');
  }

  // Handle legacy array format if someone exported raw node tree
  if (Array.isArray(parsed)) {
    parsed = {
      version: '1.0.0',
      name: 'Imported Legacy Project',
      savedAt: new Date().toISOString(),
      data: parsed,
      camTables: []
    };
  }

  // Automatic Migration from legacy versions
  if (parsed.version !== CURRENT_PROJECT_VERSION || !parsed.data) {
    parsed = migrateProjectToV3(parsed);
  }

  const result = ProjectDataSchema.safeParse(parsed);
  if (!result.success) {
    console.warn('Project schema had validation warnings, recovering with defaults:', result.error);
    return {
      version: CURRENT_PROJECT_VERSION,
      name: parsed.name || 'Recovered Project',
      savedAt: parsed.savedAt || new Date().toISOString(),
      data: Array.isArray(parsed.data) ? parsed.data : [],
      camTables: Array.isArray(parsed.camTables) ? parsed.camTables : []
    };
  }

  return result.data as ProjectData;
};

export const downloadProjectFile = (data: TreeNode[], camTables: CamTable[], name: string = 'Untitled') => {
  const json = exportProject(data, camTables, name);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/\s+/g, '_')}.msp.json`;
  a.click();
  URL.revokeObjectURL(url);
};

export const openProjectFile = (): Promise<ProjectData> => {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,.msp.json';
    input.onchange = (e) => {
      const file = (e.target as HTMLInputElement).files?.[0];
      if (!file) { reject(new Error('No file selected')); return; }
      const reader = new FileReader();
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
