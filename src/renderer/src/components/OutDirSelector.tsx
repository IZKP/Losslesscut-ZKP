import type { ChangeEventHandler, CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useCallback, useMemo } from 'react';
import { nanoid } from 'nanoid';

import useUserSettings from '../hooks/useUserSettings';
import Select from './Select';
import { DirectoryAccessDeclinedError } from '../../errors';

const changeMagicValue = nanoid();

export default function OutDirSelector({ outputDir, style }: { outputDir: string | undefined, style?: CSSProperties }) {
  const { customOutDir, setCustomOutDir, recentCustomOutDirs, changeOutDir, ensureWritableOutDirWithFilePath } = useUserSettings();
  const { t } = useTranslation();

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

  const history = useMemo(() => recentCustomOutDirs
    .filter((dir) => dir !== customOutDir && dir !== outputDir)
    .slice(0, 10), [customOutDir, outputDir, recentCustomOutDirs]);

  return (
    <Select
      title={outputDir}
      style={{ width: '100%', minWidth: 220, maxWidth: 420, height: '1.8em', ...style }}
      value={customOutDir ?? ''}
      onChange={handleChange}
    >
      <option value="">{outputDir != null ? t('Same as input: {{outputDir}}', { outputDir }) : t('Same directory as input file')}</option>
      {customOutDir != null && (
        <option value={customOutDir}>{customOutDir}</option>
      )}
      {history.length > 0 && (
        <option disabled>{t('Recent output paths')}</option>
      )}
      {history.map((dir) => (
        <option key={dir} value={dir}>{dir}</option>
      ))}
      <option value={changeMagicValue}>{t('Choose directory')}...</option>
    </Select>
  );
}
