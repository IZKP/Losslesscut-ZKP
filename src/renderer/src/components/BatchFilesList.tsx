import type { DragEventHandler } from 'react';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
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

const iconStyle = {
  flexShrink: 0,
  color: 'var(--gray-12)',
  cursor: 'pointer',
  padding: '.2em .3em',
};

function PlaylistFile({ path, index, name, isOpen, onSelect, onAddToBatch }: {
  path: string,
  index: number,
  name: string,
  isOpen?: boolean,
  onSelect: (path: string) => void,
  onAddToBatch: (path: string) => void,
}) {
  const handleDragStart = useCallback<DragEventHandler<HTMLDivElement>>((ev) => {
    ev.dataTransfer.setData('text/losslesscut-folder-playlist-path', path);
    ev.dataTransfer.effectAllowed = 'copy';
  }, [path]);

  return (
    <div
      role="button"
      tabIndex={-1}
      draggable
      title={path}
      onDragStart={handleDragStart}
      onClick={() => onSelect(path)}
      style={{
        fontSize: 13,
        padding: '.2em .2em .2em .4em',
        display: 'flex',
        alignItems: 'center',
        borderRight: `.3em solid ${isOpen ? primaryColor : 'transparent'}`,
        background: isOpen ? 'var(--gray-7)' : undefined,
        cursor: 'default',
      }}
    >
      <div style={{ flexShrink: 0, marginRight: '.3em' }}>{index + 1}.</div>
      <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', direction: 'rtl' }}>
        <span style={{ direction: 'ltr', unicodeBidi: 'isolate', display: 'inline-block' }}>{name}</span>
      </div>
      <div style={{ flexGrow: 1 }} />
      <FaPlus
        role="button"
        title="Add to batch list"
        style={{ color: primaryColor, fontSize: '.9em', marginRight: '-.3em', flexShrink: 0, cursor: 'pointer', padding: '.3em' }}
        onClick={(ev) => {
          ev.stopPropagation();
          onAddToBatch(path);
        }}
      />
    </div>
  );
}

