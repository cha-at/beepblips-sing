import type { Project } from '../../domain/project/types';
import {
  MAX_BPM,
  MIN_BPM,
  lastNoteEnd,
  withEndTick,
  withEngine,
  withLyricLanguage,
  withMasterGain,
  withNormalize,
  withSampleRate,
  withTempo,
  withTimeSignature,
  withoutTempo,
} from '../../domain/project/settings';
import { ENGINE_ORDER } from '../../engine';
import { formatPosition } from '../../domain/roll/geometry';
import { strings } from '../../ui/strings';
import { engineLabel, lyricLanguageLabel } from '../../ui/labels';
import { NumberInput } from '../ui/NumberInput';

export interface ProjectSettingsProps {
  project: Project;
  playheadTick: number;
  /** 提交一次设置变更（进入撤销历史）。 */
  onChange: (recipe: (project: Project) => Project, label: string) => void;
}

/** 工程设置：BPM/tempo map、拍号、endTick、采样率、归一化、主增益、歌词语言。 */
export function ProjectSettings({ project, playheadTick, onChange }: ProjectSettingsProps) {
  const baseTempo = project.tempoMap[0]?.bpm ?? 120;
  const extraTempos = project.tempoMap.filter((event) => event.tick !== 0);
  const numerator = project.timeSignature.numerator;

  return (
    <div className="settings">
      <div className="inspector__field">
        <label className="inspector__label" htmlFor="setting-engine">
          {strings.projectSettings.engine}
        </label>
        <select
          id="setting-engine"
          value={project.settings.engine}
          onChange={(event) => {
            const engine = event.target.value as Project['settings']['engine'];
            onChange((current) => withEngine(current, engine), '切换合成引擎');
          }}
        >
          {ENGINE_ORDER.map((engine) => (
            <option key={engine} value={engine}>
              {engineLabel(engine)}
            </option>
          ))}
        </select>
        <span className="inspector__hint">{strings.projectSettings.engineHint}</span>
      </div>

      <NumberInput
        label={strings.projectSettings.tempo}
        value={Math.round(baseTempo)}
        min={MIN_BPM}
        max={MAX_BPM}
        hint={formatPosition(0, numerator)}
        onCommit={(bpm) => onChange((current) => withTempo(current, 0, bpm), '修改 BPM')}
      />

      {extraTempos.length > 0 ? (
        <ul className="settings__tempo-list" aria-label={strings.projectSettings.tempoMarkers}>
          {extraTempos.map((event) => (
            <li key={event.tick} className="settings__tempo">
              <span className="mono">{formatPosition(event.tick, numerator)}</span>
              <NumberInput
                label={`BPM @ ${event.tick}`}
                value={Math.round(event.bpm)}
                min={MIN_BPM}
                max={MAX_BPM}
                onCommit={(bpm) =>
                  onChange((current) => withTempo(current, event.tick, bpm), '修改局部 BPM')
                }
              />
              <button
                type="button"
                className="btn btn--ghost btn--icon"
                aria-label={strings.projectSettings.deleteTempoAt.replace(
                  '{tick}',
                  String(event.tick),
                )}
                onClick={() =>
                  onChange((current) => withoutTempo(current, event.tick), '删除速度标记')
                }
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <button
        type="button"
        className="btn btn--ghost settings__add-tempo"
        onClick={() =>
          onChange((current) => withTempo(current, playheadTick, baseTempo), '添加速度标记')
        }
      >
        {strings.projectSettings.addTempoAtPlayhead.replace(
          '{position}',
          formatPosition(playheadTick, numerator),
        )}
      </button>

      <div className="inspector__field">
        <span className="inspector__label">{strings.projectSettings.timeSignature}</span>
        <div className="settings__inline">
          <select
            aria-label={strings.projectSettings.timeSignatureNumerator}
            value={numerator}
            onChange={(event) =>
              onChange(
                (current) =>
                  withTimeSignature(current, {
                    numerator: Number(event.target.value),
                    denominator: current.timeSignature.denominator,
                  }),
                '修改拍号',
              )
            }
          >
            {Array.from({ length: 16 }, (_, index) => index + 1).map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <span aria-hidden="true">/</span>
          <select
            aria-label={strings.projectSettings.timeSignatureDenominator}
            value={project.timeSignature.denominator}
            onChange={(event) =>
              onChange(
                (current) =>
                  withTimeSignature(current, {
                    numerator: current.timeSignature.numerator,
                    denominator: Number(event.target.value) as 2 | 4 | 8 | 16,
                  }),
                '修改拍号',
              )
            }
          >
            {[2, 4, 8, 16].map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
        <span className="inspector__hint" />
      </div>

      <NumberInput
        label={strings.projectSettings.endTick}
        value={project.endTick}
        min={lastNoteEnd(project)}
        max={Number.MAX_SAFE_INTEGER}
        hint={strings.projectSettings.endTickHint.replace('{tick}', String(lastNoteEnd(project)))}
        onCommit={(value) => onChange((current) => withEndTick(current, value), '修改终点')}
      />

      <div className="inspector__field">
        <label className="inspector__label" htmlFor="setting-sample-rate">
          {strings.projectSettings.sampleRate}
        </label>
        <select
          id="setting-sample-rate"
          value={project.settings.sampleRate}
          onChange={(event) =>
            onChange(
              (current) => withSampleRate(current, Number(event.target.value) as 44100 | 48000),
              '修改采样率',
            )
          }
        >
          <option value={44100}>44.1 kHz</option>
          <option value={48000}>48 kHz</option>
        </select>
        <span className="inspector__hint" />
      </div>

      <div className="inspector__field">
        <label className="inspector__label" htmlFor="setting-normalize">
          {strings.projectSettings.normalize}
        </label>
        <input
          id="setting-normalize"
          type="checkbox"
          checked={project.settings.normalize}
          onChange={(event) =>
            onChange((current) => withNormalize(current, event.target.checked), '切换归一化')
          }
        />
        <span className="inspector__hint" />
      </div>

      <NumberInput
        label={strings.projectSettings.masterGain}
        value={Math.round(project.settings.masterGain * 100)}
        min={0}
        max={100}
        hint={project.settings.masterGain.toFixed(2)}
        transform={(value) => value / 100}
        onCommit={(value) => onChange((current) => withMasterGain(current, value), '修改主增益')}
      />

      <div className="inspector__field">
        <label className="inspector__label" htmlFor="setting-lyric-language">
          {strings.projectSettings.lyricLanguage}
        </label>
        <select
          id="setting-lyric-language"
          value={project.settings.lyricLanguage}
          onChange={(event) =>
            onChange(
              (current) => withLyricLanguage(current, event.target.value as 'auto' | 'ja' | 'zh'),
              '修改歌词语言',
            )
          }
        >
          <option value="auto">{lyricLanguageLabel('auto')}</option>
          <option value="ja">{lyricLanguageLabel('ja')}</option>
          <option value="zh">{lyricLanguageLabel('zh')}</option>
        </select>
        <span className="inspector__hint" />
      </div>
    </div>
  );
}
