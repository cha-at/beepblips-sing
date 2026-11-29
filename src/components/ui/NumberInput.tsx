import { useId, useState } from 'react';
import { strings } from '../../ui/strings';

export interface NumberInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  hint?: string;
  /** 提交前把输入值转换成模型值（例如百分比 → 0–2）。 */
  transform?: (value: number) => number;
  onCommit: (value: number) => void;
}

/**
 * 数字字段：用 type="text" + inputMode="numeric"（受控 number 输入会吞事件，
 * 滚轮还会误改值），Enter/失焦提交，Esc 还原，非法值只标红不写回。
 */
export function NumberInput({
  label,
  value,
  min,
  max,
  hint,
  transform,
  onCommit,
}: NumberInputProps) {
  const id = useId();
  const [field, setField] = useState({
    draft: String(value),
    source: value,
    error: null as string | null,
  });

  // 外部值变化（撤销、拖动、切换目标）时同步草稿，避免在 effect 里 setState。
  if (field.source !== value) {
    setField({ draft: String(value), source: value, error: null });
  }
  const { draft, error } = field;
  const setDraft = (next: string) =>
    setField((previous) => ({ ...previous, draft: next, source: value, error: null }));
  const setError = (next: string | null) => setField((previous) => ({ ...previous, error: next }));

  const commit = () => {
    const parsed = Number(draft.trim());
    if (draft.trim() === '' || !Number.isFinite(parsed)) {
      setError(strings.inspector.invalid);
      return;
    }
    const rounded = Math.round(parsed);
    if (rounded < min || rounded > max) {
      setError(strings.inspector.invalid);
      return;
    }
    setError(null);
    const next = transform ? transform(rounded) : rounded;
    if (next !== value) onCommit(next);
  };

  return (
    <div className="inspector__field">
      <label className="inspector__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="inspector__input"
        type="text"
        inputMode="numeric"
        pattern="-?[0-9]*"
        value={draft}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => {
          setDraft(event.target.value);
          setError(null);
        }}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          }
          if (event.key === 'Escape') {
            setDraft(String(value));
            setError(null);
          }
        }}
      />
      <span className="inspector__hint" id={`${id}-hint`}>
        {error ?? hint ?? ''}
      </span>
    </div>
  );
}
