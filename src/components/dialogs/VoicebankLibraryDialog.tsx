import { useMemo, useState } from 'react';
import type { VoicebankEntry } from '../../domain/voicebank/types';
import { strings } from '../../ui/strings';
import { Modal } from './Modal';

export interface VoicebankLibraryDialogProps {
  entries: readonly VoicebankEntry[];
  currentBarcode: string;
  missingBarcode: string | null;
  onSelect(barcode: string): void;
  onPreview(barcode: string): void;
  onCopy(barcode: string): void;
  onExport(barcode: string): void;
  onDelete(barcode: string): void;
  onImport(): void;
  onClose(): void;
}

/** 音色库：搜索、内置/自定义分区、使用/试听/复制/导出/删除、导入入口。 */
export function VoicebankLibraryDialog({
  entries,
  currentBarcode,
  missingBarcode,
  onSelect,
  onPreview,
  onCopy,
  onExport,
  onDelete,
  onImport,
  onClose,
}: VoicebankLibraryDialogProps) {
  const [query, setQuery] = useState('');
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return entries;
    return entries.filter(
      (entry) =>
        entry.record.name.toLowerCase().includes(keyword) || entry.record.barcode.includes(keyword),
    );
  }, [entries, query]);

  const builtins = filtered.filter((entry) => entry.origin === 'builtin');
  const customs = filtered.filter((entry) => entry.origin === 'custom');

  const renderGroup = (title: string, list: VoicebankEntry[]) => (
    <section aria-label={title}>
      <h3 className="modal__section">
        {title}（{list.length}）
      </h3>
      {list.length === 0 ? (
        <p className="hint">{strings.voicebank.emptyGroup}</p>
      ) : (
        <ul className="voice-list">
          {list.map((entry) => {
            const inUse = entry.record.barcode === currentBarcode;
            return (
              <li
                key={entry.record.barcode}
                className="voice-list__item"
                data-current={inUse ? 'true' : undefined}
              >
                <div className="voice-list__main">
                  <span className="voice-list__name">{entry.record.name}</span>
                  <span className="voice-list__meta mono">
                    {entry.record.barcode}
                    {entry.record.license ? ` · ${entry.record.license}` : ''}
                  </span>
                  {inUse ? <span className="tag">{strings.voicebank.inUse}</span> : null}
                  {entry.record.barcode === missingBarcode ? (
                    <span className="tag tag--warn">{strings.sidebar.missing}</span>
                  ) : null}
                </div>
                <div className="voice-list__actions">
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => onPreview(entry.record.barcode)}
                  >
                    {strings.sidebar.preview}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={inUse}
                    onClick={() => onSelect(entry.record.barcode)}
                  >
                    {inUse ? strings.voicebank.current : strings.voicebank.use}
                  </button>
                  <button
                    type="button"
                    className="btn btn--ghost"
                    onClick={() => onCopy(entry.record.barcode)}
                  >
                    {strings.voicebank.copy}
                  </button>
                  {entry.origin === 'custom' ? (
                    <>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        onClick={() => onExport(entry.record.barcode)}
                      >
                        {strings.voicebank.export}
                      </button>
                      <button
                        type="button"
                        className="btn btn--ghost"
                        onClick={() => setPendingDelete(entry.record.barcode)}
                      >
                        {strings.voicebank.delete}
                      </button>
                    </>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );

  return (
    <Modal
      title={strings.voicebank.title}
      titleId="voicebank-title"
      onClose={onClose}
      wide
      footer={
        <>
          <button type="button" className="btn" onClick={onImport}>
            {strings.voicebank.import}
          </button>
          <span className="modal__footer-spacer" />
          <button type="button" className="btn" onClick={onClose}>
            {strings.common.close}
          </button>
        </>
      }
    >
      <div className="voicebank__search">
        <input
          className="inspector__input"
          type="search"
          aria-label={strings.voicebank.search}
          placeholder={strings.voicebank.search}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {missingBarcode ? (
        <p className="banner banner--warn" role="status">
          <span className="warn-icon" data-severity="warning" aria-hidden="true">
            !
          </span>{' '}
          {strings.voicebank.missingHint.replace('{barcode}', missingBarcode)}
        </p>
      ) : null}

      {renderGroup(strings.voicebank.builtinGroup, builtins)}
      {renderGroup(strings.voicebank.customGroup, customs)}

      {pendingDelete ? (
        <div className="confirm" role="alertdialog" aria-label={strings.voicebank.deleteConfirm}>
          <p>{strings.voicebank.deleteConfirm}</p>
          <div className="confirm__actions">
            <button type="button" className="btn" onClick={() => setPendingDelete(null)}>
              {strings.common.cancel}
            </button>
            <button
              type="button"
              className="btn btn--danger"
              onClick={() => {
                onDelete(pendingDelete);
                setPendingDelete(null);
              }}
            >
              {strings.voicebank.delete}
            </button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
