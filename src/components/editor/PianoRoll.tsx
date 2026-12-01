import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { drawRoll, drawRuler, ensureTickVisible, visibleNotes } from '../../domain/roll/render';
import { PPQ, type Project } from '../../domain/project/types';
import {
  TOTAL_MIDI_ROWS,
  hitTest,
  isBlackKey,
  midiToY,
  midiToName,
  noteRect,
  tickToX,
  visibleMidiRange,
  type RollViewport,
} from '../../domain/roll/geometry';
import {
  clampViewport,
  contentTicks,
  fitPxPerBeat,
  verticalRange,
  visibleTicks,
  wheelViewport,
} from '../../domain/roll/scroll';
import { strings } from '../../ui/strings';
import { ScrollBar } from '../ui/ScrollBar';
import { KEYBOARD_WIDTH, RULER_HEIGHT, SCROLLBAR_SIZE } from './rollLayout';
import { LyricOverlay } from './LyricOverlay';
import {
  IDLE,
  cancelInteraction,
  onDoubleClick,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onRulerPointerDown,
  pointerInput,
  type DragState,
  type InteractionEnv,
  type PointerInput,
  type RollAction,
} from '../../domain/roll/interaction';
import { hitCurvePoint } from '../../domain/roll/curveHit';

export interface PianoRollProps {
  project: Project;
  selection: readonly string[];
  viewport: RollViewport;
  playheadTick: number | null;
  warningNoteIds?: readonly string[];
  silentNoteIds?: readonly string[];
  /** 外层注入的额外 class（拖放高亮等）。 */
  className?: string;
  /** 交互产生的动作交给外层（store）执行。 */
  onActions?: (actions: RollAction[]) => void;
  snap?: number;
  /** 外部请求打开歌词输入层（如音符列表的“编辑歌词”）。 */
  lyricEditRequest?: { noteId: string } | null;
  /** 循环区间与开关（只影响绘制）。 */
  loop?: { startTick: number; endTick: number } | null;
  loopEnabled?: boolean;
  /** 播放时自动跟随播放头（关闭后不再滚动）。 */
  followPlayhead?: boolean;
  /** 每次自增表示请求“适应窗口”（与 lyricEditRequest 同一套计数器模式）。 */
  fitRequest?: number;
  /** 音高曲线模式：单选时编辑，多选时只读查看选中音符的曲线。 */
  curveMode?: boolean;
}

interface Size {
  width: number;
  height: number;
}

interface WheelAccumulator {
  deltaX: number;
  deltaY: number;
  deltaMode: number;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  clientX: number;
  clientY: number;
}

function emptyWheelState(): WheelAccumulator {
  return {
    deltaX: 0,
    deltaY: 0,
    deltaMode: 0,
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    clientX: 0,
    clientY: 0,
  };
}

/** 指针是否落在文本输入控件上（此时滚轮只滚动输入框，不劫持）。 */
function isEditableTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element) return false;
  const tag = element.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || element.isContentEditable === true;
}

/**
 * 钢琴卷帘容器：负责测量尺寸、DPR 与重绘调度；
 * 具体绘制在 domain/roll/render.ts 的纯函数里，便于测试。
 */
