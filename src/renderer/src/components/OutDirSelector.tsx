import type { CSSProperties, DragEvent, MouseEvent } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { nanoid } from 'nanoid';
import type { SavedOutputFolder } from '../../../common/types';

import useUserSettings from '../hooks/useUserSettings';
import getSwal, { errorToast } from '../swal';
import { appendDiagnosticLog } from '../util';

const defaultSavedGroup = 'General';
const newGroupMagicValue = '__new_group__';
const rootGroupMagicValue = '__root_group__';
const groupPathSeparator = ' / ';
const { basename, dirname, parse: parsePath, sep: pathSep } = window.require('path');
const { clipboard, shell } = window.require('electron');

type DragTarget = { type: 'group', group: string } | { type: 'folder', id: string, group: string };
type ContextMenuPayload = { type: 'group', group: string } | { type: 'folder', item: SavedOutputFolder };
type ContextMenuState = ({ x: number, y: number } & ContextMenuPayload);
type SavedGroupRow = { group: string, items: SavedOutputFolder[], depth: number };

function compactPath(path: string, maxLength = 62) {
  if (path.length <= maxLength) return path;

  const name = basename(path);
  const parent = basename(dirname(path));
  const drive = /^[a-z]:/i.exec(path)?.[0];
  const prefix = drive != null ? `${drive}\\...` : '...';
  const compact = parent ? `${prefix}\\${parent}\\${name}` : `${prefix}\\${name}`;

  if (compact.length <= maxLength) return compact;
  return `${compact.slice(0, Math.max(0, maxLength - 3))}...`;
}

function folderLabel(path: string) {
  const name = basename(path);
  return name || path;
}

function formatPathOption(path: string) {
  const { root } = parsePath(path);
  const pathWithoutRoot = root ? path.slice(root.length) : path;
  const parts = pathWithoutRoot.split(pathSep).filter(Boolean);

  if (parts.length === 0) return folderLabel(path);

  const lastThreeParts = parts.slice(-3);
  const lastFourParts = parts.slice(-4);
  const lastFourLabel = lastFourParts.join('\\');

  if (lastFourParts.length === 4 && lastFourLabel.length <= 58) return lastFourLabel;
  return lastThreeParts.join('\\');
}

function groupNames(items: SavedOutputFolder[]) {
  return items.reduce<string[]>((groups, item) => {
    const group = normalizeGroupPath(item.group);
    return groups.includes(group) ? groups : [...groups, group];
  }, []);
}

function groupPathParts(group: string | undefined) {
  return (group || defaultSavedGroup)
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean);
}

function buildGroupPath(parts: string[]) {
  const normalizedParts = parts.map((part) => part.trim()).filter(Boolean);
  return normalizedParts.length > 0 ? normalizedParts.join(groupPathSeparator) : defaultSavedGroup;
}

function normalizeGroupPath(group: string | undefined) {
  return buildGroupPath(groupPathParts(group));
}

function groupDepth(group: string) {
  return Math.max(0, groupPathParts(group).length - 1);
}

function groupName(group: string) {
  return groupPathParts(group).at(-1) ?? group;
}

function parentGroup(group: string) {
  const parts = groupPathParts(group);
  if (parts.length <= 1) return undefined;
  return buildGroupPath(parts.slice(0, -1));
}

function ancestorGroups(group: string) {
  const parts = groupPathParts(group);
  return parts.slice(0, -1).map((_, index) => buildGroupPath(parts.slice(0, index + 1)));
}

function formatGroupPath(group: string) {
  return groupPathParts(group).join(' > ');
}

function groupSelectLabel(group: string) {
  return `${'  '.repeat(groupDepth(group))}${groupDepth(group) > 0 ? '> ' : ''}${groupName(group)}`;
}

function isGroupOrNestedGroup(group: string, parentGroup: string) {
  const groupParts = groupPathParts(group);
  const parentParts = groupPathParts(parentGroup);
  return parentParts.length <= groupParts.length && parentParts.every((part, index) => groupParts[index] === part);
}

function replaceGroupPrefix(group: string, oldPrefix: string, newPrefix: string) {
  const groupParts = groupPathParts(group);
  const oldPrefixParts = groupPathParts(oldPrefix);
  const newPrefixParts = groupPathParts(newPrefix);
  return buildGroupPath([...newPrefixParts, ...groupParts.slice(oldPrefixParts.length)]);
}

