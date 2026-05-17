/**
 * OpenClaw-style Voice Engine — TTS, STT, 실시간 음성 대��
 * OpenAI-compatible TTS, Whisper STT, Deepgram, ElevenLabs 등
 */

export interface VoiceProvider {
  id: string;
  name: string;
  type: "tts" | "stt" | "both";
  enabled: boolean;
}

export interface TTSRequest {
  text: string;
  voice?: string;
  model?: string;
  speed?: number;
  format?: "mp3" | "opus" | "aac" | "flac" | "wav";
}

export interface TTSResponse {
  audioBuffer: Buffer | ArrayBuffer;
  format: string;
  durationMs: number;
  provider: string;
}

export interface STTRequest {
  audio: Buffer | ArrayBuffer;
  language?: string;
  model?: string;
}

export interface STTResponse {
  text: string;
  language: string;
  confidence: number;
  segments?: { start: number; end: number; text: string }[];
  provider: string;
}

export class VoiceEngine {
  private ttsProviders = new Map<string, { config: VoiceProvider; synthesize: (req: TTSRequest) => Promise<TTSResponse> }>();
  private sttProviders = new Map<string, { config: VoiceProvider; transcribe: (req: STTRequest) => Promise<STTResponse> }>();
  private defaultTTS = "openai";
  private defaultSTT = "whisper";

  constructor() {
    this.autoConfigureFromEnv();
  }

  private autoConfigureFromEnv() {
    const openaiKey = process.env.OPENAI_API_KEY;
    if (openaiKey) {
      this.ttsProviders.set("openai", {
        config: { id: "openai", name: "OpenAI TTS", type: "tts", enabled: true },
        synthesize: async (req: TTSRequest): Promise<TTSResponse> => {
          const res = await fetch("https://api.openai.com/v1/audio/speech", {
            method: "POST",
            headers: { "Authorization": `Bearer ${openaiKey}`, "Content-Type": "application/json" },
            body: JSON.stringify({ model: req.model || "tts-1", input: req.text, voice: req.voice || "alloy", speed: req.speed || 1.0, response_format: req.format || "mp3" }),
          });
          if (!res.ok) throw new Error(`OpenAI TTS error: ${res.status}`);
          const buffer = await res.arrayBuffer();
          return { audioBuffer: buffer, format: req.format || "mp3", durationMs: 0, provider: "openai" };
        },
      });

      this.sttProviders.set("whisper", {
        config: { id: "whisper", name: "OpenAI Whisper", type: "stt", enabled: true },
        transcribe: async (req: STTRequest): Promise<STTResponse> => {
          const formData = new FormData();
          formData.append("file", new Blob([new Uint8Array(req.audio as ArrayBuffer)]), "audio.wav");
          formData.append("model", req.model || "whisper-1");
          if (req.language) formData.append("language", req.language);
          const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
            method: "POST",
            headers: { "Authorization": `Bearer ${openaiKey}` },
            body: formData,
          });
          if (!res.ok) throw new Error(`Whisper error: ${res.status}`);
          const data = await res.json() as any;
          return { text: data.text, language: req.language || "auto", confidence: 1.0, provider: "whisper" };
        },
      });
    }

    const elevenKey = process.env.ELEVENLABS_API_KEY;
    if (elevenKey) {
      this.ttsProviders.set("elevenlabs", {
        config: { id: "elevenlabs", name: "ElevenLabs", type: "tts", enabled: true },
        synthesize: async (req: TTSRequest): Promise<TTSResponse> => {
          const voiceId = req.voice || "21m00Tcm4TlvDq8ikWAM";
          const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
            method: "POST",
            headers: { "xi-api-key": elevenKey, "Content-Type": "application/json" },
            body: JSON.stringify({ text: req.text, model_id: req.model || "eleven_monolingual_v1" }),
          });
          if (!res.ok) throw new Error(`ElevenLabs error: ${res.status}`);
          const buffer = await res.arrayBuffer();
          return { audioBuffer: buffer, format: "mp3", durationMs: 0, provider: "elevenlabs" };
        },
      });
    }
  }

  async synthesize(req: TTSRequest, provider?: string): Promise<TTSResponse> {
    const p = this.ttsProviders.get(provider || this.defaultTTS);
    if (!p) throw new Error(`TTS provider not found: ${provider || this.defaultTTS}`);
    return p.synthesize(req);
  }

  async transcribe(req: STTRequest, provider?: string): Promise<STTResponse> {
    const p = this.sttProviders.get(provider || this.defaultSTT);
    if (!p) throw new Error(`STT provider not found: ${provider || this.defaultSTT}`);
    return p.transcribe(req);
  }

  listProviders() {
    return {
      tts: [...this.ttsProviders.values()].map(p => p.config),
      stt: [...this.sttProviders.values()].map(p => p.config),
    };
  }

  getStats() {
    return {
      ttsProviders: this.ttsProviders.size,
      sttProviders: this.sttProviders.size,
      defaultTTS: this.defaultTTS,
      defaultSTT: this.defaultSTT,
    };
  }
}
