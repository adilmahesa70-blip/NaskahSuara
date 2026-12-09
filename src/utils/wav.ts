import type { ScriptSegment } from "../types/script";

export function base64ToUint8Array(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function createWavBlobUrl(base64: string): string {
  const bytes = base64ToUint8Array(base64);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "audio/wav" });
  return URL.createObjectURL(blob);
}

interface ParsedWavInfo {
  sampleRate: number;
  numChannels: number;
  bitsPerSample: number;
  pcmData: Uint8Array;
  durationSec: number;
}

/**
 * Parses a RIFF/WAV byte array and extracts the raw PCM subchunk plus format metadata.
 * Falls back cleanly to Gemini TTS defaults (24kHz, mono, 16-bit, 44-byte header).
 */
export function parseWavInfo(bytes: Uint8Array): ParsedWavInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let sampleRate = 24000;
  let numChannels = 1;
  let bitsPerSample = 16;
  let dataOffset = 44;
  let dataSize = Math.max(0, bytes.length - 44);

  if (
    bytes.length >= 44 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46
  ) {
    let offset = 12;
    while (offset + 8 <= bytes.length) {
      const chunkId = String.fromCharCode(
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3]
      );
      const chunkSize = view.getUint32(offset + 4, true);

      if (chunkId === "fmt " && offset + 24 <= bytes.length) {
        numChannels = view.getUint16(offset + 10, true) || 1;
        sampleRate = view.getUint32(offset + 12, true) || 24000;
        bitsPerSample = view.getUint16(offset + 22, true) || 16;
      } else if (chunkId === "data") {
        dataOffset = offset + 8;
        dataSize = Math.min(chunkSize, bytes.length - dataOffset);
        break;
      }

      offset += 8 + chunkSize + (chunkSize % 2);
    }
  }

  const pcmData = bytes.subarray(dataOffset, dataOffset + dataSize);
  const bytesPerSec = sampleRate * numChannels * (bitsPerSample / 8);
  const durationSec = bytesPerSec > 0 ? pcmData.length / bytesPerSec : 0;

  return {
    sampleRate,
    numChannels,
    bitsPerSample,
    pcmData,
    durationSec,
  };
}

export function getWavDurationFromBase64(base64: string): number {
  const bytes = base64ToUint8Array(base64);
  return parseWavInfo(bytes).durationSec;
}

/**
 * Concatenates multiple unary WAV clips into one valid WAV file,
 * inserting exact 16-bit PCM silence matching each segment's `jeda` (in seconds).
 */
export function stitchSegmentsToWavBlob(
  segments: { audioBase64: string; jedaSec: number }[]
): Blob {
  if (segments.length === 0) {
    throw new Error("Tidak ada audio segmen untuk digabungkan.");
  }

  const parsed = segments.map((s) => ({
    info: parseWavInfo(base64ToUint8Array(s.audioBase64)),
    jedaSec: Math.max(0, Number(s.jedaSec) || 0),
  }));

  const { sampleRate, numChannels, bitsPerSample } = parsed[0].info;
  const bytesPerSampleFrame = numChannels * (bitsPerSample / 8);

  let totalPcmBytes = 0;
  const chunks: Uint8Array[] = [];

  for (let i = 0; i < parsed.length; i++) {
    const { info, jedaSec } = parsed[i];
    chunks.push(info.pcmData);
    totalPcmBytes += info.pcmData.length;

    if (jedaSec > 0) {
      const silenceFrames = Math.round(sampleRate * jedaSec);
      const silenceBytes = silenceFrames * bytesPerSampleFrame;
      chunks.push(new Uint8Array(silenceBytes));
      totalPcmBytes += silenceBytes;
    }
  }

  const wavBuffer = new ArrayBuffer(44 + totalPcmBytes);
  const view = new DataView(wavBuffer);
  const out = new Uint8Array(wavBuffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + totalPcmBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM format chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * bytesPerSampleFrame, true);
  view.setUint16(32, bytesPerSampleFrame, true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(36, "data");
  view.setUint32(40, totalPcmBytes, true);

  let cursor = 44;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }

  return new Blob([wavBuffer], { type: "audio/wav" });
}

function formatSrtTime(totalSeconds: number): string {
  const msTotal = Math.max(0, Math.round(totalSeconds * 1000));
  const hours = Math.floor(msTotal / 3600000);
  const minutes = Math.floor((msTotal % 3600000) / 60000);
  const seconds = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;

  const pad2 = (n: number) => String(n).padStart(2, "0");
  const pad3 = (n: number) => String(n).padStart(3, "0");
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)},${pad3(ms)}`;
}

export function buildSrtContent(
  segments: ScriptSegment[],
  durationsById: Record<string, number | undefined>
): string {
  let cursor = 0;
  const blocks: string[] = [];

  segments.forEach((seg, index) => {
    // Estimate ~13 chars/sec if not yet generated
    const duration =
      durationsById[seg.id] ?? Math.max(1.5, seg.teks.length / 13);
    const start = cursor;
    const end = cursor + duration;
    blocks.push(
      `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${seg.teks}`
    );
    cursor = end + Math.max(0, seg.jeda || 0);
  });

  return blocks.join("\n\n") + "\n";
}

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function slugifyFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "narasi-tts"
  );
}
