import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { scrollbarGeometry, valueFromThumbOffset } from '../../domain/roll/scroll';

export interface ScrollBarProps {
  orientation: 'horizontal' | 'vertical';
  /** 内容总长度（水平：tick；垂直：MIDI 行数）。 */
  total: number;
  /** 一屏的可见长度（与 total 同单位）。 */
  page: number;
  /** 当前滚动位置（与 total 同单位）。 */
  value: number;
  /** 轨道像素长度，由父级布局决定（避免组件内部做 ResizeObserver）。 */
  track: number;
  /** 可访问名称，例如“水平滚动”。 */
  label: string;
  /** 被滚动区域的元素 id（aria-controls）。 */
  controls: string;
  onChange: (value: number) => void;
  testId?: string;
}

interface DragState {
  startPosition: number;
  startOffset: number;
}

/**
 * 卷帘的自制滚动条。
 *
 * 内容不是真实 DOM，无法用原生滚动容器，所以滚动条只负责把「拖动/点击/键盘」
 * 翻译成滚动值；几何换算全部在 domain/roll/scroll.ts 的纯函数里。
 */
export function ScrollBar({
  orientation,
  total,
  page,
  value,
  track,
  label,
  controls,
  onChange,
  testId,
}: ScrollBarProps) {
  const horizontal = orientation === 'horizontal';
  const geometry = scrollbarGeometry(total, page, value, track);
  const dragRef = useRef<DragState | null>(null);

  const commit = (next: number) => {
    if (!geometry.canScroll) return;
    const clamped = Math.min(geometry.max, Math.max(0, next));
    if (Math.abs(clamped - value) > 1e-6) onChange(clamped);
  };

  const pointerPosition = (event: PointerEvent<HTMLDivElement>) =>
    horizontal ? event.clientX : event.clientY;

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!geometry.canScroll || event.button !== 0) return;
    event.preventDefault();
    const position = pointerPosition(event);
    const rect = event.currentTarget.getBoundingClientRect();
    const origin = horizontal ? rect.left : rect.top;
    const offset = position - origin;
    const isThumb = (event.target as HTMLElement | null)?.dataset.scrollbarThumb === 'true';
    event.currentTarget.setPointerCapture?.(event.pointerId);

    if (isThumb) {
      dragRef.current = { startPosition: position, startOffset: geometry.offsetPx };
      return;
    }
    // 点轨道：把滑块中心移到指针处（Page 风格跳转）
    const targetOffset = offset - geometry.thumbPx / 2;
    commit(valueFromThumbOffset(targetOffset, track, geometry.thumbPx, geometry.max));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const delta = pointerPosition(event) - drag.startPosition;
    commit(valueFromThumbOffset(drag.startOffset + delta, track, geometry.thumbPx, geometry.max));
  };

  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!geometry.canScroll) return;
    const step = Math.max(1, page / 40);
    const pageStep = Math.max(step, page * 0.9);
    let next: number | null = null;
    switch (event.key) {
      case 'ArrowLeft':
      case 'ArrowUp':
        next = value - step;
        break;
      case 'ArrowRight':
      case 'ArrowDown':
        next = value + step;
        break;
      case 'PageUp':
        next = value - pageStep;
        break;
      case 'PageDown':
        next = value + pageStep;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = geometry.max;
        break;
      default:
        return;
    }
    event.preventDefault();
    event.stopPropagation();
    commit(next);
  };

  const thumbStyle = horizontal
    ? { left: geometry.offsetPx, width: geometry.thumbPx }
    : { top: geometry.offsetPx, height: geometry.thumbPx };

  return (
    <div
      className={`scrollbar scrollbar--${orientation}`}
      role="scrollbar"
      aria-orientation={orientation}
      aria-label={label}
      aria-controls={controls}
      aria-valuemin={0}
      aria-valuemax={Math.round(geometry.max)}
      aria-valuenow={Math.round(Math.min(geometry.max, Math.max(0, value)))}
      aria-disabled={geometry.canScroll ? undefined : true}
      tabIndex={0}
      data-testid={testId}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
    >
      {geometry.canScroll ? (
        <div
          className="scrollbar__thumb"
          data-scrollbar-thumb="true"
          style={thumbStyle}
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
}
