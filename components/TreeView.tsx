import React, { useState, useEffect, useRef } from 'react';
import {
  ChevronRight, ChevronDown, Folder, Server, Box, Disc, Activity,
  Plus, Trash2, Copy, ClipboardPaste, Scissors, PanelLeftClose, PanelLeftOpen
} from 'lucide-react';
import { TreeNode } from '../types';
import { useI18n } from '../i18n/I18nContext';

interface TreeItemProps {
  node: TreeNode;
  level: number;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  selectedId: string;
  onContextMenu: (e: React.MouseEvent, node: TreeNode) => void;
  onMoveNode: (draggedId: string, targetGroupId: string) => void;
}

const TreeItem: React.FC<TreeItemProps> = ({
  node,
  level,
  onToggle,
  onSelect,
  selectedId,
  onContextMenu,
  onMoveNode
}) => {
  const hasChildren = !!(node.children && node.children.length > 0);
  const isSelected = node.id === selectedId;
  const [isDragOver, setIsDragOver] = useState(false);

  const getIcon = (type: string) => {
    switch (type) {
      case 'group':
        return <Server size={14} className="text-slate-600 dark:text-slate-300" />;
      case 'axis':
        return <Box size={14} className="text-sky-700 dark:text-sky-400" />;
      case 'component':
        return <Disc size={14} className="text-blue-600" />;
      case 'drive':
        return <Activity size={14} className="text-cyan-700" />;
      default:
        return <Folder size={14} />;
    }
  };

  const handleDragStart = (e: React.DragEvent) => {
    if (node.type === 'axis') {
      e.dataTransfer.setData('application/react-dnd-axis-id', node.id);
      e.dataTransfer.effectAllowed = 'move';
    } else {
      e.preventDefault();
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (node.type === 'group') {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      setIsDragOver(true);
    }
  };

  const handleDragLeave = () => setIsDragOver(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const draggedId = e.dataTransfer.getData('application/react-dnd-axis-id');
    if (draggedId && node.type === 'group') {
      onMoveNode(draggedId, node.id);
    }
  };

  const isFullyConfigured = !!(node.parameters?.motorModel && node.parameters?.driveModel);
  const subtitle =
    node.type === 'axis'
      ? [
          node.parameters?.motorModel || 'No motor',
          node.parameters?.gearboxRatio ? `i=${node.parameters.gearboxRatio}:1` : null
        ]
          .filter(Boolean)
          .join(' · ')
      : node.type === 'group'
        ? `${node.children?.length || 0} axes · ${node.parameters?.supplyVoltage || 400}V`
        : null;

  return (
    <div role="treeitem" aria-selected={isSelected}>
      <div
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect(node.id);
          }
        }}
        className={`flex items-center py-1.5 pr-2 cursor-pointer border-l-2 text-xs select-none transition-colors ${
          isSelected
            ? 'bg-sky-50 dark:bg-sky-950/60 border-l-sky-600 text-slate-900 dark:text-white font-semibold'
            : 'border-l-transparent hover:bg-slate-100 dark:hover:bg-slate-800/70 text-slate-700 dark:text-slate-200'
        } ${isDragOver ? 'outline-2 outline-sky-500 bg-sky-50' : ''}`}
        style={{ paddingLeft: `${level * 14 + 6}px` }}
        onClick={() => onSelect(node.id)}
        onContextMenu={(e) => onContextMenu(e, node)}
        draggable={node.type === 'axis'}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <button
          type="button"
          aria-label={node.expanded ? 'Collapse group' : 'Expand group'}
          className="w-4 h-4 flex items-center justify-center mr-1 shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) onToggle(node.id);
          }}
        >
          {hasChildren &&
            (node.expanded ? (
              <ChevronDown size={12} className="text-slate-500" />
            ) : (
              <ChevronRight size={12} className="text-slate-500" />
            ))}
        </button>

        <div className="mr-2 shrink-0">{getIcon(node.icon)}</div>

        <div className="flex-1 min-w-0">
          <div className="truncate">{node.label}</div>
          {subtitle && (
            <div className="text-[10px] text-slate-400 dark:text-slate-400 truncate font-normal font-mono">
              {subtitle}
            </div>
          )}
        </div>

        {node.type === 'axis' && (
          <div
            className={`w-2 h-2 rounded-full ml-1.5 shrink-0 ${
              isFullyConfigured ? 'bg-emerald-500' : 'bg-amber-400'
            }`}
            title={isFullyConfigured ? 'Motor & Drive configured' : 'Requires Motor and Drive selection'}
          />
        )}
      </div>

      {node.expanded && node.children && (
        <div role="group">
          {node.children.map((child) => (
            <TreeItem
              key={child.id}
              node={child}
              level={level + 1}
              onToggle={onToggle}
              onSelect={onSelect}
              selectedId={selectedId}
              onContextMenu={onContextMenu}
              onMoveNode={onMoveNode}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface TreeViewProps {
  data: TreeNode[];
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  selectedId: string;
  onAddGroup: () => void;
  onAddAxis?: () => void;
  onDeleteNode: (id: string) => void;
  onCopyNode: (id: string) => void;
  onCutNode: (id: string) => void;
  onPasteNode: (targetId: string | null) => void;
  onMoveNode: (draggedId: string, targetGroupId: string) => void;
  clipboard: TreeNode | null;
}

export const TreeView: React.FC<TreeViewProps> = ({
  data,
  onToggle,
  onSelect,
  selectedId,
  onAddGroup,
  onAddAxis,
  onDeleteNode,
  onCopyNode,
  onCutNode,
  onPasteNode,
  onMoveNode,
  clipboard
}) => {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState(248);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: TreeNode | null } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setContextMenu(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const openMenuAt = (clientX: number, clientY: number, node: TreeNode | null) => {
    const x = Math.min(clientX, Math.max(10, window.innerWidth - 150));
    const y = Math.min(clientY, Math.max(10, window.innerHeight - 160));
    setContextMenu({ x, y, node });
  };

  const handleContextMenu = (e: React.MouseEvent, node: TreeNode) => {
    e.preventDefault();
    if (node.type === 'group' || node.type === 'axis') {
      onSelect(node.id);
      openMenuAt(e.clientX, e.clientY, node);
    } else {
      setContextMenu(null);
    }
  };

  const handleGlobalContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    openMenuAt(e.clientX, e.clientY, null);
  };

  const startResize = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;
    const onMove = (ev: MouseEvent) => {
      setWidth(Math.min(360, Math.max(200, startW + (ev.clientX - startX))));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  let totalAxes = 0;
  let completeAxes = 0;
  const countAxes = (nodes: TreeNode[]) => {
    nodes.forEach((n) => {
      if (n.type === 'axis') {
        totalAxes++;
        if (n.parameters?.motorModel && n.parameters?.driveModel) completeAxes++;
      }
      if (n.children) countAxes(n.children);
    });
  };
  countAxes(data);
  const pct = totalAxes > 0 ? Math.round((completeAxes / totalAxes) * 100) : 0;

  let canPaste = false;
  if (clipboard) {
    if (clipboard.type === 'group') canPaste = true;
    else if (clipboard.type === 'axis' && contextMenu?.node?.type === 'group') canPaste = true;
  }

  if (collapsed) {
    return (
      <aside className="w-9 bg-slate-100 dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 flex flex-col items-center py-2 shrink-0 print:hidden">
        <button
          type="button"
          onClick={() => setCollapsed(false)}
          title={t('tree.expand')}
          aria-label={t('tree.expand')}
          className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300"
        >
          <PanelLeftOpen size={15} />
        </button>
      </aside>
    );
  }

  return (
    <aside
      style={{ width }}
      className="bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-700 h-full flex flex-col shrink-0 relative print:hidden"
      onContextMenu={handleGlobalContextMenu}
    >
      {/* Header */}
      <div
        className="bg-slate-800 text-white text-xs px-2.5 py-2 font-bold flex justify-between items-center select-none"
        onContextMenu={(e) => e.stopPropagation()}
      >
        <span className="truncate">{t('tree.overview')}</span>
        <div className="flex items-center space-x-1.5 shrink-0">
          <span
            className={`${
              pct >= 100 ? 'bg-emerald-600' : pct > 0 ? 'bg-amber-500' : 'bg-slate-600'
            } text-white px-1.5 py-0.5 rounded text-[10px] font-mono`}
          >
            {pct}%
          </span>
          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title={t('tree.collapse')}
            aria-label={t('tree.collapse')}
            className="p-0.5 rounded hover:bg-slate-700 text-slate-300 hover:text-white"
          >
            <PanelLeftClose size={14} />
          </button>
        </div>
      </div>

      {/* Tree */}
      <div role="tree" className="flex-1 overflow-y-auto py-1" onContextMenu={(e) => e.stopPropagation()}>
        {data.map((node) => (
          <TreeItem
            key={node.id}
            node={node}
            level={0}
            onToggle={onToggle}
            onSelect={onSelect}
            selectedId={selectedId}
            onContextMenu={handleContextMenu}
            onMoveNode={onMoveNode}
          />
        ))}
        <div className="h-16" onContextMenu={handleGlobalContextMenu} />
      </div>

      {/* Bottom Action Bar */}
      <div
        className="p-1.5 border-t border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 flex space-x-1.5"
        onContextMenu={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onAddAxis}
          className="flex-1 flex items-center justify-center py-1.5 text-xs text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 hover:bg-sky-100 border border-sky-200 dark:border-sky-800 rounded-md font-semibold"
        >
          <Plus size={12} className="mr-1" /> {t('tree.addAxis')}
        </button>
        <button
          type="button"
          onClick={onAddGroup}
          className="flex-1 flex items-center justify-center py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 rounded-md font-medium"
        >
          <Plus size={12} className="mr-1" /> {t('tree.addGroup')}
        </button>
      </div>

      {/* Resize drag handle */}
      <div
        onMouseDown={startResize}
        className="absolute top-0 right-0 bottom-0 w-1 cursor-col-resize hover:bg-sky-400/50 transition-colors"
        title="Drag to resize sidebar"
      />

      {/* Context Menu */}
      {contextMenu && (
        <div
          ref={menuRef}
          role="menu"
          className="fixed z-50 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 shadow-xl py-1 rounded-md min-w-[130px]"
          style={{ top: contextMenu.y, left: contextMenu.x }}
        >
          {contextMenu.node && (
            <>
              <button
                type="button"
                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center"
                onClick={() => {
                  onCutNode(contextMenu.node!.id);
                  setContextMenu(null);
                }}
              >
                <Scissors size={12} className="mr-2" /> {t('tree.cut')}
              </button>
              <button
                type="button"
                className="w-full text-left px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800 flex items-center"
                onClick={() => {
                  onCopyNode(contextMenu.node!.id);
                  setContextMenu(null);
                }}
              >
                <Copy size={12} className="mr-2" /> {t('tree.copy')}
              </button>
              <div className="h-px bg-slate-200 dark:bg-slate-700 my-1" />
              <button
                type="button"
                className="w-full text-left px-3 py-1.5 text-xs text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 flex items-center"
                onClick={() => {
                  onDeleteNode(contextMenu.node!.id);
                  setContextMenu(null);
                }}
              >
                <Trash2 size={12} className="mr-2" /> {t('tree.delete')}
              </button>
              <div className="h-px bg-slate-200 dark:bg-slate-700 my-1" />
            </>
          )}
          <button
            type="button"
            disabled={!canPaste}
            className={`w-full text-left px-3 py-1.5 text-xs flex items-center ${
              canPaste
                ? 'text-slate-700 dark:text-slate-200 hover:bg-sky-50 dark:hover:bg-slate-800'
                : 'text-slate-400 cursor-not-allowed'
            }`}
            onClick={() => {
              if (!canPaste) return;
              onPasteNode(contextMenu.node ? contextMenu.node.id : null);
              setContextMenu(null);
            }}
          >
            <ClipboardPaste size={12} className="mr-2" /> {t('tree.paste')}
          </button>
        </div>
      )}
    </aside>
  );
};
