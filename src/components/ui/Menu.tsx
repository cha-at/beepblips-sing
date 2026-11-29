import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface MenuItem {
  id: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  /** 悬浮提示（例如为什么禁用）。 */
  hint?: string;
}

export interface MenuButtonProps {
  /** 触发按钮的可访问名称，例如“更多操作”。 */
  label: string;
  /** 触发按钮可见文字；不传时只显示图标。 */
  triggerLabel?: string;
  items: readonly MenuItem[];
  disabled?: boolean;
  testId?: string;
  className?: string;
}

/**
 * 顶栏下拉菜单。
 *
 * 不依赖 Popover API / focusgroup（Baseline 未达 widely，且项目不允许为 UI 加 polyfill），
 * 但保留完整的菜单语义：role=menu/menuitem、方向键与 Home/End、Esc 关闭并回焦、
 * 外部 pointerdown 关闭、Tab 离开即关闭。
 */
export function MenuButton({
  label,
  triggerLabel,
  items,
  disabled = false,
  testId,
  className,
}: MenuButtonProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const id = useId();
  const panelId = `${id}-menu`;

  const enabledIndexes = items.reduce<number[]>((acc, item, index) => {
    if (!item.disabled) acc.push(index);
    return acc;
  }, []);

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const openMenu = useCallback(
    (index?: number) => {
      if (disabled || enabledIndexes.length === 0) return;
      setActiveIndex(index ?? (enabledIndexes[0] as number));
      setOpen(true);
    },
    [disabled, enabledIndexes],
  );

  // 打开后把焦点放到当前项（键盘打开进第一项；指针打开也进菜单，便于立刻用方向键）。
  useEffect(() => {
    if (!open) return;
    itemRefs.current[activeIndex]?.focus();
  }, [open, activeIndex]);

  // 外部 pointerdown 关闭（不抢回焦点）。
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close(false);
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, close]);

  const moveFocus = (delta: number) => {
    if (enabledIndexes.length === 0) return;
    const position = enabledIndexes.indexOf(activeIndex);
    const nextPosition = (position + delta + enabledIndexes.length) % enabledIndexes.length;
    setActiveIndex(enabledIndexes[nextPosition] as number);
  };

  const activate = (item: MenuItem) => {
    if (item.disabled) return;
    close(true);
    item.onSelect();
  };

  return (
    <div className={className ? `menu ${className}` : 'menu'} data-testid={testId}>
      <button
        ref={triggerRef}
        id={`${id}-trigger`}
        type="button"
        className="btn btn--menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={triggerLabel ? undefined : label}
        title={label}
        disabled={disabled || items.length === 0}
        onClick={() => {
          if (open) close(false);
          else openMenu();
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (open) moveFocus(1);
            else openMenu();
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (open) moveFocus(-1);
            else openMenu(enabledIndexes[enabledIndexes.length - 1]);
          } else if (event.key === 'Escape' && open) {
            event.preventDefault();
            close(true);
          }
        }}
      >
        {triggerLabel ? <span>{triggerLabel}</span> : null}
        {triggerLabel ? <Icon name="chevron-down" size={12} /> : <Icon name="more" />}
      </button>

      {open ? (
        <div
          ref={panelRef}
          className="menu__panel"
          role="menu"
          id={panelId}
          aria-labelledby={`${id}-trigger`}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              moveFocus(1);
            } else if (event.key === 'ArrowUp') {
              event.preventDefault();
              moveFocus(-1);
            } else if (event.key === 'Home') {
              event.preventDefault();
              setActiveIndex(enabledIndexes[0] as number);
            } else if (event.key === 'End') {
              event.preventDefault();
              setActiveIndex(enabledIndexes[enabledIndexes.length - 1] as number);
            } else if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              close(true);
            }
            // Tab 不拦截：焦点离开面板时由 onBlur 关闭，避免菜单先卸载导致焦点丢失。
          }}
          onBlur={(event) => {
            const next = event.relatedTarget as Node | null;
            if (next && (panelRef.current?.contains(next) || triggerRef.current?.contains(next))) {
              return;
            }
            close(false);
          }}
        >
          {items.map((item, index) => (
            <button
              key={item.id}
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              type="button"
              role="menuitem"
              className="menu__item"
              tabIndex={index === activeIndex ? 0 : -1}
              aria-disabled={item.disabled ? true : undefined}
              title={item.disabled ? item.hint : undefined}
              onClick={() => activate(item)}
              onFocus={() => setActiveIndex(index)}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
