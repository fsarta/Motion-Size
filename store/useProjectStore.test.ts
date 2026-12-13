import { describe, it, expect } from 'vitest';
import { useProjectStore } from './useProjectStore';

describe('useProjectStore Undo / Redo', () => {
  it('handles updateNode and undo/redo correctly', () => {
    const store = useProjectStore.getState();
    const axisId = store.data[0]?.children?.[0]?.id;
    expect(axisId).toBeDefined();

    // Perform an update
    useProjectStore.getState().updateNode(axisId!, { massLoad: 99.9 });
    
    // Check updated state
    let node = useProjectStore.getState().data[0]?.children?.[0];
    expect(node?.parameters.massLoad).toBe(99.9);

    // Perform undo
    useProjectStore.getState().undo();
    node = useProjectStore.getState().data[0]?.children?.[0];
    expect(node?.parameters.massLoad).not.toBe(99.9);

    // Perform redo
    useProjectStore.getState().redo();
    node = useProjectStore.getState().data[0]?.children?.[0];
    expect(node?.parameters.massLoad).toBe(99.9);
  });
});
