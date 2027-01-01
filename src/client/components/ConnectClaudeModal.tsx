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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-xl daw-panel rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden">
        <div className="px-5 py-3.5 daw-toolbar flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#2ee6a6]/15 border border-[#2ee6a6]/35 flex items-center justify-center">
              <Terminal className="w-4 h-4 text-[#34efb0]" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-white">Connect Claude to GravyLoops Studio</h2>
              <p className="text-[11px] text-[#8c93a3]">
                30 live MCP tools — compose any genre, wavetables, amp rigs, expressive CC, beat slicing & mix diagnostics
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-[#8c93a3] hover:text-white transition">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs bg-[#14161a]">
          <div className="p-3.5 rounded-xl bg-[#2ee6a6]/8 border border-[#2ee6a6]/30 text-[#e4e7ec] space-y-1.5">
            <div className="font-bold text-[#34efb0]">1. Claude Code (Auto-Configured)</div>
            <p className="text-[#b8becb] leading-relaxed">
              Open Claude Code in <code className="text-[#ffa23a]">d:\Projects\Music</code> —{' '}
              <code className="text-[#ffa23a]">.mcp.json</code> and <code className="text-[#ffa23a]">CLAUDE.md</code> auto-register all 27 tools. Try:
            </p>
            <div className="p-2.5 rounded-lg daw-well text-[#34efb0] italic mt-1 leading-relaxed">
              "Compose an epic fantasy game soundtrack in D Dorian with CC0 Concert Harp arpeggios, Grand Piano, Orchestral Strings, Brass fanfare, Choir, Cinematic Booms, and run analyze_mix to master it."
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#e4e7ec]">2. Claude Desktop (Stdio MCP Config)</span>
              <button
                onClick={() => copyText('desktop', claudeDesktopJson)}
                className="daw-btn flex items-center gap-1 px-2.5 py-1 rounded text-[11px] text-[#e4e7ec]"
              >
                {copied === 'desktop' ? <Check className="w-3 h-3 text-[#34efb0]" /> : <Copy className="w-3 h-3" />}
                <span>{copied === 'desktop' ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
            <pre className="p-3 rounded-lg daw-well text-[11px] lcd-font text-[#cfd4de] overflow-x-auto">
              {claudeDesktopJson}
            </pre>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[#e4e7ec]">3. Streamable HTTP MCP Endpoint</span>
              <button
                onClick={() => copyText('http', httpUrl)}
                className="daw-btn flex items-center gap-1 px-2.5 py-1 rounded text-[11px] text-[#e4e7ec]"
              >
                {copied === 'http' ? <Check className="w-3 h-3 text-[#34efb0]" /> : <Copy className="w-3 h-3" />}
                <span>{copied === 'http' ? 'Copied' : 'Copy URL'}</span>
              </button>
            </div>
            <div className="p-2.5 rounded-lg daw-well lcd-font text-[#38bdf8]">
              {httpUrl}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
