import { describe, it, expect, beforeEach } from 'vitest';
import { useProjectStore } from './useProjectStore';
import { importProject } from '../utils/projectIO';

describe('useProjectStore Undo / Redo & Tree Hardening', () => {
  const initialSnapshot = JSON.stringify(useProjectStore.getState().data);

  beforeEach(() => {
    const s = useProjectStore.getState();
    s.setData(JSON.parse(initialSnapshot));
    s.setClipboard(null);
    s.setNodeToDelete(null);
    const firstId = s.data[0]?.children?.[0]?.id || s.data[0]?.id || 'root';
    s.setSelectedNodeId(firstId);
  });

  it('handles updateNode and undo/redo correctly', () => {
    const store = useProjectStore.getState();
    const axisId = store.data[0]?.children?.[0]?.id;
    expect(axisId).toBeDefined();

    useProjectStore.getState().updateNode(axisId!, { massLoad: 99.9 });

    let node = useProjectStore.getState().data[0]?.children?.[0];
    expect(node?.parameters?.massLoad).toBe(99.9);

    useProjectStore.getState().undo();
    node = useProjectStore.getState().data[0]?.children?.[0];
    expect(node?.parameters?.massLoad).not.toBe(99.9);

    useProjectStore.getState().redo();
    node = useProjectStore.getState().data[0]?.children?.[0];
    expect(node?.parameters?.massLoad).toBe(99.9);
  });

  it('generates recursive unique IDs on pasteNode without mutating source', () => {
    const sourceGroup = useProjectStore.getState().data[0];
    const origChildIds = (sourceGroup.children || []).map((c) => c.id);
    useProjectStore.getState().setClipboard({ node: sourceGroup, isCut: false });
    useProjectStore.getState().pasteNode(null);

    const groups = useProjectStore.getState().data;
    expect(groups.length).toBeGreaterThanOrEqual(2);
    const pastedGroup = groups[groups.length - 1];
    expect(pastedGroup.id).not.toBe(sourceGroup.id);
    const pastedChildIds = (pastedGroup.children || []).map((c) => c.id);
    expect(pastedChildIds.length).toBe(origChildIds.length);
    pastedChildIds.forEach((pid) => expect(origChildIds).not.toContain(pid));
  });

  it('protects the last remaining root group on deleteNode and repairs selectedNodeId on undo', () => {
    const state = useProjectStore.getState();
    // Ensure only 1 root group exists
    if (state.data.length > 1) {
      state.setData([state.data[0]]);
    }
    const onlyGroup = useProjectStore.getState().data[0];
    useProjectStore.getState().setNodeToDelete(onlyGroup);
    useProjectStore.getState().deleteNode();
    expect(useProjectStore.getState().data.length).toBe(1);

    // Add a new axis (selects it automatically), then undo and verify selectedNodeId exists
    useProjectStore.getState().addAxis();
    const addedId = useProjectStore.getState().selectedNodeId;
    expect(addedId).toBeTruthy();
    useProjectStore.getState().undo();
    const afterUndoSelected = useProjectStore.getState().selectedNodeId;
    expect(afterUndoSelected).not.toBe(addedId);
    const stillExists = useProjectStore
      .getState()
      .data.some((g) => g.id === afterUndoSelected || g.children?.some((c) => c.id === afterUndoSelected));
    expect(stillExists).toBe(true);
  });
});

describe('projectIO.importProject Hardening', () => {
  it('rejects null/primitive JSON, strips prototype keys, preserves ambientTemp 0, and migrates Rotary feedConstant', () => {
    expect(() => importProject('null')).toThrow();
    expect(() => importProject('42')).toThrow();

    const maliciousJson = JSON.stringify({
      version: '2.0.0',
      name: 'Legacy',
      __proto__: { polluted: true },
      constructor: { bad: 1 },
      data: [
        {
          id: 'g1',
          type: 'group',
          label: 'G1',
          children: [
            {
              id: 'a1',
              type: 'axis',
              label: 'A1',
              parameters: { axisUsage: 'Rotary', ambientTemp: 0 }
            }
          ]
        }
      ]
    });

    const imported = importProject(maliciousJson);
    expect((Object.prototype as Record<string, unknown>).polluted).toBeUndefined();
    const axisParams = imported.data[0]?.children?.[0]?.parameters;
    expect(axisParams?.ambientTemp).toBe(0);
    expect(axisParams?.feedConstant).toBe(360);
  });

  it('tracks isDirty session state on edits, addAxis, markSaved, and loadProject', () => {
    useProjectStore.getState().markSaved();
    expect(useProjectStore.getState().isDirty).toBe(false);

    const axisId = useProjectStore.getState().data[0]?.children?.[0]?.id;
    expect(axisId).toBeDefined();
    useProjectStore.getState().updateNode(axisId!, { massLoad: 42 });
    expect(useProjectStore.getState().isDirty).toBe(true);

    useProjectStore.getState().markSaved();
    expect(useProjectStore.getState().isDirty).toBe(false);

    useProjectStore.getState().addAxis();
    expect(useProjectStore.getState().isDirty).toBe(true);

    const snapshot = JSON.parse(JSON.stringify(useProjectStore.getState().data));
    useProjectStore.getState().loadProject(snapshot, []);
    expect(useProjectStore.getState().isDirty).toBe(false);
  });
});
