export interface VoiceSettings {
  stability: number;
  similarity_boost: number;
  style: number;
  use_speaker_boost: boolean;
  speed: number;
}

export interface ElevenLabsVoice {
  voice_id: string;
  name: string;
  category: string;
  description: string | null;
  preview_url: string | null;
  labels: Record<string, string>;
  settings: {
    stability: number;
    similarity_boost: number;
    style: number;
    use_speaker_boost: boolean;
  } | null;
}

export interface ElevenLabsModel {
  model_id: string;
  name: string;
  description: string;
  can_do_text_to_speech: boolean;
}

export interface SubscriptionInfo {
  tier: string;
  character_count: number;
  character_limit: number;
}

export interface AudioTake {
  id: string;
  historyItemId?: string;
  voiceId: string;
  voiceName: string;
  modelId: string;
  text: string;
  createdAt: number;
  durationSeconds: number;
  characterCost: number;
  peaks: number[];
  blob: Blob;
  voiceSettings: VoiceSettings;
}

export interface AccountHistoryItem {
  history_item_id: string;
  voice_id: string;
  voice_name: string;
  model_id: string;
  text: string;
  date_unix: number;
  character_count: number;
}

export type StudioView = 'studio' | 'voices' | 'history';
