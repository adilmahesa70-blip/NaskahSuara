import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { ConfigSidebar } from "./components/ConfigSidebar";
import { JsonEditorView } from "./components/JsonEditorView";
import { PlayerStage } from "./components/PlayerStage";
import { SegmentList } from "./components/SegmentList";
import { TopBar, type WorkspaceTab } from "./components/TopBar";
import {
  buildDefaultStylePrompt,
  mapSourceVoiceToGemini,
  type GeminiTtsModel,
  type GeminiVoiceName,
  type ScriptSegment,
  type SegmentAudioState,
  type TtsScript,
} from "./types/script";
import {
  buildSrtContent,
  createWavBlobUrl,
  getWavDurationFromBase64,
  slugifyFilename,
  stitchSegmentsToWavBlob,
} from "./utils/wav";

const DEFAULT_SCRIPT_URL = "/assets/aistudio/naskah_hp_c15fb0cc.json";

const FALLBACK_SCRIPT: TtsScript = {
  judul: "Foto dari Galeri Pukul 03.00",
  suara: "id-ID-ArdiNeural",
  rate: "-6%",
  pitch: "-4Hz",
  subtitle: true,
  segmen: [
    {
      id: "s1",
      teks: "Jam menunjukkan pukul tiga pagi, tapi Raka masih menatap layar ponselnya di kamar yang gelap gulita.",
      jeda: 0.6,
    },
    {
      id: "s2",
      teks: "Tiba-tiba, ponsel di tangannya bergetar. Satu notifikasi masuk dari nomor tidak dikenal, berisi sebuah foto.",
      jeda: 0.7,
    },
    {
      id: "s3",
      teks: "Saat Raka membukanya, darahnya terasa membeku. Foto itu diambil sepuluh detik lalu, tepat dari sudut lemari kamarnya.",
      jeda: 0.8,
    },
    {
      id: "s4",
      teks: "Di dalam foto itu, Raka terlihat sedang berbaring, menatap layar ponselnya sendiri.",
      jeda: 0.7,
    },
    {
      id: "s5",
      teks: "Belum sempat ia bergerak, notifikasi kedua muncul. Kali ini, fotonya diambil dari kolong tempat tidur.",
      jeda: 0.8,
    },
    {
      id: "s6",
      teks: "Raka langsung menyorotkan senter ponsel ke bawah ranjang. Kosong. Hanya ada debu dan bayangan gelap.",
      jeda: 0.9,
    },
    {
      id: "s7",
      teks: "Namun saat ia mengangkat ponselnya kembali, aplikasi kamera depan terbuka sendiri. Di layar yang redup, berdiri sosok pucat berambut panjang tepat di belakang bahunya.",
      jeda: 0.9,
    },
    {
      id: "s8",
      teks: "Sosok itu tersenyum, lalu berbisik dari dalam speaker ponsel. Jangan menoleh ke belakang.",
      jeda: 1.0,
    },
    {
      id: "s9",
      teks: "Layar ponsel mendadak retak dari dalam, dan tangan dingin itu langsung mencengkeram wajahnya!",
      jeda: 1.2,
    },
  ],
};

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("studio");
  const [script, setScript] = useState<TtsScript>(FALLBACK_SCRIPT);
  const [voiceName, setVoiceName] = useState<GeminiVoiceName>(() =>
    mapSourceVoiceToGemini(FALLBACK_SCRIPT.suara)
  );
  const [model, setModel] = useState<GeminiTtsModel>("gemini-3.8-flash-lite-tts");
  const [stylePrompt, setStylePrompt] = useState<string>(() =>
    buildDefaultStylePrompt(FALLBACK_SCRIPT)
  );
  const [audioMap, setAudioMap] = useState<Record<string, SegmentAudioState>>(
    {}
  );
  const [fullStoryAudio, setFullStoryAudio] = useState<{
    audioBase64: string;
    blobUrl: string;
    durationSec: number;
  } | null>(null);
  const [isFullStoryPlaying, setIsFullStoryPlaying] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [batchStatusNote, setBatchStatusNote] = useState<string | null>(null);

  // Batch generation state
  const [isBatchGenerating, setIsBatchGenerating] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
  const batchCancelRef = useRef(false);

  // Playback state
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isContinuousPlay, setIsContinuousPlay] = useState(false);
  const [isInPauseGap, setIsInPauseGap] = useState(false);
  const [pauseRemainingSec, setPauseRemainingSec] = useState(0);
  const [segmentElapsedSec, setSegmentElapsedSec] = useState(0);
  const [segmentDurationSec, setSegmentDurationSec] = useState(0);

  // Persistent HTMLAudioElement + Web Audio AnalyserNode
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const [analyserNode, setAnalyserNode] = useState<AnalyserNode | null>(null);
  const pauseTimerRef = useRef<number | null>(null);

  // Refs for latest state inside audio event callbacks
  const scriptRef = useRef(script);
  scriptRef.current = script;
  const audioMapRef = useRef(audioMap);
  audioMapRef.current = audioMap;
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const isContinuousRef = useRef(isContinuousPlay);
  isContinuousRef.current = isContinuousPlay;
  const fullStoryAudioRef = useRef(fullStoryAudio);
  fullStoryAudioRef.current = fullStoryAudio;
  const isFullStoryPlayingRef = useRef(isFullStoryPlaying);
  isFullStoryPlayingRef.current = isFullStoryPlaying;

  const clearPauseTimer = useCallback(() => {
    if (pauseTimerRef.current !== null) {
      window.clearInterval(pauseTimerRef.current);
      pauseTimerRef.current = null;
    }
    setIsInPauseGap(false);
    setPauseRemainingSec(0);
  }, []);

  const ensureAudioPipeline = useCallback(() => {
    if (!audioElRef.current) {
      const audio = new Audio();
      audio.preload = "auto";
      audioElRef.current = audio;
    }

    if (!audioCtxRef.current && typeof window !== "undefined") {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioContextClass) {
        const ctx = new AudioContextClass();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.78;

        const source = ctx.createMediaElementSource(audioElRef.current);
        source.connect(analyser);
        analyser.connect(ctx.destination);

        audioCtxRef.current = ctx;
        analyserRef.current = analyser;
        setAnalyserNode(analyser);
      }
    }

    if (audioCtxRef.current?.state === "suspended") {
      audioCtxRef.current.resume().catch(() => {});
    }

    return audioElRef.current;
  }, []);

  const stopPlayback = useCallback(() => {
    clearPauseTimer();
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.currentTime = 0;
    }
    setIsPlaying(false);
    setIsContinuousPlay(false);
    setIsFullStoryPlaying(false);
    setSegmentElapsedSec(0);
  }, [clearPauseTimer]);

  const loadScript = useCallback(
    (nextScript: TtsScript) => {
      stopPlayback();
      setAudioMap((prev) => {
        Object.values(prev).forEach((entry) => {
          if (entry.blobUrl) URL.revokeObjectURL(entry.blobUrl);
        });
        return {};
      });
      setFullStoryAudio((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return null;
      });
      setScript(nextScript);
      setVoiceName(mapSourceVoiceToGemini(nextScript.suara));
      setStylePrompt(buildDefaultStylePrompt(nextScript));
      setActiveIndex(0);
      setGlobalError(null);
    },
    [stopPlayback]
  );

  // Load initial attachment script from /assets/aistudio/naskah_hp_c15fb0cc.json
  useEffect(() => {
    let active = true;
    fetch(DEFAULT_SCRIPT_URL)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: TtsScript) => {
        if (active && data && Array.isArray(data.segmen)) {
          loadScript(data);
        }
      })
      .catch(() => {
        // Keep FALLBACK_SCRIPT if asset route is unavailable
      });

    return () => {
      active = false;
    };
  }, [loadScript]);

  // Play a specific segment index
  const playSegmentAtIndex = useCallback(
    (index: number, continuous: boolean) => {
      clearPauseTimer();
      const segs = scriptRef.current.segmen;
      const seg = segs[index];
      if (!seg) {
        stopPlayback();
        return;
      }

      const state = audioMapRef.current[seg.id];
      if (!state || state.status !== "ready" || !state.blobUrl) {
        if (continuous) {
          // Skip to next ready segment if any
          const nextReadyIdx = segs.findIndex(
            (s, i) => i > index && audioMapRef.current[s.id]?.status === "ready"
          );
          if (nextReadyIdx !== -1) {
            playSegmentAtIndex(nextReadyIdx, true);
            return;
          }
        }
        stopPlayback();
        return;
      }

      const audio = ensureAudioPipeline();
      setActiveIndex(index);
      setIsContinuousPlay(continuous);
      setIsFullStoryPlaying(false);
      setIsPlaying(true);
      setSegmentElapsedSec(0);
      setSegmentDurationSec(state.durationSec ?? 0);

      audio.src = state.blobUrl;
      audio.currentTime = 0;
      audio.play().catch((err) => {
        console.error("Audio playback failed:", err);
        setIsPlaying(false);
      });
    },
    [clearPauseTimer, ensureAudioPipeline, stopPlayback]
  );

  // Attach persistent audio element event listeners
  useEffect(() => {
    const audio = new Audio();
    audio.preload = "auto";
    audioElRef.current = audio;

    const handleTimeUpdate = () => {
      const current = audio.currentTime || 0;
      setSegmentElapsedSec(current);
      const totalDur =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : 0;
      if (totalDur > 0) {
        setSegmentDurationSec(totalDur);
      }

      // Sync active subtitle proportionally when playing 1-request fullStoryAudio
      if (isFullStoryPlayingRef.current && totalDur > 0) {
        const segs = scriptRef.current.segmen;
        const weights = segs.map(
          (s) => Math.max(8, s.teks.length) + Math.max(0, s.jeda) * 12
        );
        const totalWeight = weights.reduce((a, b) => a + b, 0);
        if (totalWeight > 0) {
          const targetWeight = (current / totalDur) * totalWeight;
          let acc = 0;
          for (let i = 0; i < segs.length; i++) {
            acc += weights[i];
            if (targetWeight <= acc || i === segs.length - 1) {
              setActiveIndex(i);
              break;
            }
          }
        }
      }
    };

    const handleEnded = () => {
      if (isFullStoryPlayingRef.current) {
        setIsPlaying(false);
        setIsFullStoryPlaying(false);
        setSegmentElapsedSec(0);
        return;
      }

      const idx = activeIndexRef.current;
      const segs = scriptRef.current.segmen;
      const currentSeg = segs[idx];

      if (!isContinuousRef.current || !currentSeg) {
        setIsPlaying(false);
        setSegmentElapsedSec(0);
        return;
      }

      const nextReadyIdx = segs.findIndex(
        (s, i) => i > idx && audioMapRef.current[s.id]?.status === "ready"
      );

      if (nextReadyIdx === -1) {
        setIsPlaying(false);
        setIsContinuousPlay(false);
        setSegmentElapsedSec(0);
        return;
      }

      const jedaSec = Math.max(0, Number(currentSeg.jeda) || 0);
      if (jedaSec <= 0.05) {
        playSegmentAtIndex(nextReadyIdx, true);
        return;
      }

      setIsInPauseGap(true);
      const pauseEndAt = performance.now() + jedaSec * 1000;
      setPauseRemainingSec(jedaSec);

      pauseTimerRef.current = window.setInterval(() => {
        const remaining = (pauseEndAt - performance.now()) / 1000;
        if (remaining <= 0) {
          clearPauseTimer();
          playSegmentAtIndex(nextReadyIdx, true);
        } else {
          setPauseRemainingSec(remaining);
        }
      }, 60);
    };

    audio.addEventListener("timeupdate", handleTimeUpdate);
    audio.addEventListener("ended", handleEnded);

    return () => {
      audio.removeEventListener("timeupdate", handleTimeUpdate);
      audio.removeEventListener("ended", handleEnded);
      audio.pause();
      clearPauseTimer();
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, [clearPauseTimer, playSegmentAtIndex]);

  const playFullStoryAudio = useCallback(() => {
    const full = fullStoryAudioRef.current;
    if (!full) return;
    clearPauseTimer();
    const audio = ensureAudioPipeline();
    setIsContinuousPlay(false);
    setIsFullStoryPlaying(true);
    setIsPlaying(true);
    setActiveIndex(0);
    setSegmentElapsedSec(0);
    setSegmentDurationSec(full.durationSec);
    audio.src = full.blobUrl;
    audio.currentTime = 0;
    audio.play().catch((err) => {
      console.error("Full story playback failed:", err);
      setIsPlaying(false);
      setIsFullStoryPlaying(false);
    });
  }, [clearPauseTimer, ensureAudioPipeline]);

  const handlePlayToggle = () => {
    if (isPlaying) {
      if (isInPauseGap) {
        stopPlayback();
        return;
      }
      audioElRef.current?.pause();
      setIsPlaying(false);
      return;
    }

    const audio = audioElRef.current;
    const currentSeg = script.segmen[activeIndex];
    const currentState = currentSeg ? audioMap[currentSeg.id] : undefined;

    // Resume paused audio if same source is loaded and not finished
    if (
      audio &&
      audio.src &&
      audio.currentTime > 0 &&
      !audio.ended &&
      ((isFullStoryPlaying && fullStoryAudio?.blobUrl === audio.src) ||
        (currentState?.blobUrl && audio.src === currentState.blobUrl))
    ) {
      ensureAudioPipeline();
      setIsPlaying(true);
      audio.play().catch(() => setIsPlaying(false));
      return;
    }

    // Prefer per-segment playback if segments are ready, else play fullStoryAudio
    if (currentState?.status === "ready") {
      playSegmentAtIndex(activeIndex, true);
    } else {
      const firstReady = script.segmen.findIndex(
        (s) => audioMap[s.id]?.status === "ready"
      );
      if (firstReady !== -1) {
        playSegmentAtIndex(firstReady, true);
      } else if (fullStoryAudio) {
        playFullStoryAudio();
      }
    }
  };

  const handlePlaySingleSegment = (index: number) => {
    const seg = script.segmen[index];
    if (!seg) return;

    if (isPlaying && activeIndex === index && !isContinuousPlay) {
      audioElRef.current?.pause();
      setIsPlaying(false);
      return;
    }

    playSegmentAtIndex(index, false);
  };

  const synthesizeSegment = useCallback(
    async (
      segment: ScriptSegment
    ): Promise<{
      ok: boolean;
      retryAfterSec?: number;
      isDailyLimit?: boolean;
      error?: string;
    }> => {
      setAudioMap((prev) => {
        const existing = prev[segment.id];
        if (existing?.blobUrl) {
          URL.revokeObjectURL(existing.blobUrl);
        }
        return {
          ...prev,
          [segment.id]: { status: "generating" },
        };
      });

      try {
        const response = await fetch("/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text: segment.teks,
            voiceName,
            style: stylePrompt,
            model,
          }),
        });

        const payload = (await response.json()) as {
          audioBase64?: string;
          fallbackModelUsed?: GeminiTtsModel;
          model?: GeminiTtsModel;
          error?: string;
          retryAfterSec?: number;
          isDailyLimit?: boolean;
        };

        if (!response.ok || !payload.audioBase64) {
          const errMsg =
            payload.error || `Gagal membuat audio (${response.status})`;
          setAudioMap((prev) => ({
            ...prev,
            [segment.id]: {
              status: "error",
              error: errMsg,
            },
          }));
          return {
            ok: false,
            retryAfterSec: payload.retryAfterSec,
            isDailyLimit: payload.isDailyLimit,
            error: errMsg,
          };
        }

        if (payload.fallbackModelUsed) {
          setModel(payload.fallbackModelUsed);
        }

        const blobUrl = createWavBlobUrl(payload.audioBase64);
        const durationSec = getWavDurationFromBase64(payload.audioBase64);

        setAudioMap((prev) => ({
          ...prev,
          [segment.id]: {
            status: "ready",
            audioBase64: payload.audioBase64,
            blobUrl,
            durationSec,
            voiceUsed: voiceName,
            modelUsed: payload.model ?? model,
          },
        }));
        return { ok: true };
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Gagal menghubungi layanan TTS.";
        setAudioMap((prev) => ({
          ...prev,
          [segment.id]: {
            status: "error",
            error: message,
          },
        }));
        setGlobalError(message);
        return { ok: false, error: message };
      }
    },
    [model, stylePrompt, voiceName]
  );

  const handleGenerateFullStory = async () => {
    if (isBatchGenerating || script.segmen.length === 0) return;

    setGlobalError(null);
    setBatchStatusNote(null);
    batchCancelRef.current = false;
    setIsBatchGenerating(true);
    setBatchProgress({ done: 0, total: 1 });

    // Join segments with natural pause markers for cohesive single-request narration
    const combinedText = script.segmen
      .map((s) => s.teks.trim())
      .filter(Boolean)
      .join("\n...\n");

    try {
      const response = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: combinedText,
          voiceName,
          style: `${stylePrompt} Beri jeda dramatis alami di setiap pergantian paragraf atau tanda elipsis.`,
          model,
        }),
      });

      const payload = (await response.json()) as {
        audioBase64?: string;
        fallbackModelUsed?: GeminiTtsModel;
        error?: string;
      };

      if (!response.ok || !payload.audioBase64) {
        throw new Error(
          payload.error || `Gagal membuat audio (${response.status})`
        );
      }

      if (payload.fallbackModelUsed) {
        setModel(payload.fallbackModelUsed);
      }

      const blobUrl = createWavBlobUrl(payload.audioBase64);
      const durationSec = getWavDurationFromBase64(payload.audioBase64);

      setFullStoryAudio((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return {
          audioBase64: payload.audioBase64!,
          blobUrl,
          durationSec,
        };
      });
      setSegmentDurationSec(durationSec);
      setSegmentElapsedSec(0);
      setActiveIndex(0);
      setBatchProgress({ done: 1, total: 1 });
    } catch (err) {
      setGlobalError(
        err instanceof Error ? err.message : "Gagal membuat audio cerita."
      );
    } finally {
      setIsBatchGenerating(false);
    }
  };

  const handleGenerateAll = async () => {
    if (isBatchGenerating || script.segmen.length === 0) return;

    setGlobalError(null);
    setBatchStatusNote(null);
    batchCancelRef.current = false;
    setIsBatchGenerating(true);

    const total = script.segmen.length;
    const initialReady = script.segmen.filter(
      (s) => audioMapRef.current[s.id]?.status === "ready"
    ).length;
    setBatchProgress({ done: initialReady, total });

    let doneCount = initialReady;
    for (let i = 0; i < total; i++) {
      if (batchCancelRef.current) break;
      const seg = script.segmen[i];
      if (audioMapRef.current[seg.id]?.status === "ready") {
        continue;
      }

      let result = await synthesizeSegment(seg);

      // If RPM rate limit hit, wait smoothly with live countdown and retry up to 2 times
      let rateRetries = 0;
      while (
        !result.ok &&
        !result.isDailyLimit &&
        (result.retryAfterSec ?? 0) > 0 &&
        rateRetries < 2 &&
        !batchCancelRef.current
      ) {
        rateRetries += 1;
        const waitSec = Math.min(25, Math.max(5, result.retryAfterSec ?? 10));
        for (let s = waitSec; s > 0; s--) {
          if (batchCancelRef.current) break;
          setBatchStatusNote(
            `Batas kecepatan API tercapai pada segmen ${seg.id}. Melanjutkan otomatis dalam ${s} detik…`
          );
          await new Promise((r) => setTimeout(r, 1000));
        }
        setBatchStatusNote(null);
        if (batchCancelRef.current) break;
        result = await synthesizeSegment(seg);
      }

      if (!result.ok) {
        if (result.error) setGlobalError(result.error);
        if (result.isDailyLimit) break;
      } else {
        doneCount += 1;
        setBatchProgress({ done: doneCount, total });
      }

      if (i < total - 1 && !batchCancelRef.current) {
        await new Promise((r) => setTimeout(r, 400));
      }
    }

    setBatchStatusNote(null);
    setIsBatchGenerating(false);
  };

  const handleCancelBatch = () => {
    batchCancelRef.current = true;
  };

  const handleUpdateSegment = (id: string, patch: Partial<ScriptSegment>) => {
    setScript((prev) => ({
      ...prev,
      segmen: prev.segmen.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));

    // If text changed, invalidate stale audio for this segment
    if (patch.teks !== undefined) {
      setAudioMap((prev) => {
        const existing = prev[id];
        if (!existing || existing.status === "idle") return prev;
        if (existing.blobUrl) URL.revokeObjectURL(existing.blobUrl);
        return {
          ...prev,
          [id]: { status: "idle" },
        };
      });
    }
  };

  const handleDeleteSegment = (id: string) => {
    if (script.segmen.length <= 1) return;
    setScript((prev) => ({
      ...prev,
      segmen: prev.segmen.filter((s) => s.id !== id),
    }));
    setAudioMap((prev) => {
      const existing = prev[id];
      if (existing?.blobUrl) URL.revokeObjectURL(existing.blobUrl);
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setActiveIndex((prev) => Math.max(0, Math.min(prev, script.segmen.length - 2)));
  };

  const handleAddSegment = () => {
    const nextNum = script.segmen.length + 1;
    const newId = `s${nextNum}_${Date.now().toString().slice(-3)}`;
    setScript((prev) => ({
      ...prev,
      segmen: [
        ...prev.segmen,
        {
          id: newId,
          teks: "Tulis lanjutan narasi di sini...",
          jeda: 0.7,
        },
      ],
    }));
  };

  const handleUploadJsonFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<TtsScript>;
      if (!parsed || !Array.isArray(parsed.segmen) || parsed.segmen.length === 0) {
        throw new Error(
          "Struktur JSON tidak sesuai. Pastikan terdapat array 'segmen'."
        );
      }

      const normalized: TtsScript = {
        judul:
          typeof parsed.judul === "string" && parsed.judul.trim()
            ? parsed.judul.trim()
            : file.name.replace(/\.json$/i, ""),
        suara:
          typeof parsed.suara === "string" && parsed.suara.trim()
            ? parsed.suara.trim()
            : "id-ID-ArdiNeural",
        rate: typeof parsed.rate === "string" ? parsed.rate : "-6%",
        pitch: typeof parsed.pitch === "string" ? parsed.pitch : "-4Hz",
        subtitle: typeof parsed.subtitle === "boolean" ? parsed.subtitle : true,
        segmen: parsed.segmen.map((s, idx) => ({
          id: typeof s?.id === "string" && s.id.trim() ? s.id.trim() : `s${idx + 1}`,
          teks: typeof s?.teks === "string" ? s.teks : "",
          jeda:
            typeof s?.jeda === "number" && !Number.isNaN(s.jeda)
              ? Math.max(0, s.jeda)
              : 0.6,
        })),
      };

      loadScript(normalized);
    } catch (err) {
      setGlobalError(
        err instanceof Error
          ? err.message
          : "Gagal membaca berkas JSON naskah."
      );
    }
  };

  const handleResetDefaultScript = async () => {
    try {
      const res = await fetch(DEFAULT_SCRIPT_URL);
      if (res.ok) {
        const data = (await res.json()) as TtsScript;
        loadScript(data);
        return;
      }
    } catch {
      // fallback below
    }
    loadScript(FALLBACK_SCRIPT);
  };

  const handleDownloadSegment = (segment: ScriptSegment) => {
    const state = audioMap[segment.id];
    if (!state?.audioBase64) return;
    const blob = stitchSegmentsToWavBlob([
      { audioBase64: state.audioBase64, jedaSec: 0 },
    ]);
    triggerBlobDownload(
      blob,
      `${slugifyFilename(script.judul)}-${segment.id}.wav`
    );
  };

  const handleDownloadCombinedWav = () => {
    const readyItems = script.segmen
      .map((s) => ({
        seg: s,
        audioBase64: audioMap[s.id]?.audioBase64,
      }))
      .filter((item): item is { seg: ScriptSegment; audioBase64: string } =>
        Boolean(item.audioBase64)
      );

    if (readyItems.length > 0) {
      const blob = stitchSegmentsToWavBlob(
        readyItems.map((item) => ({
          audioBase64: item.audioBase64,
          jedaSec: item.seg.jeda,
        }))
      );
      triggerBlobDownload(blob, `${slugifyFilename(script.judul)}.wav`);
      return;
    }

    if (fullStoryAudio) {
      const blob = stitchSegmentsToWavBlob([
        { audioBase64: fullStoryAudio.audioBase64, jedaSec: 0 },
      ]);
      triggerBlobDownload(blob, `${slugifyFilename(script.judul)}.wav`);
    }
  };

  const handleDownloadSrt = () => {
    const durationsById: Record<string, number | undefined> = {};
    script.segmen.forEach((s) => {
      durationsById[s.id] = audioMap[s.id]?.durationSec;
    });
    const srtText = buildSrtContent(script.segmen, durationsById);
    const blob = new Blob([srtText], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, `${slugifyFilename(script.judul)}.srt`);
  };

  const handleDownloadJson = () => {
    const jsonText = JSON.stringify(script, null, 2);
    const blob = new Blob([jsonText], {
      type: "application/json;charset=utf-8",
    });
    triggerBlobDownload(blob, `${slugifyFilename(script.judul)}.json`);
  };

  const readyCount = useMemo(
    () =>
      script.segmen.filter((s) => audioMap[s.id]?.status === "ready").length,
    [script.segmen, audioMap]
  );

  const totalJedaSec = useMemo(
    () =>
      script.segmen.reduce((sum, s) => sum + (Number(s.jeda) || 0), 0),
    [script.segmen]
  );

  const totalAudioDurationSec = useMemo(() => {
    const segSum = script.segmen.reduce(
      (sum, s) => sum + (audioMap[s.id]?.durationSec || 0),
      0
    );
    if (segSum > 0) return segSum;
    return fullStoryAudio?.durationSec ?? 0;
  }, [script.segmen, audioMap, fullStoryAudio]);

  const currentPlayingSegmentId =
    isPlaying && !isInPauseGap && script.segmen[activeIndex]
      ? script.segmen[activeIndex].id
      : null;

  return (
    <div className="min-h-screen bg-[#0B0D12] text-[#F1F5F9]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        isBatchGenerating={isBatchGenerating}
        batchProgress={batchProgress}
        onGenerateAll={handleGenerateFullStory}
        onCancelBatch={handleCancelBatch}
        hasSegments={script.segmen.length > 0}
      />

      <main className="mx-auto max-w-[1320px] px-6 py-8">
        {batchStatusNote && (
          <div className="mb-6 rounded-xl border border-amber-500/35 bg-amber-950/30 px-4 py-3 text-xs text-amber-200 font-mono tabular-nums">
            {batchStatusNote}
          </div>
        )}

        {globalError && (
          <div
            role="alert"
            className="mb-6 flex items-start justify-between gap-4 rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-3 text-xs text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
              <span>{globalError}</span>
            </div>
            <button
              type="button"
              onClick={() => setGlobalError(null)}
              aria-label="Tutup pesan kesalahan"
              className="text-rose-300 hover:text-white shrink-0"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Script Title & Unboxed Metadata Header */}
        <div className="mb-8 space-y-2">
          <h1
            className="font-display font-bold tracking-tight text-slate-50 text-balance"
            style={{ fontSize: "clamp(1.75rem, 3vw, 2.5rem)" }}
          >
            {script.judul}
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{script.suara}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Rate {script.rate}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">Pitch {script.pitch}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {script.segmen.length} Segmen
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              Jeda Total {totalJedaSec.toFixed(1)} dtk
            </span>
          </div>
        </div>

        {activeTab === "studio" && (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_360px]">
            <div className="space-y-8 min-w-0">
              <PlayerStage
                judul={script.judul}
                segments={script.segmen}
                audioMap={audioMap}
                activeIndex={activeIndex}
                isPlaying={isPlaying}
                isInPauseGap={isInPauseGap}
                pauseRemainingSec={pauseRemainingSec}
                segmentElapsedSec={segmentElapsedSec}
                segmentDurationSec={segmentDurationSec}
                showSubtitles={script.subtitle}
                onToggleSubtitles={() =>
                  setScript((prev) => ({ ...prev, subtitle: !prev.subtitle }))
                }
                onPlayToggle={handlePlayToggle}
                onStop={stopPlayback}
                onPrev={() =>
                  playSegmentAtIndex(
                    Math.max(0, activeIndex - 1),
                    isContinuousPlay
                  )
                }
                onNext={() =>
                  playSegmentAtIndex(
                    Math.min(script.segmen.length - 1, activeIndex + 1),
                    isContinuousPlay
                  )
                }
                analyserNode={analyserNode}
                hasFullStoryAudio={Boolean(fullStoryAudio)}
              />

              <SegmentList
                segments={script.segmen}
                audioMap={audioMap}
                activeIndex={activeIndex}
                playingSegmentId={currentPlayingSegmentId}
                onSelectSegment={setActiveIndex}
                onPlaySegment={handlePlaySingleSegment}
                onGenerateSegment={synthesizeSegment}
                onUpdateSegment={handleUpdateSegment}
                onDeleteSegment={handleDeleteSegment}
                onAddSegment={handleAddSegment}
                onDownloadSegment={handleDownloadSegment}
                onGenerateAllSegments={handleGenerateAll}
                isBatchGenerating={isBatchGenerating}
              />
            </div>

            <ConfigSidebar
              script={script}
              voiceName={voiceName}
              model={model}
              stylePrompt={stylePrompt}
              readyCount={readyCount}
              totalCount={script.segmen.length}
              totalAudioDurationSec={totalAudioDurationSec}
              totalJedaSec={totalJedaSec}
              onChangeVoice={setVoiceName}
              onChangeModel={setModel}
              onChangeStylePrompt={setStylePrompt}
              onResetStylePrompt={() =>
                setStylePrompt(buildDefaultStylePrompt(script))
              }
              onToggleSubtitleSetting={() =>
                setScript((prev) => ({ ...prev, subtitle: !prev.subtitle }))
              }
              onUploadJsonFile={handleUploadJsonFile}
              onResetDefaultScript={handleResetDefaultScript}
              onDownloadCombinedWav={handleDownloadCombinedWav}
              onDownloadSrt={handleDownloadSrt}
              onDownloadJson={handleDownloadJson}
              hasFullStoryAudio={Boolean(fullStoryAudio)}
            />
          </div>
        )}

        {activeTab === "pemutar" && (
          <div className="mx-auto max-w-4xl space-y-6">
            <PlayerStage
              judul={script.judul}
              segments={script.segmen}
              audioMap={audioMap}
              activeIndex={activeIndex}
              isPlaying={isPlaying}
              isInPauseGap={isInPauseGap}
              pauseRemainingSec={pauseRemainingSec}
              segmentElapsedSec={segmentElapsedSec}
              segmentDurationSec={segmentDurationSec}
              showSubtitles={script.subtitle}
              onToggleSubtitles={() =>
                setScript((prev) => ({ ...prev, subtitle: !prev.subtitle }))
              }
              onPlayToggle={handlePlayToggle}
              onStop={stopPlayback}
              onPrev={() =>
                playSegmentAtIndex(
                  Math.max(0, activeIndex - 1),
                  isContinuousPlay
                )
              }
              onNext={() =>
                playSegmentAtIndex(
                  Math.min(script.segmen.length - 1, activeIndex + 1),
                  isContinuousPlay
                )
              }
              analyserNode={analyserNode}
              cinemaMode
              hasFullStoryAudio={Boolean(fullStoryAudio)}
            />

            <div className="rounded-xl border border-white/10 bg-[#13161F] divide-y divide-white/8">
              {script.segmen.map((seg, idx) => {
                const isCurrent = idx === activeIndex;
                const state = audioMap[seg.id] ?? { status: "idle" };
                return (
                  <button
                    key={seg.id}
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      if (state.status === "ready") {
                        playSegmentAtIndex(idx, true);
                      }
                    }}
                    className={`flex w-full items-start justify-between gap-4 px-6 py-4 text-left transition-colors ${
                      isCurrent
                        ? "bg-white/[0.04] text-white"
                        : "text-slate-400 hover:bg-white/[0.02] hover:text-slate-200"
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <span
                        className={`font-mono tabular-nums text-xs pt-1 ${
                          isCurrent ? "text-rose-400" : "text-slate-500"
                        }`}
                      >
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <p className="text-sm leading-relaxed">{seg.teks}</p>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-slate-500 shrink-0 pt-1">
                      {state.durationSec !== undefined
                        ? `${state.durationSec.toFixed(1)}s`
                        : `jeda ${seg.jeda}s`}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === "json" && (
          <JsonEditorView
            script={script}
            onApplyScript={loadScript}
            onUploadJsonFile={handleUploadJsonFile}
          />
        )}
      </main>
    </div>
  );
}