function getSavedGroupRows(items: SavedOutputFolder[]): SavedGroupRow[] {
  const itemsByGroup = new Map<string, SavedOutputFolder[]>();
  items.forEach((item) => {
    const group = normalizeGroupPath(item.group);
    itemsByGroup.set(group, [...(itemsByGroup.get(group) ?? []), item]);
  });

  const orderedGroups: string[] = [];
  groupNames(items).forEach((group) => {
    groupPathParts(group).reduce<string[]>((parts, part) => {
      const nextParts = [...parts, part];
      const groupPath = buildGroupPath(nextParts);
      if (!orderedGroups.includes(groupPath)) orderedGroups.push(groupPath);
      return nextParts;
    }, []);
  });

  return orderedGroups.map((group) => ({
    group,
    items: itemsByGroup.get(group) ?? [],
    depth: groupDepth(group),
  }));
}

function moveGroup(items: SavedOutputFolder[], fromGroup: string, toGroup: string) {
  if (fromGroup === toGroup) return items;

  const movingItems = items.filter((item) => isGroupOrNestedGroup(normalizeGroupPath(item.group), fromGroup));
  if (movingItems.length === 0) return items;

  const remainingItems = items.filter((item) => !isGroupOrNestedGroup(normalizeGroupPath(item.group), fromGroup));
  const targetIndex = remainingItems.findIndex((item) => isGroupOrNestedGroup(normalizeGroupPath(item.group), toGroup));
  if (targetIndex === -1) return [...remainingItems, ...movingItems];

  return [
    ...remainingItems.slice(0, targetIndex),
    ...movingItems,
    ...remainingItems.slice(targetIndex),
  ];
}

function moveFolder(items: SavedOutputFolder[], itemId: string, toGroup: string, beforeItemId?: string) {
  const movingItem = items.find((item) => item.id === itemId);
  if (movingItem == null) return items;

  const remainingItems = items.filter((item) => item.id !== itemId);
  const movedItem = { ...movingItem, group: toGroup, updatedAt: Date.now() };
  const targetIndex = beforeItemId != null ? remainingItems.findIndex((item) => item.id === beforeItemId) : -1;

  if (targetIndex !== -1) {
    const nextItems = [...remainingItems];
    nextItems.splice(targetIndex, 0, movedItem);
    return nextItems;
  }

  const normalizedToGroup = normalizeGroupPath(toGroup);
  const lastGroupIndex = remainingItems.map((item, index) => ({ item, index })).reverse().find(({ item }) => normalizeGroupPath(item.group) === normalizedToGroup)?.index;
  if (lastGroupIndex != null) {
    const nextItems = [...remainingItems];
    nextItems.splice(lastGroupIndex + 1, 0, movedItem);
    return nextItems;
  }

  return [movedItem, ...remainingItems];
}

const menuStyle: CSSProperties = {
  position: 'absolute',
  zIndex: 1000,
  top: 'calc(100% + .25em)',
  left: 0,
  right: 0,
  maxHeight: 'min(34em, 70vh)',
  overflowY: 'auto',
  padding: '.35em',
  border: '1px solid var(--gray-7)',
  borderRadius: 6,
  background: 'var(--gray-3)',
  color: 'var(--gray-12)',
  boxShadow: '0 .45em 1.4em rgba(0,0,0,.45)',
};

const itemButtonStyle: CSSProperties = {
  width: '100%',
  minHeight: '1.95em',
  border: 0,
  borderRadius: 5,
  background: 'transparent',
  color: 'inherit',
  font: 'inherit',
  fontSize: '.8em',
  textAlign: 'left',
  padding: '.25em .45em',
  display: 'flex',
  alignItems: 'center',
  gap: '.45em',
  cursor: 'pointer',
  transition: 'background-color 120ms ease, transform 120ms ease, opacity 120ms ease',
};

const folderDropIndicatorStyle: CSSProperties = {
  height: 3,
  margin: '2px .35em',
  borderRadius: 999,
  background: 'var(--gray-12)',
  boxShadow: '0 0 0 1px var(--gray-12)',
  transition: 'opacity 120ms ease, transform 120ms ease',
};

const smallButtonStyle: CSSProperties = {
  height: '1.8em',
  flex: '0 0 auto',
};

const treeGlyphStyle: CSSProperties = {
  width: '.8em',
  height: '.8em',
  flex: '0 0 .8em',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
};

const groupDotStyle: CSSProperties = {
  width: '.42em',
  height: '.42em',
  borderRadius: 999,
  background: 'var(--gray-11)',
  boxShadow: '0 0 0 1px rgba(255,255,255,.08)',
};

const folderDashStyle: CSSProperties = {
  width: '.55em',
  height: 2,
  borderRadius: 999,
  background: 'var(--gray-10)',
};

const dragHandleStyle: CSSProperties = {
  width: '1.35em',
  height: '1.35em',
  flex: '0 0 1.35em',
  border: 0,
  borderRadius: 4,
  background: 'transparent',
  color: 'var(--gray-10)',
  font: 'inherit',
  fontSize: '.78em',
  lineHeight: 1,
  padding: 0,
  cursor: 'grab',
};

