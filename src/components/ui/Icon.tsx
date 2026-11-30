import type { ReactNode } from 'react';

export type IconName =
  | 'play'
  | 'stop'
  | 'loop'
  | 'follow'
  | 'skip-back'
  | 'more'
  | 'chevron-down'
  | 'zoom-in'
  | 'zoom-out'
  | 'fit'
  | 'copy'
  | 'curve';

const STROKE = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.3,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

const PATHS: Record<IconName, ReactNode> = {
  play: <path d="M5.5 3.4v9.2L12.5 8z" fill="currentColor" />,
  stop: <rect x="4.5" y="4.5" width="7" height="7" rx="1" fill="currentColor" />,
  loop: (
    <g {...STROKE}>
      <path d="M3 6.4h8.2l-2-2M11.2 6.4l-2 2" />
      <path d="M13 9.6H4.8l2 2M4.8 9.6l2-2" />
    </g>
  ),
  follow: (
    <g {...STROKE}>
      <circle cx="8" cy="8" r="4.2" />
      <path d="M8 1.6v2.6M8 11.8v2.6M1.6 8h2.6M11.8 8h2.6" />
    </g>
  ),
  'skip-back': (
    <g>
      <path d="M5 3.5v9" {...STROKE} />
      <path d="M12 3.6v8.8L6.4 8z" fill="currentColor" />
    </g>
  ),
  more: (
    <g fill="currentColor">
      <circle cx="3.6" cy="8" r="1.25" />
      <circle cx="8" cy="8" r="1.25" />
      <circle cx="12.4" cy="8" r="1.25" />
    </g>
  ),
  'chevron-down': <path d="M4 6.2 8 10l4-3.8" {...STROKE} />,
  'zoom-in': (
    <g {...STROKE}>
      <circle cx="7" cy="7" r="3.7" />
      <path d="m9.8 9.8 3.4 3.4" />
      <path d="M5.3 7h3.4M7 5.3v3.4" />
    </g>
  ),
  'zoom-out': (
    <g {...STROKE}>
      <circle cx="7" cy="7" r="3.7" />
      <path d="m9.8 9.8 3.4 3.4" />
      <path d="M5.3 7h3.4" />
    </g>
  ),
  fit: <path d="M3 6V3.5h2.6M10.4 3.5H13V6M13 10v2.5h-2.6M5.6 12.5H3V10" {...STROKE} />,
  copy: (
    <g {...STROKE}>
      <rect x="5.6" y="5.6" width="6.8" height="6.8" rx="1.2" />
      <path d="M10.4 5.6V4.4c0-.7-.5-1.2-1.2-1.2H4.4c-.7 0-1.2.5-1.2 1.2v4.8c0 .7.5 1.2 1.2 1.2h1.2" />
    </g>
  ),
  curve: (
    <g>
      <path d="M2.2 11.6c2.3 0 2.2-5 4.6-5s2.1 3.2 3.8 3.2 2.3-2.2 3.2-3.2" {...STROKE} />
      <circle cx="2.2" cy="11.6" r="1.1" fill="currentColor" />
      <circle cx="6.8" cy="6.6" r="1.1" fill="currentColor" />
      <circle cx="13.8" cy="6.6" r="1.1" fill="currentColor" />
    </g>
  ),
};

export interface IconProps {
  name: IconName;
  /** 边长（CSS px）。 */
  size?: number;
  className?: string;
}

/** 内联 SVG 图标：无网络请求、无图标库依赖（宪法第七条）。 */
export function Icon({ name, size = 14, className }: IconProps) {
  return (
    <svg
      className={className ? `icon ${className}` : 'icon'}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  );
}