export function PianoRoll({
  project,
  selection,
  viewport,
  playheadTick,
  warningNoteIds,
  silentNoteIds,
  className,
  onActions,
  snap = 480,
  lyricEditRequest,
  loop = null,
  loopEnabled = false,
  followPlayhead = false,
  fitRequest,
  curveMode = false,
}: PianoRollProps) {
  const [drag, setDrag] = useState<DragState>(IDLE);
  const [editingId, setEditingId] = useState<string | null>(null);
  const dragRef = useRef<DragState>(IDLE);
  const curveActive = curveMode && selection.length > 0;
  /** 可编辑的音高曲线目标：只有恰好选中一个音符时存在。 */
  const curveEditNoteId = curveActive && selection.length === 1 ? (selection[0] ?? null) : null;
  /** 多选时只读查看的曲线（不画参考带与控制点）。 */
  const curveViewNoteIds = useMemo<ReadonlySet<string>>(
    () => new Set(curveActive && selection.length > 1 ? selection : []),
    [curveActive, selection],
  );
  const curveAriaHint = curveEditNoteId
    ? strings.roll.curveHint
    : curveActive
      ? strings.roll.curveViewHint
      : '';
  const apply = useCallback(
    (actions: RollAction[]) => {
      if (actions.length > 0) onActions?.(actions);
    },
    [onActions],
  );
  const wrapperRef = useRef<HTMLDivElement>(null);
  const rollCanvasRef = useRef<HTMLCanvasElement>(null);
  const rulerCanvasRef = useRef<HTMLCanvasElement>(null);
  const keyboardCanvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size>({ width: 800, height: 360 });
  const canvasId = useId();

  useEffect(() => {
    const element = wrapperRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.round(rect.width), height: Math.round(rect.height) });
      }
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const rollWidth = Math.max(1, size.width - KEYBOARD_WIDTH - SCROLLBAR_SIZE);
  const rollHeight = Math.max(1, size.height - RULER_HEIGHT - SCROLLBAR_SIZE);
  // 视口对象按需重建，避免每次渲染都触发重绘。
  const effectiveViewport = useMemo<RollViewport>(
    () => ({
      scrollTick: viewport.scrollTick,
      topMidi: viewport.topMidi,
      pxPerBeat: viewport.pxPerBeat,
      rowHeight: viewport.rowHeight,
      width: rollWidth,
      height: rollHeight,
    }),
    [
      viewport.scrollTick,
      viewport.topMidi,
      viewport.pxPerBeat,
      viewport.rowHeight,
      rollWidth,
      rollHeight,
    ],
  );
  const content = contentTicks(project, PPQ);
  // 滚轮回调是原生的非 passive 监听，需要拿最新视口；在 effect 里同步，避免渲染期写 ref。
  const viewportRef = useRef(effectiveViewport);
  const contentRef = useRef(content);
  useEffect(() => {
    viewportRef.current = effectiveViewport;
    contentRef.current = content;
  }, [effectiveViewport, content]);
  const dpr = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 3);

  // 主卷帘
  useEffect(() => {
    const canvas = rollCanvasRef.current;
    if (!canvas) return;
    canvas.width = Math.round(rollWidth * dpr);
    canvas.height = Math.round(rollHeight * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawRoll({
      ctx,
      width: rollWidth,
      height: rollHeight,
      dpr,
      viewport: effectiveViewport,
      project,
      selection: new Set(selection),
      warningNoteIds: new Set(warningNoteIds ?? []),
      silentNoteIds: new Set(silentNoteIds ?? []),
      playheadTick,
      marquee: marqueeRect(drag, effectiveViewport),
      loop,
      loopEnabled,
      curveEditNoteId,
      curveViewNoteIds,
      ppq: PPQ,
    });
  }, [
    rollWidth,
    rollHeight,
    dpr,
    effectiveViewport,
    project,
    selection,
    warningNoteIds,
    silentNoteIds,
    playheadTick,
    drag,
    loop,
    loopEnabled,
    curveEditNoteId,
    curveViewNoteIds,
  ]);

  // 标尺
  useEffect(() => {
    const canvas = rulerCanvasRef.current;
    if (!canvas) return;
    canvas.width = Math.round(rollWidth * dpr);
    canvas.height = Math.round(RULER_HEIGHT * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawRuler({
      ctx,
      width: rollWidth,
      height: RULER_HEIGHT,
      dpr,
      viewport: effectiveViewport,
      numerator: project.timeSignature.numerator,
      playheadTick,
      loop,
      loopEnabled,
      ppq: PPQ,
    });
  }, [
    rollWidth,
    dpr,
    effectiveViewport,
    project.timeSignature.numerator,
    playheadTick,
    loop,
    loopEnabled,
  ]);

  // 左侧键盘
  useEffect(() => {
    const canvas = keyboardCanvasRef.current;
    if (!canvas) return;
    canvas.width = Math.round(KEYBOARD_WIDTH * dpr);
    canvas.height = Math.round(rollHeight * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, KEYBOARD_WIDTH, rollHeight);
    const { bottomMidi, topMidi } = visibleMidiRange(effectiveViewport);
    ctx.font = '9px ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    // 每行一根琴键：白键浅色、黑键深色整行铺满（DAW 常见观感），八度 C 标音名。
    for (let midi = bottomMidi; midi <= topMidi; midi += 1) {
      // 平滑滚动时 topMidi 可能带小数：先取整，避免黑白键与八度音名判断落空。
      const y = Math.round(midiToY(midi, effectiveViewport));
      if (y + effectiveViewport.rowHeight < 0 || y > rollHeight) continue;
      const height = Math.max(2, effectiveViewport.rowHeight - 1);
      const black = isBlackKey(midi);
      ctx.fillStyle = black ? '#1b1f26' : '#d7dbe2';
      ctx.fillRect(0, y, KEYBOARD_WIDTH - 1, height);
      ctx.fillStyle = black ? '#0b0d10' : '#b3b9c4';
      ctx.fillRect(0, y + height - 1, KEYBOARD_WIDTH - 1, 1);
      if (midi % 12 === 0) {
        ctx.fillStyle = '#2a2f38';
        ctx.fillText(midiToName(midi), 3, y + effectiveViewport.rowHeight / 2);
      }
    }
    // 分隔线画在画布内，避免 CSS 边框挤压位图（box-sizing: border-box）。
    ctx.fillStyle = '#2a2f38';
    ctx.fillRect(KEYBOARD_WIDTH - 1, 0, 1, rollHeight);
  }, [rollHeight, dpr, effectiveViewport]);

  /** 视口纠偏：缩放/改窗口后把滚动位置夹回内容范围（只在变化时 dispatch）。 */
  useEffect(() => {
    if (!onActions) return;
    const clamped = clampViewport(effectiveViewport, content, PPQ);
    if (clamped === effectiveViewport) return;
    apply([
      {
        type: 'setViewport',
        viewport: { scrollTick: clamped.scrollTick, topMidi: clamped.topMidi },
      },
    ]);
  }, [apply, onActions, effectiveViewport, content]);

  /**
   * 跟随播放头：只在“播放头移动”后检查是否需要滚动，不做逐帧居中；
   * 用户在暂停状态下滚动视口时不会被拉回去（否则横向滚动看起来像失灵）。
   */
  const followedTickRef = useRef<number | null>(null);
  useEffect(() => {
    if (!onActions || !followPlayhead || playheadTick === null) {
      followedTickRef.current = null;
      return;
    }
    if (followedTickRef.current === playheadTick) return;
    followedTickRef.current = playheadTick;
    const next = clampViewport(
      ensureTickVisible(effectiveViewport, playheadTick, PPQ),
      content,
      PPQ,
    );
    if (next.scrollTick === effectiveViewport.scrollTick) return;
    apply([{ type: 'setViewport', viewport: { scrollTick: next.scrollTick } }]);
  }, [apply, onActions, followPlayhead, playheadTick, effectiveViewport, content]);

  /** “适应窗口”：由外层自增 fitRequest 触发。 */
  const lastFitRef = useRef(fitRequest ?? 0);
  useEffect(() => {
    if (!onActions || !fitRequest || fitRequest === lastFitRef.current) return;
    lastFitRef.current = fitRequest;
    const pxPerBeat = fitPxPerBeat(content, rollWidth, PPQ);
    if (pxPerBeat > 0) apply([{ type: 'setViewport', viewport: { pxPerBeat, scrollTick: 0 } }]);
  }, [apply, onActions, fitRequest, content, rollWidth]);

  /**
   * 滚轮/触控板：rAF 合并累积 delta 后再 dispatch，
   * 触控板一次手势可能每秒触发上百个事件，逐事件重绘会掉帧。
   */
  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper || !onActions) return;
    let frame: number | null = null;
    let pending = emptyWheelState();

    const flush = () => {
      frame = null;
      const canvas = rollCanvasRef.current;
      const accumulated = pending;
      pending = emptyWheelState();
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = Math.min(Math.max(accumulated.clientX - rect.left, 0), rect.width || 1);
      const y = Math.min(Math.max(accumulated.clientY - rect.top, 0), rect.height || 1);
      const patch = wheelViewport({
        deltaX: accumulated.deltaX,
        deltaY: accumulated.deltaY,
        deltaMode: accumulated.deltaMode,
        shiftKey: accumulated.shiftKey,
        ctrlKey: accumulated.ctrlKey,
        altKey: accumulated.altKey,
        metaKey: accumulated.metaKey,
        x,
        y,
        viewport: viewportRef.current,
        content: contentRef.current,
        ppq: PPQ,
      });
      if (patch) apply([{ type: 'setViewport', viewport: patch }]);
    };

    const onWheel = (event: WheelEvent) => {
      if (isEditableTarget(event.target)) return;
      // 阻止页面滚动与 Ctrl+滚轮触发浏览器缩放。
      event.preventDefault();
      pending.deltaX += event.deltaX;
      pending.deltaY += event.deltaY;
      pending.deltaMode = event.deltaMode;
      pending.shiftKey = event.shiftKey;
      pending.ctrlKey = event.ctrlKey;
      pending.altKey = event.altKey;
      pending.metaKey = event.metaKey;
      pending.clientX = event.clientX;
      pending.clientY = event.clientY;
      if (frame === null) frame = requestAnimationFrame(flush);
    };

    wrapper.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      wrapper.removeEventListener('wheel', onWheel);
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [apply, onActions]);

  const interactionEnv = (): InteractionEnv => ({
    notes: project.notes,
    viewport: effectiveViewport,
    selection,
    snap,
    // 曲线编辑交互只在单选时启用；多选时保持普通的音符选择/拖动。
    curveMode: curveEditNoteId !== null,
  });

  const toInput = (event: React.PointerEvent<HTMLCanvasElement>): PointerInput => {
    const rect = event.currentTarget.getBoundingClientRect();
    return pointerInput(event, rect, effectiveViewport, PPQ);
  };

  /** 悬停光标：音符 body 可移动、边缘可缩放、空白可双击新建（不触发 React 渲染）。 */
  const updateCursor = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = rollCanvasRef.current;
    if (!canvas || event.currentTarget !== canvas) return;
    const current = dragRef.current;
    if (current.kind === 'pan') {
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (current.kind === 'marquee') {
      canvas.style.cursor = 'crosshair';
      return;
    }
    const input = toInput(event);
    if (curveEditNoteId) {
      const curveNote = project.notes.find((note) => note.id === curveEditNoteId);
      if (curveNote && hitCurvePoint(input, curveNote, effectiveViewport, PPQ) !== null) {
        canvas.style.cursor = 'ns-resize';
        return;
      }
    }
    const hit = hitTest({ x: input.x, y: input.y }, project.notes, effectiveViewport, {
      ppq: PPQ,
      snap,
      selection,
    });
    canvas.style.cursor =
      hit.kind === 'note'
        ? hit.zone === 'body'
          ? 'move'
          : 'ew-resize'
        : hit.kind === 'empty'
          ? 'crosshair'
          : 'default';
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onActions) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const result = onPointerDown(toInput(event), interactionEnv());
    dragRef.current = result.state;
    setDrag(result.state);
    updateCursor(event);
    apply(result.actions);
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onActions) return;
    if (dragRef.current.kind === 'idle') {
      updateCursor(event);
      return;
    }
    const result = onPointerMove(toInput(event), interactionEnv(), dragRef.current);
    dragRef.current = result.state;
    setDrag(result.state);
    updateCursor(event);
    apply(result.actions);
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onActions) return;
    const result = onPointerUp(toInput(event), interactionEnv(), dragRef.current);
    dragRef.current = result.state;
    setDrag(result.state);
    apply(result.actions);
    updateCursor(event);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const cancelDrag = useCallback(() => {
    if (dragRef.current.kind === 'idle') return;
    apply(cancelInteraction(dragRef.current));
    dragRef.current = IDLE;
    setDrag(IDLE);
  }, [apply]);

  const handleDoubleClick = (event: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onActions) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const input = pointerInput(
      {
        clientX: event.clientX,
        clientY: event.clientY,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        button: 0,
      },
      rect,
      effectiveViewport,
      PPQ,
    );
    const result = onDoubleClick(input, interactionEnv());
    if (!result) return;
    if (result.kind === 'create') {
      apply([{ type: 'createNote', note: result.note }]);
      return;
    }
    if (result.kind === 'edit-lyric') {
      openLyricEditor(result.id);
      return;
    }
    apply([
      { type: 'beginTransaction', label: result.label },
      { type: 'changeNotes', label: result.label, changes: result.changes },
      { type: 'commitTransaction' },
    ]);
  };

  const handleRulerPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!onActions) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const rect = event.currentTarget.getBoundingClientRect();
    const input = pointerInput(event, rect, effectiveViewport, PPQ);
    const result = onRulerPointerDown(input, interactionEnv());
    dragRef.current = result.state;
    setDrag(result.state);
    apply(result.actions);
  };

  const openLyricEditor = useCallback(
    (id: string) => {
      apply([{ type: 'select', ids: [id] }]);
      setEditingId(id);
    },
    [apply],
  );

  const commitLyric = (lyric: string, move: 'next' | 'stay') => {
    const note = project.notes.find((candidate) => candidate.id === editingId);
    setEditingId(null);
    if (!note) return;
    if (lyric !== note.lyric) {
      apply([{ type: 'changeNotes', label: '编辑歌词', changes: [{ id: note.id, lyric }] }]);
    }
    if (move === 'next') {
      const index = project.notes.findIndex((candidate) => candidate.id === note.id);
      const next = project.notes[index + 1];
      if (next) openLyricEditor(next.id);
    }
  };

  useEffect(() => {
    if (!lyricEditRequest) return;
    if (!project.notes.some((note) => note.id === lyricEditRequest.noteId)) return;
    openLyricEditor(lyricEditRequest.noteId);
    // 只在请求对象变化时触发一次；项目内容变化不应重开输入层。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lyricEditRequest]);

  useEffect(() => {
    if (!onActions) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // 空格是“播放/停止”，平移只保留中键拖拽。
      if (event.key === 'Escape') cancelDrag();
      if (event.key === 'Enter' && editingId === null) {
        const target = event.target as HTMLElement | null;
        const tag = target?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return;
        if (selection.length === 1) {
          event.preventDefault();
          openLyricEditor(selection[0] as string);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onActions, cancelDrag, editingId, openLyricEditor, selection]);

  const editingNote = editingId ? project.notes.find((note) => note.id === editingId) : undefined;
  const visibleCount = visibleNotes(project, effectiveViewport, PPQ).length;
  const pageTicks = visibleTicks(effectiveViewport, PPQ);
  const midiRows = effectiveViewport.height / effectiveViewport.rowHeight;
  const { maxTopMidi } = verticalRange(effectiveViewport);

  return (
    <div
      className={className ? `roll ${className}` : 'roll'}
      ref={wrapperRef}
      style={{
        ['--roll-keyboard-width' as string]: `${KEYBOARD_WIDTH}px`,
        ['--roll-ruler-height' as string]: `${RULER_HEIGHT}px`,
        ['--roll-scrollbar-size' as string]: `${SCROLLBAR_SIZE}px`,
      }}
    >
      <canvas
        ref={keyboardCanvasRef}
        className="roll__keyboard"
        style={{ width: KEYBOARD_WIDTH, height: rollHeight }}
        aria-hidden="true"
      />
      <canvas
        ref={rulerCanvasRef}
        className="roll__ruler"
        style={{ width: rollWidth, height: RULER_HEIGHT }}
        onPointerDown={handleRulerPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        data-testid="piano-roll-ruler"
        aria-hidden="true"
      />
      {editingNote ? (
        <LyricOverlay
          key={editingNote.id}
          note={editingNote}
          offset={{ x: KEYBOARD_WIDTH, y: RULER_HEIGHT }}
          rect={noteRect(editingNote, effectiveViewport, PPQ)}
          onCommit={commitLyric}
          onCancel={() => setEditingId(null)}
        />
      ) : null}
      <canvas
        ref={rollCanvasRef}
        id={canvasId}
        className="roll__canvas"
        style={{ width: rollWidth, height: rollHeight }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={cancelDrag}
        onDoubleClick={handleDoubleClick}
        role="img"
        aria-label={`${strings.roll.label}：${project.notes.length} 个音符，当前可见 ${visibleCount} 个。${strings.roll.hint}${curveAriaHint ? ` ${curveAriaHint}` : ''}`}
        data-testid="piano-roll-canvas"
      />
      <ScrollBar
        orientation="vertical"
        total={TOTAL_MIDI_ROWS}
        page={midiRows}
        value={maxTopMidi - effectiveViewport.topMidi}
        track={rollHeight}
        label={strings.roll.scrollVertical}
        controls={canvasId}
        onChange={(value) =>
          apply([{ type: 'setViewport', viewport: { topMidi: maxTopMidi - value } }])
        }
        testId="piano-roll-vscroll"
      />
      <ScrollBar
        orientation="horizontal"
        total={content}
        page={pageTicks}
        value={effectiveViewport.scrollTick}
        track={rollWidth}
        label={strings.roll.scrollHorizontal}
        controls={canvasId}
        onChange={(value) => apply([{ type: 'setViewport', viewport: { scrollTick: value } }])}
        testId="piano-roll-hscroll"
      />
    </div>
  );
}

/** 框选预览矩形（CSS px）；其它拖拽状态不画预览。 */
function marqueeRect(
  drag: DragState,
  viewport: RollViewport,
): { x0: number; y0: number; x1: number; y1: number } | undefined {
  if (drag.kind !== 'marquee') return undefined;
  const x0 = tickToX(drag.anchorTick, viewport, PPQ);
  const y0 = midiToY(drag.anchorMidi, viewport) + viewport.rowHeight / 2;
  const x1 = tickToX(drag.currentTick, viewport, PPQ);
  const y1 = midiToY(drag.currentMidi, viewport) + viewport.rowHeight / 2;
  return { x0, y0, x1, y1 };
}
