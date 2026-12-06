import {useEffect, useMemo, useRef, useState} from 'react';
import {
  Download,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {AudioTake} from '../types';

interface WaveformPlayerProps {
  take: AudioTake | null;
  isGenerating: boolean;
  selectedVoiceName: string;
}

function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function WaveformPlayer({
  take,
  isGenerating,
  selectedVoiceName,
}: WaveformPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [isMuted, setIsMuted] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const objectUrl = useMemo(() => {
    if (!take) return null;
    return URL.createObjectURL(take.blob);
  }, [take]);

  useEffect(() => {
    return () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [objectUrl]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !objectUrl) {
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      return;
    }

    audio.src = objectUrl;
    audio.playbackRate = playbackRate;
    audio.muted = isMuted;
    setCurrentTime(0);
    setDuration(take?.durationSeconds || 0);

    // Auto-play newly generated take cleanly
    const playPromise = audio.play();
    if (playPromise) {
      playPromise
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    }
  }, [objectUrl]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.muted = isMuted;
    }
  }, [isMuted]);

  // Draw acoustic waveform on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width));
      const height = 72;
      const dpr = window.devicePixelRatio || 1;

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const peaks = take?.peaks?.length
        ? take.peaks
        : Array.from({length: 84}, () => 0.14);

      const barCount = peaks.length;
      const gap = 2;
      const barWidth = Math.max(2, (width - gap * (barCount - 1)) / barCount);
      const effectiveDuration = duration > 0 ? duration : take?.durationSeconds || 0;
      const progress = effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;

      for (let i = 0; i < barCount; i++) {
        const peak = peaks[i];
        const barHeight = Math.max(4, Math.round(peak * (height - 12)));
        const x = i * (barWidth + gap);
        const y = Math.round((height - barHeight) / 2);
        const barRatio = (i + 0.5) / barCount;

        if (!take) {
          ctx.fillStyle = '#e2e8f0';
        } else if (barRatio <= progress) {
          ctx.fillStyle = '#2563eb';
        } else {
          ctx.fillStyle = '#cbd5e1';
        }

        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, 1.5);
        ctx.fill();
      }
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    return () => observer.disconnect();
  }, [take, currentTime, duration]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !take) return;
    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const seekBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio || !take) return;
    const total = audio.duration || duration;
    const next = Math.max(0, Math.min(total, audio.currentTime + delta));
    audio.currentTime = next;
    setCurrentTime(next);
  };

  const seekAtPointer = (clientX: number) => {
    const audio = audioRef.current;
    const container = containerRef.current;
    if (!audio || !container || !take) return;
    const rect = container.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const total = audio.duration || duration || take.durationSeconds;
    if (total > 0) {
      audio.currentTime = ratio * total;
      setCurrentTime(ratio * total);
    }
  };

  const cycleRate = () => {
    const rates = [1, 1.25, 1.5, 0.85];
    const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
    setPlaybackRate(next);
  };

  const downloadFilename = useMemo(() => {
    if (!take) return 'speech.mp3';
    const cleanVoice = take.voiceName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return `${cleanVoice || 'voice'}-${take.id.slice(0, 6)}.mp3`;
  }, [take]);

  return (
    <section
      aria-label="Audio output player"
      className="bg-white border border-slate-200 rounded-xl p-5"
    >
      <audio
        ref={audioRef}
        onTimeUpdate={() => {
          if (audioRef.current && !isDragging) {
            setCurrentTime(audioRef.current.currentTime);
          }
        }}
        onLoadedMetadata={() => {
          if (audioRef.current && Number.isFinite(audioRef.current.duration)) {
            setDuration(audioRef.current.duration);
          }
        }}
        onEnded={() => setIsPlaying(false)}
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900">
            {isGenerating
              ? `Synthesizing with ${selectedVoiceName || 'selected voice'}...`
              : take
                ? `${take.voiceName}`
                : 'Audio Output'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 truncate">
            {isGenerating
              ? 'Generating high-fidelity MP3 speech audio'
              : take
                ? `${take.modelId} · ${take.characterCost.toLocaleString()} chars · ${new Date(take.createdAt).toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})}`
                : 'Enter a script above and select Generate Speech to hear your voice'}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="font-mono text-xs tabular-nums text-slate-600">
            {formatTimecode(currentTime)} / {formatTimecode(duration || take?.durationSeconds || 0)}
          </span>
          {objectUrl && (
            <a
              href={objectUrl}
              download={downloadFilename}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Download MP3
            </a>
          )}
        </div>
      </div>

      {/* Waveform Scrubber */}
      <div
        ref={containerRef}
        role="slider"
        aria-label="Audio playback timeline"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration || take?.durationSeconds || 0)}
        aria-valuenow={Math.round(currentTime)}
        tabIndex={take ? 0 : -1}
        onKeyDown={(e) => {
          if (!take) return;
          if (e.key === 'ArrowRight') seekBy(2);
          if (e.key === 'ArrowLeft') seekBy(-2);
          if (e.key === ' ') {
            e.preventDefault();
            togglePlay();
          }
        }}
        onPointerDown={(e) => {
          if (!take) return;
          setIsDragging(true);
          seekAtPointer(e.clientX);
        }}
        onPointerMove={(e) => {
          if (isDragging && take) {
            seekAtPointer(e.clientX);
          }
        }}
        onPointerUp={() => setIsDragging(false)}
        onPointerLeave={() => setIsDragging(false)}
        className={`relative w-full h-[72px] rounded-lg px-2 flex items-center select-none ${
          take ? 'cursor-pointer bg-slate-50/70' : 'bg-slate-50/50'
        } ${isGenerating ? 'animate-pulse' : ''}`}
      >
        <canvas ref={canvasRef} className="w-full h-[72px] block" />
      </div>

      {/* Transport Controls */}
      <div className="flex items-center justify-between gap-4 mt-4 pt-4 border-t border-slate-100">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!take || isGenerating}
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-slate-900 text-white hover:bg-blue-600 disabled:opacity-40 disabled:hover:bg-slate-900 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
          </button>

          <button
            type="button"
            disabled={!take || isGenerating}
            onClick={() => seekBy(-5)}
            aria-label="Rewind 5 seconds"
            className="inline-flex items-center gap-1 px-2.5 h-9 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>5s</span>
          </button>

          <button
            type="button"
            disabled={!take || isGenerating}
            onClick={() => seekBy(5)}
            aria-label="Forward 5 seconds"
            className="inline-flex items-center gap-1 px-2.5 h-9 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>5s</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!take}
            onClick={cycleRate}
            aria-label="Change playback speed"
            className="px-2.5 h-9 font-mono text-xs font-medium tabular-nums text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
          >
            {playbackRate}x
          </button>

          <button
            type="button"
            disabled={!take}
            onClick={() => setIsMuted((m) => !m)}
            aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
            className="inline-flex items-center justify-center w-9 h-9 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
          >
            {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </section>
  );
}
