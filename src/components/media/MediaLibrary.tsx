import React, { useState, useRef } from 'react';
import {
  Upload,
  Link,
  Film,
  Music,
  Image as ImageIcon,
  Plus,
  Play,
  Pause,
  Trash2,
  Check,
  AlertCircle,
  Loader2,
  ExternalLink,
} from 'lucide-react';
import { MediaItem, MediaType, AddClipOptions } from '../../types';
import { generateWaveformData } from '../../services/waveform';
import { formatDuration } from '../../utils/timeFormat';

interface MediaLibraryProps {
  mediaList: MediaItem[];
  onAddMedia: (media: MediaItem, blob?: Blob) => void;
  onAddClipToTimeline: (
    media: MediaItem,
    trackId?: string,
    targetStartTime?: number,
    options?: AddClipOptions
  ) => void;
  onRemoveMedia?: (mediaId: string) => void;
  onClearLibrary?: () => void;
}

export const MediaLibrary: React.FC<MediaLibraryProps> = ({
  mediaList,
  onAddMedia,
  onAddClipToTimeline,
  onRemoveMedia,
  onClearLibrary,
}) => {
  const [activeTab, setActiveTab] = useState<'library' | 'upload' | 'url'>('library');
  const [filterType, setFilterType] = useState<string>('all');
  const [urlInput, setUrlInput] = useState<string>('');
  const [urlType, setUrlType] = useState<MediaType>('video');
  const [isProbingUrl, setIsProbingUrl] = useState<boolean>(false);
  const [importProgress, setImportProgress] = useState<{ completed: number; total: number } | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);

  const parseMediaUrls = (raw: string): string[] => {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    const hasScheme = /(?:https?:\/\/|blob:|data:)/i.test(trimmed);
    const parts = hasScheme
      ? trimmed.split(/,\s*(?=(?:https?:\/\/|blob:|data:|\/))/i)
      : trimmed.split(',');
    return parts.map((u) => u.trim()).filter((u) => u.length > 0);
  };

  // Audio preview player
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);

  // Local File Upload
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const url = URL.createObjectURL(file);
      let type: MediaType = 'video';

      if (file.type.startsWith('audio/')) type = 'audio';
      else if (file.type.startsWith('image/')) type = 'image';

      let duration = 5; // Default for image
      let width: number | undefined;
      let height: number | undefined;
      let waveformData: number[] | undefined;

      if (type === 'video') {
        const tempVid = document.createElement('video');
        tempVid.src = url;
        await new Promise((resolve) => {
          tempVid.onloadedmetadata = () => {
            duration = tempVid.duration || 5;
            width = tempVid.videoWidth;
            height = tempVid.videoHeight;
            resolve(null);
          };
          tempVid.onerror = () => resolve(null);
        });
        try {
          waveformData = await generateWaveformData(file, 100);
        } catch {
          // Ignore if audio extraction from video blob is unsupported
        }
      } else if (type === 'audio') {
        const tempAudio = new Audio(url);
        await new Promise((resolve) => {
          tempAudio.onloadedmetadata = () => {
            duration = tempAudio.duration || 5;
            resolve(null);
          };
          tempAudio.onerror = () => resolve(null);
        });
        waveformData = await generateWaveformData(file, 100);
      }

      const newMedia: MediaItem = {
        id: `media_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        name: file.name,
        type,
        url,
        duration,
        width,
        height,
        fileSize: file.size,
        source: 'upload',
        waveformData,
        createdAt: Date.now(),
      };

      onAddMedia(newMedia, file);

      // Automatically add uploaded video to the end of the timeline and fit the new size
      if (type === 'video') {
        onAddClipToTimeline(newMedia, undefined, undefined, {
          appendToEnd: true,
          fitTimeline: i === files.length - 1,
        });
      }
    }
    setActiveTab('library');
  };

  // Direct URL Ingestion (supports comma-separated multiple URLs)
  const handleIngestUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const urls = parseMediaUrls(urlInput);
    if (urls.length === 0) return;

    setIsProbingUrl(true);
    setImportProgress({ completed: 0, total: urls.length });
    setUrlError(null);

    const tryProbeVideo = (targetSrc: string): Promise<{ duration: number; width?: number; height?: number }> => {
      return new Promise((resolve, reject) => {
        const probeVid = document.createElement('video');
        probeVid.crossOrigin = 'anonymous';
        probeVid.preload = 'metadata';
        probeVid.src = targetSrc;

        const timer = setTimeout(() => {
          if (probeVid.videoWidth > 0 || probeVid.duration > 0) {
            resolve({
              duration: probeVid.duration || 5,
              width: probeVid.videoWidth,
              height: probeVid.videoHeight,
            });
          } else {
            reject(new Error('Timed out waiting for video metadata'));
          }
        }, 8000);

        probeVid.onloadedmetadata = () => {
          clearTimeout(timer);
          resolve({
            duration: probeVid.duration || 5,
            width: probeVid.videoWidth,
            height: probeVid.videoHeight,
          });
        };

        probeVid.onerror = () => {
          clearTimeout(timer);
          reject(new Error('Video element failed to load stream'));
        };
      });
    };

    const probeSingleUrl = async (probeUrl: string, index: number): Promise<MediaItem> => {
      if (!/^(https?:\/\/|blob:|data:|\/)/i.test(probeUrl)) {
        throw new Error(`Invalid URL: ${probeUrl}`);
      }
      try {
        new URL(probeUrl, window.location.origin);
      } catch {
        throw new Error(`Invalid URL: ${probeUrl}`);
      }

      let detectedType: MediaType = urlType;
      if (probeUrl.match(/\.(mp3|wav|ogg|aac|m4a)(\?.*)?$/i)) detectedType = 'audio';
      if (probeUrl.match(/\.(mp4|webm|mov|mkv)(\?.*)?$/i)) detectedType = 'video';
      if (probeUrl.match(/\.(png|jpg|jpeg|webp|gif)(\?.*)?$/i)) detectedType = 'image';

      let duration = 5;
      let width: number | undefined;
      let height: number | undefined;
      let waveformData: number[] | undefined;

      if (detectedType === 'video') {
        const meta = await tryProbeVideo(probeUrl);
        duration = meta.duration;
        width = meta.width;
        height = meta.height;
      } else if (detectedType === 'audio') {
        const probeAudio = new Audio();
        probeAudio.crossOrigin = 'anonymous';
        probeAudio.src = probeUrl;

        await new Promise((resolve) => {
          probeAudio.onloadedmetadata = () => {
            duration = probeAudio.duration || 5;
            resolve(null);
          };
          probeAudio.onerror = () => resolve(null);
          setTimeout(() => resolve(null), 4000);
        });

        try {
          waveformData = await generateWaveformData(probeUrl, 100);
        } catch {
          // Ignore waveform extraction fallback
        }
      } else if (detectedType === 'image') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = probeUrl;
        await new Promise((resolve) => {
          img.onload = () => {
            width = img.naturalWidth;
            height = img.naturalHeight;
            resolve(null);
          };
          img.onerror = () => resolve(null);
          setTimeout(() => resolve(null), 4000);
        });
      }

      const mediaName = probeUrl.split('/').pop()?.split('?')[0] || `Stream_${detectedType}`;

      return {
        id: `media_url_${Date.now()}_${index}_${Math.random().toString(36).substr(2, 5)}`,
        name: mediaName,
        type: detectedType,
        url: probeUrl,
        originalUrl: probeUrl,
        duration,
        width,
        height,
        source: 'url',
        waveformData,
        createdAt: Date.now() + index,
      };
    };

    try {
      let completedCount = 0;
      const results = await Promise.allSettled(
        urls.map(async (u, idx) => {
          try {
            return await probeSingleUrl(u, idx);
          } finally {
            completedCount += 1;
            setImportProgress({ completed: completedCount, total: urls.length });
          }
        })
      );

      const importedItems: MediaItem[] = [];
      const failedUrls: string[] = [];
      const errorMessages: string[] = [];

      results.forEach((res, idx) => {
        if (res.status === 'fulfilled') {
          importedItems.push(res.value);
        } else {
          failedUrls.push(urls[idx]);
          const reason = res.reason instanceof Error ? res.reason.message : 'Could not probe media URL';
          errorMessages.push(urls.length > 1 ? `${urls[idx]}: ${reason}` : reason);
        }
      });

      importedItems.forEach((item) => onAddMedia(item));

      // Automatically add imported videos in order to the end of the timeline and fit once at the end
      const videoItems = importedItems.filter((item) => item.type === 'video');
      videoItems.forEach((videoItem, idx) => {
        onAddClipToTimeline(videoItem, undefined, undefined, {
          appendToEnd: true,
          fitTimeline: idx === videoItems.length - 1,
        });
      });

      if (failedUrls.length === 0) {
        setUrlInput('');
        setActiveTab('library');
      } else {
        setUrlInput(failedUrls.join(', '));
        setUrlError(
          urls.length > 1
            ? `Failed to import ${failedUrls.length} of ${urls.length} URL(s): ${errorMessages.join(' | ')}`
            : errorMessages[0]
        );
      }
    } finally {
      setIsProbingUrl(false);
      setImportProgress(null);
    }
  };

  // Toggle preview playback for audio
  const togglePreview = (item: MediaItem) => {
    if (previewingId === item.id) {
      audioPreviewRef.current?.pause();
      setPreviewingId(null);
    } else {
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }
      const audio = new Audio(item.url);
      audio.onended = () => setPreviewingId(null);
      audio.play().catch(() => {});
      audioPreviewRef.current = audio;
      setPreviewingId(item.id);
    }
  };

  const filteredMedia = mediaList.filter((m) => {
    if (filterType === 'all') return true;
    return m.type === filterType;
  });

  return (
    <div id="media-library-panel" className="flex flex-col h-full bg-[#181818] border-r border-[#2a2a2a] select-none">
      {/* Navigation Tabs */}
      <div className="flex border-b border-[#2a2a2a] p-1.5 gap-1 bg-[#141414]">
        <button
          onClick={() => setActiveTab('library')}
          className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 ${
            activeTab === 'library'
              ? 'bg-[#252525] text-white shadow-sm border border-[#333333]'
              : 'text-gray-400 hover:text-gray-200 hover:bg-[#1e1e1e]'
          }`}
        >
          <Film className="w-3.5 h-3.5" />
          <span>Library ({mediaList.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('upload')}
          className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 ${
            activeTab === 'upload'
              ? 'bg-[#252525] text-white shadow-sm border border-[#333333]'
              : 'text-gray-400 hover:text-gray-200 hover:bg-[#1e1e1e]'
          }`}
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Upload</span>
        </button>

        <button
          onClick={() => setActiveTab('url')}
          className={`flex-1 py-1.5 px-2 text-xs font-medium rounded-md transition-colors flex items-center justify-center gap-1.5 ${
            activeTab === 'url'
              ? 'bg-[#252525] text-white shadow-sm border border-[#333333]'
              : 'text-gray-400 hover:text-gray-200 hover:bg-[#1e1e1e]'
          }`}
        >
          <Link className="w-3.5 h-3.5" />
          <span>URL</span>
        </button>
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-3">
        {/* TAB 1: ASSETS LIBRARY */}
        {activeTab === 'library' && (
          <div className="flex flex-col gap-3">
            {/* Filter pills and Clear Library button */}
            <div className="flex items-center justify-between gap-1.5">
              <div className="flex gap-1.5">
                {['all', 'video', 'audio', 'image'].map((t) => (
                  <button
                    key={t}
                    onClick={() => setFilterType(t)}
                    className={`text-[11px] font-medium capitalize px-2.5 py-1 rounded-full transition-colors ${
                      filterType === t
                        ? 'bg-blue-600/20 text-blue-400 border border-blue-500/50'
                        : 'bg-[#222222] text-gray-400 hover:text-gray-200 border border-transparent'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {mediaList.length > 0 && onClearLibrary && (
                <button
                  id="clear-media-library-btn"
                  onClick={() => {
                    onClearLibrary();
                  }}
                  className="text-[11px] text-red-400 hover:text-red-300 hover:bg-red-500/10 px-2 py-0.5 rounded transition-colors flex items-center gap-1 border border-red-500/20"
                  title="Clear entire media library"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {/* Media list */}
            {filteredMedia.length === 0 ? (
              <div className="text-center py-10 px-4 text-gray-500 text-xs flex flex-col items-center gap-2">
                <Film className="w-8 h-8 text-gray-700" />
                <p>No media in library.</p>
                <button
                  onClick={() => setActiveTab('upload')}
                  className="mt-2 text-blue-400 hover:underline font-medium"
                >
                  Upload files or add URL
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2">
                {filteredMedia.map((item) => (
                  <div
                    key={item.id}
                    className="group relative bg-[#1e1e1e] hover:bg-[#252525] border border-[#2a2a2a] hover:border-[#383838] rounded-lg p-2.5 flex items-start gap-3 transition-all"
                  >
                    {/* Media Thumbnail / Icon */}
                    <div className="w-12 h-12 rounded bg-[#141414] flex items-center justify-center shrink-0 overflow-hidden relative border border-[#2a2a2a] mt-0.5">
                      {item.type === 'video' ? (
                        <Film className="w-5 h-5 text-blue-400" />
                      ) : item.type === 'audio' ? (
                        <Music className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-amber-400" />
                      )}

                      {/* Quick Play preview button */}
                      {item.type === 'audio' && (
                        <button
                          onClick={() => togglePreview(item)}
                          className="absolute inset-0 bg-black/60 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity text-white"
                        >
                          {previewingId === item.id ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        </button>
                      )}
                    </div>

                    {/* Metadata */}
                    <div className="flex-1 min-w-0">
                      <h4 className="text-xs font-semibold text-gray-200 break-words whitespace-normal leading-snug select-text">
                        {item.name}
                      </h4>
                      <div className="flex items-center gap-2 mt-1.5 text-[10px] text-gray-400 flex-wrap">
                        <span className="uppercase px-1.5 py-0.5 rounded bg-[#141414] text-gray-300 font-mono border border-[#2a2a2a]">
                          {item.type}
                        </span>
                        <span>{formatDuration(item.duration)}</span>
                        {item.width && <span>{item.width}×{item.height}</span>}
                      </div>
                    </div>

                    {/* Actions: Delete & Add to Timeline */}
                    <div className="flex items-center gap-1 shrink-0 mt-0.5">
                      {onRemoveMedia && (
                        <button
                          id={`delete-media-item-${item.id}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (previewingId === item.id) {
                              audioPreviewRef.current?.pause();
                              setPreviewingId(null);
                            }
                            onRemoveMedia(item.id);
                          }}
                          className="p-1.5 text-gray-400 hover:text-red-400 hover:bg-red-500/20 active:scale-95 rounded-md transition-all border border-transparent hover:border-red-500/30"
                          title="Delete item from library"
                          aria-label={`Delete ${item.name} from library`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        id={`add-media-item-${item.id}`}
                        onClick={() => onAddClipToTimeline(item)}
                        className="p-1.5 bg-[#2a2a2a] hover:bg-blue-600 text-gray-300 hover:text-white rounded-md transition-all shadow-sm active:scale-95"
                        title="Add to Timeline at playhead"
                        aria-label={`Add ${item.name} to Timeline`}
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: UPLOAD LOCAL FILES */}
        {activeTab === 'upload' && (
          <div className="flex flex-col gap-4">
            <div
              id="media-upload-dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFiles(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all flex flex-col items-center justify-center gap-3 ${
                isDragging
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-[#333333] hover:border-[#444444] bg-[#141414] hover:bg-[#181818]'
              }`}
            >
              <div className="w-12 h-12 rounded-full bg-[#222222] flex items-center justify-center text-gray-300">
                <Upload className="w-6 h-6" />
              </div>
              <div>
                <p className="text-xs font-semibold text-gray-200">Drag & drop media files here</p>
                <p className="text-[11px] text-gray-400 mt-1">or click to browse from your device</p>
              </div>
              <p className="text-[10px] text-gray-500">Supports MP4, WebM, MP3, WAV, PNG, JPG</p>
              <div className="px-2.5 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-[10px] text-blue-300 font-medium">
                ⚡ Videos automatically append to timeline & fit view
              </div>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="video/*,audio/*,image/*"
                className="hidden"
                onChange={(e) => handleFiles(e.target.files)}
              />
            </div>
          </div>
        )}

        {/* TAB 3: DIRECT URL INGEST */}
        {activeTab === 'url' && (() => {
          const detectedUrls = parseMediaUrls(urlInput);
          const urlCount = detectedUrls.length;
          return (
            <form onSubmit={handleIngestUrl} className="flex flex-col gap-3">
              <div className="bg-[#141414] p-3 rounded-lg border border-[#2a2a2a] text-xs">
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-gray-300 font-medium">Direct Media URL(s)</label>
                  {urlCount > 1 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 font-medium">
                      {urlCount} URLs
                    </span>
                  )}
                </div>

                <textarea
                  rows={3}
                  required
                  placeholder="https://example.com/video1.mp4, https://example.com/video2.mp4"
                  value={urlInput}
                  onChange={(e) => {
                    setUrlInput(e.target.value);
                    if (urlError) setUrlError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      if (!isProbingUrl && urlInput.trim()) {
                        handleIngestUrl(e as unknown as React.FormEvent);
                      }
                    }
                  }}
                  className="w-full bg-[#1e1e1e] border border-[#2a2a2a] rounded px-2.5 py-1.5 text-xs text-gray-200 focus:border-blue-500 focus:outline-none placeholder:text-gray-600 resize-y min-h-[64px]"
                />
                <p className="mt-1 text-[10px] text-gray-500">
                  Separate multiple URLs with a comma (,)
                </p>

                <div className="mt-2.5 flex items-center gap-2">
                  <span className="text-gray-400 text-[11px]">Type:</span>
                  {(['video', 'audio', 'image'] as MediaType[]).map((t) => (
                    <label key={t} className="flex items-center gap-1 text-[11px] text-gray-300 capitalize cursor-pointer">
                      <input
                        type="radio"
                        name="urlType"
                        value={t}
                        checked={urlType === t}
                        onChange={() => setUrlType(t)}
                        className="accent-blue-500"
                      />
                      {t}
                    </label>
                  ))}
                </div>
              </div>

              {urlError && (
                <div className="p-2.5 rounded bg-red-950/50 border border-red-800/80 text-red-300 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span className="break-all">{urlError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isProbingUrl || urlCount === 0}
                className="w-full bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-medium text-xs py-2 rounded-lg transition-colors flex items-center justify-center gap-2 shadow-sm"
              >
                {isProbingUrl ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {importProgress && importProgress.total > 1
                        ? `Probing ${importProgress.completed}/${importProgress.total} URLs...`
                        : 'Probing stream & initializing metadata...'}
                    </span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {urlCount > 1
                        ? urlType === 'video'
                          ? `Import ${urlCount} & Add to Timeline`
                          : `Import ${urlCount} URLs`
                        : urlType === 'video'
                        ? 'Import & Add to Timeline'
                        : 'Import from URL'}
                    </span>
                  </>
                )}
              </button>
            </form>
          );
        })()}
      </div>
    </div>
  );
};
