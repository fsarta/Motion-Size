import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';
import { TreeNode, CamTable } from '../types';
import { initialData } from '../initialData';
import { autoSave } from '../utils/projectIO';
import { findNode, findParentGroup, removeNodeById } from '../utils/tree';

const DEFAULT_CAM_TABLES: CamTable[] = [
  {
      id: 'Cam_1',
      name: 'RotaryShear_3',
      masterRange: 360,
      sectors: [
          { id: '1', masterStart: 0, masterEnd: 90, slaveStart: 0, slaveEnd: 30, law: 'Poly5' },
          { id: '2', masterStart: 90, masterEnd: 270, slaveStart: 30, slaveEnd: 30, law: 'Straight Line' },
          { id: '3', masterStart: 270, masterEnd: 360, slaveStart: 30, slaveEnd: 0, law: 'Poly5' }
      ]
  }
];

interface HistorySnapshot {
  data: TreeNode[];
  camTables: CamTable[];
}

interface ProjectState {
  data: TreeNode[];
  selectedNodeId: string;
  clipboard: { node: TreeNode, isCut: boolean } | null;
  nodeToDelete: TreeNode | null;
  camTables: CamTable[];
  isCamManagerOpen: boolean;
  isWizardOpen: boolean;
  isDirty: boolean;
  history: {
    past: HistorySnapshot[];
    future: HistorySnapshot[];
  };

  // Actions
  loadProject: (data: TreeNode[], camTables: CamTable[]) => void;
  markSaved: () => void;
  undo: () => void;
  redo: () => void;
  saveHistoryState: () => void;

  addCamTable: (name: string) => void;
  deleteCamTable: (id: string) => void;
  updateCamTable: (id: string, updated: CamTable) => void;

  setData: (data: TreeNode[]) => void;
  setSelectedNodeId: (id: string) => void;
  setClipboard: (clipboard: { node: TreeNode, isCut: boolean } | null) => void;
  setNodeToDelete: (node: TreeNode | null) => void;
  setIsCamManagerOpen: (isOpen: boolean) => void;
  setIsWizardOpen: (isOpen: boolean) => void;
  setCamTables: (tables: CamTable[]) => void;

  toggleNode: (id: string) => void;
  updateNode: (id: string, newParams: Record<string, unknown>) => void;
  addAxis: () => void;
  addWizardAxis: (axisParams: Record<string, unknown> & { axisName?: string }) => void;
  addGroup: () => void;
  deleteNode: () => void;
  pasteNode: (targetId: string | null) => void;
  moveNode: (draggedId: string, targetId: string) => void;
}

const getUniqueAxisName = (group: TreeNode, baseName: string, ignoreId: string | null = null): string => {
  let name = baseName;
  let counter = 1;
  const existingNames = new Set(
    (group.children || [])
      .filter(c => c.type === 'axis' && c.id !== ignoreId)
      .map(c => c.label)
  );

  while (existingNames.has(name)) {
    counter++;
    const match = baseName.match(/^(.*?)\s*\d+$/);
    const prefix = match ? match[1].trim() : baseName;
    name = `${prefix} ${counter}`;
  }
  return name;
};

/* ------------------------------------------------------------------ */
/* Undo history: snapshots are deep clones; consecutive field edits    */
/* of the SAME node inside the merge window collapse into a single     */
/* undo step (otherwise every keystroke would push one snapshot).      */
/* ------------------------------------------------------------------ */
const HISTORY_LIMIT = 50;
const EDIT_MERGE_WINDOW_MS = 900;

let lastNodeEdit: { nodeId: string; time: number } | null = null;

const snapshot = (state: { data: TreeNode[]; camTables: CamTable[] }): HistorySnapshot =>
  JSON.parse(JSON.stringify({ data: state.data, camTables: state.camTables }));

const recordHistory = (state: { data: TreeNode[]; camTables: CamTable[]; history?: { past: HistorySnapshot[]; future: HistorySnapshot[] }; isDirty: boolean }) => {
  if (!state.history) {
    state.history = { past: [], future: [] };
  }
  state.history.past.push(snapshot(state));
  if (state.history.past.length > HISTORY_LIMIT) {
    state.history.past.shift();
  }
  state.history.future = [];
  state.isDirty = true;
  lastNodeEdit = null; // any structural action breaks the typing-merge window
};

/** History recording for updateNode, collapsing rapid same-node edits. */
const recordNodeEditHistory = (state: { data: TreeNode[]; camTables: CamTable[]; history?: { past: HistorySnapshot[]; future: HistorySnapshot[] }; isDirty: boolean }, nodeId: string) => {
  const now = Date.now();
  if (
    lastNodeEdit &&
    lastNodeEdit.nodeId === nodeId &&
    now - lastNodeEdit.time < EDIT_MERGE_WINDOW_MS
  ) {
    lastNodeEdit = { nodeId, time: now };
    return; // merge with the previous snapshot: undo rolls back the whole editing burst
  }
  lastNodeEdit = { nodeId, time: now };
  recordHistory(state);
};

