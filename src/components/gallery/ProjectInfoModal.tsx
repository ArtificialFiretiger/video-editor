import React, { useEffect } from 'react';
import {
  X,
  Loader2,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
  Clock,
  Film,
  Link2,
} from 'lucide-react';
import { EdlSourceItem, ProjectEdlJson, ServerProjectMeta, TimelineTrack } from '../../types';
import { formatTimecode, formatDuration } from '../../utils/timeFormat';

interface ProjectInfoModalProps {
  isOpen: boolean;
  meta: ServerProjectMeta | null;
  edl: ProjectEdlJson | null;
  isLoading: boolean;
  errorMsg: string | null;
  onClose: () => void;
}

function isSafeHref(url: string | null | undefined): url is string {
  if (!url) return false;
  return /^(?:https?:\/\/|\/)/i.test(url.trim());
}

export const ProjectInfoModal: React.FC<ProjectInfoModalProps> = ({
  isOpen,
  meta,
  edl,
  isLoading,
  errorMsg,
  onClose,
}) => {
  const [copiedUrl, setCopiedUrl] = React.useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const fps = edl?.project?.fps || meta?.fps || 30;
  const title = meta?.title || edl?.project?.title || 'Project Info';
  const filename = meta?.filename || '';
  const width = edl?.project?.width || meta?.width || 1920;
  const height = edl?.project?.height || meta?.height || 1080;
  const duration = edl?.project?.duration || meta?.duration || 0;

  const trackMap = new Map<string, TimelineTrack>(
    (edl?.tracks || []).map((t) => [t.id, t] as [string, TimelineTrack])
  );
  const sourceMap = new Map<string, EdlSourceItem>(
    (edl?.sources || []).map((s) => [s.id, s] as [string, EdlSourceItem])
  );

  const sortedDecisions = [...(edl?.editDecisions || [])].sort((a, b) => {
    const startDiff = (a.timelineStart || 0) - (b.timelineStart || 0);
    if (Math.abs(startDiff) > 0.0001) return startDiff;
    const orderA = trackMap.get(a.trackId)?.order ?? 0;
    const orderB = trackMap.get(b.trackId)?.order ?? 0;
    return orderA - orderB;
  });

  const handleCopyUrl = (url: string) => {
    navigator.clipboard?.writeText(url).then(() => {
      setCopiedUrl(url);
      setTimeout(() => {
        setCopiedUrl((curr) => (curr === url ? null : curr));
      }, 1600);
    }).catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="project-info-modal-title"
    >
      <div
        className="w-full max-w-4xl max-h-[85vh] bg-[#121216] border border-zinc-800 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="px-6 py-4 border-b border-zinc-800 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="project-info-modal-title"
              className="font-['Outfit'] text-xl font-bold tracking-tight text-white truncate"
            >
              {title}
            </h2>
            <div className="mt-1 text-xs text-zinc-400 flex flex-wrap items-center gap-2 font-mono tabular-nums">
              {filename && <span className="truncate max-w-[260px]">{filename}</span>}
              {filename && <span aria-hidden="true">·</span>}
              <span>
                {width}×{height}
              </span>
              <span aria-hidden="true">·</span>
              <span>{fps} FPS</span>
              <span aria-hidden="true">·</span>
              <span>{formatTimecode(duration, fps)}</span>
              <span className="text-zinc-500">({formatDuration(duration)})</span>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white hover:bg-zinc-800 rounded-md transition-colors cursor-pointer shrink-0"
            aria-label="Close project info"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-6">
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-3">
              <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
              <p className="text-xs text-zinc-400">Loading edit decision list...</p>
            </div>
          ) : errorMsg ? (
            <div className="p-4 rounded-xl bg-red-950/30 border border-red-800/50 text-red-200 text-xs flex items-start gap-3">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          ) : (
            <>
              {/* Source URLs Section */}
              <section className="flex flex-col gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200 uppercase tracking-wider">
                  <Link2 className="w-3.5 h-3.5 text-blue-400" />
                  <span>Source URLs ({edl?.sources?.length || 0})</span>
                </div>

                {!edl || edl.sources.length === 0 ? (
                  <p className="text-xs text-zinc-500 bg-[#0d0d11] border border-zinc-800/80 rounded-lg px-4 py-3">
                    No media sources listed in this project.
                  </p>
                ) : (
                  <div className="bg-[#0d0d11] border border-zinc-800/80 rounded-lg divide-y divide-zinc-800/70">
                    {edl.sources.map((src) => {
                      const hasSafeUrl = isSafeHref(src.sourceUrl);
                      return (
                        <div
                          key={src.id}
                          className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-semibold text-zinc-100 truncate">
                                {src.name}
                              </span>
                              <span className="text-zinc-500 font-mono text-[11px] uppercase shrink-0">
                                {src.type}
                              </span>
                              <span className="text-zinc-500 font-mono text-[11px] tabular-nums shrink-0">
                                {formatTimecode(src.duration || 0, fps)}
                              </span>
                            </div>

                            {hasSafeUrl ? (
                              <a
                                href={src.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-mono text-blue-400 hover:text-blue-300 break-all"
                              >
                                <span>{src.sourceUrl}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ) : (
                              <p className="mt-1 text-[11px] text-zinc-500 font-mono">
                                {src.proceduralType
                                  ? `Procedural source (${src.proceduralType})`
                                  : 'No external URL stored'}
                              </p>
                            )}
                          </div>

                          {hasSafeUrl && (
                            <button
                              type="button"
                              onClick={() => handleCopyUrl(src.sourceUrl)}
                              className="px-2.5 py-1 text-[11px] font-medium text-zinc-300 hover:text-white bg-[#1a1a20] hover:bg-[#24242d] border border-zinc-800 rounded-md transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer self-start sm:self-center"
                              title="Copy URL"
                            >
                              {copiedUrl === src.sourceUrl ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-400" />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Edit Decision List & Timecodes Section */}
              <section className="flex flex-col gap-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200 uppercase tracking-wider">
                  <Film className="w-3.5 h-3.5 text-blue-400" />
                  <span>Edit Decision List &amp; Timecodes ({sortedDecisions.length})</span>
                </div>

                {sortedDecisions.length === 0 ? (
                  <p className="text-xs text-zinc-500 bg-[#0d0d11] border border-zinc-800/80 rounded-lg px-4 py-3">
                    No edit decisions in this project.
                  </p>
                ) : (
                  <div className="bg-[#0d0d11] border border-zinc-800/80 rounded-lg overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="border-b border-zinc-800 text-[11px] font-medium text-zinc-400 uppercase tracking-wide">
                          <th className="py-2.5 px-3 w-10">#</th>
                          <th className="py-2.5 px-3">Clip / Track</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              Timeline In → Out
                            </span>
                          </th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Source In → Out</th>
                          <th className="py-2.5 px-3 whitespace-nowrap">Duration</th>
                          <th className="py-2.5 px-3">URL / Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800/60">
                        {sortedDecisions.map((d, idx) => {
                          const track = trackMap.get(d.trackId);
                          const src = d.sourceId ? sourceMap.get(d.sourceId) : undefined;
                          const tlStart = d.timelineStart || 0;
                          const dur = d.duration || 0;
                          const tlEnd = tlStart + dur;
                          const srcStart = d.sourceStart || 0;
                          const srcEnd = srcStart + dur;
                          const safeUrl = isSafeHref(src?.sourceUrl) ? src.sourceUrl : null;

                          return (
                            <tr key={d.id || idx} className="hover:bg-zinc-900/40 align-top">
                              <td className="py-3 px-3 font-mono tabular-nums text-zinc-500">
                                {idx + 1}
                              </td>
                              <td className="py-3 px-3 min-w-[160px]">
                                <div className="font-medium text-zinc-100">{d.name}</div>
                                <div className="mt-0.5 text-[11px] text-zinc-500 flex items-center gap-1.5">
                                  <span className="uppercase font-mono">{d.type}</span>
                                  {track?.name && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{track.name}</span>
                                    </>
                                  )}
                                </div>
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-zinc-200 whitespace-nowrap">
                                {formatTimecode(tlStart, fps)} → {formatTimecode(tlEnd, fps)}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-zinc-400 whitespace-nowrap">
                                {d.type === 'text'
                                  ? '—'
                                  : `${formatTimecode(srcStart, fps)} → ${formatTimecode(srcEnd, fps)}`}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-zinc-300 whitespace-nowrap">
                                {formatTimecode(dur, fps)}
                              </td>
                              <td className="py-3 px-3 max-w-[260px]">
                                {safeUrl ? (
                                  <a
                                    href={safeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-[11px] font-mono text-blue-400 hover:text-blue-300 break-all inline-flex items-start gap-1"
                                    title={safeUrl}
                                  >
                                    <span className="line-clamp-2">{safeUrl}</span>
                                    <ExternalLink className="w-3 h-3 shrink-0 mt-0.5" />
                                  </a>
                                ) : d.type === 'text' && d.textConfig?.text ? (
                                  <span className="text-[11px] text-zinc-300 line-clamp-2">
                                    “{d.textConfig.text}”
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-zinc-500 font-mono">
                                    {src?.proceduralType ? `Procedural: ${src.proceduralType}` : '—'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div className="px-6 py-3.5 border-t border-zinc-800 bg-[#0d0d11] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg transition-colors cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
