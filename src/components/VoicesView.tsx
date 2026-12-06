import {useMemo, useState} from 'react';
import {Check, Loader2, Mic, Pause, Play, RefreshCw, Search} from 'lucide-react';
import type {ElevenLabsVoice} from '../types';

interface VoicesViewProps {
  voices: ElevenLabsVoice[];
  selectedVoiceId: string;
  previewingVoiceId: string | null;
  isLoading: boolean;
  onSelectAndOpenStudio: (voice: ElevenLabsVoice) => void;
  onTogglePreview: (voice: ElevenLabsVoice) => void;
  onRefreshVoices: () => void;
  onLookupVoiceId: (voiceId: string) => Promise<void>;
}

const PERSONAL_CATEGORIES = new Set(['cloned', 'professional', 'generated']);

function categoryTitle(category: string): string {
  if (category === 'cloned') return 'Instant Voice Clone';
  if (category === 'professional') return 'Professional Voice Clone';
  if (category === 'generated') return 'Voice Design';
  if (category === 'high_quality') return 'Curated Library';
  return 'Premade Voice';
}

export function VoicesView({
  voices,
  selectedVoiceId,
  previewingVoiceId,
  isLoading,
  onSelectAndOpenStudio,
  onTogglePreview,
  onRefreshVoices,
  onLookupVoiceId,
}: VoicesViewProps) {
  const [query, setQuery] = useState('');
  const [customVoiceId, setCustomVoiceId] = useState('');
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return voices;
    return voices.filter((v) => {
      const labels = Object.values(v.labels || {}).join(' ').toLowerCase();
      return (
        v.name.toLowerCase().includes(q) ||
        v.voice_id.toLowerCase().includes(q) ||
        labels.includes(q) ||
        (v.description || '').toLowerCase().includes(q)
      );
    });
  }, [voices, query]);

  const personalVoices = useMemo(
    () => filtered.filter((v) => PERSONAL_CATEGORIES.has(v.category)),
    [filtered],
  );
  const libraryVoices = useMemo(
    () => filtered.filter((v) => !PERSONAL_CATEGORIES.has(v.category)),
    [filtered],
  );

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customVoiceId.trim();
    if (!trimmed) return;
    setLookupError(null);
    setIsLookingUp(true);
    try {
      await onLookupVoiceId(trimmed);
      setCustomVoiceId('');
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to find Voice ID');
    } finally {
      setIsLookingUp(false);
    }
  };

  const renderVoiceRow = (voice: ElevenLabsVoice) => {
    const isSelected = voice.voice_id === selectedVoiceId;
    const isPreviewing = previewingVoiceId === voice.voice_id;
    const details = [
      categoryTitle(voice.category),
      voice.labels?.accent,
      voice.labels?.age,
      voice.labels?.gender,
      voice.labels?.use_case,
    ].filter(Boolean);

    return (
      <div
        key={voice.voice_id}
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 transition-colors ${
          isSelected ? 'bg-blue-50/50' : 'hover:bg-slate-50/80'
        }`}
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            <h3 className="text-sm font-semibold text-slate-900 truncate">{voice.name}</h3>
            <span className="font-mono text-xs text-slate-400 truncate">{voice.voice_id}</span>
          </div>
          <p className="text-xs text-slate-600 mt-1">{details.join(' · ')}</p>
          {voice.description && (
            <p className="text-xs text-slate-500 mt-1 line-clamp-2 max-w-2xl">
              {voice.description}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {voice.preview_url && (
            <button
              type="button"
              onClick={() => onTogglePreview(voice)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isPreviewing
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
              }`}
            >
              {isPreviewing ? (
                <>
                  <Pause className="w-3.5 h-3.5" />
                  Stop Sample
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5" />
                  Preview
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onSelectAndOpenStudio(voice)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isSelected
                ? 'bg-slate-900 text-white'
                : 'bg-blue-600 text-white hover:bg-blue-700'
            }`}
          >
            {isSelected ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Active in Studio
              </>
            ) : (
              'Use Voice'
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Your ElevenLabs Voices</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Personal cloned voices, Voice Design creations, and library voices synced from your account.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by name, accent, or ID..."
              className="w-60 h-9 pl-8 pr-3 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
            />
          </div>

          <form onSubmit={handleLookup} className="flex items-center gap-2">
            <input
              type="text"
              value={customVoiceId}
              onChange={(e) => setCustomVoiceId(e.target.value)}
              placeholder="Add Voice ID..."
              className="w-44 h-9 px-3 font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
            />
            <button
              type="submit"
              disabled={!customVoiceId.trim() || isLookingUp}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isLookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Fetch ID'}
            </button>
          </form>

          <button
            type="button"
            onClick={onRefreshVoices}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {lookupError && (
        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 text-xs text-red-700">
          {lookupError}
        </div>
      )}

      {/* Personal & Cloned Voices Section */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mic className="w-4 h-4 text-blue-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Personal & Cloned Voices
            </h2>
          </div>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {personalVoices.length}
          </span>
        </div>

        {personalVoices.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-600">
              No cloned or generated personal voices found in this filter.
            </p>
            <p className="text-xs text-slate-500 mt-1">
              If your voice is shared or created in VoiceLab, paste its Voice ID above to load it directly.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">{personalVoices.map(renderVoiceRow)}</div>
        )}
      </section>

      {/* Premade Library Section */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Library Voices</h2>
          <span className="font-mono text-xs tabular-nums text-slate-500">
            {libraryVoices.length}
          </span>
        </div>

        {libraryVoices.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No library voices match your search.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">{libraryVoices.map(renderVoiceRow)}</div>
        )}
      </section>
    </div>
  );
}