export const useProjectStore = create<ProjectState>()(
  immer((set) => ({
    data: initialData,
    selectedNodeId: 'root',
    clipboard: null,
    nodeToDelete: null,
    camTables: DEFAULT_CAM_TABLES,
    isCamManagerOpen: false,
    isWizardOpen: false,
    isDirty: false,
    history: { past: [], future: [] },

    loadProject: (data, camTables) => set((state) => {
      state.data = data;
      state.camTables = camTables;
      state.selectedNodeId = data[0]?.id || 'root';
      state.clipboard = null;
      state.nodeToDelete = null;
      state.isDirty = false;
      state.history = { past: [], future: [] };
      lastNodeEdit = null;
    }),

    markSaved: () => set((state) => {
      state.isDirty = false;
    }),

    saveHistoryState: () => set((state) => {
      // Deep copies avoid immer proxy issues or reference mutations
      state.history.past.push(snapshot(state));
      if (state.history.past.length > HISTORY_LIMIT) {
        state.history.past.shift();
      }
      state.history.future = [];
    }),

    undo: () => set((state) => {
      if (state.history.past.length > 0) {
        const previousState = state.history.past.pop()!;
        state.history.future.push(snapshot(state));

        state.data = previousState.data;
        state.camTables = previousState.camTables;
        if (!findNode(state.data, state.selectedNodeId)) {
          state.selectedNodeId = state.data[0]?.children?.[0]?.id || state.data[0]?.id || 'root';
        }
        lastNodeEdit = null;
      }
    }),

    redo: () => set((state) => {
      if (state.history.future.length > 0) {
        const nextState = state.history.future.pop()!;
        state.history.past.push(snapshot(state));

        state.data = nextState.data;
        state.camTables = nextState.camTables;
        if (!findNode(state.data, state.selectedNodeId)) {
          state.selectedNodeId = state.data[0]?.children?.[0]?.id || state.data[0]?.id || 'root';
        }
        lastNodeEdit = null;
      }
    }),

    setData: (data) => set((state) => { recordHistory(state); state.data = data; }),
    setSelectedNodeId: (id) => set({ selectedNodeId: id }),
    setClipboard: (clipboard) => set({ clipboard }),
    setNodeToDelete: (node) => set({ nodeToDelete: node }),
    setIsCamManagerOpen: (isCamManagerOpen) => set({ isCamManagerOpen }),
    setIsWizardOpen: (isWizardOpen) => set({ isWizardOpen }),
    setCamTables: (camTables) => set((state) => { recordHistory(state); state.camTables = camTables; }),

    addCamTable: (name) => set((state) => {
      recordHistory(state);
      state.camTables.push({
        id: `cam_${crypto.randomUUID()}`,
        name,
        masterRange: 360,
        sectors: [
          { id: '1', masterStart: 0, masterEnd: 180, slaveStart: 0, slaveEnd: 100, law: 'Poly5' },
          { id: '2', masterStart: 180, masterEnd: 360, slaveStart: 100, slaveEnd: 0, law: 'Poly5' }
        ]
      });
    }),

    deleteCamTable: (id) => set((state) => {
      recordHistory(state);
      state.camTables = state.camTables.filter(t => t.id !== id);
    }),

    updateCamTable: (id, updated) => set((state) => {
      recordHistory(state);
      const idx = state.camTables.findIndex(t => t.id === id);
      if (idx !== -1) state.camTables[idx] = updated;
    }),

    toggleNode: (id) => set((state) => {
      const node = findNode(state.data, id);
      if (node) {
        node.expanded = !node.expanded;
      }
    }),

    updateNode: (id, newParams) => set((state) => {
      recordNodeEditHistory(state, id);
      const node = findNode(state.data, id);
      if (node) {
        if (newParams.axisName !== undefined && node.type === 'axis') {
          const group = findParentGroup(state.data, id);
          if (group) {
            newParams.axisName = getUniqueAxisName(group, String(newParams.axisName), id);
          }
        }
        node.parameters = { ...node.parameters, ...newParams };
        if (newParams.axisName !== undefined) {
          node.label = String(newParams.axisName);
        }
      }
    }),

    addAxis: () => set((state) => {
      recordHistory(state);
      let targetGroup = findNode(state.data, state.selectedNodeId);
      if (!targetGroup || targetGroup.type !== 'group') {
          targetGroup = state.data.find((n: TreeNode) => n.type === 'group') || state.data[0];
      }

      if (targetGroup && targetGroup.children) {
        const axisLabel = getUniqueAxisName(targetGroup, 'Axis');
        const newAxis: TreeNode = {
          id: `axis_${crypto.randomUUID()}`,
          label: axisLabel,
          icon: 'axis',
          type: 'axis',
          parameters: {
             axisName: axisLabel,
             profileType: 'Time Based',
             mechanismType: 'Ball Screw',
             gearRatioNum: 1,
             gearRatioDen: 1
          }
        };
        targetGroup.children.push(newAxis);
        targetGroup.expanded = true;
        state.selectedNodeId = newAxis.id;
      }
    }),

    addWizardAxis: (params) => set((state) => {
      recordHistory(state);
      const targetGroup = state.data.find((n: TreeNode) => n.type === 'group') || state.data[0];
      if (targetGroup && targetGroup.children) {
        const axisLabel = getUniqueAxisName(targetGroup, params.axisName || 'Axis');
        const newAxis: TreeNode = {
          id: `axis_${crypto.randomUUID()}`,
          label: axisLabel,
          icon: 'axis',
          type: 'axis',
          parameters: {
             gearRatioNum: 1,
             gearRatioDen: 1,
             ...params,
             axisName: axisLabel // overwrite params.axisName with the unique one
          }
        };
        targetGroup.children.push(newAxis);
        targetGroup.expanded = true;
        state.selectedNodeId = newAxis.id;
      }
    }),

    addGroup: () => set((state) => {
      recordHistory(state);
      const newGroup: TreeNode = {
        id: `group_${crypto.randomUUID()}`,
        label: `Power Group ${state.data.length + 1}`,
        icon: 'group',
        type: 'group',
        expanded: true,
        parameters: { cycleTime: 10 },
        children: []
      };
      state.data.push(newGroup);
    }),

    deleteNode: () => set((state) => {
      if (!state.nodeToDelete) return;
      const idToDelete = state.nodeToDelete.id;
      if (state.nodeToDelete.type === 'group' && state.data.length <= 1) {
        state.nodeToDelete = null;
        return;
      }
      recordHistory(state);

      removeNodeById(state.data, idToDelete);

      if (state.selectedNodeId === idToDelete) {
        state.selectedNodeId = state.data[0]?.children?.[0]?.id || state.data[0]?.id || 'root';
      }
      state.nodeToDelete = null;
    }),

    pasteNode: (targetId) => set((state) => {
      if (!state.clipboard) return;
      recordHistory(state);

      if (state.clipboard.isCut) {
        removeNodeById(state.data, state.clipboard.node.id);
      }

      const reassignIdsRecursive = (n: TreeNode): TreeNode => {
        const next: TreeNode = { ...n, id: `${n.type}_${crypto.randomUUID()}` };
        if (next.children) {
          next.children = next.children.map(reassignIdsRecursive);
        }
        return next;
      };

      const cloned = state.clipboard.node
        ? (JSON.parse(JSON.stringify(state.clipboard.node)) as TreeNode)
        : null;
      if (!cloned) return;
      const newNode = reassignIdsRecursive(cloned);
      if (!state.clipboard.isCut) newNode.label += " (Copy)";

      if (newNode.type === 'group') {
         state.data.push(newNode);
      } else {
         const target = targetId ? findNode(state.data, targetId) : state.data[0];
         const group = (target?.type === 'group') ? target : findParentGroup(state.data, targetId || '');
         if (group && group.children) {
             group.children.push(newNode);
             group.expanded = true;
         }
      }

      if (state.clipboard.isCut) {
        state.clipboard = null;
      }
    }),

    moveNode: (draggedId, targetId) => set((state) => {
      if (draggedId === targetId) return;
      const draggedNode = findNode(state.data, draggedId);
      if (!draggedNode) return;

      recordHistory(state);

      // JSON clone the dragged node to insert it later
      const nodeToInsert = JSON.parse(JSON.stringify(draggedNode)) as TreeNode;
      removeNodeById(state.data, draggedId);

      const target = findNode(state.data, targetId);
      if (target?.type === 'group') {
        if (!target.children) target.children = [];
        target.children.push(nodeToInsert);
        target.expanded = true;
      } else {
        const group = findParentGroup(state.data, targetId);
        if (group && group.children) {
          const targetIndex = group.children.findIndex(c => c.id === targetId);
          if (targetIndex !== -1) {
            group.children.splice(targetIndex + 1, 0, nodeToInsert);
          } else {
            group.children.push(nodeToInsert);
          }
        } else if (!group && draggedNode.type === 'group') {
          // Groups live at the top level: drop beside the target group.
          const targetIndex = state.data.findIndex(c => c.id === targetId);
          if (targetIndex !== -1) {
            state.data.splice(targetIndex + 1, 0, nodeToInsert);
          } else {
            state.data.push(nodeToInsert);
          }
        }
      }
    })
  }))
);

let autoSaveTimeout: ReturnType<typeof setTimeout> | null = null;
useProjectStore.subscribe((state, prevState) => {
  if (state.data === prevState.data && state.camTables === prevState.camTables) return;
  if (autoSaveTimeout) clearTimeout(autoSaveTimeout);
  autoSaveTimeout = setTimeout(() => {
    autoSave(state.data, state.camTables);
  }, 2000);
});
