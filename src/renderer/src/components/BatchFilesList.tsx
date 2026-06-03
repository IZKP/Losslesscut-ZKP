import type { DragEvent, DragEventHandler, MouseEvent as ReactMouseEvent, MouseEventHandler, Dispatch, SetStateAction } from 'react';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'motion/react';
import { FaTimes, FaHatWizard, FaSortAlphaDown, FaSortAlphaUp, FaPlus } from 'react-icons/fa';
import { AiOutlineMergeCells } from 'react-icons/ai';
import type { DragEndEvent, DragStartEvent, UniqueIdentifier } from '@dnd-kit/core';
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, DragOverlay } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, arrayMove } from '@dnd-kit/sortable';
import { restrictToVerticalAxis } from '@dnd-kit/modifiers';

import BatchFile from './BatchFile';
import { controlsBackground, darkModeTransition, primaryColor } from '../colors';
import type { BatchFile as BatchFileType } from '../types';
import useUserSettings from '../hooks/useUserSettings';
import { showItemInFolder } from '../util';

const evDedup = (paths: string[]) => [...new Set(paths)];
const remote = window.require('@electron/remote');

const iconStyle = {
  flexShrink: 0,
  color: 'var(--gray-12)',
  cursor: 'pointer',
  padding: '.2em .3em',
};

