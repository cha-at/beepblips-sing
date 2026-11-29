import { useEffect, useMemo, useState } from 'react';
import type { Voice } from '@monoiar/beepblips';
import {
  createDraft,
  draftToRecord,
  isNonEffectiveField,
  validateDraft,
  type VoiceDraft,
} from '../../domain/voicebank/draft';
import type { Voicebank } from '../../domain/voicebank/types';
import { strings } from '../../ui/strings';
import { Modal } from './Modal';

export interface VoiceEditorDialogProps {
  /** 来源音色（复制/编辑的起点）。 */
  source: Voicebank;
  /** 建议的新 barcode（冲突或保留名时）。 */
  suggestedBarcode: string;
  onCancel(): void;
  /** 用草稿音色试听（去抖由外层负责）。 */
  onPreview(voice: Voice): void;
  onSave(record: Voicebank): Promise<void> | void;
}

const CORE_FIELDS: Array<{ key: keyof VoiceDraft['voice']; label: string }> = [
  { key: 'formantScale', label: 'formantScale（0.5–2）' },
  { key: 'tilt', label: 'tilt（0–1）' },
  { key: 'breath', label: 'breath（0–0.5）' },
  { key: 'jitter', label: 'jitter（0–2）' },
  { key: 'pulseWidth', label: 'pulseWidth（0.05–0.95）' },
  { key: 'drive', label: 'drive（0.1–10）' },
  { key: 'gain', label: 'gain（0.01–4）' },
  { key: 'reverb', label: 'reverb（0–1）' },
];

const NON_EFFECTIVE: Array<{ key: keyof VoiceDraft['voice']; label: string }> = [
  { key: 'register', label: 'register（12–120）' },
  { key: 'tempo', label: 'tempo（1–30）' },
];

