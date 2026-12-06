import {useMemo, useState} from 'react';
import {
  Check,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {ElevenLabsModel, ElevenLabsVoice, VoiceSettings} from '../types';

interface VoiceSidebarProps {
  voices: ElevenLabsVoice[];
  models: ElevenLabsModel[];
  selectedVoiceId: string;
  selectedModelId: string;
  outputFormat: string;
  voiceSettings: VoiceSettings;
  isLoadingVoices: boolean;
  previewingVoiceId: string | null;
  onSelectVoice: (voice: ElevenLabsVoice) => void;
  onSelectModel: (modelId: string) => void;
  onSelectOutputFormat: (format: string) => void;
  onChangeSettings: (next: VoiceSettings) => void;
  onResetSettings: () => void;
  onTogglePreview: (voice: ElevenLabsVoice) => void;
  onLookupVoiceId: (voiceId: string) => Promise<void>;
}

const PERSONAL_CATEGORIES = new Set(['cloned', 'professional', 'generated']);

function formatCategoryLabel(category: string): string {
  if (category === 'cloned') return 'Cloned';
  if (category === 'professional') return 'Professional';
  if (category === 'generated') return 'Generated';
  if (category === 'high_quality') return 'Library';
  return 'Premade';
}

export function VoiceSidebar({
  voices,
  models,
  selectedVoiceId,
  selectedModelId,
  outputFormat,
  voiceSettings,
  isLoadingVoices,
  previewingVoiceId,
  onSelectVoice,
  onSelectModel,
  onSelectOutputFormat,
  onChangeSettings,
  onResetSettings,
  onTogglePreview,
  onLookupVoiceId,
}: VoiceSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterTab, setFilterTab] = useState<'all' | 'personal' | 'premade'>('all');
  const [customVoiceId, setCustomVoiceId] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [lookupError, setLookupError] = useState<string | null>(null);

  const personalCount = useMemo(
    () => voices.filter((v) => PERSONAL_CATEGORIES.has(v.category)).length,
    [voices],
  );

  const filteredVoices = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return voices.filter((voice) => {
      if (filterTab === 'personal' && !PERSONAL_CATEGORIES.has(voice.category)) {
        return false;
      }
      if (filterTab === 'premade' && PERSONAL_CATEGORIES.has(voice.category)) {
        return false;
      }
      if (!query) return true;
      const labelsText = Object.values(voice.labels || {}).join(' ').toLowerCase();
      return (
        voice.name.toLowerCase().includes(query) ||
        voice.voice_id.toLowerCase().includes(query) ||
        labelsText.includes(query)
      );
    });
  }, [voices, filterTab, searchQuery]);

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customVoiceId.trim();
    if (!trimmed) return;
    setLookupError(null);
    setIsLookingUp(true);
    try {
      await onLookupVoiceId(trimmed);
      setCustomVoiceId('');
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : 'Unable to load Voice ID');
    } finally {
      setIsLookingUp(false);
    }
  };

  const fallbackModels: ElevenLabsModel[] =
    models.length > 0
      ? models
      : [
          {
            model_id: 'eleven_multilingual_v2',
            name: 'Eleven Multilingual v2',
            description: 'Rich emotional nuance across 29 languages',
            can_do_text_to_speech: true,
          },
          {
            model_id: 'eleven_flash_v2_5',
            name: 'Eleven Flash v2.5',
            description: 'Ultra-low latency speech synthesis',
            can_do_text_to_speech: true,
          },
          {
            model_id: 'eleven_turbo_v2_5',
            name: 'Eleven Turbo v2.5',
            description: 'Balanced speed and natural cadence',
            can_do_text_to_speech: true,
          },
        ];

  return (
    <aside className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
      {/* Voice Picker Section */}
      <div className="p-4 border-b border-slate-100">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-slate-900">Voice Selection</h2>
          <span className="text-xs text-slate-500 tabular-nums">
            {personalCount > 0 ? `${personalCount} personal` : `${voices.length} voices`}
          </span>
        </div>

        {/* Search Input */}
        <div className="relative mb-2.5">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search voices or labels..."
            className="w-full h-9 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white transition-colors"
          />
        </div>

        {/* Segmented Filter Controls */}
        <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
          {(
            [
              {id: 'all', label: 'All'},
              {id: 'personal', label: 'My Voices'},
              {id: 'premade', label: 'Library'},
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterTab(tab.id)}
              className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filterTab === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Scrollable Voice List */}
      <div className="max-h-[264px] overflow-y-auto divide-y divide-slate-100">
        {isLoadingVoices ? (
          <div className="p-4 space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="h-11 bg-slate-100 rounded-lg animate-pulse" />
            ))}
          </div>
        ) : filteredVoices.length === 0 ? (
          <div className="p-5 text-center">
            <p className="text-xs text-slate-500">
              {voices.length === 0
                ? 'No voices loaded yet.'
                : 'No voices match this filter.'}
            </p>
          </div>
        ) : (
          filteredVoices.map((voice) => {
            const isSelected = voice.voice_id === selectedVoiceId;
            const isPreviewing = previewingVoiceId === voice.voice_id;
            const metaParts = [
              formatCategoryLabel(voice.category),
              voice.labels?.accent,
              voice.labels?.gender,
            ].filter(Boolean);

            return (
              <div
                key={voice.voice_id}
                className={`flex items-center justify-between gap-2 px-4 py-2.5 transition-colors ${
                  isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectVoice(voice)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-sm font-medium truncate ${
                        isSelected ? 'text-blue-700' : 'text-slate-900'
                      }`}
                    >
                      {voice.name}
                    </span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                  </div>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {metaParts.join(' · ')}
                  </p>
                </button>

                {voice.preview_url && (
                  <button
                    type="button"
                    onClick={() => onTogglePreview(voice)}
                    aria-label={
                      isPreviewing ? `Stop ${voice.name} sample` : `Preview ${voice.name}`
                    }
                    className={`w-8 h-8 inline-flex items-center justify-center rounded-lg border transition-colors shrink-0 cursor-pointer ${
                      isPreviewing
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    {isPreviewing ? (
                      <Pause className="w-3.5 h-3.5" />
                    ) : (
                      <Play className="w-3.5 h-3.5 ml-0.5" />
                    )}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Direct Voice ID Lookup */}
      <form onSubmit={handleLookupSubmit} className="p-4 border-t border-slate-100 bg-slate-50/60">
        <label htmlFor="custom-voice-id" className="block text-xs font-medium text-slate-700 mb-1.5">
          Load by ElevenLabs Voice ID
        </label>
        <div className="flex items-center gap-2">
          <input
            id="custom-voice-id"
            type="text"
            value={customVoiceId}
            onChange={(e) => setCustomVoiceId(e.target.value)}
            placeholder="e.g. 21m00Tcm4TlvDq8ikWAM"
            className="flex-1 min-w-0 h-8 px-2.5 font-mono text-xs text-slate-900 placeholder:text-slate-400 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
          />
          <button
            type="submit"
            disabled={!customVoiceId.trim() || isLookingUp}
            className="h-8 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {isLookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Load'}
          </button>
        </div>
        {lookupError && <p className="text-xs text-red-600 mt-1.5">{lookupError}</p>}
      </form>

      {/* Model & Voice Tuning Controls */}
      <div className="p-4 border-t border-slate-200 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
            <span>Voice Tuning</span>
          </div>
          <button
            type="button"
            onClick={onResetSettings}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            Reset
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3">
          <div>
            <label htmlFor="model-select" className="block text-xs font-medium text-slate-700 mb-1">
              Synthesis Model
            </label>
            <select
              id="model-select"
              value={selectedModelId}
              onChange={(e) => onSelectModel(e.target.value)}
              className="w-full h-9 px-2.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
            >
              {fallbackModels.map((model) => (
                <option key={model.model_id} value={model.model_id}>
                  {model.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="format-select" className="block text-xs font-medium text-slate-700 mb-1">
              Output Format
            </label>
            <select
              id="format-select"
              value={outputFormat}
              onChange={(e) => onSelectOutputFormat(e.target.value)}
              className="w-full h-9 px-2.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 focus:bg-white"
            >
              <option value="mp3_44100_128">MP3 · 44.1 kHz · 128 kbps</option>
              <option value="mp3_44100_192">MP3 · 44.1 kHz · 192 kbps</option>
              <option value="mp3_22050_32">MP3 · 22.05 kHz · 32 kbps</option>
            </select>
          </div>
        </div>

        {/* Sliders */}
        <div className="space-y-3 pt-1">
          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="slider-stability" className="font-medium text-slate-700">
                Stability
              </label>
              <span className="font-mono tabular-nums text-slate-600">
                {Math.round(voiceSettings.stability * 100)}%
              </span>
            </div>
            <input
              id="slider-stability"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={voiceSettings.stability}
              onChange={(e) =>
                onChangeSettings({...voiceSettings, stability: Number(e.target.value)})
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="slider-similarity" className="font-medium text-slate-700">
                Similarity Boost
              </label>
              <span className="font-mono tabular-nums text-slate-600">
                {Math.round(voiceSettings.similarity_boost * 100)}%
              </span>
            </div>
            <input
              id="slider-similarity"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={voiceSettings.similarity_boost}
              onChange={(e) =>
                onChangeSettings({
                  ...voiceSettings,
                  similarity_boost: Number(e.target.value),
                })
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="slider-style" className="font-medium text-slate-700">
                Style Exaggeration
              </label>
              <span className="font-mono tabular-nums text-slate-600">
                {Math.round(voiceSettings.style * 100)}%
              </span>
            </div>
            <input
              id="slider-style"
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={voiceSettings.style}
              onChange={(e) =>
                onChangeSettings({...voiceSettings, style: Number(e.target.value)})
              }
              className="w-full studio-slider"
            />
          </div>

          <div>
            <div className="flex items-center justify-between text-xs mb-1">
              <label htmlFor="slider-speed" className="font-medium text-slate-700">
                Speaking Speed
              </label>
              <span className="font-mono tabular-nums text-slate-600">
                {voiceSettings.speed.toFixed(2)}x
              </span>
            </div>
            <input
              id="slider-speed"
              type="range"
              min={0.7}
              max={1.2}
              step={0.05}
              value={voiceSettings.speed}
              onChange={(e) =>
                onChangeSettings({...voiceSettings, speed: Number(e.target.value)})
              }
              className="w-full studio-slider"
            />
          </div>

          <label className="flex items-center justify-between pt-1 cursor-pointer">
            <span className="text-xs font-medium text-slate-700">Speaker Boost</span>
            <input
              type="checkbox"
              checked={voiceSettings.use_speaker_boost}
              onChange={(e) =>
                onChangeSettings({
                  ...voiceSettings,
                  use_speaker_boost: e.target.checked,
                })
              }
              className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>
        </div>
      </div>
    </aside>
  );
}
