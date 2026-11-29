import { useState } from 'react';
import { MAX_TITLE_CODE_POINTS } from '../../domain/project/validate';
import { strings } from '../../ui/strings';

export interface ProjectTitleProps {
  title: string;
  /** 提交新标题；返回 false 表示被拒绝（组件回退到原值）。 */
  onRename: (title: string) => boolean;
}

/**
 * 顶栏的工程标题：看起来可编辑就必须真的能改。
 * Enter/失焦提交一步撤销，Esc 还原；非法值由外层拒绝并回退。
 */
export function ProjectTitle({ title, onRename }: ProjectTitleProps) {
  const [state, setState] = useState({ draft: title, source: title });
  // 外部值变化（打开工程/撤销改名）时同步草稿，避免在 effect 里 setState。
  if (state.source !== title) setState({ draft: title, source: title });
  const draft = state.draft;

  const commit = () => {
    const next = draft.normalize('NFC').trim();
    if (next === title) return;
    if (!onRename(next)) setState({ draft: title, source: title });
  };

  return (
    <input
      className="title-input"
      type="text"
      value={draft}
      maxLength={MAX_TITLE_CODE_POINTS}
      aria-label={strings.header.projectTitleLabel}
      title={strings.header.renameHint}
      spellCheck={false}
      onChange={(event) => setState({ draft: event.target.value, source: title })}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          commit();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          setState({ draft: title, source: title });
          event.currentTarget.blur();
        }
      }}
    />
  );
}
