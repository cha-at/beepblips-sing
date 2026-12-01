import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppSession } from '../../app/session';
import { firstUstFile, readFileBytes } from '../../app/readFile';
import type { ImportUstResult } from '../../domain/ust/importUst';
import { secondsAtTick } from '../../domain/time/tempoMap';
import { useEditorState } from '../../store/hooks';
import { countBySeverity } from '../../store/warnings';
import { strings } from '../../ui/strings';
import { formatDuration } from '../../ui/format';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { Transport } from './Transport';
import { Inspector } from './Inspector';
import { StatusBar } from './StatusBar';
import { UstImportDialog } from '../dialogs/UstImportDialog';
import { PianoRoll } from './PianoRoll';
import { createRollActionHandler } from '../../app/rollActions';
import { applyNoteChanges } from '../../domain/project/mutations';
import { VelocityLane } from './VelocityLane';
import { BatchLyricsDialog } from '../dialogs/BatchLyricsDialog';
import { NoteListDialog } from '../dialogs/NoteListDialog';
import { ExportWavDialog, type ExportOptions } from '../dialogs/ExportWavDialog';
import { RenderClient } from '../../audio/renderClient';
import { AudioEngine } from '../../audio/audioEngine';
import { AudioSession } from '../../audio/audioSession';
import { formatAudioError } from '../../audio/engineErrors';
import { getEngine } from '../../engine';
import { wavFileName } from '../../domain/project/projectFile';
import { VoicebankLibraryDialog } from '../dialogs/VoicebankLibraryDialog';
import { VoicebankLibrary } from '../../domain/voicebank/library';
import { resolveVoice } from '../../domain/voicebank/resolveVoice';
import { VoicebankStore } from '../../persistence/voicebanks';
import { serializeVoicebank, voicebankFileName } from '../../domain/voicebank/file';
import { parseVoicebankBytes } from '../../domain/voicebank/validate';
import { isBuiltinBarcode } from '../../domain/voicebank/slug';
import { VoiceEditorDialog } from '../dialogs/VoiceEditorDialog';
import { ConfirmDialog } from '../dialogs/ConfirmDialog';
import { DiagnosticsDialog } from '../dialogs/DiagnosticsDialog';
import { HelpDialog } from '../dialogs/HelpDialog';
import { parseProjectBytes, serializeProject } from '../../domain/project/projectFile';
import type { Voicebank } from '../../domain/voicebank/types';
import { executeShortcut, type ClipboardBuffer } from '../../app/keyboard';
import { resolveShortcut } from '../../domain/roll/shortcuts';
import { deleteNotes, insertNote } from '../../domain/project/mutations';
import { createExampleProject } from '../../domain/project/example';
import { createDefaultProject } from '../../domain/project/defaults';
import { projectFileName } from '../../domain/project/projectFile';
import { withTitle } from '../../domain/project/settings';
import { zoomPercent } from '../../ui/labels';

export interface EditorShellProps {
  /** 测试注入的会话；不传则由外壳创建并负责释放。 */
  session?: AppSession;
  /** 关闭启动时的自动恢复（组件测试用）。 */
  autoRestore?: boolean;
}

interface PendingImport {
  fileName: string;
  bytes: Uint8Array;
}