function BatchFilesList({ selectedBatchFiles, filePath, width, batchFiles, setBatchFiles, onBatchFileSelect, batchListRemoveFile, closeBatch, onMergeFilesClick, onBatchConvertToSupportedFormatClick, onDrop, folderPlaylistFiles, onFolderPlaylistFileSelect, addFolderPlaylistFileToBatch }: {
  selectedBatchFiles: string[],
  filePath: string | undefined,
  width: number,
  batchFiles: BatchFileType[],
  setBatchFiles: (f: BatchFileType[]) => void,
  onBatchFileSelect: (f: string) => void,
  batchListRemoveFile: (path: string | undefined) => void,
  closeBatch: () => void,
  onMergeFilesClick: () => void,
  onBatchConvertToSupportedFormatClick: () => void,
  onDrop: DragEventHandler<HTMLDivElement>,
  folderPlaylistFiles: BatchFileType[],
  onFolderPlaylistFileSelect: (path: string) => void,
  addFolderPlaylistFileToBatch: (path: string) => void,
}) {
  const { t } = useTranslation();
  const { springAnimation, simpleMode } = useUserSettings();

  const [page, setPage] = useState<'batch' | 'folder'>('batch');
  const [sortDesc, setSortDesc] = useState<boolean>();
  const [draggingId, setDraggingId] = useState<UniqueIdentifier | undefined>();

  useEffect(() => {
    if (batchFiles.length === 0 && folderPlaylistFiles.length > 0) setPage('folder');
  }, [batchFiles.length, folderPlaylistFiles.length]);

  const sortableList = batchFiles.map((batchFile) => ({ id: batchFile.path, batchFile }));
  const pageTitle = page === 'batch'
    ? `${t('Batch file list')}${batchFiles.length > 0 ? ` (${batchFiles.length})` : ''}`
    : `Folder playlist${folderPlaylistFiles.length > 0 ? ` (${folderPlaylistFiles.length})` : ''}`;

  const onSortClick = useCallback(() => {
    const newSortDesc = sortDesc == null ? false : !sortDesc;
    const sortedFiles = [...batchFiles];
    const order = newSortDesc ? -1 : 1;
    // natural language sort (numeric) https://github.com/mifi/lossless-cut/issues/844
    sortedFiles.sort((a, b) => order * a.name.localeCompare(b.name, 'en-US', { numeric: true }));
    setBatchFiles(sortedFiles);
    setSortDesc(newSortDesc);
  }, [batchFiles, setBatchFiles, sortDesc]);

  const handlePanelDrop = useCallback<DragEventHandler<HTMLDivElement>>((ev) => {
    const playlistPath = ev.dataTransfer.getData('text/losslesscut-folder-playlist-path');
    if (playlistPath) {
      ev.preventDefault();
      addFolderPlaylistFileToBatch(playlistPath);
      setPage('batch');
      return;
    }

    onDrop(ev);
  }, [addFolderPlaylistFileToBatch, onDrop]);

  const handleBatchTabDrop = useCallback<DragEventHandler<HTMLDivElement>>((ev) => {
    const playlistPath = ev.dataTransfer.getData('text/losslesscut-folder-playlist-path');
    if (!playlistPath) return;
    ev.preventDefault();
    addFolderPlaylistFileToBatch(playlistPath);
    setPage('batch');
  }, [addFolderPlaylistFileToBatch]);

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
      const ids = sortableList.map((s) => s.id);
      const oldIndex = ids.indexOf(active.id as string);
      const newIndex = ids.indexOf(over.id as string);
      const newList = arrayMove(sortableList, oldIndex, newIndex);
      setBatchFiles(newList.map((item) => item.batchFile));
    }
  };

  const draggingFile = useMemo(() => sortableList.find((s) => s.id === draggingId), [sortableList, draggingId]);

  return (
    <motion.div
      className="no-user-select"
      style={{ width, height: '100%', background: controlsBackground, color: 'var(--gray-12)', borderRight: '1px solid var(--gray-7)', transition: darkModeTransition, display: 'flex', flexDirection: 'column', overflowY: 'hidden', overflowX: 'hidden', resize: 'horizontal' }}
      initial={{ x: -width }}
      animate={{ x: 0 }}
      exit={{ x: -width }}
      transition={springAnimation}
      onDrop={handlePanelDrop}
      onDragOver={(ev) => ev.preventDefault()}
    >
      <div style={{ paddingBottom: '.5em', paddingTop: 0, paddingLeft: '.5em', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: '.2em' }}>
        <div style={{ fontSize: '.8em' }}>{pageTitle}</div>
        <div style={{ flexGrow: 1 }} />
        {page === 'batch' && (
          <>
            <FaHatWizard role="button" title={`${t('Convert to supported format')}...`} style={iconStyle} onClick={onBatchConvertToSupportedFormatClick} />
            <SortIcon role="button" title={t('Sort items')} style={iconStyle} onClick={onSortClick} />
            <AiOutlineMergeCells className={simpleMode ? 'export-animation' : undefined} role="button" title={`${t('Merge/concatenate files')}...`} style={{ ...iconStyle, color: 'white', background: primaryColor, borderRadius: '.5em' }} onClick={onMergeFilesClick} />
            <FaTimes role="button" title={t('Close batch')} style={{ ...iconStyle, fontSize: '1.1em', color: 'var(--gray-11)' }} onClick={closeBatch} />
          </>
        )}
      </div>

      <div style={{ flexGrow: 1, overflowX: 'hidden', overflowY: 'auto' }}>
        {page === 'batch' && (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd} onDragStart={handleDragStart} modifiers={[restrictToVerticalAxis]}>
            <SortableContext items={sortableList} strategy={verticalListSortingStrategy}>
              <div style={{ minHeight: '100%' }}>
                {sortableList.length === 0 && (
                  <div style={{ opacity: 0.7, fontSize: 12, padding: '.6em' }}>Drag files here or add them from the folder playlist.</div>
                )}
                {sortableList.map(({ batchFile: { path, name } }, index) => (
                  <BatchFile key={path} index={index} path={path} name={name} isSelected={selectedBatchFiles.includes(path)} isOpen={filePath === path} onSelect={onBatchFileSelect} onDelete={batchListRemoveFile} />
                ))}
              </div>
            </SortableContext>

            <DragOverlay>
              {draggingFile ? <BatchFile dragging index={sortableList.indexOf(draggingFile)} path={draggingFile.batchFile.path} name={draggingFile.batchFile.name} /> : null}
            </DragOverlay>
          </DndContext>
        )}

        {page === 'folder' && (
          <div style={{ minHeight: '100%' }}>
            {folderPlaylistFiles.length === 0 && (
              <div style={{ opacity: 0.7, fontSize: 12, padding: '.6em' }}>Open a video to scan its folder.</div>
            )}
            {folderPlaylistFiles.map(({ path, name }, index) => (
              <PlaylistFile key={path} index={index} path={path} name={name} isOpen={filePath === path} onSelect={onFolderPlaylistFileSelect} onAddToBatch={addFolderPlaylistFileToBatch} />
            ))}
          </div>
        )}
      </div>

      <div style={{ borderTop: '1px solid var(--gray-7)', display: 'flex', alignItems: 'center', gap: '.2em', padding: '.35em', fontSize: 12 }}>
        <div
          role="button"
          tabIndex={-1}
          onClick={() => setPage('batch')}
          onDrop={handleBatchTabDrop}
          onDragOver={(ev) => ev.preventDefault()}
          style={{ flex: 1, cursor: 'pointer', textAlign: 'center', padding: '.35em', borderRadius: '.4em', background: page === 'batch' ? 'var(--gray-6)' : undefined }}
        >
          ◀ Batch {batchFiles.length > 0 ? `(${batchFiles.length})` : ''}
        </div>
        <div
          role="button"
          tabIndex={-1}
          onClick={() => setPage('folder')}
          style={{ flex: 1, cursor: 'pointer', textAlign: 'center', padding: '.35em', borderRadius: '.4em', background: page === 'folder' ? 'var(--gray-6)' : undefined }}
        >
          Folder {folderPlaylistFiles.length > 0 ? `(${folderPlaylistFiles.length})` : ''} ▶
        </div>
      </div>
    </motion.div>
  );
}

export default memo(BatchFilesList);
