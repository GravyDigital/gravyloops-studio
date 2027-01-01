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
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl daw-panel rounded-2xl shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 daw-toolbar flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#38bdf8]/15 border border-[#38bdf8]/35 flex items-center justify-center shrink-0">
              <Library className="w-4 h-4 text-[#38bdf8]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-white truncate">Sound Library & Optional Custom SF2/WAV</h2>
              <p className="text-[11px] text-[#8c93a3] truncate">
                68 RTX 5080 Neural DDSP instruments built-in (zero packs needed!) • Optional custom .sf2/.sf3/.wav drop-in
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setOnlyCc0((v) => !v)}
              className={`px-2.5 py-1 rounded-md text-[10px] font-bold border whitespace-nowrap transition ${
                onlyCc0
                  ? 'bg-[#2ee6a6]/18 border-[#2ee6a6] text-[#34efb0]'
                  : 'daw-btn text-[#9aa1b0]'
              }`}
            >
              Strict CC0
            </button>
            <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-white/10 text-[#8c93a3] hover:text-white transition">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-5 overflow-y-auto space-y-3 bg-[#14161a]">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs text-rose-300">{errorMsg}</div>
          )}

          <div className="space-y-2">
            {visibleCatalog.map((item) => {
              const isInstalled = installed.some((s) => s.filename.toLowerCase() === item.filename.toLowerCase());
              const prog = progress[item.id];
              const isDownloading = prog?.status === 'downloading';
              const pct = prog && prog.totalBytes > 0 ? Math.min(100, Math.round((prog.receivedBytes / prog.totalBytes) * 100)) : 0;

              return (
                <div key={item.id} className="p-3.5 rounded-xl daw-panel flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-[#f1f3f7]">{item.name}</span>
                      {item.cc0Strict && (
                        <span className="inline-flex items-center gap-0.5 text-[9.5px] px-1.5 py-0.5 rounded bg-[#2ee6a6]/12 border border-[#2ee6a6]/30 text-[#34efb0] font-bold whitespace-nowrap">
                          <ShieldCheck className="w-3 h-3" /> CC0
                        </span>
                      )}
                      {item.recommended && !item.cc0Strict && (
                        <span className="inline-flex items-center gap-0.5 text-[9.5px] px-1.5 py-0.5 rounded bg-[#ff9830]/12 border border-[#ff9830]/30 text-[#ffa23a] font-bold whitespace-nowrap">
                          <Star className="w-3 h-3" /> Studio
                        </span>
                      )}
                      <span className="text-[9.5px] lcd-font px-1.5 py-0.5 rounded bg-[#0c0d10] border border-[#2b303a] text-[#9aa1b0] whitespace-nowrap">
                        ~{item.sizeApproxMB} MB
                      </span>
                    </div>
                    <p className="text-[11px] text-[#8c93a3] mt-1 leading-relaxed">{item.description}</p>
                    <div className="text-[9.5px] text-[#636a78] mt-1">License: {item.license}</div>
                    {isDownloading && (
                      <div className="mt-2 h-1.5 daw-well rounded-full overflow-hidden">
                        <div className="h-full bg-[#38bdf8] transition-all" style={{ width: `${pct || 15}%` }} />
                      </div>
                    )}
                  </div>

                  <div className="shrink-0">
                    {isInstalled ? (
                      <span className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#2ee6a6]/12 border border-[#2ee6a6]/35 text-[11px] font-bold text-[#34efb0]">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Ready
                      </span>
                    ) : (
                      <button
                        disabled={isDownloading}
                        onClick={() => void startDownload(item.id)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-b from-[#55cbfc] to-[#239cd4] hover:brightness-110 text-black font-extrabold text-xs disabled:opacity-60 transition"
                      >
                        {isDownloading ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>{pct ? `${pct}%` : '...'}</span>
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

          <div className="p-4 rounded-xl border border-dashed border-[#3b414f] bg-[#181a1f] flex items-center justify-between gap-4">
            <div>
              <div className="text-xs font-bold text-[#e4e7ec]">Import Custom SoundFonts (.sf2/.sf3) or CC0 Samples (.wav/.mp3)</div>
              <div className="text-[11px] text-[#8c93a3] mt-0.5">
                Or drop files into <code className="text-[#ffa23a]">soundfonts/</code> or <code className="text-[#34efb0]">samples/</code>
              </div>
            </div>
            <label className="cursor-pointer daw-btn flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#e4e7ec] shrink-0">
              <Upload className="w-3.5 h-3.5" />
              <span>{uploading ? 'Uploading...' : 'Upload'}</span>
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
