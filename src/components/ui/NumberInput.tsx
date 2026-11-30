import { useId, useState } from 'react';
import { strings } from '../../ui/strings';

export interface NumberInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  hint?: string;
  /** 小数位数（默认 0 = 整数）。 */
  precision?: number;
  /** 紧凑布局：标签仅对屏幕阅读器可见（用于表格内的数字输入）。 */
  compact?: boolean;
  /** 提交前把输入值转换成模型值（例如百分比 → 0–2）。 */
  transform?: (value: number) => number;
  onCommit: (value: number) => void;
}

function roundWithPrecision(value: number, precision: number): number {
  const factor = 10 ** precision;
  return Math.round(value * factor) / factor;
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
  precision = 0,
  compact = false,
  transform,
  onCommit,
}: NumberInputProps) {
  const id = useId();
  const display = String(roundWithPrecision(value, precision));
  const [field, setField] = useState({
    draft: display,
    source: value,
    error: null as string | null,
  });

  // 外部值变化（撤销、拖动、切换目标）时同步草稿，避免在 effect 里 setState。
  if (field.source !== value) {
    setField({ draft: display, source: value, error: null });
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
    const rounded = roundWithPrecision(parsed, precision);
    if (rounded < min || rounded > max) {
      setError(strings.inspector.invalid);
      return;
    }
    setError(null);
    const next = transform ? transform(rounded) : rounded;
    if (next !== value) onCommit(next);
  };

  return (
    <div className={compact ? 'inspector__field inspector__field--compact' : 'inspector__field'}>
      <label className={compact ? 'visually-hidden' : 'inspector__label'} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="inspector__input"
        type="text"
        inputMode={precision > 0 ? 'decimal' : 'numeric'}
        pattern={precision > 0 ? '-?[0-9]*[.,]?[0-9]*' : '-?[0-9]*'}
        value={draft}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={compact && !error && !hint ? undefined : `${id}-hint`}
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
            setDraft(display);
            setError(null);
          }
        }}
      />
      {compact && !error && !hint ? null : (
        <span className="inspector__hint" id={`${id}-hint`}>
          {error ?? hint ?? ''}
        </span>
      )}
    </div>
  );
}
