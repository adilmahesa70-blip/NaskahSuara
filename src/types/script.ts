export type GeminiVoiceName = "Charon" | "Fenrir" | "Puck" | "Kore" | "Zephyr";

export type GeminiTtsModel =
  | "gemini-3.8-flash-tts"
  | "gemini-3.8-flash-lite-tts";

export interface ScriptSegment {
  id: string;
  teks: string;
  jeda: number;
}

export interface TtsScript {
  judul: string;
  suara: string;
  rate: string;
  pitch: string;
  subtitle: boolean;
  segmen: ScriptSegment[];
}

export type SegmentAudioStatus = "idle" | "generating" | "ready" | "error";

export interface SegmentAudioState {
  status: SegmentAudioStatus;
  audioBase64?: string;
  blobUrl?: string;
  durationSec?: number;
  error?: string;
  voiceUsed?: GeminiVoiceName;
  modelUsed?: GeminiTtsModel;
}

export interface VoiceOption {
  id: GeminiVoiceName;
  label: string;
  character: string;
  gender: "Pria" | "Wanita";
}

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: "Charon",
    label: "Charon",
    character: "Berat, tenang, misterius — padanan id-ID-ArdiNeural",
    gender: "Pria",
  },
  {
    id: "Fenrir",
    label: "Fenrir",
    character: "Tegas, intens, dramatis — cocok untuk ketegangan",
    gender: "Pria",
  },
  {
    id: "Puck",
    label: "Puck",
    character: "Lugas, ekspresif, ritme dinamis",
    gender: "Pria",
  },
  {
    id: "Kore",
    label: "Kore",
    character: "Jernih, terartikulasi, narasi netral",
    gender: "Wanita",
  },
  {
    id: "Zephyr",
    label: "Zephyr",
    character: "Lembut, atmosferik, bisikan intim",
    gender: "Wanita",
  },
];

export const MODEL_OPTIONS: {
  id: GeminiTtsModel;
  label: string;
  summary: string;
}[] = [
  {
    id: "gemini-3.8-flash-lite-tts",
    label: "Gemini 3.8 Flash Lite TTS (Direkomendasikan)",
    summary: "Cepat, stabil, dan kuota tinggi untuk narasi multi-segmen",
  },
  {
    id: "gemini-3.8-flash-tts",
    label: "Gemini 3.8 Flash TTS (Ekspresif)",
    summary: "Voice Design dramatis (kuota gratis terbatas, otomatis beralih jika penuh)",
  },
];

export function mapSourceVoiceToGemini(suara: string): GeminiVoiceName {
  const lower = suara.toLowerCase();
  if (lower.includes("gadis") || lower.includes("putri") || lower.includes("kore")) {
    return "Kore";
  }
  if (lower.includes("zephyr")) return "Zephyr";
  if (lower.includes("fenrir")) return "Fenrir";
  if (lower.includes("puck")) return "Puck";
  // Default for id-ID-ArdiNeural and male narrators
  return "Charon";
}

export function buildDefaultStylePrompt(script: TtsScript): string {
  const isArdi = script.suara.toLowerCase().includes("ardi");
  const basePersona = isArdi
    ? "Narator pria Indonesia berbahasa Indonesia alami dengan suara bariton dalam, tenang, dan mencekam"
    : `Narator cerita Indonesia (${script.suara}) dengan pelafalan Bahasa Indonesia yang jelas dan penuh penghayatan`;
  const pacing = script.rate ? `tempo bicara ${script.rate} sedikit tertahan` : "tempo terukur";
  const pitchNote = script.pitch ? `nada suara ${script.pitch} agak rendah` : "nada terkendali";
  return `${basePersona}. Gunakan ${pacing}, ${pitchNote}, membangun ketegangan horor tengah malam yang sunyi.`;
}
