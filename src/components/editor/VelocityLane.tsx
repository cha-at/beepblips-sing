import { useEffect, useRef, useState } from 'react';
import type { Note, Project } from '../../domain/project/types';
import { PPQ } from '../../domain/project/types';
import { noteAtTick, velocityBarRect, velocityFromY } from '../../domain/roll/velocity';
import { xToTick, type RollViewport } from '../../domain/roll/geometry';
import { strings } from '../../ui/strings';
import { KEYBOARD_WIDTH, SCROLLBAR_SIZE } from './rollLayout';

const LANE_HEIGHT = 56;

export interface VelocityLaneProps {
  project: Project;
  viewport: RollViewport;
  selection: readonly string[];
  /** 连续拖动时以事务方式提交，避免产生大量撤销步骤。 */
  onVelocityChange: (noteId: string, velocity: number, phase: 'start' | 'move' | 'end') => void;
  snap?: number;
}

/** 力度条：与卷帘共享时间轴，拖动改变选中/命中音符的力度。 */
export function VelocityLane({
  project,
  viewport,
  selection,
  onVelocityChange,
}: VelocityLaneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(800);
  const draggingRef = useRef<string | null>(null);

  useEffect(() => {
    const element = canvasRef.current?.parentElement;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      // 与卷帘画布同宽：左侧琴键 + 右侧滚动条都留给 gutter。
      if (rect.width > 0) {
        setWidth(Math.max(1, Math.round(rect.width) - KEYBOARD_WIDTH - SCROLLBAR_SIZE));
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(LANE_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, LANE_HEIGHT);
    const selected = new Set(selection);
    ctx.fillStyle = '#0f1216';
    ctx.fillRect(0, 0, width, LANE_HEIGHT);
    ctx.fillStyle = '#1c2129';
    ctx.fillRect(0, LANE_HEIGHT - 1, width, 1);

    for (const note of project.notes) {
      const bar = velocityBarRect(note, { ...viewport, width }, LANE_HEIGHT, PPQ);
      if (bar.x + bar.width < 0 || bar.x > width) continue;
      const isSelected = selected.has(note.id);
      ctx.fillStyle = note.velocity === 0 ? '#3a4150' : isSelected ? '#e5484d' : '#5d7fa8';
      ctx.fillRect(bar.x + 1, bar.top, Math.max(1, bar.width - 2), bar.height);
    }
  }, [project, viewport, selection, width]);

  const tickAt = (
    event: React.PointerEvent<HTMLCanvasElement>,
  ): { tick: number; velocity: number } => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    return {
      tick: xToTick(x, { ...viewport, width }, PPQ),
      velocity: velocityFromY(y, LANE_HEIGHT),
    };
  };

  const handleDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const { tick, velocity } = tickAt(event);
    const note: Note | null = noteAtTick(project.notes, tick);
    if (!note) return;
    draggingRef.current = note.id;
    onVelocityChange(note.id, velocity, 'start');
  };

  const handleMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const id = draggingRef.current;
    if (!id) return;
    const { velocity } = tickAt(event);
    onVelocityChange(id, velocity, 'move');
  };

  const handleUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const id = draggingRef.current;
    if (!id) return;
    draggingRef.current = null;
    const { velocity } = tickAt(event);
    onVelocityChange(id, velocity, 'end');
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div
      className="velocity-lane"
      style={{
        gridTemplateColumns: `${KEYBOARD_WIDTH}px minmax(0, 1fr) ${SCROLLBAR_SIZE}px`,
      }}
    >
      <div className="velocity-lane__gutter" aria-hidden="true">
        {strings.inspector.velocity}
      </div>
      <canvas
        ref={canvasRef}
        className="velocity-lane__canvas"
        style={{ width, height: LANE_HEIGHT }}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleUp}
        onPointerCancel={handleUp}
        role="img"
        aria-label={strings.roll.velocityLaneLabel.replace('{count}', String(project.notes.length))}
        data-testid="velocity-lane-canvas"
      />
      <div className="velocity-lane__gutter velocity-lane__gutter--end" aria-hidden="true" />
    </div>
  );
}