function PlaylistFile({ path, index, name, isOpen, isSelected, missing, selectedPathsForDrag, onSelect, onAddToBatch }: {
  path: string,
  index: number,
  name: string,
  isOpen?: boolean,
  isSelected?: boolean,
  missing?: boolean,
  selectedPathsForDrag: string[],
  onSelect: (ev: ReactMouseEvent, path: string) => void,
  onAddToBatch: (path: string) => void,
}) {
  const handleDragStart = useCallback<DragEventHandler<HTMLDivElement>>((ev) => {
    const pathsToDrag = selectedPathsForDrag.includes(path) ? selectedPathsForDrag : [path];
    ev.dataTransfer.setData('text/losslesscut-folder-playlist-path', path);
    ev.dataTransfer.setData('text/losslesscut-folder-playlist-paths', JSON.stringify(pathsToDrag));
    ev.dataTransfer.effectAllowed = 'copy';
  }, [path, selectedPathsForDrag]);

  return (
    <div
      role="button"
      tabIndex={-1}
      draggable={!missing}
      title={missing ? `${path}\nFile moved or missing` : path}
      onDragStart={handleDragStart}
      onClick={(ev) => onSelect(ev, path)}
      style={{
        fontSize: 13,
        padding: '.2em .35em .2em .4em',
        display: 'flex',
        alignItems: 'center',
        borderRight: `.3em solid ${isOpen ? primaryColor : 'transparent'}`,
        background: isSelected ? 'var(--gray-6)' : (isOpen ? 'var(--gray-7)' : undefined),
        outline: isSelected ? `1px solid ${primaryColor}` : undefined,
        boxShadow: isSelected ? `inset 0 0 8px ${primaryColor}` : undefined,
        cursor: missing ? 'not-allowed' : 'default',
        gap: '.35em',
        opacity: missing ? 0.42 : 1,
        color: missing ? 'var(--gray-10)' : undefined,
        filter: missing ? 'grayscale(1)' : undefined,
      }}
    >
      <div style={{ flexShrink: 0, minWidth: '2.2em', textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{index + 1}.</div>
      <div style={{ flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', direction: 'ltr', unicodeBidi: 'isolate' }}>
        {name}
      </div>
      <FaPlus
        role="button"
        title="Add to batch list"
        style={{ color: missing ? 'var(--gray-10)' : primaryColor, fontSize: '.9em', flexShrink: 0, cursor: missing ? 'not-allowed' : 'pointer', padding: '.25em' }}
        onClick={(ev) => {
          ev.stopPropagation();
          if (missing) return;
          onAddToBatch(path);
        }}
      />
    </div>
  );
}

function BatchFilesList({ selectedBatchFiles, setSelectedBatchFiles, filePath, width, batchFiles, setBatchFiles, onBatchFileSelect, batchListRemoveFile, closeBatch, onMergeFilesClick, onBatchConvertToSupportedFormatClick, onDrop, folderPlaylistFiles, onFolderPlaylistFileSelect, addFolderPlaylistFileToBatch, onDeleteFolderPlaylistFiles, onRenameFile }: {
  selectedBatchFiles: string[],
  setSelectedBatchFiles: Dispatch<SetStateAction<string[]>>,
  filePath: string | undefined,
  width: number,
  batchFiles: BatchFileType[],
  setBatchFiles: (f: BatchFileType[]) => void,
  onBatchFileSelect: (f: string) => void,
  batchListRemoveFile: (path: string | undefined, removeSelected?: boolean) => void,
  closeBatch: () => void,
  onMergeFilesClick: () => void,
  onBatchConvertToSupportedFormatClick: () => void,
  onDrop: DragEventHandler<HTMLDivElement>,
  folderPlaylistFiles: BatchFileType[],
  onFolderPlaylistFileSelect: (path: string) => void,
  addFolderPlaylistFileToBatch: (path: string) => void,
  onDeleteFolderPlaylistFiles: (paths: string[]) => void,
  onRenameFile: (path: string) => void,
}) {
  const { t } = useTranslation();
  const { springAnimation, simpleMode } = useUserSettings();

  const [page, setPage] = useState<'batch' | 'folder'>('batch');
  const [sortDesc, setSortDesc] = useState<boolean>();
  const [draggingId, setDraggingId] = useState<UniqueIdentifier | undefined>();
  const [activeGlow, setActiveGlow] = useState<'batch' | 'folder' | null>(null);
  const [selectedFolderFiles, setSelectedFolderFiles] = useState<string[]>([]);
  const lastSelectedFolderPathRef = useRef<string>();
  const [dragSelectionRect, setDragSelectionRect] = useState<{ left: number, top: number, width: number, height: number }>();
  const batchListRef = useRef<HTMLDivElement | null>(null);
  const lastSelectedBatchPathRef = useRef<string>();
  const dragSelectionRef = useRef<{ startX: number, startY: number, baseSelection: string[], active: boolean }>();
  const suppressClickAfterDragRef = useRef(false);

  useEffect(() => {
    if (batchFiles.length === 0 && folderPlaylistFiles.length > 0) setPage('folder');
  }, [batchFiles.length, folderPlaylistFiles.length]);

  const sortableList = batchFiles.map((batchFile) => ({ id: batchFile.path, batchFile }));
  const onSortClick = useCallback(() => {
    const newSortDesc = sortDesc == null ? false : !sortDesc;
    const sortedFiles = [...batchFiles];
    const order = newSortDesc ? -1 : 1;
    // natural language sort (numeric) https://github.com/mifi/lossless-cut/issues/844
    sortedFiles.sort((a, b) => order * a.name.localeCompare(b.name, 'en-US', { numeric: true }));
    setBatchFiles(sortedFiles);
    setSortDesc(newSortDesc);
  }, [batchFiles, setBatchFiles, sortDesc]);

  const addFolderPlaylistFilesToBatch = useCallback((paths: string[]) => {
    evDedup(paths).forEach((path) => addFolderPlaylistFileToBatch(path));
  }, [addFolderPlaylistFileToBatch]);

  const getDraggedFolderPlaylistPaths = useCallback((ev: DragEvent) => {
    const rawPaths = ev.dataTransfer.getData('text/losslesscut-folder-playlist-paths');
    if (rawPaths) {
      try {
        const parsed = JSON.parse(rawPaths);
        if (Array.isArray(parsed)) return parsed.filter((path): path is string => typeof path === 'string');
      } catch (err) {
        console.error('Failed to parse dragged folder playlist paths', err);
      }
    }

    const playlistPath = ev.dataTransfer.getData('text/losslesscut-folder-playlist-path');
    return playlistPath ? [playlistPath] : [];
  }, []);

  const handlePanelDrop = useCallback<DragEventHandler<HTMLDivElement>>((ev) => {
    const playlistPaths = getDraggedFolderPlaylistPaths(ev);
    if (playlistPaths.length > 0) {
      ev.preventDefault();
      addFolderPlaylistFilesToBatch(playlistPaths);
      setPage('batch');
      return;
    }

    onDrop(ev);
  }, [addFolderPlaylistFilesToBatch, getDraggedFolderPlaylistPaths, onDrop]);

  const handleBatchTabDrop = useCallback<DragEventHandler<HTMLElement>>((ev) => {
    const playlistPaths = getDraggedFolderPlaylistPaths(ev);
    if (playlistPaths.length === 0) return;
    ev.preventDefault();
    addFolderPlaylistFilesToBatch(playlistPaths);
    setPage('batch');
  }, [addFolderPlaylistFilesToBatch, getDraggedFolderPlaylistPaths]);


  const flashActiveGlow = useCallback((newPage: 'batch' | 'folder') => {
    setPage(newPage);
    setActiveGlow(newPage);
    window.setTimeout(() => setActiveGlow(null), 650);
  }, []);

  const selectBatchRange = useCallback((path: string) => {
    const anchorPath = lastSelectedBatchPathRef.current ?? selectedBatchFiles[selectedBatchFiles.length - 1] ?? path;
    const anchorIndex = batchFiles.findIndex((file) => file.path === anchorPath);
    const targetIndex = batchFiles.findIndex((file) => file.path === path);
    if (anchorIndex === -1 || targetIndex === -1) {
      setSelectedBatchFiles([path]);
      lastSelectedBatchPathRef.current = path;
      return;
    }

    const start = Math.min(anchorIndex, targetIndex);
    const end = Math.max(anchorIndex, targetIndex);
    setSelectedBatchFiles(batchFiles.slice(start, end + 1).map((file) => file.path));
  }, [batchFiles, selectedBatchFiles, setSelectedBatchFiles]);

  const toggleBatchSelection = useCallback((path: string) => {
    setSelectedBatchFiles((oldSelection) => (
      oldSelection.includes(path)
        ? oldSelection.filter((selectedPath) => selectedPath !== path)
        : [...oldSelection, path]
    ));
    lastSelectedBatchPathRef.current = path;
  }, [page, setSelectedBatchFiles]);

  const handleBatchFileClickCapture = useCallback<MouseEventHandler<HTMLDivElement>>((ev) => {
    const path = ev.currentTarget.dataset['path'];
    if (!path) return;

    if (suppressClickAfterDragRef.current) {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }

    if (ev.shiftKey) {
      ev.preventDefault();
      ev.stopPropagation();
      selectBatchRange(path);
      return;
    }

    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleBatchSelection(path);
      return;
    }

    lastSelectedBatchPathRef.current = path;
  }, [selectBatchRange, toggleBatchSelection]);

  const clearDragSelection = useCallback(() => {
    if (page !== 'folder') {
      dragSelectionRef.current = undefined;
      setDragSelectionRect(undefined);
      return;
    }

    if (dragSelectionRef.current?.active) {
      suppressClickAfterDragRef.current = true;
      window.setTimeout(() => {
        suppressClickAfterDragRef.current = false;
      }, 120);
    }

    dragSelectionRef.current = undefined;
    setDragSelectionRect(undefined);
  }, [page]);

  const updateDragSelection = useCallback((clientX: number, clientY: number) => {
    if (page !== 'folder') return;

    const dragState = dragSelectionRef.current;
    const container = batchListRef.current;
    if (!dragState || !container) return;

    const containerRect = container.getBoundingClientRect();
    const left = Math.min(dragState.startX, clientX);
    const top = Math.min(dragState.startY, clientY);
    const right = Math.max(dragState.startX, clientX);
    const bottom = Math.max(dragState.startY, clientY);
    const hasRealDrag = Math.abs(clientX - dragState.startX) > 4 || Math.abs(clientY - dragState.startY) > 4;
    dragState.active = dragState.active || hasRealDrag;

    if (!dragState.active) return;

    setDragSelectionRect({
      left: left - containerRect.left + container.scrollLeft,
      top: top - containerRect.top + container.scrollTop,
      width: right - left,
      height: bottom - top,
    });

    const rowSelector = '[data-folder-row="true"]';
    const selectedByBox = [...container.querySelectorAll<HTMLElement>(rowSelector)]
      .filter((row) => {
        const rect = row.getBoundingClientRect();
        return rect.left <= right && rect.right >= left && rect.top <= bottom && rect.bottom >= top;
      })
      .map((row) => row.dataset['path'])
      .filter((path): path is string => path != null);

    setSelectedFolderFiles(evDedup(dragState.baseSelection.concat(selectedByBox)));
  }, [page]);

  const handleBatchListMouseDown = useCallback<MouseEventHandler<HTMLDivElement>>((ev) => {
    if (page !== 'folder') return;
    if (ev.button !== 0) return;
    if ((ev.target as HTMLElement).closest('button, svg')) return;

    dragSelectionRef.current = {
      startX: ev.clientX,
      startY: ev.clientY,
      baseSelection: ev.ctrlKey || ev.metaKey ? selectedFolderFiles : [],
      active: false,
    };
  }, [page, selectedFolderFiles]);

  useEffect(() => {
    const handleMouseMove = (ev: globalThis.MouseEvent) => updateDragSelection(ev.clientX, ev.clientY);
    const handleMouseUp = () => clearDragSelection();

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [clearDragSelection, updateDragSelection]);


  const selectFolderRange = useCallback((path: string) => {
    const anchorPath = lastSelectedFolderPathRef.current ?? selectedFolderFiles[selectedFolderFiles.length - 1] ?? path;
    const anchorIndex = folderPlaylistFiles.findIndex((file) => file.path === anchorPath);
    const targetIndex = folderPlaylistFiles.findIndex((file) => file.path === path);
    if (anchorIndex === -1 || targetIndex === -1) {
      setSelectedFolderFiles([path]);
      lastSelectedFolderPathRef.current = path;
      return;
    }

    const start = Math.min(anchorIndex, targetIndex);
    const end = Math.max(anchorIndex, targetIndex);
    setSelectedFolderFiles(folderPlaylistFiles.slice(start, end + 1).map((file) => file.path));
  }, [folderPlaylistFiles, selectedFolderFiles]);

  const toggleFolderSelection = useCallback((path: string) => {
    setSelectedFolderFiles((oldSelection) => (
      oldSelection.includes(path)
        ? oldSelection.filter((selectedPath) => selectedPath !== path)
        : [...oldSelection, path]
    ));
    lastSelectedFolderPathRef.current = path;
  }, []);

  const handleFolderFileSelect = useCallback((ev: ReactMouseEvent, path: string) => {
    if (suppressClickAfterDragRef.current || dragSelectionRef.current?.active) {
      ev.preventDefault();
      ev.stopPropagation();
      return;
    }

    if (ev.shiftKey) {
      ev.preventDefault();
      ev.stopPropagation();
      selectFolderRange(path);
      return;
    }

    if (ev.ctrlKey || ev.metaKey) {
      ev.preventDefault();
      ev.stopPropagation();
      toggleFolderSelection(path);
      return;
    }

    setSelectedFolderFiles([path]);
    lastSelectedFolderPathRef.current = path;
    onFolderPlaylistFileSelect(path);
  }, [onFolderPlaylistFileSelect, selectFolderRange, toggleFolderSelection]);

  const deleteFolderSelection = useCallback((paths: string[]) => {
    const uniquePaths = evDedup(paths);
    if (uniquePaths.length === 0) return;
    onDeleteFolderPlaylistFiles(uniquePaths);
    setSelectedFolderFiles((existingSelection) => existingSelection.filter((path) => !uniquePaths.includes(path)));
  }, [onDeleteFolderPlaylistFiles]);

  useEffect(() => {
    if (page !== 'folder') return undefined;

    const handleKeyDown = (ev: KeyboardEvent) => {
      if (ev.target !== document.body) return;
      if (ev.code !== 'Delete') return;
      if (selectedFolderFiles.length === 0) return;

      ev.preventDefault();
      ev.stopPropagation();
      deleteFolderSelection(selectedFolderFiles);
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [deleteFolderSelection, page, selectedFolderFiles]);

  const handleFolderContextMenu = useCallback((ev: ReactMouseEvent, path: string) => {
    ev.preventDefault();
    ev.stopPropagation();

    const paths = selectedFolderFiles.includes(path) ? selectedFolderFiles : [path];
    const count = paths.length;
    const clickedFile = folderPlaylistFiles.find((file) => file.path === path);
    setSelectedFolderFiles(paths);
    lastSelectedFolderPathRef.current = path;
    remote.Menu.buildFromTemplate([
      {
        label: 'Show in folder',
        enabled: clickedFile?.missing !== true,
        click: () => showItemInFolder(path),
      },
      { type: 'separator' },
      {
        label: 'Rename',
        enabled: count === 1,
        click: () => onRenameFile(path),
      },
      { type: 'separator' },
      {
        label: count > 1 ? `Move ${count} files to Recycle Bin` : 'Move to Recycle Bin',
        click: () => deleteFolderSelection(paths),
      },
      { type: 'separator' },
      {
        label: count > 1 ? `Add ${count} files to batch list` : 'Add to batch list',
        click: () => addFolderPlaylistFilesToBatch(paths),
      },
    ]).popup({ window: remote.getCurrentWindow() });
  }, [addFolderPlaylistFilesToBatch, deleteFolderSelection, folderPlaylistFiles, onRenameFile, selectedFolderFiles]);

  const SortIcon = sortDesc ? FaSortAlphaDown : FaSortAlphaUp;

  const sensors = useSensors(useSensor(PointerSensor, {
    activationConstraint: {
      distance: 10,
    },
  }));

  const handleDragStart = (event: DragStartEvent) => {
    setDraggingId(event.active.id);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setDraggingId(undefined);
    const { active, over } = event;
    if (over != null && active.id !== over?.id) {
      const activePath = active.id as string;
      const overPath = over.id as string;
      const selectedSet = new Set(selectedBatchFiles);

      if (selectedSet.has(activePath) && selectedBatchFiles.length > 1) {
        const draggedItems = batchFiles.filter((file) => selectedSet.has(file.path));
        const remainingItems = batchFiles.filter((file) => !selectedSet.has(file.path));
        const overIndexInRemaining = remainingItems.findIndex((file) => file.path === overPath);
        const insertIndex = overIndexInRemaining === -1 ? remainingItems.length : overIndexInRemaining;
        setBatchFiles([
          ...remainingItems.slice(0, insertIndex),
          ...draggedItems,
          ...remainingItems.slice(insertIndex),
        ]);
        return;
      }

      const ids = sortableList.map((s) => s.id);
      const oldIndex = ids.indexOf(activePath);
      const newIndex = ids.indexOf(overPath);
      const newList = arrayMove(sortableList, oldIndex, newIndex);
      setBatchFiles(newList.map((item) => item.batchFile));
    }
  };

  const draggingFile = useMemo(() => sortableList.find((s) => s.id === draggingId), [sortableList, draggingId]);

  const handleBatchFileDelete = useCallback((path: string, fromContextMenu?: boolean) => {
    batchListRemoveFile(path, fromContextMenu === true && selectedBatchFiles.includes(path));
  }, [batchListRemoveFile, selectedBatchFiles]);

  return (
    <motion.div
      className="no-user-select"
      style={{ width, height: '100%', background: controlsBackground, color: 'var(--gray-12)', borderRight: '1px solid var(--gray-7)', transition: darkModeTransition, display: 'flex', flexDirection: 'column', overflowY: 'hidden', overflowX: 'visible', resize: 'horizontal', position: 'relative', pointerEvents: 'auto' }}
      initial={{ x: -width }}
      animate={{ x: 0 }}
      exit={{ x: -width }}
      transition={springAnimation}
      onDrop={handlePanelDrop}
      onDragOver={(ev) => ev.preventDefault()}
    >
      <div style={{ padding: '.45em .35em .5em .5em', display: 'flex', alignItems: 'center', justifyContent: 'flex-start', flexWrap: 'nowrap', gap: '.25em', flexShrink: 0, minWidth: 0, overflow: 'hidden' }}>
        <button
          type="button"
          onClick={() => flashActiveGlow('batch')}
          onDrop={handleBatchTabDrop}
          onDragOver={(ev) => ev.preventDefault()}
          style={{
            border: `1px solid ${page === 'batch' ? primaryColor : 'var(--gray-7)'}`,
            borderRadius: '.45em',
            padding: '.25em .45em',
            background: page === 'batch' ? 'var(--gray-6)' : 'var(--gray-4)',
            color: 'var(--gray-12)',
            cursor: 'pointer',
            fontSize: '.8em',
            lineHeight: 1.2,
            flex: '0 1 auto',
            minWidth: 0,
            maxWidth: page === 'batch' ? '48%' : '42%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            boxShadow: activeGlow === 'batch' ? `0 0 15px ${primaryColor}` : (page === 'batch' ? `0 0 6px ${primaryColor}` : undefined),
            transition: 'background 160ms ease, border-color 160ms ease, box-shadow 650ms ease, transform 120ms ease',
          }}
          onMouseEnter={(ev) => {
            ev.currentTarget.style.borderColor = primaryColor;
            ev.currentTarget.style.boxShadow = `0 0 10px ${primaryColor}`;
            ev.currentTarget.style.transform = 'translateY(-1px)';
          }}
          onMouseLeave={(ev) => {
            ev.currentTarget.style.borderColor = page === 'batch' ? primaryColor : 'var(--gray-7)';
            ev.currentTarget.style.boxShadow = page === 'batch' ? `0 0 6px ${primaryColor}` : '';
            ev.currentTarget.style.transform = '';
          }}
        >
          {`${t('Batch file list')}${batchFiles.length > 0 ? ` (${batchFiles.length})` : ''}`}
        </button>
        <button
          type="button"
          onClick={() => flashActiveGlow('folder')}
          style={{
            border: `1px solid ${page === 'folder' ? primaryColor : 'var(--gray-7)'}`,
            borderRadius: '.45em',
            padding: '.25em .45em',
            background: page === 'folder' ? 'var(--gray-6)' : 'var(--gray-4)',
            color: 'var(--gray-12)',
            cursor: 'pointer',
            fontSize: '.8em',
            lineHeight: 1.2,
            flex: '0 1 auto',
            minWidth: 0,
            maxWidth: page === 'folder' ? '48%' : '42%',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            boxShadow: activeGlow === 'folder' ? `0 0 15px ${primaryColor}` : (page === 'folder' ? `0 0 6px ${primaryColor}` : undefined),
            transition: 'background 160ms ease, border-color 160ms ease, box-shadow 650ms ease, transform 120ms ease',
          }}
          onMouseEnter={(ev) => {
            ev.currentTarget.style.borderColor = primaryColor;
            ev.currentTarget.style.boxShadow = `0 0 10px ${primaryColor}`;
            ev.currentTarget.style.transform = 'translateY(-1px)';
          }}
          onMouseLeave={(ev) => {
            ev.currentTarget.style.borderColor = page === 'folder' ? primaryColor : 'var(--gray-7)';
            ev.currentTarget.style.boxShadow = page === 'folder' ? `0 0 6px ${primaryColor}` : '';
            ev.currentTarget.style.transform = '';
          }}
        >
          {`Folder playlist${folderPlaylistFiles.length > 0 ? ` (${folderPlaylistFiles.length})` : ''}`}
        </button>
        <div style={{ flexGrow: 1, minWidth: 4 }} />
        {page === 'batch' && (
          <>
            <FaHatWizard role="button" title={`${t('Convert to supported format')}...`} style={iconStyle} onClick={onBatchConvertToSupportedFormatClick} />
            <SortIcon role="button" title={t('Sort items')} style={iconStyle} onClick={onSortClick} />
            <AiOutlineMergeCells className={simpleMode ? 'export-animation' : undefined} role="button" title={`${t('Merge/concatenate files')}...`} style={{ ...iconStyle, color: 'white', background: primaryColor, borderRadius: '.5em' }} onClick={onMergeFilesClick} />
            <FaTimes role="button" title={t('Close batch')} style={{ ...iconStyle, fontSize: '1.1em', color: 'var(--gray-11)' }} onClick={closeBatch} />
          </>
        )}
      </div>

      <div ref={batchListRef} style={{ flexGrow: 1, overflowX: 'hidden', overflowY: 'auto', position: 'relative' }} onMouseDown={handleBatchListMouseDown}>
        {dragSelectionRect && (
          <div
            style={{
              position: 'absolute',
              left: dragSelectionRect.left,
              top: dragSelectionRect.top,
              width: dragSelectionRect.width,
              height: dragSelectionRect.height,
              border: '1px solid var(--gray-10)',
              background: 'rgba(160,160,160,.18)',
              boxShadow: '0 0 8px rgba(160,160,160,.35)',
              pointerEvents: 'none',
              zIndex: 10,
            }}
          />
        )}
        {page === 'batch' && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} onDragStart={handleDragStart} modifiers={[restrictToVerticalAxis]}>
            <SortableContext items={sortableList} strategy={verticalListSortingStrategy}>
              <div style={{ minHeight: '100%' }}>
                {sortableList.length === 0 && (
                  <div style={{ opacity: 0.7, fontSize: 12, padding: '.6em' }}>Drag files here or add them from the folder playlist.</div>
                )}
                {sortableList.map(({ batchFile: { path, name, missing } }, index) => (
                  <div key={path} data-batch-row="true" data-path={path} onClickCapture={handleBatchFileClickCapture}>
                    <BatchFile index={index} path={path} name={name} missing={missing === true} isSelected={selectedBatchFiles.includes(path)} isOpen={filePath === path} onSelect={onBatchFileSelect} onDelete={handleBatchFileDelete} onRename={onRenameFile} />
                  </div>
                ))}
              </div>
            </SortableContext>

            <DragOverlay>
              {draggingFile ? (
                selectedBatchFiles.includes(draggingFile.batchFile.path) && selectedBatchFiles.length > 1 ? (
                  <div style={{ padding: '.45em .65em', borderRadius: '.45em', background: 'var(--gray-5)', color: 'var(--gray-12)', border: '1px solid var(--gray-9)', boxShadow: '0 8px 18px rgba(0,0,0,.55)' }}>
                    Moving {selectedBatchFiles.length} files
                  </div>
                ) : <BatchFile dragging index={sortableList.indexOf(draggingFile)} path={draggingFile.batchFile.path} name={draggingFile.batchFile.name} missing={draggingFile.batchFile.missing === true} />
              ) : null}
            </DragOverlay>
          </DndContext>
        )}

        {page === 'folder' && (
          <div style={{ minHeight: '100%' }}>
            {folderPlaylistFiles.length === 0 && (
              <div style={{ opacity: 0.7, fontSize: 12, padding: '.6em' }}>Open a video to scan its folder.</div>
            )}
            {folderPlaylistFiles.map(({ path, name, missing }, index) => (
              <div key={path} data-folder-row="true" data-path={path} onContextMenu={(ev) => handleFolderContextMenu(ev, path)}>
                <PlaylistFile
                  index={index}
                  path={path}
                  name={name}
                  missing={missing === true}
                  isOpen={filePath === path}
                  isSelected={selectedFolderFiles.includes(path)}
                  selectedPathsForDrag={selectedFolderFiles}
                  onSelect={(ev, selectedPath) => handleFolderFileSelect(ev, selectedPath)}
                  onAddToBatch={addFolderPlaylistFileToBatch}
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ borderTop: '1px solid var(--gray-7)', display: 'flex', alignItems: 'center', gap: '.2em', padding: '.35em .35em .8em .35em', fontSize: 12, flexShrink: 0 }}>
        <div
          role="button"
          tabIndex={-1}
          onClick={() => setPage('batch')}
          onDrop={handleBatchTabDrop}
          onDragOver={(ev) => ev.preventDefault()}
          style={{ flex: 1, minWidth: 0, cursor: 'pointer', textAlign: 'center', padding: '.35em', borderRadius: '.4em', background: page === 'batch' ? 'var(--gray-6)' : undefined, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          ◀ Batch {batchFiles.length > 0 ? `(${batchFiles.length})` : ''}
        </div>
        <div
          role="button"
          tabIndex={-1}
          onClick={() => setPage('folder')}
          style={{ flex: 1, minWidth: 0, cursor: 'pointer', textAlign: 'center', padding: '.35em', borderRadius: '.4em', background: page === 'folder' ? 'var(--gray-6)' : undefined, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
        >
          Folder {folderPlaylistFiles.length > 0 ? `(${folderPlaylistFiles.length})` : ''} ▶
        </div>
      </div>
    </motion.div>
  );
}

export default memo(BatchFilesList);
