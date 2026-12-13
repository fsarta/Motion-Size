import { TreeNode } from '../types';

/** Depth-first search for a node by id across the whole project tree. */
export const findNode = (nodes: TreeNode[], id: string): TreeNode | null => {
  for (const node of nodes) {
    if (node.id === id) return node;
    if (node.children) {
      const found = findNode(node.children, id);
      if (found) return found;
    }
  }
  return null;
};

/** Finds the power group that directly contains the given node id. */
export const findParentGroup = (nodes: TreeNode[], id: string): TreeNode | null => {
  for (const node of nodes) {
    if (node.type === 'group' && node.children?.some(c => c.id === id)) return node;
    if (node.children) {
      const found = findParentGroup(node.children, id);
      if (found) return found;
    }
  }
  return null;
};

/** Removes (in place) the first node with the given id from the tree. Returns true when removed. */
export const removeNodeById = (nodes: TreeNode[], id: string): boolean => {
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].id === id) {
      nodes.splice(i, 1);
      return true;
    }
    if (nodes[i].children) {
      if (removeNodeById(nodes[i].children!, id)) return true;
    }
  }
  return false;
};

/** Collects every axis node in the tree, with its owning group label ("Group > Axis"). */
export const collectAxisPaths = (nodes: TreeNode[], groupName = ''): { node: TreeNode; path: string }[] => {
  const out: { node: TreeNode; path: string }[] = [];
  for (const node of nodes) {
    if (node.type === 'group') {
      out.push(...collectAxisPaths(node.children || [], node.label));
    } else if (node.type === 'axis') {
      out.push({ node, path: groupName ? `${groupName} > ${node.label}` : node.label });
    }
  }
  return out;
};
