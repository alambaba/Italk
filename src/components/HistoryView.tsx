import {useEffect, useState} from 'react';
import {
  ArrowUpRight,
  Download,
  Loader2,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type {AccountHistoryItem, AudioTake} from '../types';

interface HistoryViewProps {
  localTakes: AudioTake[];
  activeTakeId: string | null;
  onPlayLocalTake: (take: AudioTake) => void;
  onDeleteLocalTake: (id: string) => void;
  onLoadScriptToStudio: (text: string, voiceId: string) => void;
  onPlayRemoteHistory: (item: AccountHistoryItem) => Promise<void>;
}

export function HistoryView({
  localTakes,
  activeTakeId,
  onPlayLocalTake,
  onDeleteLocalTake,
  onLoadScriptToStudio,
  onPlayRemoteHistory,
}: HistoryViewProps) {
  const [tab, setTab] = useState<'local' | 'account'>('local');
  const [remoteItems, setRemoteItems] = useState<AccountHistoryItem[]>([]);
  const [isLoadingRemote, setIsLoadingRemote] = useState(false);
  const [remoteNote, setRemoteNote] = useState<string | null>(null);
  const [loadingItemId, setLoadingItemId] = useState<string | null>(null);

  const fetchAccountHistory = async () => {
    setIsLoadingRemote(true);
    setRemoteNote(null);
    try {
      const res = await fetch('/api/history');
      const data = (await res.json()) as {
        items?: AccountHistoryItem[];
        permissionMissing?: boolean;
        message?: string;
      };
      if (!res.ok) {
        setRemoteNote(data.message || 'Unable to load account history.');
        setRemoteItems([]);
      } else if (data.permissionMissing) {
        setRemoteNote(
          'Your ElevenLabs API key does not include History Read permission. Local session takes remain available.',
        );
        setRemoteItems([]);
      } else {
        setRemoteItems(data.items || []);
      }
    } catch {
      setRemoteNote('Network error loading account history.');
    } finally {
      setIsLoadingRemote(false);
    }
  };

  useEffect(() => {
    if (tab === 'account' && remoteItems.length === 0 && !remoteNote) {
      fetchAccountHistory();
    }
  }, [tab]);

  const handleDownloadTake = (take: AudioTake) => {
    const url = URL.createObjectURL(take.blob);
    const a = document.createElement('a');
    a.href = url;
    const cleanVoice = take.voiceName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    a.download = `${cleanVoice || 'speech'}-${take.id.slice(0, 6)}.mp3`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleDeleteRemote = async (historyItemId: string) => {
    try {
      const res = await fetch(`/api/history/${encodeURIComponent(historyItemId)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setRemoteItems((prev) =>
          prev.filter((item) => item.history_item_id !== historyItemId),
        );
      }
    } catch {
      // Ignore network errors
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Generation History</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Replay takes, inspect settings, download MP3 files, or reload scripts into the editor.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('local')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'local'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Browser Takes ({localTakes.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('account')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === 'account'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              ElevenLabs Account
            </button>
          </div>

          {tab === 'account' && (
            <button
              type="button"
              onClick={fetchAccountHistory}
              disabled={isLoadingRemote}
              aria-label="Refresh ElevenLabs account history"
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingRemote ? 'animate-spin' : ''}`} />
              Sync
            </button>
          )}
        </div>
      </div>

      {tab === 'local' ? (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {localTakes.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-slate-800">No saved takes yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Generated speech clips are automatically stored here for instant replay and download.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {localTakes.map((take) => {
                const isActive = take.id === activeTakeId;
                return (
                  <div
                    key={take.id}
                    className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      isActive ? 'bg-blue-50/40' : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-900 text-sm">
                          {take.voiceName}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{take.modelId}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          {take.durationSeconds > 0
                            ? `${take.durationSeconds.toFixed(1)}s`
                            : 'MP3'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {new Date(take.createdAt).toLocaleString([], {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700 mt-1.5 line-clamp-2">{take.text}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayLocalTake(take)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                        Load & Play
                      </button>
                      <button
                        type="button"
                        onClick={() => onLoadScriptToStudio(take.text, take.voiceId)}
                        className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        Reuse Text
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadTake(take)}
                        aria-label="Download MP3"
                        className="w-9 h-9 inline-flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteLocalTake(take.id)}
                        aria-label="Delete take"
                        className="w-9 h-9 inline-flex items-center justify-center text-slate-500 bg-white border border-slate-200 rounded-lg hover:bg-red-50 hover:text-red-600 hover:border-red-200 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {isLoadingRemote ? (
            <div className="p-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-4 h-4 animate-spin" />
              Loading ElevenLabs account history...
            </div>
          ) : remoteNote ? (
            <div className="p-8 text-center text-xs text-slate-600">{remoteNote}</div>
          ) : remoteItems.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No account history items found.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {remoteItems.map((item) => (
                <div
                  key={item.history_item_id}
                  className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-slate-50/80"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-semibold text-slate-900 text-sm">
                        {item.voice_name}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{item.model_id}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{item.character_count} chars</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(item.date_unix * 1000).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="text-sm text-slate-700 mt-1.5 line-clamp-2">{item.text}</p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={loadingItemId === item.history_item_id}
                      onClick={async () => {
                        setLoadingItemId(item.history_item_id);
                        try {
                          await onPlayRemoteHistory(item);
                        } finally {
                          setLoadingItemId(null);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-blue-600 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {loadingItemId === item.history_item_id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                      Play Audio
                    </button>
                    <button
                      type="button"
                      onClick={() => onLoadScriptToStudio(item.text, item.voice_id)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      Reuse Text
                    </button>
                    <a
                      href={`/api/history/${encodeURIComponent(item.history_item_id)}/audio`}
                      download={`${item.voice_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${item.history_item_id.slice(0, 6)}.mp3`}
                      aria-label="Download MP3"
                      className="w-9 h-9 inline-flex items-center justify-center text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => handleDeleteRemote(item.history_item_id)}
                      aria-label="Delete from ElevenLabs history"
                      className="w-9 h-9 inline-flex items-center justify-center text-slate-500 bg-white border border-slate-200 rounded-lg hover:bg-red-50 hover:text-red-600 hover:border-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
