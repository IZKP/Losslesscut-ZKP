import type { ChangeEventHandler, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useCallback, useMemo } from 'react';
import { nanoid } from 'nanoid';
import type { SavedOutputFolder } from '../../../common/types';

import useUserSettings from '../hooks/useUserSettings';
import Select from './Select';
import { DirectoryAccessDeclinedError } from '../../errors';
import getSwal from '../swal';

const changeMagicValue = nanoid();
const defaultSavedGroup = 'General';
const { basename, dirname, parse: parsePath, sep: pathSep } = window.require('path');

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

function moveArrayItem<T>(items: T[], fromIndex: number, toIndex: number) {
  const nextItems = [...items];
  const [item] = nextItems.splice(fromIndex, 1);
  if (item == null) return items;
  nextItems.splice(toIndex, 0, item);
  return nextItems;
}

function groupNames(items: SavedOutputFolder[]) {
  return items.reduce<string[]>((groups, item) => {
    const group = item.group || defaultSavedGroup;
    return groups.includes(group) ? groups : [...groups, group];
  }, []);
}

export default function OutDirSelector({ outputDir, style }: { outputDir: string | undefined, style?: CSSProperties }) {
  const { customOutDir, setCustomOutDir, recentCustomOutDirs, setRecentCustomOutDirs, savedCustomOutDirs, setSavedCustomOutDirs, changeOutDir, ensureWritableOutDirWithFilePath } = useUserSettings();
  const { t } = useTranslation();
  const activeOutDir = customOutDir ?? outputDir;

  const handleChange = useCallback<ChangeEventHandler<HTMLSelectElement>>(async (e) => {
    if (e.target.value === changeMagicValue) {
      await changeOutDir();
    } else {
      const newOutDir = e.target.value === '' ? undefined : e.target.value;
      try {
        await ensureWritableOutDirWithFilePath({ outDir: newOutDir });
        setCustomOutDir(newOutDir);
      } catch (err) {
        if (err instanceof DirectoryAccessDeclinedError) return;
        throw err;
      }
    }
  }, [changeOutDir, ensureWritableOutDirWithFilePath, setCustomOutDir]);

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

    const { value: group } = await getSwal().Swal.fire<string>({
      title: t('Folder group'),
      input: 'text',
      inputValue: existing?.group ?? defaultSavedGroup,
      inputPlaceholder: t('Group'),
      showCancelButton: true,
      confirmButtonText: t('Save'),
    });
    if (group == null) return;

    const trimmedLabel = label.trim() || folderLabel(activeOutDir);
    const trimmedGroup = group.trim() || defaultSavedGroup;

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

      return [
        {
          ...updatedItem,
        },
        ...oldItems,
      ];
    });
  }, [activeOutDir, savedCustomOutDirs, setSavedCustomOutDirs, t]);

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

  const history = useMemo(() => {
    const availableHistory = recentCustomOutDirs
      .filter((dir) => !savedCustomOutDirs.some((item) => item.path === dir));

    return availableHistory.slice(0, 10);
  }, [recentCustomOutDirs, savedCustomOutDirs]);

  const savedByGroup = useMemo(() => {
    const groups = new Map<string, typeof savedCustomOutDirs>();
    savedCustomOutDirs.forEach((item) => {
      const group = item.group || defaultSavedGroup;
      groups.set(group, [...(groups.get(group) ?? []), item]);
    });

    return [...groups.entries()].map(([group, items]) => ({ group, items }));
  }, [savedCustomOutDirs]);

  const activeSavedOutDir = useMemo(() => (
    activeOutDir != null ? savedCustomOutDirs.find((item) => item.path === activeOutDir) : undefined
  ), [activeOutDir, savedCustomOutDirs]);
  const activeRecentOutDir = activeOutDir != null && history.includes(activeOutDir);

  const activeGroupNames = useMemo(() => groupNames(savedCustomOutDirs), [savedCustomOutDirs]);
  const activeGroupIndex = activeSavedOutDir != null ? activeGroupNames.indexOf(activeSavedOutDir.group || defaultSavedGroup) : -1;
  const activeGroupItems = activeSavedOutDir != null ? savedCustomOutDirs.filter((item) => (item.group || defaultSavedGroup) === (activeSavedOutDir.group || defaultSavedGroup)) : [];
  const activeFolderIndex = activeSavedOutDir != null ? activeGroupItems.findIndex((item) => item.id === activeSavedOutDir.id) : -1;

  const moveActiveGroup = useCallback((direction: -1 | 1) => {
    if (activeSavedOutDir == null) return;

    const activeGroup = activeSavedOutDir.group || defaultSavedGroup;
    setSavedCustomOutDirs((oldItems) => {
      const groups = groupNames(oldItems);
      const fromIndex = groups.indexOf(activeGroup);
      const toIndex = fromIndex + direction;
      if (fromIndex === -1 || toIndex < 0 || toIndex >= groups.length) return oldItems;

      const orderedGroups = moveArrayItem(groups, fromIndex, toIndex);
      return orderedGroups.flatMap((group) => oldItems.filter((item) => (item.group || defaultSavedGroup) === group));
    });
  }, [activeSavedOutDir, setSavedCustomOutDirs]);

  const moveActiveFolder = useCallback((direction: -1 | 1) => {
    if (activeSavedOutDir == null) return;

    const activeGroup = activeSavedOutDir.group || defaultSavedGroup;
    setSavedCustomOutDirs((oldItems) => {
      const groupItemIndexes = oldItems
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => (item.group || defaultSavedGroup) === activeGroup);
      const fromGroupIndex = groupItemIndexes.findIndex(({ item }) => item.id === activeSavedOutDir.id);
      const toGroupIndex = fromGroupIndex + direction;
      if (fromGroupIndex === -1 || toGroupIndex < 0 || toGroupIndex >= groupItemIndexes.length) return oldItems;

      const fromIndex = groupItemIndexes[fromGroupIndex]!.index;
      const toIndex = groupItemIndexes[toGroupIndex]!.index;
      return moveArrayItem(oldItems, fromIndex, toIndex);
    });
  }, [activeSavedOutDir, setSavedCustomOutDirs]);

  return (
    <div style={{ width: '100%', minWidth: 220, maxWidth: 520, ...style }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '.35em', minWidth: 0 }}>
        <Select
          title={activeOutDir}
          style={{ flex: '1 1 auto', minWidth: 0, height: '1.8em' }}
          value={customOutDir ?? ''}
          onChange={handleChange}
        >
          <option value="">{outputDir != null ? t('Same as input: {{outputDir}}', { outputDir: compactPath(outputDir) }) : t('Same directory as input file')}</option>
          {customOutDir != null && activeSavedOutDir == null && !history.includes(customOutDir) && (
            <option value={customOutDir}>{formatPathOption(customOutDir)}</option>
          )}
          {savedByGroup.map(({ group, items }) => (
            <optgroup key={group} label={group}>
              {items.map((item) => (
                <option key={item.id} value={item.path} title={item.path}>{item.label}</option>
              ))}
            </optgroup>
          ))}
          {history.length > 0 && (
            <option disabled>{t('Recent output paths')}</option>
          )}
          {history.map((dir) => (
            <option key={dir} value={dir}>{formatPathOption(dir)}</option>
          ))}
          <option value={changeMagicValue}>{t('Choose directory')}...</option>
        </Select>

        <button type="button" title={activeOutDir != null ? t('Save and label this output folder') : undefined} disabled={activeOutDir == null} onClick={saveActiveOutDir} style={{ height: '1.8em', flex: '0 0 auto' }}>
          {activeSavedOutDir != null ? t('Edit') : t('Save')}
        </button>
        {activeSavedOutDir != null && (
          <button type="button" title={t('Remove saved output folder')} onClick={removeActiveSavedOutDir} style={{ height: '1.8em', flex: '0 0 auto' }}>
            {t('Remove')}
          </button>
        )}
        {activeRecentOutDir && activeSavedOutDir == null && (
          <button type="button" title={t('Remove this recent output folder')} onClick={forgetActiveRecentOutDir} style={{ height: '1.8em', flex: '0 0 auto' }}>
            {t('Forget')}
          </button>
        )}
        {history.length > 0 && (
          <button type="button" title={t('Clear recent output folders')} onClick={clearRecentOutDirs} style={{ height: '1.8em', flex: '0 0 auto' }}>
            {t('Clear')}
          </button>
        )}
      </div>
      {activeSavedOutDir != null && (
        <div style={{ marginTop: '.25em', display: 'flex', gap: '.25em', flexWrap: 'wrap' }}>
          <button type="button" title={t('Move group up')} disabled={activeGroupIndex <= 0} onClick={() => moveActiveGroup(-1)} style={{ height: '1.7em' }}>
            {t('Group Up')}
          </button>
          <button type="button" title={t('Move group down')} disabled={activeGroupIndex === -1 || activeGroupIndex >= activeGroupNames.length - 1} onClick={() => moveActiveGroup(1)} style={{ height: '1.7em' }}>
            {t('Group Down')}
          </button>
          <button type="button" title={t('Move folder up within group')} disabled={activeFolderIndex <= 0} onClick={() => moveActiveFolder(-1)} style={{ height: '1.7em' }}>
            {t('Folder Up')}
          </button>
          <button type="button" title={t('Move folder down within group')} disabled={activeFolderIndex === -1 || activeFolderIndex >= activeGroupItems.length - 1} onClick={() => moveActiveFolder(1)} style={{ height: '1.7em' }}>
            {t('Folder Down')}
          </button>
        </div>
      )}
      {activeOutDir != null && (
        <div title={activeOutDir} style={{ marginTop: '.25em', fontSize: '.78em', color: 'var(--gray-11)', direction: 'ltr', unicodeBidi: 'isolate', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {activeSavedOutDir != null ? `${activeSavedOutDir.group} / ${activeSavedOutDir.label}` : activeOutDir}
        </div>
      )}
    </div>
  );
}