export function EditorShell({ session: injected, autoRestore = true }: EditorShellProps = {}) {
  const [session] = useState(() => injected ?? new AppSession());
  const editorStore = session.store;
  const state = useEditorState(session.store);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [readonlyReport, setReadonlyReport] = useState<ImportUstResult | null>(null);
  const [batchOpen, setBatchOpen] = useState(false);
  const [noteListOpen, setNoteListOpen] = useState(false);
  const [lyricEditRequest, setLyricEditRequest] = useState<{ noteId: string } | null>(null);
  const [notice, setNoticeState] = useState<{ text: string; tone: 'info' | 'warn' } | null>(null);
  const showNotice = useCallback(
    (text: string, tone: 'info' | 'warn' = 'warn') => setNoticeState({ text, tone }),
    [],
  );
  const clipboardRef = useRef<ClipboardBuffer>({ notes: [] });
  const audioRef = useRef<{
    client: RenderClient;
    engine: AudioEngine;
    session: AudioSession;
  } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [audioPosition, setAudioPosition] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [audioStale, setAudioStale] = useState(false);
  const [library] = useState(
    () =>
      new VoicebankLibrary({
        store: typeof indexedDB === 'undefined' ? null : new VoicebankStore(),
      }),
  );
  const [libraryVersion, setLibraryVersion] = useState(0);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [editorSource, setEditorSource] = useState<Voicebank | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | null
    | { kind: 'new' }
    | { kind: 'open'; bytes: Uint8Array; fileName: string }
    | { kind: 'restore' }
  >(null);
  const projectInputRef = useRef<HTMLInputElement>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [fitRequest, setFitRequest] = useState(0);
  const voicebankInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void library.loadCustoms().then(() => setLibraryVersion((version) => version + 1));
  }, [library]);

  const getAudio = () => {
    if (!audioRef.current) {
      const client = new RenderClient();
      const engine = new AudioEngine();
      const session = new AudioSession({
        renderer: client,
        player: engine,
        getProject: () => editorStore.getState().project,
        getVoice: () => resolveVoice(library, editorStore.getState().project.voicebank).voice,
        getSettings: () => {
          const state = editorStore.getState();
          return {
            sampleRate: state.project.settings.sampleRate,
            normalize: state.project.settings.normalize,
            masterGain: state.project.settings.masterGain,
          };
        },
      });
      audioRef.current = { client, engine, session };
    }
    return audioRef.current;
  };
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (injected) return;
    return () => session.dispose();
  }, [session, injected]);

  useEffect(() => {
    if (!autoRestore) return;
    void session.restore().then((result) => {
      if (result.status === 'corrupt') {
        setBanner(strings.lifecycle.corruptAutosave);
      }
    });
  }, [session, autoRestore]);

  const handleSelectVoice = (barcode: string) => {
    editorStore.dispatch({
      type: 'updateProject',
      label: '切换音色',
      recipe: (current) => ({ ...current, voicebank: barcode }),
    });
    setLibraryOpen(false);
  };

  const handlePreviewVoice = async (barcode = project.voicebank) => {
    setAudioError(null);
    try {
      const audio = getAudio();
      audio.session.applyMasterGain(project.settings.masterGain);
      const entry = library.get(barcode);
      await audio.session.previewVoice(entry?.record.voice);
      setPlaying(true);
    } catch (error) {
      setAudioError(formatAudioError(error));
    }
  };

  const handlePreviewNote = async (noteId: string) => {
    setAudioError(null);
    try {
      const audio = getAudio();
      audio.session.applyMasterGain(project.settings.masterGain);
      const played = await audio.session.previewNote(noteId);
      if (played) setPlaying(true);
    } catch (error) {
      setAudioError(formatAudioError(error));
    }
  };

  const handleImportVoicebank = async (file: File) => {
    try {
      const bytes = await readFileBytes(file, 256 * 1024);
      const parsed = parseVoicebankBytes(bytes);
      if (!parsed.ok) {
        showNotice(
          strings.voicebank.importFailed.replace('{message}', parsed.errors[0]?.message ?? ''),
        );
        return;
      }
      const outcome = await library.importRecord(parsed.voicebank);
      setLibraryVersion((version) => version + 1);
      if (outcome.status === 'added' && outcome.entry) {
        showNotice(strings.voicebank.imported.replace('{name}', outcome.entry.record.name), 'info');
        return;
      }
      if (outcome.status === 'installed') {
        showNotice(strings.voicebank.importInstalled, 'info');
        return;
      }
      // 冲突：打开编辑器让用户就地改 barcode（建议后缀已预填）
      setEditorSource(parsed.voicebank);
      showNotice(
        strings.voicebank.importConflict.replace('{suggestion}', outcome.suggestion ?? ''),
      );
    } catch (error) {
      showNotice(String(error));
    }
  };
  const handleExportVoicebank = (barcode: string) => {
    const entry = library.get(barcode);
    if (!entry || entry.origin !== 'custom') return;
    const blob = new Blob([serializeVoicebank(entry.record)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = voicebankFileName(entry.record);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  /** “复制/编辑”打开音色编辑器（默认以副本形式另存为新 barcode）。 */
  const handleCopyVoice = (barcode: string) => {
    const entry = library.get(barcode);
    if (!entry) return;
    setEditorSource(entry.record);
    setLibraryOpen(false);
  };

  const handleDeleteVoice = async (barcode: string) => {
    if (isBuiltinBarcode(barcode)) return;
    await library.deleteCustom(barcode);
    setLibraryVersion((version) => version + 1);
  };
  const project = state.project;
  const engine = getEngine(project.settings.engine);
  const curveAvailable = engine.capabilities.pitchCurve && state.selection.length > 0;
  const curveDisabledReason = !engine.capabilities.pitchCurve
    ? strings.transport.curveUnavailableClassic
    : state.selection.length === 0
      ? strings.transport.curveUnavailableSelection
      : undefined;
  /** 多选时只能查看曲线，单选时才可拖动控制点。 */
  const curveHint =
    state.selection.length > 1 ? strings.transport.curveHintView : strings.transport.curveHint;

  useEffect(() => {
    if (state.curveMode && !curveAvailable) {
      editorStore.dispatch({ type: 'setCurveMode', enabled: false });
    }
  }, [state.curveMode, curveAvailable, editorStore]);

  const hasContent = project.notes.length > 0 || project.title !== '未命名工程';

  const downloadText = (text: string, fileName: string, type: string) => {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const handleNewProject = () => {
    if (hasContent) {
      setConfirmAction({ kind: 'new' });
      return;
    }
    editorStore.dispatch({
      type: 'replaceProject',
      project: createDefaultProject(),
      label: '新建工程',
    });
    editorStore.dispatch({ type: 'setSelection', ids: [] });
  };

  const handleOpenProjectFile = async (file: File) => {
    try {
      const bytes = await readFileBytes(file, 10 * 1024 * 1024);
      const parsed = parseProjectBytes(bytes);
      if (!parsed.ok) {
        showNotice(
          `${strings.lifecycle.openFailed}：${parsed.issues[0]?.path ?? ''} ${parsed.issues[0]?.message ?? ''}`,
        );
        return;
      }
      setConfirmAction({ kind: 'open', bytes, fileName: file.name });
    } catch (error) {
      showNotice(`${strings.lifecycle.openFailed}：${String(error)}`);
    }
  };

  /** 顶栏内联改名：成功返回 true；非法标题回退并提示，不写入工程。 */
  const handleRenameTitle = (title: string): boolean => {
    try {
      editorStore.dispatch({
        type: 'updateProject',
        label: '修改标题',
        recipe: (current) => withTitle(current, title),
      });
      setNoticeState(null);
      return true;
    } catch (error) {
      showNotice(error instanceof Error ? error.message : String(error));
      return false;
    }
  };

  const handleCopyBarcode = () => {
    const barcode = project.voicebank;
    const done = () => showNotice(strings.sidebar.copied.replace('{barcode}', barcode), 'info');
    const failed = () => showNotice(strings.sidebar.copyFailed);
    try {
      const clipboard = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
      if (!clipboard?.writeText) {
        failed();
        return;
      }
      void clipboard.writeText(barcode).then(done).catch(failed);
    } catch {
      failed();
    }
  };

  const handleZoom = (factor: number) =>
    editorStore.dispatch({
      type: 'setViewport',
      viewport: { pxPerBeat: state.viewport.pxPerBeat * factor },
    });

  const handleSaveProject = () => {
    try {
      const text = serializeProject(project);
      downloadText(text, projectFileName(project), 'application/json');
      showNotice(strings.lifecycle.saved, 'info');
    } catch (error) {
      showNotice(`${strings.lifecycle.saveFailed}：${String(error)}`);
    }
  };

  const handleConfirmLifecycle = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (!action) return;
    if (action.kind === 'restore') {
      const restored = await session.restoreBackup();
      if (restored) showNotice(strings.lifecycle.restoreDone, 'info');
      else showNotice(strings.lifecycle.restoreEmpty);
      return;
    }
    await session.backupCurrent();
    if (action.kind === 'new') {
      editorStore.dispatch({
        type: 'replaceProject',
        project: createDefaultProject(),
        label: '新建工程',
      });
      editorStore.dispatch({ type: 'setSelection', ids: [] });
      setNoticeState(null);
      return;
    }
    const parsed = parseProjectBytes(action.bytes);
    if (!parsed.ok) {
      showNotice(`${strings.lifecycle.openFailed}：${parsed.issues[0]?.message ?? ''}`);
      return;
    }
    editorStore.dispatch({
      type: 'replaceProject',
      project: parsed.project,
      label: '打开工程',
    });
    editorStore.dispatch({ type: 'setSelection', ids: [] });
    if (parsed.warnings.some((warning) => warning.code === 'PROJECT_ENGINE_DEFAULTED')) {
      showNotice(strings.lifecycle.engineDefaulted, 'info');
    } else {
      setNoticeState(null);
    }
  };

  const resolvedVoice = library.resolve(project.voicebank);

  useEffect(() => {
    const resolved = library.resolve(editorStore.getState().project.voicebank);
    editorStore.dispatch({
      type: 'setVoice',
      voiceName: resolved.entry?.record.name ?? null,
      missingVoice: resolved.missing,
    });
  }, [library, libraryVersion, project.voicebank, editorStore]);
  const canPlay = project.notes.length > 0;

  const handlePlay = async () => {
    setAudioBusy(true);
    setAudioError(null);
    try {
      const audio = getAudio();
      await audio.session.play(
        state.playheadTick,
        state.loopEnabled && state.loop ? state.loop : null,
      );
      setPlaying(true);
      setAudioStale(false);
    } catch (error) {
      setAudioError(formatAudioError(error));
    } finally {
      setAudioBusy(false);
    }
  };

  const handleStop = () => {
    audioRef.current?.session.stop();
    setPlaying(false);
  };

  const handleExport = async (options: ExportOptions) => {
    const audio = getAudio();
    const loop = state.loop;
    const bytes = await audio.session.exportWav({
      sampleRate: options.sampleRate,
      normalize: options.normalize,
      ...(options.range === 'loop' && loop ? { range: loop } : {}),
    });
    const blob = new Blob([bytes as BlobPart], { type: 'audio/wav' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = wavFileName(project);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    setExportOpen(false);
  };

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio) {
        const position = audio.session.positionTick();
        setAudioPosition(audio.engine.getPositionSec());
        editorStore.dispatch({ type: 'setPlayhead', tick: Math.round(position) });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, editorStore]);

  // 工程/音色/设置变化 → 标记缓存陈旧（主增益除外，由 session 处理）。
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.session.invalidate();
    if (audio.session.isStale) setAudioStale(true);
  }, [project, state.voiceName]);

  useEffect(() => {
    audioRef.current?.session.applyMasterGain(project.settings.masterGain);
  }, [project.settings.masterGain]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const command = resolveShortcut(
        {
          key: event.key,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey,
          target: event.target as HTMLElement | null,
          isComposing: event.isComposing,
        },
        { snap: session.store.getState().snap },
      );
      if (!command) {
        if (event.key === '?' && !event.ctrlKey && !event.metaKey) {
          const target = event.target as HTMLElement | null;
          const tag = target?.tagName;
          if (tag !== 'INPUT' && tag !== 'TEXTAREA' && !target?.isContentEditable) {
            event.preventDefault();
            setHelpOpen(true);
          }
        }
        return;
      }
      const needsPreventDefault = command.type !== 'play';
      if (needsPreventDefault) event.preventDefault();
      executeShortcut(session.store, command, clipboardRef.current, {
        onPaste: (result) => {
          if (result.skipped > 0)
            showNotice(
              strings.lifecycle.pasteNotice
                .replace('{pasted}', String(result.pasted))
                .replace('{skipped}', String(result.skipped)),
            );
          else setNoticeState(null);
        },
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [session.store, showNotice]);
  const handleRollActions = useMemo(() => createRollActionHandler(session.store), [session.store]);
  const durationSeconds = secondsAtTick(project.endTick, project.tempoMap, project.ppq);
  const counts = countBySeverity(state.warnings);

  const openFile = async (file: File) => {
    try {
      const bytes = await readFileBytes(file);
      setFileError(null);
      setPendingImport({ fileName: file.name, bytes });
    } catch (error) {
      setFileError(error instanceof Error ? error.message : String(error));
    }
  };

  const handleConfirmImport = async (result: ImportUstResult) => {
    const { backupOk } = await session.applyImport(result);
    setPendingImport(null);
    setBanner(backupOk ? null : strings.lifecycle.backupFailed);
  };

  return (
    <div
      className={dragging ? 'shell shell--dragging' : 'shell'}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget === event.target) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        const file = firstUstFile(event.dataTransfer);
        if (file) void openFile(file);
      }}
    >
      <Header
        projectTitle={project.title}
        saveState={state.saveState}
        saveError={state.saveError}
        onRenameTitle={handleRenameTitle}
        onImportUst={() => inputRef.current?.click()}
        canImportUst={pendingImport === null}
        onShowNoteList={() => setNoteListOpen(true)}
        onNewProject={handleNewProject}
        onOpenProject={() => projectInputRef.current?.click()}
        onSaveProject={handleSaveProject}
        onRestoreBackup={() => setConfirmAction({ kind: 'restore' })}
        onShowHelp={() => setHelpOpen(true)}
        onExportWav={() => setExportOpen(true)}
        {...(session.lastImport
          ? { onShowLastReport: () => setReadonlyReport(session.lastImport) }
          : {})}
      />
      <input
        ref={inputRef}
        type="file"
        accept=".ust,text/plain"
        className="visually-hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void openFile(file);
        }}
      />

      <input
        ref={projectInputRef}
        type="file"
        accept=".bbsong,application/json"
        className="visually-hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handleOpenProjectFile(file);
        }}
      />

      <input
        ref={voicebankInputRef}
        type="file"
        accept=".bbvb,application/json"
        className="visually-hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void handleImportVoicebank(file);
        }}
      />

      <p className="narrow-notice" role="note">
        {strings.a11y.narrowNotice}
      </p>

      <Sidebar
        project={project}
        voiceName={state.voiceName}
        playheadTick={state.playheadTick}
        voiceEntry={resolvedVoice.entry}
        missingVoice={resolvedVoice.missing}
        onPreviewVoice={() => void handlePreviewVoice()}
        onOpenLibrary={() => setLibraryOpen(true)}
        onCopyBarcode={handleCopyBarcode}
        onChange={(recipe, label) =>
          session.store.dispatch({ type: 'updateProject', label, recipe })
        }
      />

      <main className="shell__main" aria-label={strings.a11y.mainRegion}>
        <Transport
          playing={playing}
          busy={audioBusy}
          canPlay={canPlay}
          positionSec={audioPosition}
          durationSec={secondsAtTick(project.endTick, project.tempoMap, project.ppq)}
          loopEnabled={state.loopEnabled}
          followPlayhead={state.followPlayhead}
          error={audioError}
          onPlay={() => void handlePlay()}
          onStop={handleStop}
          onToggleLoop={() => editorStore.dispatch({ type: 'toggleLoop' })}
          onToggleFollow={() =>
            editorStore.dispatch({ type: 'setFollowPlayhead', enabled: !state.followPlayhead })
          }
          onHome={() => editorStore.dispatch({ type: 'setPlayhead', tick: 0 })}
          curveMode={state.curveMode}
          curveAvailable={curveAvailable}
          curveDisabledReason={curveDisabledReason}
          curveHint={curveHint}
          onToggleCurveMode={() =>
            editorStore.dispatch({ type: 'setCurveMode', enabled: !state.curveMode })
          }
          snap={state.snap}
          onSnapChange={(snap) => editorStore.dispatch({ type: 'setSnap', snap })}
          zoomPercent={zoomPercent(state.viewport.pxPerBeat)}
          onZoomOut={() => handleZoom(0.8)}
          onZoomIn={() => handleZoom(1.25)}
          onZoomFit={() => setFitRequest((request) => request + 1)}
        />
        {fileError ? (
          <p className="banner banner--error" role="alert">
            <span className="warn-icon" data-severity="error" aria-hidden="true">
              !
            </span>{' '}
            {strings.importUst.loadFailed}: {fileError}
          </p>
        ) : null}
        {resolvedVoice.missing ? (
          <p className="banner banner--warn" role="status">
            <span className="warn-icon" data-severity="warning" aria-hidden="true">
              !
            </span>{' '}
            {strings.voicebank.missingHint.replace('{barcode}', resolvedVoice.missing)}{' '}
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => voicebankInputRef.current?.click()}
            >
              {strings.voicebank.import}
            </button>
          </p>
        ) : null}
        {state.saveState === 'error' ? (
          <p className="banner banner--error" role="alert">
            <span className="warn-icon" data-severity="error" aria-hidden="true">
              !
            </span>{' '}
            {strings.diagnostics.saveError}
            {state.saveError ? `：${state.saveError}` : ''}{' '}
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => setDiagnosticsOpen(true)}
            >
              {strings.diagnostics.details}
            </button>
          </p>
        ) : null}
        {audioStale ? (
          <p className="banner banner--warn" role="status">
            <span className="warn-icon" data-severity="warning" aria-hidden="true">
              !
            </span>{' '}
            {strings.transport.audioStale}
          </p>
        ) : null}
        {notice ? (
          <p
            className={notice.tone === 'info' ? 'banner banner--info' : 'banner banner--warn'}
            role="status"
          >
            <span
              className="warn-icon"
              data-severity={notice.tone === 'info' ? 'info' : 'warning'}
              aria-hidden="true"
            >
              {notice.tone === 'info' ? 'i' : '!'}
            </span>{' '}
            {notice.text}
          </p>
        ) : null}
        {banner ? (
          <p className="banner banner--warn" role="status">
            <span className="warn-icon" data-severity="warning" aria-hidden="true">
              !
            </span>{' '}
            {banner}
          </p>
        ) : null}
        <div className="roll-area" role="region" aria-label={strings.roll.label}>
          {project.notes.length === 0 ? (
            <div className="empty-state">
              <h1 className="empty-state__title">{strings.empty.title}</h1>
              <p className="empty-state__body">{strings.empty.body}</p>
              <div className="empty-state__actions">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    const note = {
                      id: `n-${Date.now().toString(36)}`,
                      start: state.playheadTick,
                      length: 480,
                      midi: 60,
                      lyric: 'a',
                      velocity: 1,
                    };
                    session.store.dispatch({
                      type: 'updateProject',
                      label: '添加音符',
                      recipe: (current) => insertNote(current, note) ?? current,
                    });
                    session.store.dispatch({ type: 'setSelection', ids: [note.id] });
                  }}
                >
                  {strings.empty.addNote}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() =>
                    session.store.dispatch({
                      type: 'replaceProject',
                      project: createExampleProject(),
                      label: '载入示例工程',
                    })
                  }
                >
                  {strings.empty.loadExample}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost"
                  onClick={() => inputRef.current?.click()}
                >
                  {strings.empty.importUst}
                </button>
              </div>
            </div>
          ) : (
            <PianoRoll
              project={project}
              selection={state.selection}
              viewport={{
                ...state.viewport,
                width: 0,
                height: 0,
              }}
              playheadTick={state.playheadTick}
              onActions={handleRollActions}
              lyricEditRequest={lyricEditRequest}
              snap={state.snap}
              followPlayhead={state.followPlayhead}
              loop={state.loop}
              loopEnabled={state.loopEnabled}
              fitRequest={fitRequest}
              curveMode={state.curveMode}
              warningNoteIds={state.warnings
                .filter((warning) => warning.severity !== 'info' && warning.noteId)
                .map((warning) => warning.noteId as string)}
            />
          )}
        </div>
        {project.notes.length > 0 ? (
          <VelocityLane
            project={project}
            viewport={{ ...state.viewport, width: 0, height: 0 }}
            selection={state.selection}
            onVelocityChange={(noteId, velocity, phase) => {
              const store = session.store;
              if (phase === 'start') store.beginTransaction('调整力度');
              store.dispatch({
                type: 'updateProject',
                label: '调整力度',
                recipe: (current) => applyNoteChanges(current, [{ id: noteId, velocity }]),
              });
              if (phase === 'end') store.commitTransaction();
            }}
          />
        ) : null}
      </main>

      <Inspector
        project={project}
        selection={state.selection}
        warnings={state.warnings}
        onBatchLyrics={() => setBatchOpen(true)}
        onPreviewNote={(noteId) => void handlePreviewNote(noteId)}
        onChangeNote={(change) =>
          session.store.dispatch({
            type: 'updateProject',
            label: '编辑音符',
            recipe: (current) => applyNoteChanges(current, [change]),
          })
        }
      />
      <StatusBar
        onOpenDiagnostics={() => setDiagnosticsOpen(true)}
        noteCount={project.notes.length}
        durationLabel={formatDuration(durationSeconds)}
        problemCount={counts.problems}
        voicebank={project.voicebank}
        engine={project.settings.engine}
        saveState={state.saveState}
      />

      {helpOpen ? <HelpDialog onClose={() => setHelpOpen(false)} /> : null}

      {diagnosticsOpen ? (
        <DiagnosticsDialog
          warnings={state.warnings}
          saveError={state.saveError}
          onClose={() => setDiagnosticsOpen(false)}
        />
      ) : null}

      {confirmAction ? (
        <ConfirmDialog
          title={
            confirmAction.kind === 'new'
              ? strings.lifecycle.newTitle
              : confirmAction.kind === 'open'
                ? strings.lifecycle.openTitle
                : strings.lifecycle.restoreTitle
          }
          message={
            confirmAction.kind === 'new'
              ? strings.lifecycle.newMessage
              : confirmAction.kind === 'open'
                ? strings.lifecycle.openMessage
                : strings.lifecycle.restoreMessage
          }
          confirmLabel={
            confirmAction.kind === 'new'
              ? strings.lifecycle.newConfirm
              : confirmAction.kind === 'open'
                ? strings.lifecycle.openConfirm
                : strings.lifecycle.restoreConfirm
          }
          danger={confirmAction.kind !== 'restore'}
          onConfirm={() => void handleConfirmLifecycle()}
          onCancel={() => setConfirmAction(null)}
        />
      ) : null}

      {libraryOpen ? (
        <VoicebankLibraryDialog
          entries={library.entries}
          currentBarcode={project.voicebank}
          missingBarcode={resolvedVoice.missing}
          onSelect={handleSelectVoice}
          onPreview={(barcode) => void handlePreviewVoice(barcode)}
          onCopy={(barcode) => void handleCopyVoice(barcode)}
          onExport={handleExportVoicebank}
          onDelete={(barcode) => void handleDeleteVoice(barcode)}
          onImport={() => voicebankInputRef.current?.click()}
          onClose={() => setLibraryOpen(false)}
        />
      ) : null}

      {editorSource ? (
        <VoiceEditorDialog
          source={editorSource}
          suggestedBarcode={library.suggest(editorSource.barcode)}
          onCancel={() => setEditorSource(null)}
          onPreview={(voice) => {
            const audio = getAudio();
            audio.session.applyMasterGain(project.settings.masterGain);
            void audio.session
              .previewVoice(voice)
              .then(() => setPlaying(true))
              .catch(() => {});
          }}
          onSave={async (record) => {
            const outcome = await library.importRecord(record);
            setLibraryVersion((version) => version + 1);
            if (outcome.status === 'added' && outcome.entry) {
              editorStore.dispatch({
                type: 'updateProject',
                label: '切换音色',
                recipe: (current) => ({ ...current, voicebank: outcome.entry!.record.barcode }),
              });
              showNotice(
                `已保存音色 ${outcome.entry.record.name}（${outcome.entry.record.barcode}）`,
                'info',
              );
              setEditorSource(null);
              return;
            }
            showNotice(
              outcome.message ??
                (outcome.status === 'conflict'
                  ? strings.voicebank.importConflict.replace(
                      '{suggestion}',
                      outcome.suggestion ?? '',
                    )
                  : strings.voicebank.importInstalled),
            );
          }}
        />
      ) : null}

      {exportOpen ? (
        <ExportWavDialog
          project={project}
          warnings={state.warnings}
          hasLoop={state.loop !== null}
          missingVoice={state.missingVoice}
          onCancel={() => setExportOpen(false)}
          onExport={handleExport}
        />
      ) : null}

      {noteListOpen ? (
        <NoteListDialog
          project={project}
          selection={state.selection}
          warnings={state.warnings}
          onSelect={(ids) => session.store.dispatch({ type: 'setSelection', ids })}
          onDelete={(ids) => {
            session.store.dispatch({
              type: 'updateProject',
              label: '删除音符',
              recipe: (current) => deleteNotes(current, new Set(ids)),
            });
            session.store.dispatch({
              type: 'setSelection',
              ids: state.selection.filter((id) => !ids.includes(id)),
            });
          }}
          onAdd={() => {
            const note = {
              id: `n-${Date.now().toString(36)}`,
              start: state.playheadTick,
              length: 480,
              midi: 60,
              lyric: 'a',
              velocity: 1,
            };
            session.store.dispatch({
              type: 'updateProject',
              label: '添加音符',
              recipe: (current) => insertNote(current, note) ?? current,
            });
            session.store.dispatch({ type: 'setSelection', ids: [note.id] });
          }}
          onEditLyric={(id) => {
            session.store.dispatch({ type: 'setSelection', ids: [id] });
            setNoteListOpen(false);
            setLyricEditRequest({ noteId: id });
          }}
          onClose={() => setNoteListOpen(false)}
        />
      ) : null}

      {batchOpen ? (
        <BatchLyricsDialog
          notes={[...project.notes]
            .filter((note) => state.selection.includes(note.id))
            .sort((a, b) => a.start - b.start)}
          onCancel={() => setBatchOpen(false)}
          onConfirm={(changes) => {
            session.store.dispatch({
              type: 'updateProject',
              label: '批量填词',
              recipe: (current) => applyNoteChanges(current, changes),
            });
            setBatchOpen(false);
          }}
        />
      ) : null}

      {readonlyReport ? (
        <UstImportDialog
          fileName={readonlyReport.report.fileName}
          bytes={new Uint8Array()}
          voicebank={readonlyReport.report.voicebank}
          engine={project.settings.engine}
          readonlyResult={readonlyReport}
          onCancel={() => setReadonlyReport(null)}
          onConfirm={() => setReadonlyReport(null)}
        />
      ) : null}

      {pendingImport ? (
        <UstImportDialog
          fileName={pendingImport.fileName}
          bytes={pendingImport.bytes}
          voicebank={project.voicebank}
          engine={project.settings.engine}
          onCancel={() => setPendingImport(null)}
          onConfirm={(result) => {
            void handleConfirmImport(result);
          }}
        />
      ) : null}
    </div>
  );
}
