import React from 'react';
import { Bot, ChevronRight, Pin, Sparkles, X } from 'lucide-react';
import type { AiActivity, Project, SelectionContext } from '../../shared/types.js';

interface AiSidebarProps {
  project: Project;
  selection: SelectionContext;
  activities: AiActivity[];
  onUpdateSelection: (patch: Partial<SelectionContext>) => void;
  onJumpToActivity: (act: AiActivity) => void;
  onCollapse: () => void;
}

export const AiSidebar: React.FC<AiSidebarProps> = ({
  project,
  selection,
  activities,
  onUpdateSelection,
  onJumpToActivity,
  onCollapse,
}) => {
  const selPat = project.patterns.find((p) => p.id === (selection.selectedPatternId || project.activePatternId));
  const selCh = project.channels.find((c) => c.id === (selection.selectedChannelId || project.activeChannelId));

  return (
    <aside className="w-[268px] bg-[#16181d] border-l border-[#0a0b0d] shadow-[-4px_0_16px_rgba(0,0,0,0.35)] flex flex-col shrink-0 overflow-hidden">
      {/* Hardware Dock Header */}
      <div className="h-9 px-3 daw-toolbar flex items-center justify-between shrink-0">
        <div className="flex items-center gap-1.5">
          <Bot className="w-3.5 h-3.5 text-[#34efb0]" />
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#e4e7ec]">AI Studio Dock</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="text-[9.5px] px-1.5 py-0.5 rounded bg-[#2ee6a6]/12 border border-[#2ee6a6]/30 text-[#34efb0] font-bold">
            30 MCP
          </span>
          <button
            onClick={onCollapse}
            className="p-1 rounded hover:bg-white/8 text-[#8c93a3] hover:text-white transition"
            title="Collapse AI Dock"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Active Focus Module */}
      <div className="p-3 border-b border-[#252932] space-y-2.5 bg-[#14161a]">
        <div className="flex items-center justify-between">
          <span className="text-[9.5px] font-extrabold uppercase tracking-widest text-[#7b8291]">
            Claude Live Focus
          </span>
          {selection.selectedBarRange && (
            <button
              onClick={() => onUpdateSelection({ selectedBarRange: null })}
              className="text-[10px] text-[#8c93a3] hover:text-white flex items-center gap-0.5"
            >
              <X className="w-3 h-3" /> Clear
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="daw-well rounded-md px-2 py-1.5">
            <div className="text-[8.5px] font-bold uppercase tracking-wider text-[#636a78]">Pattern</div>
            <div className="font-semibold text-[#e4e7ec] truncate mt-0.5">{selPat?.name || '—'}</div>
          </div>
          <div className="daw-well rounded-md px-2 py-1.5">
            <div className="text-[8.5px] font-bold uppercase tracking-wider text-[#636a78]">Channel</div>
            <div className="font-semibold text-[#e4e7ec] truncate mt-0.5">{selCh?.name || '—'}</div>
          </div>
        </div>

        <div className="daw-well rounded-md px-2.5 py-1.5 flex items-center justify-between text-[11px]">
          <span className="text-[#8c93a3] flex items-center gap-1 text-[10.5px]">
            <Pin className="w-3 h-3 text-[#34efb0]" /> Bars
          </span>
          <span className="lcd-font font-bold text-[#34efb0] text-[10.5px]">
            {selection.selectedBarRange
              ? `${selection.selectedBarRange[0]}–${selection.selectedBarRange[1]}`
              : 'All (drag ruler)'}
          </span>
        </div>

        {/* User Pin Note for Claude */}
        <div>
          <label className="text-[9.5px] font-semibold uppercase tracking-wider text-[#7b8291] block mb-1">
            Director Note for Claude
          </label>
          <textarea
            rows={2}
            value={selection.userComment}
            onChange={(e) => onUpdateSelection({ userComment: e.target.value })}
            placeholder='e.g. "Make the snare punchier and add a filter sweep on bars 5–8"'
            className="w-full daw-well rounded-md p-2 text-[11.5px] text-[#e4e7ec] placeholder:text-[#555c6b] focus:outline-none focus:border-[#2ee6a6]/60 resize-none"
          />
        </div>
      </div>

      {/* Live AI Activity Stream */}
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-3 py-2 border-b border-[#22252d] flex items-center justify-between bg-[#181a1f]">
          <span className="text-[9.5px] font-extrabold uppercase tracking-widest text-[#8c93a3] flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-[#ffa23a]" /> Live Edit Stream
          </span>
          <span className="text-[10px] lcd-font text-[#6f7685]">{activities.length}</span>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
          {activities.length === 0 ? (
            <div className="daw-well rounded-lg p-4 text-center space-y-2 mt-1">
              <div className="w-8 h-8 rounded-full bg-[#2ee6a6]/10 border border-[#2ee6a6]/30 flex items-center justify-center mx-auto">
                <Sparkles className="w-4 h-4 text-[#34efb0]" />
              </div>
              <p className="text-[11.5px] text-[#9aa1b0] leading-relaxed">
                Ask Claude to compose a beat, melody, chords, or full arrangement.
              </p>
              <p className="text-[10.5px] text-[#636a78]">
                Every live MCP edit streams here and highlights in real time.
              </p>
            </div>
          ) : (
            activities.map((act) => (
              <button
                key={act.id}
                onClick={() => onJumpToActivity(act)}
                className="w-full text-left p-2.5 rounded-lg daw-panel hover:border-[#2ee6a6]/50 transition space-y-1 group"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] font-bold text-[#34efb0] truncate">{act.source}</span>
                  <span className="text-[9px] lcd-font text-[#636a78] shrink-0">
                    {new Date(act.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </span>
                </div>
                <div className="text-[11.5px] text-[#e4e7ec] leading-snug group-hover:text-white">{act.summary}</div>
                <div className="text-[9px] lcd-font text-[#6f7685]">{act.action}</div>
              </button>
            ))
          )}
        </div>
      </div>
    </aside>
  );
};
