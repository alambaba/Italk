import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertCircle,
  KeyRound,
  Loader2,
  Play,
  RefreshCw,
  Volume2,
} from 'lucide-react';
import {HistoryView} from './components/HistoryView';
import {VoiceSidebar} from './components/VoiceSidebar';
import {VoicesView} from './components/VoicesView';
import {WaveformPlayer} from './components/WaveformPlayer';
import {
  analyzeAudioBlob,
  loadSavedTakes,
  removeTake,
  saveTake,
} from './lib/audioStore';
import type {
  AccountHistoryItem,
  AudioTake,
  ElevenLabsModel,
  ElevenLabsVoice,
  StudioView,
  SubscriptionInfo,
  VoiceSettings,
} from './types';

const DEFAULT_SETTINGS: VoiceSettings = {
  stability: 0.5,
  similarity_boost: 0.75,
  style: 0,
  use_speaker_boost: true,
  speed: 1.0,
};

const SAMPLE_SCRIPTS = [
  {
    label: 'Podcast Intro',
    text: 'Welcome back to the show. Today we are looking at how natural voice synthesis is transforming storytelling, audio production, and independent publishing.',
  },
  {
    label: 'Product Narration',
    text: 'Designed for clarity from the very first word. Write your script, tune pacing and tone in real time, and export studio-ready audio in seconds.',
  },
  {
    label: 'Conversational',
    text: 'Hey, just checking in before the afternoon session. I sent over the updated script notes, so let me know if you want to adjust the opening line.',
  },
];

const PERSONAL_CATEGORIES = new Set(['cloned', 'professional', 'generated']);