export default function OutDirSelector({ outputDir, style }: { outputDir: string | undefined, style?: CSSProperties }) {
  const { customOutDir, setCustomOutDir, recentCustomOutDirs, setRecentCustomOutDirs, savedCustomOutDirs, setSavedCustomOutDirs, expandedOutputFolderGroups, setExpandedOutputFolderGroups, changeOutDir } = useUserSettings();
  const { t } = useTranslation();
  const activeOutDir = customOutDir ?? outputDir;
  const [menuOpen, setMenuOpen] = useState(false);
  const [dragging, setDragging] = useState<DragTarget>();
  const [dragOver, setDragOver] = useState<DragTarget>();
  const [contextMenu, setContextMenu] = useState<ContextMenuState>();
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(() => new Set(expandedOutputFolderGroups ?? []));
  const [hoveredRow, setHoveredRow] = useState<string>();
  const [pressedRow, setPressedRow] = useState<string>();
  const rootRef = useRef<HTMLDivElement>(null);

  const setOutputDir = useCallback(async (newOutDir: string | undefined) => {
    const logDetails = { path: newOutDir };
    void appendDiagnosticLog({ event: 'outDir.select.start', at: new Date().toISOString(), ...logDetails });

    setCustomOutDir(newOutDir);
    setMenuOpen(false);
    void appendDiagnosticLog({ event: 'outDir.select.success', at: new Date().toISOString(), ...logDetails });
  }, [setCustomOutDir]);

  const handleChooseDirectory = useCallback(async () => {
    await changeOutDir();
    setMenuOpen(false);
  }, [changeOutDir]);

  useEffect(() => {
    if (!menuOpen && contextMenu == null) return undefined;

    const close = (event: PointerEvent) => {
      if (rootRef.current?.contains(event.target as Node)) return;
      setMenuOpen(false);
      setContextMenu(undefined);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [contextMenu, menuOpen]);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setContextMenu(undefined);
      }
    };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [menuOpen]);

  const history = useMemo(() => {
    const availableHistory = recentCustomOutDirs
      .filter((dir) => !savedCustomOutDirs.some((item) => item.path === dir));

    return availableHistory.slice(0, 10);
  }, [recentCustomOutDirs, savedCustomOutDirs]);

  const savedGroupRows = useMemo(() => getSavedGroupRows(savedCustomOutDirs), [savedCustomOutDirs]);
  const availableGroups = useMemo(() => savedGroupRows.map(({ group }) => group), [savedGroupRows]);
  const visibleGroupRows = useMemo(() => savedGroupRows.filter(({ group }) => (
    ancestorGroups(group).every((ancestorGroup) => expandedGroups.has(ancestorGroup))
  )), [expandedGroups, savedGroupRows]);
  const groupsWithChildren = useMemo(() => new Set(savedGroupRows
    .filter(({ group, items }) => items.length > 0 || savedGroupRows.some(({ group: childGroup }) => parentGroup(childGroup) === group))
    .map(({ group }) => group)), [savedGroupRows]);
  const activeSavedOutDir = useMemo(() => (
    activeOutDir != null ? savedCustomOutDirs.find((item) => item.path === activeOutDir) : undefined
  ), [activeOutDir, savedCustomOutDirs]);
  const activeRecentOutDir = activeOutDir != null && history.includes(activeOutDir);

  useEffect(() => {
    if (expandedOutputFolderGroups != null) {
      setExpandedGroups(new Set(expandedOutputFolderGroups.filter((group) => availableGroups.includes(group))));
      return;
    }

    const defaultExpandedGroups = savedGroupRows
      .filter(({ depth }) => depth === 0)
      .map(({ group }) => group);
    setExpandedGroups(new Set(defaultExpandedGroups));
  }, [availableGroups, expandedOutputFolderGroups, savedGroupRows]);

  const toggleGroupExpanded = useCallback((group: string) => {
    setExpandedGroups((oldGroups) => {
      const nextGroups = new Set(oldGroups);
      if (nextGroups.has(group)) nextGroups.delete(group);
      else nextGroups.add(group);
      setExpandedOutputFolderGroups([...nextGroups]);
      return nextGroups;
    });
  }, [setExpandedOutputFolderGroups]);

  const promptGroup = useCallback(async (initialGroup = defaultSavedGroup, parentOverride?: string) => {
    const initialParts = groupPathParts(initialGroup);
    const initialParent = parentOverride != null ? normalizeGroupPath(parentOverride) : buildGroupPath(initialParts.slice(0, -1));
    const initialName = parentOverride != null ? '' : (initialParts.at(-1) ?? '');
    const canPickParent = availableGroups.length > 0;

    const parent = canPickParent
      ? (await getSwal().Swal.fire<string>({
        title: t('Parent group'),
        input: 'select',
        inputValue: availableGroups.includes(initialParent) ? initialParent : rootGroupMagicValue,
        inputOptions: {
          [rootGroupMagicValue]: t('Top level'),
          ...Object.fromEntries(availableGroups.map((group) => [group, formatGroupPath(group)])),
        },
        showCancelButton: true,
        confirmButtonText: t('Next'),
      })).value
      : rootGroupMagicValue;

    if (parent == null) return undefined;

    const { value: name } = await getSwal().Swal.fire<string>({
      title: parent === rootGroupMagicValue ? t('New folder group') : t('New nested group'),
      input: 'text',
      inputValue: initialName === defaultSavedGroup ? '' : initialName,
      inputPlaceholder: t('Group'),
      showCancelButton: true,
      confirmButtonText: t('Create'),
    });

    const trimmedName = name?.trim();
    if (trimmedName == null || trimmedName === '') return undefined;

    const parentParts = parent !== rootGroupMagicValue ? groupPathParts(parent) : [];
    return buildGroupPath([...parentParts, trimmedName]);
  }, [availableGroups, t]);

  const pickGroup = useCallback(async (initialGroup = defaultSavedGroup) => {
    if (availableGroups.length === 0) return promptGroup(initialGroup);

    const { value } = await getSwal().Swal.fire<string>({
      title: t('Folder group'),
      input: 'select',
      inputValue: availableGroups.includes(initialGroup) ? initialGroup : newGroupMagicValue,
      inputOptions: {
        ...Object.fromEntries(availableGroups.map((group) => [group, groupSelectLabel(group)])),
        [newGroupMagicValue]: t('Create new/nested group'),
      },
      showCancelButton: true,
      confirmButtonText: t('Save'),
    });

    if (value == null) return undefined;
    if (value === newGroupMagicValue) return promptGroup(initialGroup);
    return value;
  }, [availableGroups, promptGroup, t]);

  const saveActiveOutDir = useCallback(async () => {
    if (activeOutDir == null) return;

    const existing = savedCustomOutDirs.find((item) => item.path === activeOutDir);
    const { value: label } = await getSwal().Swal.fire<string>({
      title: existing != null ? t('Rename saved output folder') : t('Save output folder'),
      input: 'text',
      inputValue: existing?.label ?? folderLabel(activeOutDir),
      inputPlaceholder: t('Label'),
      showCancelButton: true,
      confirmButtonText: t('Next'),
    });
    if (label == null) return;

    const group = await pickGroup(existing?.group ?? defaultSavedGroup);
    if (group == null) return;

    const trimmedLabel = label.trim() || folderLabel(activeOutDir);
    const trimmedGroup = normalizeGroupPath(group.trim() || defaultSavedGroup);

    setSavedCustomOutDirs((oldItems) => {
      const updatedItem = {
        id: existing?.id ?? nanoid(),
        label: trimmedLabel,
        group: trimmedGroup,
        path: activeOutDir,
        updatedAt: Date.now(),
      };

      if (existing != null) {
        return oldItems.map((item) => (item.path === activeOutDir ? updatedItem : item));
      }

      const lastGroupIndex = oldItems.map((item, index) => ({ item, index })).reverse().find(({ item }) => normalizeGroupPath(item.group) === trimmedGroup)?.index;
      if (lastGroupIndex != null) {
        const nextItems = [...oldItems];
        nextItems.splice(lastGroupIndex + 1, 0, updatedItem);
        return nextItems;
      }

      return [updatedItem, ...oldItems];
    });
  }, [activeOutDir, pickGroup, savedCustomOutDirs, setSavedCustomOutDirs, t]);

  const createGroupFromMenu = useCallback(async () => {
    const group = await promptGroup(activeSavedOutDir?.group ?? defaultSavedGroup);
    if (group == null) return;

    if (activeOutDir != null) {
      const existing = savedCustomOutDirs.find((item) => item.path === activeOutDir);
      setSavedCustomOutDirs((oldItems) => {
        if (existing != null) {
          return oldItems.map((item) => (item.id === existing.id ? { ...item, group: normalizeGroupPath(group), updatedAt: Date.now() } : item));
        }

        return [{
          id: nanoid(),
          label: folderLabel(activeOutDir),
          group: normalizeGroupPath(group),
          path: activeOutDir,
          updatedAt: Date.now(),
        }, ...oldItems];
      });
      return;
    }

    errorToast(t('Choose or save an output folder before creating a group'));
  }, [activeOutDir, activeSavedOutDir?.group, promptGroup, savedCustomOutDirs, setSavedCustomOutDirs, t]);

  const removeActiveSavedOutDir = useCallback(() => {
    if (activeOutDir == null) return;
    setSavedCustomOutDirs((oldItems) => oldItems.filter((item) => item.path !== activeOutDir));
  }, [activeOutDir, setSavedCustomOutDirs]);

  const forgetActiveRecentOutDir = useCallback(() => {
    if (activeOutDir == null) return;
    setRecentCustomOutDirs((oldDirs) => oldDirs.filter((dir) => dir !== activeOutDir));
  }, [activeOutDir, setRecentCustomOutDirs]);

  const clearRecentOutDirs = useCallback(() => {
    setRecentCustomOutDirs([]);
  }, [setRecentCustomOutDirs]);

  const renameGroup = useCallback(async (oldGroup: string) => {
    const oldParts = groupPathParts(oldGroup);
    const { value } = await getSwal().Swal.fire<string>({
      title: t('Rename group'),
      input: 'text',
      inputValue: oldParts.at(-1) ?? oldGroup,
      showCancelButton: true,
      confirmButtonText: t('Rename'),
    });

    const newGroupName = value?.trim();
    if (newGroupName == null || newGroupName === '') return;

    const newGroup = buildGroupPath([...oldParts.slice(0, -1), newGroupName]);
    if (newGroup === oldGroup) return;

    setSavedCustomOutDirs((oldItems) => oldItems.map((item) => {
      const itemGroup = normalizeGroupPath(item.group);
      if (!isGroupOrNestedGroup(itemGroup, oldGroup)) return item;
      return { ...item, group: replaceGroupPrefix(itemGroup, oldGroup, newGroup), updatedAt: Date.now() };
    }));
    setContextMenu(undefined);
    setMenuOpen(true);
  }, [setSavedCustomOutDirs, t]);

  const editFolder = useCallback(async (item: SavedOutputFolder) => {
    const { value: label } = await getSwal().Swal.fire<string>({
      title: t('Rename saved output folder'),
      input: 'text',
      inputValue: item.label,
      inputPlaceholder: t('Label'),
      showCancelButton: true,
      confirmButtonText: t('Next'),
    });
    if (label == null) return;

    const group = await pickGroup(normalizeGroupPath(item.group));
    if (group == null) return;

    setSavedCustomOutDirs((oldItems) => oldItems.map((oldItem) => (oldItem.id === item.id ? { ...oldItem, label: label.trim() || folderLabel(item.path), group: normalizeGroupPath(group), updatedAt: Date.now() } : oldItem)));
    setContextMenu(undefined);
    setMenuOpen(true);
  }, [pickGroup, setSavedCustomOutDirs, t]);

  const copyPath = useCallback((path: string) => {
    clipboard.writeText(path);
    getSwal().toast.fire({ title: t('Copied path') });
    setContextMenu(undefined);
    setMenuOpen(true);
  }, [t]);

  const openPath = useCallback((path: string) => {
    void shell.openPath(path);
    setContextMenu(undefined);
    setMenuOpen(true);
  }, []);

  const showInFolder = useCallback((path: string) => {
    shell.showItemInFolder(path);
    setContextMenu(undefined);
    setMenuOpen(true);
  }, []);

  const removeSavedFolder = useCallback((item: SavedOutputFolder) => {
    setSavedCustomOutDirs((oldItems) => oldItems.filter((oldItem) => oldItem.id !== item.id));
    setContextMenu(undefined);
    setMenuOpen(true);
  }, [setSavedCustomOutDirs]);

  const handleDragStart = useCallback((event: DragEvent<HTMLElement>, target: DragTarget) => {
    event.stopPropagation();
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', target.type === 'group' ? target.group : target.id);
    setDragging(target);
  }, []);

  const handleDragOver = useCallback((event: DragEvent<HTMLElement>, target: DragTarget) => {
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    setDragOver(target);
  }, []);

  const handleDrop = useCallback((event: DragEvent<HTMLElement>, target: DragTarget) => {
    event.preventDefault();
    event.stopPropagation();
    if (dragging == null) return;

    setSavedCustomOutDirs((oldItems) => {
      if (dragging.type === 'group' && target.type === 'group') return moveGroup(oldItems, dragging.group, target.group);
      if (dragging.type === 'folder') {
        const targetGroup = target.type === 'group' ? target.group : target.group;
        const beforeItemId = target.type === 'folder' && target.id !== dragging.id ? target.id : undefined;
        return moveFolder(oldItems, dragging.id, targetGroup, beforeItemId);
      }
      return oldItems;
    });

    setDragging(undefined);
    setDragOver(undefined);
    setMenuOpen(true);
  }, [dragging, setSavedCustomOutDirs]);

  const handleDragEnd = useCallback(() => {
    setDragging(undefined);
    setDragOver(undefined);
  }, []);

  const openContextMenu = useCallback((event: MouseEvent, state: ContextMenuPayload) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ ...state, x: event.clientX, y: event.clientY });
    setMenuOpen(true);
  }, []);

  const activeLabel = activeSavedOutDir != null
    ? `${formatGroupPath(normalizeGroupPath(activeSavedOutDir.group))} / ${activeSavedOutDir.label}`
    : (activeOutDir != null ? formatPathOption(activeOutDir) : (outputDir != null ? t('Same as input: {{outputDir}}', { outputDir: compactPath(outputDir) }) : t('Same directory as input file')));

  return (
    <div ref={rootRef} style={{ position: 'relative', width: '100%', minWidth: 220, maxWidth: 620, ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.35em', minWidth: 0 }}>
        <button
          type="button"
          title={activeOutDir}
          onClick={() => setMenuOpen((open) => !open)}
          style={{
            flex: '1 1 auto',
            minWidth: 0,
            height: '1.8em',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '.6em',
            borderRadius: '.3em',
            border: '.05em solid var(--gray-7)',
            outline: '.05em solid var(--gray-8)',
            background: 'var(--gray-3)',
            color: 'var(--gray-12)',
            font: 'inherit',
            fontSize: '.8em',
            padding: '0 .45em',
            cursor: 'pointer',
          }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', direction: 'ltr', unicodeBidi: 'isolate' }}>{activeLabel}</span>
          <span aria-hidden>v</span>
        </button>

        <button type="button" title={activeOutDir != null ? t('Save and label this output folder') : undefined} disabled={activeOutDir == null} onClick={saveActiveOutDir} style={smallButtonStyle}>
          {activeSavedOutDir != null ? t('Edit') : t('Save')}
        </button>
        {activeSavedOutDir != null && (
          <button type="button" title={t('Remove saved output folder')} onClick={removeActiveSavedOutDir} style={smallButtonStyle}>
            {t('Remove')}
          </button>
        )}
        {activeRecentOutDir && activeSavedOutDir == null && (
          <button type="button" title={t('Remove this recent output folder')} onClick={forgetActiveRecentOutDir} style={smallButtonStyle}>
            {t('Forget')}
          </button>
        )}
        {history.length > 0 && (
          <button type="button" title={t('Clear recent output folders')} onClick={clearRecentOutDirs} style={smallButtonStyle}>
            {t('Clear')}
          </button>
        )}
      </div>

      {menuOpen && (
        <div style={menuStyle} onDragLeave={() => setDragOver(undefined)}>
          <div style={{ display: 'flex', gap: '.3em', marginBottom: '.35em' }}>
            <button type="button" style={{ ...itemButtonStyle, width: 'auto', background: 'var(--gray-4)', flex: '1 1 auto' }} onClick={() => void setOutputDir(undefined)}>
              {outputDir != null ? t('Same as input: {{outputDir}}', { outputDir: compactPath(outputDir) }) : t('Same directory as input file')}
            </button>
            <button type="button" style={{ ...itemButtonStyle, width: 'auto', background: 'var(--gray-4)', flex: '0 0 auto' }} onClick={handleChooseDirectory}>
              {t('Choose directory')}...
            </button>
            <button type="button" style={{ ...itemButtonStyle, width: 'auto', background: 'var(--gray-4)', flex: '0 0 auto' }} onClick={createGroupFromMenu}>
              {t('New group')}
            </button>
          </div>

          {visibleGroupRows.map(({ group, items, depth }) => {
            const groupDragOver = dragOver?.type === 'group' && dragOver.group === group;
            const groupExpanded = expandedGroups.has(group);
            const groupHasChildren = groupsWithChildren.has(group);
            const folderAppendDrop = dragging?.type === 'folder' && groupDragOver && groupExpanded;
            const groupRowId = `group:${group}`;
            const groupHovered = hoveredRow === groupRowId;
            const groupPressed = pressedRow === groupRowId;
            return (
              <div
                key={group}
                onDragOver={(event) => handleDragOver(event, { type: 'group', group })}
                onDrop={(event) => handleDrop(event, { type: 'group', group })}
                onDragEnd={handleDragEnd}
                onContextMenu={(event) => openContextMenu(event, { type: 'group', group })}
                style={{
                  marginBottom: groupExpanded && items.length > 0 ? '.24em' : '.08em',
                  padding: '1px 0',
                  borderRadius: 6,
                  background: groupDragOver ? 'color-mix(in srgb, var(--gray-8) 70%, transparent)' : 'transparent',
                  outline: groupDragOver ? '1px solid var(--gray-10)' : '1px solid transparent',
                  transform: groupDragOver ? 'translateY(1px)' : undefined,
                  transition: 'background-color 160ms ease, outline-color 160ms ease, transform 160ms ease',
                }}
              >
                <div
                  onDragOver={(event) => handleDragOver(event, { type: 'group', group })}
                  onDrop={(event) => handleDrop(event, { type: 'group', group })}
                  onDragEnd={handleDragEnd}
                  onMouseEnter={() => setHoveredRow(groupRowId)}
                  onMouseLeave={() => {
                    setHoveredRow(undefined);
                    setPressedRow(undefined);
                  }}
                  onMouseDown={() => setPressedRow(groupRowId)}
                  onMouseUp={() => setPressedRow(undefined)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '.42em',
                    minHeight: '2.05em',
                    padding: `.18em .35em .18em ${0.35 + depth * 1.15}em`,
                    color: groupHovered ? 'var(--gray-12)' : 'var(--gray-11)',
                    fontSize: '.76em',
                    cursor: 'default',
                    borderRadius: 5,
                    background: groupHovered ? 'var(--gray-5)' : 'transparent',
                    boxShadow: groupHovered ? 'inset 0 0 0 1px var(--gray-7)' : 'inset 0 0 0 1px transparent',
                    transform: groupPressed ? 'scale(.992)' : undefined,
                    transition: 'background-color 130ms ease, box-shadow 130ms ease, color 130ms ease, transform 90ms ease',
                  }}
                  >
                  <button
                    type="button"
                    draggable
                    aria-label={t('Drag to reorder')}
                    title={t('Drag to reorder')}
                    onDragStart={(event) => handleDragStart(event, { type: 'group', group })}
                    onClick={(event) => event.stopPropagation()}
                    style={{ ...dragHandleStyle, background: groupHovered ? 'var(--gray-6)' : 'transparent' }}
                  >
                    ||
                  </button>
                  <button
                    type="button"
                    aria-label={groupExpanded ? t('Collapse group') : t('Expand group')}
                    disabled={!groupHasChildren}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (groupHasChildren) toggleGroupExpanded(group);
                    }}
                    onDragStart={(event) => event.preventDefault()}
                    style={{
                      width: '1.4em',
                      height: '1.4em',
                      flex: '0 0 1.4em',
                      border: 0,
                      borderRadius: 4,
                      background: groupHasChildren ? (groupHovered ? 'var(--gray-6)' : 'transparent') : 'transparent',
                      color: 'inherit',
                      padding: 0,
                      lineHeight: 1,
                      cursor: groupHasChildren ? 'pointer' : 'default',
                      opacity: groupHasChildren ? 1 : 0.35,
                      transform: groupExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                      transition: 'transform 160ms ease, background-color 130ms ease, opacity 130ms ease',
                    }}
                  >
                    {groupHasChildren ? '>' : ''}
                  </button>
                  <span aria-hidden style={treeGlyphStyle}><span style={groupDotStyle} /></span>
                  <span style={{ fontWeight: 700, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{groupName(group)}</span>
                  {depth > 0 && <span style={{ opacity: groupHovered ? 0.72 : 0.52, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{formatGroupPath(group)}</span>}
                </div>
                <div
                  style={{
                    maxHeight: groupExpanded ? `${Math.max(items.length, 1) * 2.15}em` : 0,
                    opacity: groupExpanded ? 1 : 0,
                    overflow: 'hidden',
                    transform: groupExpanded ? 'translateY(0)' : 'translateY(-.2em)',
                    transition: 'max-height 180ms ease, opacity 160ms ease, transform 180ms ease',
                  }}
                >
                {items.map((item) => {
                  const selected = item.path === activeOutDir;
                  const folderInsertBefore = dragging?.type === 'folder' && dragOver?.type === 'folder' && dragOver.id === item.id && dragging.id !== item.id;
                  const folderDragging = dragging?.type === 'folder' && dragging.id === item.id;
                  const folderRowId = `folder:${item.id}`;
                  const folderHovered = hoveredRow === folderRowId;
                  const folderPressed = pressedRow === folderRowId;
                  return (
                    <div key={item.id}>
                      {folderInsertBefore && <div style={folderDropIndicatorStyle} />}
                      <button
                        type="button"
                        title={item.path}
                        onDragOver={(event) => handleDragOver(event, { type: 'folder', id: item.id, group })}
                        onDrop={(event) => handleDrop(event, { type: 'folder', id: item.id, group })}
                        onDragEnd={handleDragEnd}
                        onContextMenu={(event) => openContextMenu(event, { type: 'folder', item })}
                        onClick={() => void setOutputDir(item.path)}
                        onMouseEnter={() => setHoveredRow(folderRowId)}
                        onMouseLeave={() => {
                          setHoveredRow(undefined);
                          setPressedRow(undefined);
                        }}
                        onMouseDown={() => setPressedRow(folderRowId)}
                        onMouseUp={() => setPressedRow(undefined)}
                        style={{
                          ...itemButtonStyle,
                          minHeight: '2em',
                          paddingLeft: `${0.45 + (depth + 1) * 1.15}em`,
                          background: selected ? 'var(--gray-7)' : (folderHovered ? 'var(--gray-5)' : 'transparent'),
                          boxShadow: selected ? 'inset .18em 0 0 var(--orange-8), inset 0 0 0 1px var(--gray-8)' : (folderHovered ? 'inset 0 0 0 1px var(--gray-7)' : 'inset 0 0 0 1px transparent'),
                          opacity: folderDragging ? 0.55 : 1,
                          transform: folderPressed ? 'scale(.992)' : (folderInsertBefore ? 'translateY(1px)' : undefined),
                          cursor: 'pointer',
                          transition: 'background-color 130ms ease, box-shadow 130ms ease, transform 90ms ease, opacity 130ms ease',
                        }}
                      >
                        <span
                          draggable
                          aria-label={t('Drag to reorder')}
                          title={t('Drag to reorder')}
                          onDragStart={(event) => handleDragStart(event, { type: 'folder', id: item.id, group })}
                          onClick={(event) => event.stopPropagation()}
                          style={{ ...dragHandleStyle, background: folderHovered ? 'var(--gray-6)' : 'transparent', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                          ||
                        </span>
                        <span aria-hidden style={treeGlyphStyle}><span style={folderDashStyle} /></span>
                        <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                      </button>
                    </div>
                  );
                })}
                </div>
                {folderAppendDrop && <div style={{ ...folderDropIndicatorStyle, marginTop: 4 }} />}
              </div>
            );
          })}

          {history.length > 0 && (
            <div style={{ marginTop: '.35em', borderTop: '1px solid var(--gray-7)', paddingTop: '.35em' }}>
              <div style={{ color: 'var(--gray-11)', fontSize: '.72em', padding: '.15em .45em', fontWeight: 700 }}>{t('Recent output paths')}</div>
              {history.map((dir) => (
                <button key={dir} type="button" title={dir} onClick={() => void setOutputDir(dir)} style={{ ...itemButtonStyle, background: dir === activeOutDir ? 'var(--gray-6)' : 'transparent' }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', direction: 'ltr', unicodeBidi: 'isolate' }}>{formatPathOption(dir)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {contextMenu != null && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(contextMenu.x, window.innerWidth - 220),
            top: Math.min(contextMenu.y, window.innerHeight - 190),
            zIndex: 1001,
            width: 210,
            padding: '.3em',
            borderRadius: 6,
            border: '1px solid var(--gray-7)',
            background: 'var(--gray-3)',
            boxShadow: '0 .45em 1.4em rgba(0,0,0,.45)',
          }}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          {contextMenu.type === 'group' ? (
            <>
              <button type="button" style={itemButtonStyle} onClick={() => void renameGroup(contextMenu.group)}>
                {t('Rename group')}
              </button>
              <button
                type="button"
                style={itemButtonStyle}
                onClick={async () => {
                  setContextMenu(undefined);
                  const group = await promptGroup(defaultSavedGroup, contextMenu.group);
                  if (group == null || activeOutDir == null) {
                    if (activeOutDir == null) errorToast(t('Choose or save an output folder before creating a group'));
                    setMenuOpen(true);
                    return;
                  }
                  const existing = savedCustomOutDirs.find((item) => item.path === activeOutDir);
                  setSavedCustomOutDirs((oldItems) => {
                    if (existing != null) return oldItems.map((item) => (item.id === existing.id ? { ...item, group: normalizeGroupPath(group), updatedAt: Date.now() } : item));
                    return [{
                      id: nanoid(),
                      label: folderLabel(activeOutDir),
                      group: normalizeGroupPath(group),
                      path: activeOutDir,
                      updatedAt: Date.now(),
                    }, ...oldItems];
                  });
                  setMenuOpen(true);
                }}
              >
                {t('Create nested group here')}
              </button>
            </>
          ) : (
            <>
              <button type="button" style={itemButtonStyle} onClick={() => void editFolder(contextMenu.item)}>{t('Edit name/group')}</button>
              <button type="button" style={itemButtonStyle} onClick={() => copyPath(contextMenu.item.path)}>{t('Copy path')}</button>
              <button type="button" style={itemButtonStyle} onClick={() => openPath(contextMenu.item.path)}>{t('Open folder')}</button>
              <button type="button" style={itemButtonStyle} onClick={() => showInFolder(contextMenu.item.path)}>{t('Show in File Explorer')}</button>
              <button type="button" style={{ ...itemButtonStyle, color: 'var(--red-11)' }} onClick={() => removeSavedFolder(contextMenu.item)}>{t('Remove saved folder')}</button>
            </>
          )}
        </div>
      )}

      {activeOutDir != null && (
        <div title={activeOutDir} style={{ marginTop: '.25em', fontSize: '.78em', color: 'var(--gray-11)', direction: 'ltr', unicodeBidi: 'isolate', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {activeSavedOutDir != null ? `${formatGroupPath(normalizeGroupPath(activeSavedOutDir.group))} / ${activeSavedOutDir.label}` : activeOutDir}
        </div>
      )}
    </div>
  );
}