/** 音色编辑器：全字段 + vowels，实时校验与试听，另存为新 barcode。 */
export function VoiceEditorDialog({
  source,
  suggestedBarcode,
  onCancel,
  onPreview,
  onSave,
}: VoiceEditorDialogProps) {
  const [draft, setDraft] = useState<VoiceDraft>(() =>
    createDraft(source.voice, {
      barcode: suggestedBarcode,
      name: `${source.name} 副本`,
      description: source.description ?? '',
      author: source.author ?? '',
      license: '',
    }),
  );
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  const validation = useMemo(() => validateDraft(draft), [draft]);

  // 去抖试听：草稿合法时 200 ms 后试听
  useEffect(() => {
    if (!validation.ok || !validation.voice) return;
    const voice = validation.voice;
    const timer = setTimeout(() => onPreview(voice), 200);
    return () => clearTimeout(timer);
  }, [validation, onPreview]);

  const setVoiceField = (key: keyof VoiceDraft['voice'], value: string) => {
    setDraft((current) => ({ ...current, voice: { ...current.voice, [key]: value } }));
  };
  const setNested = (
    group: 'vibrato' | 'articulation' | 'contours',
    key: string,
    value: string,
  ) => {
    setDraft((current) => ({
      ...current,
      voice: { ...current.voice, [group]: { ...current.voice[group], [key]: value } },
    }));
  };
  const setVowel = (index: number, field: 'key' | 'f1' | 'f2' | 'f3', value: string) => {
    setDraft((current) => ({
      ...current,
      voice: {
        ...current.voice,
        vowels: current.voice.vowels.map((row, position) =>
          position === index ? { ...row, [field]: value } : row,
        ),
      },
    }));
  };

  const error = (path: string): string | undefined => validation.errors[path];

  const field = (
    label: string,
    value: string,
    path: string,
    onChange: (value: string) => void,
    options: { nonEffective?: boolean } = {},
  ) => (
    <div className="editor-field" key={path}>
      <label className="inspector__label" htmlFor={`voice-${path}`}>
        {label}
      </label>
      <input
        id={`voice-${path}`}
        className="inspector__input"
        value={value}
        aria-invalid={error(path) ? 'true' : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="inspector__hint">
        {error(path) ??
          (options.nonEffective || isNonEffectiveField(path)
            ? strings.voiceEditor.nonEffective
            : '')}
      </span>
    </div>
  );

  return (
    <Modal
      title={strings.voiceEditor.title}
      titleId="voice-editor-title"
      onClose={onCancel}
      wide
      footer={
        <>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              setDraft(
                createDraft(source.voice, {
                  barcode: suggestedBarcode,
                  name: `${source.name} 副本`,
                  description: source.description ?? '',
                  author: source.author ?? '',
                  license: '',
                }),
              );
            }}
          >
            {strings.voiceEditor.reset}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => {
              const record =
                validation.ok && validation.voice ? draftToRecord(draft, validation.voice) : null;
              if (!record) return;
              void navigator.clipboard?.writeText(JSON.stringify(record, null, 2));
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
          >
            {copied ? strings.voiceEditor.copied : strings.voiceEditor.copyJson}
          </button>
          <span className="modal__footer-spacer" />
          <button type="button" className="btn" onClick={onCancel} disabled={saving}>
            {strings.common.cancel}
          </button>
          <button
            type="button"
            className="btn btn--primary"
            disabled={!validation.ok || saving}
            onClick={async () => {
              if (!validation.ok || !validation.voice) return;
              setSaving(true);
              try {
                await onSave(draftToRecord(draft, validation.voice));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? strings.voiceEditor.saving : strings.voiceEditor.save}
          </button>
        </>
      }
    >
      <div className="editor-grid">
        {field(strings.voiceEditor.barcode, draft.barcode, 'barcode', (value) =>
          setDraft((current) => ({ ...current, barcode: value })),
        )}
        {field(strings.voiceEditor.name, draft.name, 'name', (value) =>
          setDraft((current) => ({ ...current, name: value })),
        )}
        {field(strings.voiceEditor.description, draft.description, 'description', (value) =>
          setDraft((current) => ({ ...current, description: value })),
        )}
        {field(strings.voiceEditor.author, draft.author, 'author', (value) =>
          setDraft((current) => ({ ...current, author: value })),
        )}
        {field(strings.voiceEditor.license, draft.license, 'license', (value) =>
          setDraft((current) => ({ ...current, license: value })),
        )}
      </div>

      <h3 className="modal__section">{strings.voiceEditor.coreGroup}</h3>
      <div className="editor-grid">
        <div className="editor-field">
          <label className="inspector__label" htmlFor="voice-source">
            source
          </label>
          <select
            id="voice-source"
            value={draft.voice.source}
            onChange={(event) => setVoiceField('source', event.target.value as 'saw' | 'pulse')}
          >
            <option value="saw">saw</option>
            <option value="pulse">pulse</option>
          </select>
          <span className="inspector__hint" />
        </div>
        {CORE_FIELDS.map((item) =>
          field(item.label, draft.voice[item.key] as string, `voice.${item.key}`, (value) =>
            setVoiceField(item.key, value),
          ),
        )}
      </div>

      <h3 className="modal__section">{strings.voiceEditor.latentGroup}</h3>
      <div className="editor-grid">
        {NON_EFFECTIVE.map((item) =>
          field(item.label, draft.voice[item.key] as string, `voice.${item.key}`, (value) =>
            setVoiceField(item.key, value),
          ),
        )}
        {field('contours.comma', draft.voice.contours.comma, 'voice.contours.comma', (value) =>
          setNested('contours', 'comma', value),
        )}
        {field(
          'contours.question',
          draft.voice.contours.question,
          'voice.contours.question',
          (value) => setNested('contours', 'question', value),
        )}
      </div>

      <h3 className="modal__section">{strings.voiceEditor.vibratoGroup}</h3>
      <div className="editor-grid">
        {(['rate', 'depth', 'onset'] as const).map((key) =>
          field(`vibrato.${key}`, draft.voice.vibrato[key], `voice.vibrato.${key}`, (value) =>
            setNested('vibrato', key, value),
          ),
        )}
        {(['consonant', 'attack', 'release'] as const).map((key) =>
          field(
            `articulation.${key}`,
            draft.voice.articulation[key],
            `voice.articulation.${key}`,
            (value) => setNested('articulation', key, value),
          ),
        )}
      </div>

      <h3 className="modal__section">{strings.voiceEditor.vowelsGroup}</h3>
      <table className="note-table" aria-label={strings.voiceEditor.vowelsGroup}>
        <thead>
          <tr>
            <th scope="col">{strings.voiceEditor.vowelName}</th>
            <th scope="col">F1</th>
            <th scope="col">F2</th>
            <th scope="col">F3</th>
            <th scope="col" />
          </tr>
        </thead>
        <tbody>
          {draft.voice.vowels.length === 0 ? (
            <tr>
              <td colSpan={5} className="hint">
                {strings.voiceEditor.noVowels}
              </td>
            </tr>
          ) : null}
          {draft.voice.vowels.map((row, index) => (
            <tr key={index}>
              <td>
                <input
                  aria-label={`${strings.voiceEditor.vowelName} ${index + 1}`}
                  className="inspector__input"
                  value={row.key}
                  onChange={(event) => setVowel(index, 'key', event.target.value)}
                />
              </td>
              {(['f1', 'f2', 'f3'] as const).map((fieldKey) => (
                <td key={fieldKey}>
                  <input
                    aria-label={`${fieldKey.toUpperCase()} ${index + 1}`}
                    className="inspector__input"
                    value={row[fieldKey]}
                    onChange={(event) => setVowel(index, fieldKey, event.target.value)}
                  />
                </td>
              ))}
              <td>
                <button
                  type="button"
                  className="btn btn--ghost btn--icon"
                  aria-label={`删除元音 ${index + 1}`}
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      voice: {
                        ...current.voice,
                        vowels: current.voice.vowels.filter((_, position) => position !== index),
                      },
                    }))
                  }
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        className="btn btn--ghost"
        onClick={() =>
          setDraft((current) => ({
            ...current,
            voice: {
              ...current.voice,
              vowels: [...current.voice.vowels, { key: '', f1: '800', f2: '1200', f3: '2500' }],
            },
          }))
        }
      >
        {strings.voiceEditor.addVowel}
      </button>

      {!validation.ok ? (
        <p className="report-error" role="alert">
          <span className="warn-icon" data-severity="error" aria-hidden="true">
            !
          </span>{' '}
          {strings.voiceEditor.invalid}: {Object.values(validation.errors).slice(0, 3).join('；')}
        </p>
      ) : null}
    </Modal>
  );
}