export default function App() {
  const [view, setView] = useState<StudioView>('studio');
  const [voices, setVoices] = useState<ElevenLabsVoice[]>([]);
  const [models, setModels] = useState<ElevenLabsModel[]>([]);
  const [subscription, setSubscription] = useState<SubscriptionInfo | null>(null);

  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('');
  const [selectedModelId, setSelectedModelId] = useState<string>('eleven_multilingual_v2');
  const [outputFormat, setOutputFormat] = useState<string>('mp3_44100_128');
  const [voiceSettings, setVoiceSettings] = useState<VoiceSettings>(DEFAULT_SETTINGS);

  const [scriptText, setScriptText] = useState<string>(SAMPLE_SCRIPTS[0].text);
  const [localTakes, setLocalTakes] = useState<AudioTake[]>([]);
  const [activeTake, setActiveTake] = useState<AudioTake | null>(null);

  const [isLoadingVoices, setIsLoadingVoices] = useState<boolean>(true);
  const [missingApiKey, setMissingApiKey] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const selectedVoice = useMemo(
    () => voices.find((v) => v.voice_id === selectedVoiceId) || null,
    [voices, selectedVoiceId],
  );

  const applyVoiceDefaults = useCallback((voice: ElevenLabsVoice) => {
    setSelectedVoiceId(voice.voice_id);
    if (voice.settings) {
      setVoiceSettings({
        stability: voice.settings.stability,
        similarity_boost: voice.settings.similarity_boost,
        style: voice.settings.style,
        use_speaker_boost: voice.settings.use_speaker_boost,
        speed: 1.0,
      });
    } else {
      setVoiceSettings(DEFAULT_SETTINGS);
    }
  }, []);

  const fetchVoices = useCallback(async () => {
    setIsLoadingVoices(true);
    setLoadError(null);
    setMissingApiKey(false);

    try {
      const res = await fetch('/api/voices');
      const data = (await res.json()) as {
        error?: string;
        message?: string;
        voices?: ElevenLabsVoice[];
        models?: ElevenLabsModel[];
        subscription?: SubscriptionInfo | null;
        defaultVoiceId?: string | null;
      };

      if (res.status === 401 && data.error === 'MISSING_API_KEY') {
        setMissingApiKey(true);
        setVoices([]);
        return;
      }

      if (!res.ok) {
        setLoadError(data.message || 'Unable to connect to ElevenLabs.');
        return;
      }

      const loadedVoices = data.voices || [];
      setVoices(loadedVoices);
      setModels(data.models || []);
      setSubscription(data.subscription || null);

      if (loadedVoices.length > 0) {
        const preferred =
          (data.defaultVoiceId &&
            loadedVoices.find((v) => v.voice_id === data.defaultVoiceId)) ||
          loadedVoices.find((v) => PERSONAL_CATEGORIES.has(v.category)) ||
          loadedVoices[0];

        setSelectedVoiceId((current) => {
          if (current && loadedVoices.some((v) => v.voice_id === current)) {
            return current;
          }
          if (preferred.settings) {
            setVoiceSettings({
              stability: preferred.settings.stability,
              similarity_boost: preferred.settings.similarity_boost,
              style: preferred.settings.style,
              use_speaker_boost: preferred.settings.use_speaker_boost,
              speed: 1.0,
            });
          }
          return preferred.voice_id;
        });
      }
    } catch {
      setLoadError('Network error while connecting to VocalStudio backend.');
    } finally {
      setIsLoadingVoices(false);
    }
  }, []);

  useEffect(() => {
    fetchVoices();
    loadSavedTakes().then((takes) => {
      setLocalTakes(takes);
      if (takes.length > 0) {
        setActiveTake(takes[0]);
      }
    });
  }, [fetchVoices]);

  // Cleanup preview audio on unmount
  useEffect(() => {
    return () => {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
        previewAudioRef.current = null;
      }
    };
  }, []);

  const handleTogglePreview = useCallback(
    (voice: ElevenLabsVoice) => {
      if (!voice.preview_url) return;

      if (previewingVoiceId === voice.voice_id && previewAudioRef.current) {
        previewAudioRef.current.pause();
        setPreviewingVoiceId(null);
        return;
      }

      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }

      const audio = new Audio(voice.preview_url);
      previewAudioRef.current = audio;
      setPreviewingVoiceId(voice.voice_id);

      audio.onended = () => setPreviewingVoiceId(null);
      audio.onerror = () => setPreviewingVoiceId(null);
      audio.play().catch(() => setPreviewingVoiceId(null));
    },
    [previewingVoiceId],
  );

  const handleLookupVoiceId = useCallback(
    async (voiceId: string) => {
      const res = await fetch(`/api/voices/${encodeURIComponent(voiceId)}`);
      const data = (await res.json()) as {
        voice?: ElevenLabsVoice;
        message?: string;
      };
      if (!res.ok || !data.voice) {
        throw new Error(data.message || 'Voice ID could not be loaded.');
      }

      const fetched = data.voice;
      setVoices((prev) => {
        const exists = prev.some((v) => v.voice_id === fetched.voice_id);
        return exists ? prev : [fetched, ...prev];
      });
      applyVoiceDefaults(fetched);
    },
    [applyVoiceDefaults],
  );

  const handleGenerate = useCallback(async () => {
    if (!selectedVoiceId || !scriptText.trim() || isGenerating) return;

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      setPreviewingVoiceId(null);
    }

    setIsGenerating(true);
    setGenerateError(null);

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          voiceId: selectedVoiceId,
          text: scriptText.trim(),
          modelId: selectedModelId,
          outputFormat,
          voiceSettings,
        }),
      });

      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as {message?: string};
        throw new Error(errData.message || `Synthesis failed (${res.status}).`);
      }

      const blob = await res.blob();
      const historyItemId = res.headers.get('X-History-Item-Id') || undefined;
      const costHeader = res.headers.get('X-Character-Cost');
      const characterCost = costHeader ? Number(costHeader) : scriptText.trim().length;

      const {durationSeconds, peaks} = await analyzeAudioBlob(blob);

      const newTake: AudioTake = {
        id: crypto.randomUUID(),
        historyItemId,
        voiceId: selectedVoiceId,
        voiceName: selectedVoice?.name || 'ElevenLabs Voice',
        modelId: selectedModelId,
        text: scriptText.trim(),
        createdAt: Date.now(),
        durationSeconds,
        characterCost: Number.isFinite(characterCost) ? characterCost : scriptText.trim().length,
        peaks,
        blob,
        voiceSettings: {...voiceSettings},
      };

      setActiveTake(newTake);
      setLocalTakes((prev) => [newTake, ...prev].slice(0, 25));
      await saveTake(newTake);

      // Update local subscription character count optimistically
      setSubscription((prev) =>
        prev
          ? {
              ...prev,
              character_count: prev.character_count + newTake.characterCost,
            }
          : null,
      );
    } catch (err) {
      setGenerateError(
        err instanceof Error ? err.message : 'Unable to synthesize speech.',
      );
    } finally {
      setIsGenerating(false);
    }
  }, [
    selectedVoiceId,
    selectedVoice,
    scriptText,
    isGenerating,
    selectedModelId,
    outputFormat,
    voiceSettings,
  ]);

  const handlePlayRemoteHistory = useCallback(async (item: AccountHistoryItem) => {
    const res = await fetch(`/api/history/${encodeURIComponent(item.history_item_id)}/audio`);
    if (!res.ok) {
      throw new Error('Failed to load audio from ElevenLabs history.');
    }
    const blob = await res.blob();
    const {durationSeconds, peaks} = await analyzeAudioBlob(blob);
    const take: AudioTake = {
      id: `remote-${item.history_item_id}`,
      historyItemId: item.history_item_id,
      voiceId: item.voice_id,
      voiceName: item.voice_name,
      modelId: item.model_id,
      text: item.text,
      createdAt: item.date_unix * 1000,
      durationSeconds,
      characterCost: item.character_count,
      peaks,
      blob,
      voiceSettings: DEFAULT_SETTINGS,
    };
    setActiveTake(take);
    setView('studio');
  }, []);

  const handleDeleteTake = useCallback(
    async (id: string) => {
      setLocalTakes((prev) => prev.filter((t) => t.id !== id));
      if (activeTake?.id === id) {
        setActiveTake(null);
      }
      await removeTake(id);
    },
    [activeTake],
  );

  const handleResetSettings = useCallback(() => {
    if (selectedVoice?.settings) {
      setVoiceSettings({
        stability: selectedVoice.settings.stability,
        similarity_boost: selectedVoice.settings.similarity_boost,
        style: selectedVoice.settings.style,
        use_speaker_boost: selectedVoice.settings.use_speaker_boost,
        speed: 1.0,
      });
    } else {
      setVoiceSettings(DEFAULT_SETTINGS);
    }
  }, [selectedVoice]);

  const handleNewScript = () => {
    setView('studio');
    setScriptText('');
    setGenerateError(null);
    setTimeout(() => textareaRef.current?.focus(), 50);
  };

  const wordCount = useMemo(() => {
    const trimmed = scriptText.trim();
    return trimmed ? trimmed.split(/\s+/).length : 0;
  }, [scriptText]);

  const charCount = scriptText.length;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <a
            href="#studio"
            onClick={(e) => {
              e.preventDefault();
              setView('studio');
            }}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            VocalStudio
          </a>

          {/* Zone 2: Clean single-line navigation links */}
          <nav aria-label="Primary" className="flex items-center gap-6 h-full">
            {(
              [
                {id: 'studio', label: 'Studio'},
                {id: 'voices', label: 'My Voices'},
                {id: 'history', label: 'History'},
              ] as const
            ).map((navItem) => {
              const active = view === navItem.id;
              return (
                <button
                  key={navItem.id}
                  type="button"
                  onClick={() => setView(navItem.id)}
                  className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-blue-600 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {navItem.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleNewScript}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              New Script
            </button>
          </div>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6">
        {missingApiKey ? (
          <section className="max-w-2xl mx-auto mt-8 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <div className="flex items-start gap-4">
              <div className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 text-slate-700">
                <KeyRound className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h1 className="text-lg font-semibold text-slate-900">
                  Connect your ElevenLabs account
                </h1>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Add your <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">ELEVENLABS_API_KEY</code> in
                  the AI Studio <strong>Secrets</strong> panel so VocalStudio can load your personal
                  cloned voices and synthesize speech securely from the server.
                </p>

                <div className="mt-4 pt-4 border-t border-slate-100 text-xs text-slate-600 space-y-1.5">
                  <p>
                    1. Open Settings → Secrets in the AI Studio toolbar and add{' '}
                    <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">ELEVENLABS_API_KEY</code>.
                  </p>
                  <p>
                    2. Optionally add{' '}
                    <code className="font-mono bg-slate-100 px-1 py-0.5 rounded">ELEVENLABS_VOICE_ID</code>{' '}
                    if you want a specific voice selected automatically on startup.
                  </p>
                </div>

                <div className="mt-5">
                  <button
                    type="button"
                    onClick={fetchVoices}
                    disabled={isLoadingVoices}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isLoadingVoices ? 'animate-spin' : ''}`} />
                    Check Connection
                  </button>
                </div>
              </div>
            </div>
          </section>
        ) : (
          <>
            {loadError && (
              <div className="mb-5 bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 text-xs text-red-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{loadError}</span>
                </div>
                <button
                  type="button"
                  onClick={fetchVoices}
                  className="text-xs font-medium text-red-800 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Retry
                </button>
              </div>
            )}

            {view === 'studio' && (
              <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6 items-start">
                {/* Left Sidebar: Voice & Synthesis Controls */}
                <VoiceSidebar
                  voices={voices}
                  models={models}
                  selectedVoiceId={selectedVoiceId}
                  selectedModelId={selectedModelId}
                  outputFormat={outputFormat}
                  voiceSettings={voiceSettings}
                  isLoadingVoices={isLoadingVoices}
                  previewingVoiceId={previewingVoiceId}
                  onSelectVoice={applyVoiceDefaults}
                  onSelectModel={setSelectedModelId}
                  onSelectOutputFormat={setOutputFormat}
                  onChangeSettings={setVoiceSettings}
                  onResetSettings={handleResetSettings}
                  onTogglePreview={handleTogglePreview}
                  onLookupVoiceId={handleLookupVoiceId}
                />

                {/* Right Main Stage: Composer + Waveform Player */}
                <div className="space-y-5 min-w-0">
                  {/* Context Metadata Strip (Zero Pills, Unboxed Text) */}
                  <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 min-w-0">
                      <span className="font-semibold text-sm text-slate-900 truncate">
                        {selectedVoice ? selectedVoice.name : 'Select a voice'}
                      </span>
                      {selectedVoice && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {selectedVoice.category === 'cloned'
                              ? 'Personal Clone'
                              : selectedVoice.category === 'professional'
                                ? 'Professional Clone'
                                : selectedVoice.category === 'generated'
                                  ? 'Voice Design'
                                  : 'Library Voice'}
                          </span>
                          {selectedVoice.labels?.accent && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{selectedVoice.labels.accent}</span>
                            </>
                          )}
                        </>
                      )}
                    </div>

                    {subscription && (
                      <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
                        {subscription.character_count.toLocaleString()} /{' '}
                        {subscription.character_limit.toLocaleString()} chars used
                      </div>
                    )}
                  </div>

                  {/* Script Composer */}
                  <section className="bg-white border border-slate-200 rounded-xl p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-100">
                      <h1 className="text-sm font-semibold text-slate-900">Script Editor</h1>

                      <div className="flex flex-wrap items-center gap-2">
                        {SAMPLE_SCRIPTS.map((sample) => (
                          <button
                            key={sample.label}
                            type="button"
                            onClick={() => setScriptText(sample.text)}
                            className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {sample.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <textarea
                      ref={textareaRef}
                      value={scriptText}
                      onChange={(e) => setScriptText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          handleGenerate();
                        }
                      }}
                      maxLength={5000}
                      rows={8}
                      placeholder="Type or paste the text you want your ElevenLabs voice to speak..."
                      className="w-full resize-y min-h-[200px] text-[15px] leading-relaxed text-slate-900 placeholder:text-slate-400 bg-transparent focus:outline-none"
                    />

                    {generateError && (
                      <div className="mt-3 px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        <span>{generateError}</span>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-4 mt-3 border-t border-slate-100">
                      <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
                        <span>{charCount.toLocaleString()} / 5,000 chars</span>
                        <span aria-hidden="true">·</span>
                        <span>{wordCount.toLocaleString()} words</span>
                        {charCount > 0 && (
                          <button
                            type="button"
                            onClick={() => setScriptText('')}
                            className="font-sans text-slate-500 hover:text-slate-900 underline-offset-2 hover:underline cursor-pointer"
                          >
                            Clear
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <span className="hidden sm:inline text-xs text-slate-400 font-mono">
                          Ctrl+Enter
                        </span>
                        <button
                          type="button"
                          disabled={
                            !selectedVoiceId || !scriptText.trim() || isGenerating
                          }
                          onClick={handleGenerate}
                          className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-45 disabled:hover:bg-blue-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                        >
                          {isGenerating ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Generating...
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-4 h-4" />
                              Generate Speech
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </section>

                  {/* Audio Output Waveform Player */}
                  <WaveformPlayer
                    take={activeTake}
                    isGenerating={isGenerating}
                    selectedVoiceName={selectedVoice?.name || ''}
                  />

                  {/* Recent Takes Quick Strip */}
                  {localTakes.length > 0 && (
                    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
                        <h2 className="text-xs font-semibold text-slate-900">
                          Recent Takes
                        </h2>
                        <button
                          type="button"
                          onClick={() => setView('history')}
                          className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                        >
                          View All ({localTakes.length})
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {localTakes.slice(0, 3).map((take) => {
                          const isCurrent = activeTake?.id === take.id;
                          return (
                            <button
                              key={take.id}
                              type="button"
                              onClick={() => setActiveTake(take)}
                              className={`w-full px-5 py-3 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer ${
                                isCurrent ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-medium text-slate-900 truncate">
                                  {take.text}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                                  {take.voiceName} ·{' '}
                                  {take.durationSeconds > 0
                                    ? `${take.durationSeconds.toFixed(1)}s`
                                    : 'MP3'}{' '}
                                  ·{' '}
                                  {new Date(take.createdAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </p>
                              </div>
                              <span
                                className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${
                                  isCurrent
                                    ? 'bg-blue-600 text-white'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                <Play className="w-3.5 h-3.5 ml-0.5" />
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </section>
                  )}
                </div>
              </div>
            )}

            {view === 'voices' && (
              <VoicesView
                voices={voices}
                selectedVoiceId={selectedVoiceId}
                previewingVoiceId={previewingVoiceId}
                isLoading={isLoadingVoices}
                onSelectAndOpenStudio={(voice) => {
                  applyVoiceDefaults(voice);
                  setView('studio');
                }}
                onTogglePreview={handleTogglePreview}
                onRefreshVoices={fetchVoices}
                onLookupVoiceId={handleLookupVoiceId}
              />
            )}

            {view === 'history' && (
              <HistoryView
                localTakes={localTakes}
                activeTakeId={activeTake?.id || null}
                onPlayLocalTake={(take) => {
                  setActiveTake(take);
                  setView('studio');
                }}
                onDeleteLocalTake={handleDeleteTake}
                onLoadScriptToStudio={(text, voiceId) => {
                  setScriptText(text);
                  const found = voices.find((v) => v.voice_id === voiceId);
                  if (found) applyVoiceDefaults(found);
                  setView('studio');
                }}
                onPlayRemoteHistory={handlePlayRemoteHistory}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}
