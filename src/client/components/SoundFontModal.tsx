import React, { useState } from 'react';
import { X, Download, CheckCircle2, Upload, Library, Loader2, ShieldCheck, Star } from 'lucide-react';
import type { InstalledSoundFont } from '../../shared/types.js';
import { CC0_SOUNDFONT_CATALOG } from '../../shared/cc0Catalog.js';
import type { DownloadProgressState } from '../hooks/useDawSync.js';

interface SoundFontModalProps {
  installed: InstalledSoundFont[];
  progress: Record<string, DownloadProgressState>;
  onClose: () => void;
}

export const SoundFontModal: React.FC<SoundFontModalProps> = ({ installed, progress, onClose }) => {
  const [uploading, setUploading] = useState(false);
  const [onlyCc0, setOnlyCc0] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const startDownload = async (catalogId: string) => {
    setErrorMsg(null);
    try {
      const res = await fetch('/api/soundfonts/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ catalogId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Download failed');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    }
  };

  const handleFileUpload = async (file: File) => {
    setUploading(true);
    setErrorMsg(null);
    try {
      const isSample = /\.(wav|mp3|ogg|flac|webm)$/i.test(file.name);
      const endpoint = isSample ? '/api/samples/upload' : '/api/soundfonts/upload';
      const buf = await file.arrayBuffer();
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream', 'X-Filename': file.name },
        body: buf,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload failed');
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setUploading(false);
    }
  };

  const visibleCatalog = onlyCc0 ? CC0_SOUNDFONT_CATALOG.filter((c) => c.cc0Strict) : CC0_SOUNDFONT_CATALOG;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#181d27] border border-[#343f56] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 bg-[#1e2432] border-b border-[#2f384c] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Library className="w-5 h-5 text-[#38bdf8]" />
            <div>
              <h2 className="text-sm font-bold text-white">GravyLoops CC0 & Studio SoundFont Library</h2>
              <p className="text-[11px] text-slate-400">
                Multi-SF2 engine: install multiple CC0 acoustic banks + full 128 GM studio banks and use them together
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setOnlyCc0((v) => !v)}
              className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition ${
                onlyCc0
                  ? 'bg-[#2ee6a6]/20 border-[#2ee6a6] text-[#2ee6a6]'
                  : 'bg-[#12161f] border-[#2f384d] text-slate-400 hover:text-slate-200'
              }`}
            >
              Strict CC0 Only
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[#2c3447] text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">{errorMsg}</div>
          )}

          <div className="space-y-2.5">
            {visibleCatalog.map((item) => {
              const isInstalled = installed.some((s) => s.filename.toLowerCase() === item.filename.toLowerCase());
              const prog = progress[item.id];
              const isDownloading = prog?.status === 'downloading';
              const pct = prog && prog.totalBytes > 0 ? Math.min(100, Math.round((prog.receivedBytes / prog.totalBytes) * 100)) : 0;

              return (
                <div key={item.id} className="p-3.5 rounded-xl bg-[#131720] border border-[#2a3244] flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-100">{item.name}</span>
                      {item.cc0Strict && (
                        <span className="flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-[#2ee6a6]/15 text-[#2ee6a6] font-bold">
                          <ShieldCheck className="w-3 h-3" /> CC0 Public Domain
                        </span>
                      )}
                      {item.recommended && !item.cc0Strict && (
                        <span className="flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded bg-[#ff9f2e]/15 text-[#ff9f2e] font-bold">
                          <Star className="w-3 h-3" /> Studio Pick
                        </span>
                      )}
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#1f2636] text-[#38bdf8] font-medium">
                        ~{item.sizeApproxMB} MB
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-1">{item.description}</p>
                    <div className="text-[10px] text-slate-500 mt-1">License: {item.license}</div>
                    {isDownloading && (
                      <div className="mt-2 h-1.5 bg-[#202736] rounded-full overflow-hidden">
                        <div className="h-full bg-[#38bdf8] transition-all" style={{ width: `${pct || 15}%` }} />
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    {isInstalled ? (
                      <span className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2ee6a6]/15 border border-[#2ee6a6]/40 text-xs font-semibold text-[#2ee6a6]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Installed
                      </span>
                    ) : (
                      <button
                        disabled={isDownloading}
                        onClick={() => void startDownload(item.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38bdf8] hover:bg-[#5ecbfa] text-black font-semibold text-xs disabled:opacity-60 transition"
                      >
                        {isDownloading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{pct ? `${pct}%` : 'Downloading...'}</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" />
                            <span>Download</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="p-4 rounded-xl border border-dashed border-[#3b4761] bg-[#131720] flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-slate-200">Drop In Custom SoundFonts (.sf2/.sf3) or CC0 Audio Samples (.wav/.mp3)</div>
              <div className="text-[11px] text-slate-400">
                Or copy directly into <code className="text-[#ff9f2e]">soundfonts/</code> or <code className="text-[#2ee6a6]">samples/</code>
              </div>
            </div>
            <label className="cursor-pointer flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#242c3d] hover:bg-[#2f394f] text-xs font-semibold text-slate-100 shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Upload File'}</span>
              <input
                type="file"
                accept=".sf2,.sf3,.dls,.wav,.mp3,.ogg,.flac"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileUpload(file);
                }}
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
