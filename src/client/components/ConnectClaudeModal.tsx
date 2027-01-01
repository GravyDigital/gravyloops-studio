import React, { useState } from 'react';
import { X, Copy, Check, Terminal } from 'lucide-react';

interface ConnectClaudeModalProps {
  onClose: () => void;
}

export const ConnectClaudeModal: React.FC<ConnectClaudeModalProps> = ({ onClose }) => {
  const [copied, setCopied] = useState<string | null>(null);

  const claudeDesktopJson = JSON.stringify(
    {
      mcpServers: {
        gravyloops: {
          command: 'npx',
          args: ['tsx', 'd:/Projects/Music/src/mcp/index.ts'],
          env: { GRAVYLOOPS_URL: 'http://127.0.0.1:4321' },
        },
      },
    },
    null,
    2
  );

  const httpUrl = 'http://127.0.0.1:4321/mcp';

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#181d27] border border-[#343f56] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 bg-[#1e2432] border-b border-[#2f384c] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Terminal className="w-5 h-5 text-[#2ee6a6]" />
            <div>
              <h2 className="text-sm font-bold text-white">Connect Claude to GravyLoops Studio (MCP)</h2>
              <p className="text-[11px] text-slate-400">
                24 live MCP tools — every chord, drum hit, automation curve, and mix tweak streams live
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#2c3447] text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-[#2ee6a6]/10 border border-[#2ee6a6]/30 text-slate-200 space-y-1">
            <div className="font-bold text-[#2ee6a6]">1. Claude Code (Auto-Configured!)</div>
            <p className="text-slate-300 leading-relaxed">
              Open Claude Code in <code className="text-[#ff9f2e]">d:\Projects\Music</code> —{' '}
              <code className="text-[#ff9f2e]">.mcp.json</code> and <code className="text-[#ff9f2e]">CLAUDE.md</code> are already set up! Try:
            </p>
            <div className="p-2 rounded bg-[#0f131a] text-[#2ee6a6] italic mt-1">
              "Make a 128 BPM cinematic house track using the CC0 upright piano, orchestral strings, punchy 909 drums, and a sliding sub bass. Add a 4-bar filter sweep automation clip into the drop, put sidechain on the pad, arrange Intro/Verse/Drop on the Playlist, and hit play."
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-200">2. Claude Desktop (Stdio MCP Config)</span>
              <button
                onClick={() => copyText('desktop', claudeDesktopJson)}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#252d3e] hover:bg-[#313c52] text-[11px] text-slate-200"
              >
                {copied === 'desktop' ? <Check className="w-3 h-3 text-[#2ee6a6]" /> : <Copy className="w-3 h-3" />}
                <span>{copied === 'desktop' ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
            <pre className="p-3 rounded-lg bg-[#0f131a] border border-[#2a3244] text-[11px] lcd-font text-slate-300 overflow-x-auto">
              {claudeDesktopJson}
            </pre>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-200">3. Streamable HTTP MCP Endpoint</span>
              <button
                onClick={() => copyText('http', httpUrl)}
                className="flex items-center gap-1 px-2 py-1 rounded bg-[#252d3e] hover:bg-[#313c52] text-[11px] text-slate-200"
              >
                {copied === 'http' ? <Check className="w-3 h-3 text-[#2ee6a6]" /> : <Copy className="w-3 h-3" />}
                <span>{copied === 'http' ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <div className="p-2.5 rounded-lg bg-[#0f131a] border border-[#2a3244] lcd-font text-[#38bdf8]">
              {httpUrl}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
