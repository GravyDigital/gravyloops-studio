import React from 'react';
import { Bot, Pin, Sparkles, X } from 'lucide-react';
import type { AiActivity, Project, SelectionContext } from '../../shared/types.js';

interface AiSidebarProps {
  project: Project;
  selection: SelectionContext;
  activities: AiActivity[];
  onUpdateSelection: (patch: Partial<SelectionContext>) => void;
  onJumpToActivity: (act: AiActivity) => void;
}

export const AiSidebar: React.FC<AiSidebarProps> = ({
  project,
  selection,
  activities,
  onUpdateSelection,
  onJumpToActivity,
}) => {
  const selPat = project.patterns.find((p) => p.id === (selection.selectedPatternId || project.activePatternId));
  const selCh = project.channels.find((c) => c.id === (selection.selectedChannelId || project.activeChannelId));

  return (
    <aside className="w-72 bg-[#161a23] border-l border-[#2a3140] flex flex-col shrink-0 overflow-hidden">
      {/* Header */}
      <div className="px-3 py-2.5 bg-[#1b202b] border-b border-[#2a3140] flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Bot className="w-4 h-4 text-[#2ee6a6]" />
          <span className="text-xs font-bold text-slate-100">AI Live Context</span>
        </div>
        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#2ee6a6]/15 text-[#2ee6a6] font-semibold">
          MCP Ready
        </span>
      </div>

      {/* What Claude Sees Right Now */}
      <div className="p-3 border-b border-[#262d3c] space-y-2.5 bg-[#141820]">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Active Focus for Claude
          </span>
          {selection.selectedBarRange && (
            <button
              onClick={() => onUpdateSelection({ selectedBarRange: null })}
              className="text-[10px] text-slate-500 hover:text-slate-200 flex items-center gap-0.5"
            >
              <X className="w-3 h-3" /> Clear bars
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="bg-[#1b202c] rounded p-1.5 border border-[#2a3244]">
            <div className="text-[9px] text-slate-500 uppercase">Pattern</div>
            <div className="font-semibold text-slate-200 truncate">{selPat?.name || '—'}</div>
          </div>
          <div className="bg-[#1b202c] rounded p-1.5 border border-[#2a3244]">
            <div className="text-[9px] text-slate-500 uppercase">Channel</div>
            <div className="font-semibold text-slate-200 truncate">{selCh?.name || '—'}</div>
          </div>
        </div>

        <div className="bg-[#1b202c] rounded p-2 border border-[#2a3244] flex items-center justify-between text-[11px]">
          <span className="text-slate-400 flex items-center gap-1">
            <Pin className="w-3 h-3 text-[#2ee6a6]" /> Selected Bars:
          </span>
          <span className="lcd-font font-bold text-[#2ee6a6]">
            {selection.selectedBarRange
              ? `Bars ${selection.selectedBarRange[0]}–${selection.selectedBarRange[1]}`
              : 'All (drag Piano Roll ruler)'}
          </span>
        </div>

        {/* User Pin Note for Claude */}
        <div>
          <label className="text-[10px] text-slate-400 block mb-1">
            Pin a fix note for Claude (read by <code className="text-[#2ee6a6]">get_user_selection</code>):
          </label>
          <textarea
            rows={2}
            value={selection.userComment}
            onChange={(e) => onUpdateSelection({ userComment: e.target.value })}
            placeholder='e.g. "Make the snare punchier and simplify the melody in bars 3-4"'
            className="w-full bg-[#10131a] border border-[#2c3447] rounded-md p-2 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-[#2ee6a6] resize-none"
          />
        </div>
      </div>

      {/* Live AI Activity Stream */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[#252c3b] flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#ff9f2e]" /> Live Edit Feed
          </span>
          <span className="text-[10px] text-slate-500">{activities.length}</span>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {activities.length === 0 ? (
            <div className="text-center py-8 px-3 text-xs text-slate-500 space-y-2">
              <p>Point Claude at GravyLoops Studio and ask it to make a beat, chord progression, or full song!</p>
              <p className="text-[11px] text-slate-600">
                Every edit Claude makes streams here live and glows in the editor.
              </p>
            </div>
          ) : (
            activities.map((act) => (
              <button
                key={act.id}
                onClick={() => onJumpToActivity(act)}
                className="w-full text-left p-2 rounded-lg bg-[#1a202c] hover:bg-[#222a3a] border border-[#2b3446] transition space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold text-[#2ee6a6] truncate">{act.source}</span>
                  <span className="text-[9px] lcd-font text-slate-500 shrink-0">
                    {new Date(act.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                <div className="text-xs text-slate-200 leading-snug">{act.summary}</div>
                <div className="text-[9px] lcd-font text-slate-500">{act.action}</div>
              </button>
            ))
          )}
        </div>
      </div>
    </aside>
  );
};
