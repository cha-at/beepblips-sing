import { useId } from 'react';
import { strings } from '../../ui/strings';
import { formatClockSeconds } from '../../ui/format';
import { SNAP_OPTIONS, snapLabel } from '../../ui/labels';
import { Icon } from '../ui/Icon';

export interface TransportProps {
  playing: boolean;
  busy: boolean;
  canPlay: boolean;
  positionSec: number;
  durationSec: number;
  loopEnabled: boolean;
  followPlayhead: boolean;
  error?: string | null;
  onPlay(): void;
  onStop(): void;
  onToggleLoop(): void;
  onToggleFollow(): void;
  onHome(): void;
  /** 吸附步长（tick）；与以下视图回调同时提供时才渲染视图分组。 */
  snap?: number;
  onSnapChange?: (snap: number) => void;
  zoomPercent?: number;
  onZoomOut?: () => void;
  onZoomIn?: () => void;
  onZoomFit?: () => void;
  /** 音高曲线编辑模式；同时提供 onToggleCurveMode 时渲染按钮。 */
  curveMode?: boolean;
  curveAvailable?: boolean;
  /** 不可用原因（用于 title/aria）。 */
  curveDisabledReason?: string;
  /** 可用时的提示（多选只读查看与单选编辑的提示不同）。 */
  curveHint?: string;
  onToggleCurveMode?: () => void;
}

/**
 * 运输条：播放控制 + 视图控制（吸附/缩放）+ 播放头时间。
 * 视图分组是可选的，未接线时组件仍可用（组件测试/其它宿主）。
 */
export function Transport({
  playing,
  busy,
  canPlay,
  positionSec,
  durationSec,
  loopEnabled,
  followPlayhead,
  error,
  onPlay,
  onStop,
  onToggleLoop,
  onToggleFollow,
  onHome,
  snap,
  onSnapChange,
  zoomPercent,
  onZoomOut,
  onZoomIn,
  onZoomFit,
  curveMode = false,
  curveAvailable = false,
  curveDisabledReason,
  curveHint,
  onToggleCurveMode,
}: TransportProps) {
  const snapId = useId();
  const showView = snap !== undefined && onSnapChange !== undefined && onZoomIn !== undefined;

  return (
    <div className="transport" role="toolbar" aria-label={strings.transport.toolbar}>
      <div className="transport__group" role="group" aria-label={strings.transport.playbackGroup}>
        <button
          type="button"
          className="btn btn--icon btn--ghost"
          onClick={onHome}
          aria-label={strings.transport.playheadHome}
          title={strings.transport.playheadHome}
        >
          <Icon name="skip-back" />
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={onPlay}
          disabled={!canPlay || busy || playing}
          aria-label={busy ? strings.transport.rendering : strings.transport.play}
          title={canPlay ? strings.transport.play : strings.transport.noSound}
        >
          <Icon name="play" />
        </button>
        <button
          type="button"
          className="btn btn--icon"
          onClick={onStop}
          disabled={!playing}
          aria-label={strings.transport.stop}
          title={strings.transport.stop}
        >
          <Icon name="stop" />
        </button>
      </div>

      <div className="transport__group" role="group" aria-label={strings.transport.loopGroup}>
        <button
          type="button"
          className="btn btn--icon btn--ghost"
          aria-pressed={loopEnabled}
          onClick={onToggleLoop}
          aria-label={strings.transport.loop}
          title={strings.transport.loopHint}
        >
          <Icon name="loop" />
        </button>
        <button
          type="button"
          className="btn btn--icon btn--ghost"
          aria-pressed={followPlayhead}
          onClick={onToggleFollow}
          aria-label={strings.transport.follow}
          title={strings.transport.followHint}
        >
          <Icon name="follow" />
        </button>
      </div>

      {onToggleCurveMode ? (
        <div className="transport__group" role="group" aria-label={strings.transport.curveMode}>
          <button
            type="button"
            className="btn btn--icon btn--ghost"
            aria-pressed={curveMode}
            disabled={!curveAvailable}
            onClick={onToggleCurveMode}
            aria-label={strings.transport.curveMode}
            title={
              curveAvailable
                ? (curveHint ?? strings.transport.curveHint)
                : (curveDisabledReason ?? strings.transport.curveUnavailableSelection)
            }
          >
            <Icon name="curve" />
          </button>
        </div>
      ) : null}

      {showView ? (
        <>
          <span className="transport__divider" aria-hidden="true" />
          <div
            className="transport__group transport__group--view"
            role="group"
            aria-label={strings.transport.viewGroup}
          >
            <label className="transport__label" htmlFor={snapId}>
              {strings.transport.snap}
            </label>
            <select
              id={snapId}
              className="transport__select"
              value={snap}
              aria-label={strings.transport.snap}
              onChange={(event) => onSnapChange(Number(event.target.value))}
            >
              {SNAP_OPTIONS.map((ticks) => (
                <option key={ticks} value={ticks}>
                  {snapLabel(ticks)}
                </option>
              ))}
            </select>
            {onZoomOut ? (
              <button
                type="button"
                className="btn btn--icon btn--ghost"
                onClick={onZoomOut}
                aria-label={strings.transport.zoomOut}
                title={strings.transport.zoomOut}
              >
                <Icon name="zoom-out" />
              </button>
            ) : null}
            {zoomPercent !== undefined ? (
              <span className="transport__zoom" title={strings.transport.zoomReadout}>
                {zoomPercent}%
              </span>
            ) : null}
            <button
              type="button"
              className="btn btn--icon btn--ghost"
              onClick={onZoomIn}
              aria-label={strings.transport.zoomIn}
              title={strings.transport.zoomIn}
            >
              <Icon name="zoom-in" />
            </button>
            {onZoomFit ? (
              <button
                type="button"
                className="btn btn--icon btn--ghost transport__fit"
                onClick={onZoomFit}
                aria-label={strings.transport.zoomFit}
                title={strings.transport.zoomFit}
              >
                <Icon name="fit" />
              </button>
            ) : null}
          </div>
        </>
      ) : null}

      <span className="transport__spacer" />
      {error ? (
        <span className="transport__error" role="alert">
          <span className="warn-icon" data-severity="error" aria-hidden="true">
            !
          </span>{' '}
          {error}
        </span>
      ) : null}
      <span className="transport__time" aria-label={strings.transport.position}>
        {formatClockSeconds(positionSec)} / {formatClockSeconds(durationSec)}
      </span>
    </div>
  );
}
