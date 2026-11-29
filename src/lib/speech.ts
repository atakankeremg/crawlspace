/**
 * Voice notes. Chrome can run speech recognition entirely on the device
 * (`processLocally`), which keeps dictation working in a basement with no
 * signal and keeps the customer's details off any server. When that is not
 * available, the note can be recorded and transcribed by cloud Gemini through
 * Firebase AI Logic, but only if the technician has allowed it in Settings.
 */

export type SpeechAvailability = 'available' | 'downloadable' | 'downloading' | 'unavailable' | 'unsupported';

interface RecognitionAlternative {
  transcript: string;
}
interface RecognitionResult {
  isFinal: boolean;
  0: RecognitionAlternative;
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
interface RecognitionCtor {
  new (): Recognition;
  available?(o: { langs: string[]; processLocally: boolean }): Promise<SpeechAvailability>;
  install?(o: { langs: string[]; processLocally: boolean }): Promise<boolean>;
}

function ctor(): RecognitionCtor | undefined {
  const w = globalThis as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export async function onDeviceSpeech(lang: string): Promise<SpeechAvailability> {
  const SR = ctor();
  if (!SR?.available || !('processLocally' in SR.prototype)) return 'unsupported';
  try {
    return await SR.available({ langs: [lang], processLocally: true });
  } catch {
    return 'unavailable';
  }
}

/** Downloads the on-device speech pack for a language. Must be called from a user gesture. */
export async function installOnDeviceSpeech(lang: string): Promise<boolean> {
  const SR = ctor();
  if (!SR?.install) return false;
  return SR.install({ langs: [lang], processLocally: true });
}

export interface DictationHandlers {
  /** Called with all final text so far and the current interim phrase. */
  onText(finalText: string, interim: string): void;
  onEnd(finalText: string): void;
  onError(message: string): void;
}

export interface Dictation {
  stop(): void;
}

const SPEECH_ERRORS: Record<string, string> = {
  'not-allowed': 'Microphone access was blocked. Allow the microphone for this site and try again.',
  'audio-capture': 'No microphone was found.',
  'language-not-supported': 'On-device speech is not available for this language yet.',
  network: 'Speech recognition needs a connection on this device.',
};

export function startOnDeviceDictation(lang: string, h: DictationHandlers): Dictation {
  const SR = ctor();
  if (!SR) throw new Error('Speech recognition is not supported in this browser.');
  const rec = new SR();
  rec.lang = lang;
  rec.continuous = true;
  rec.interimResults = true;
  rec.processLocally = true;
  let finalText = '';
  let stopped = false;

  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText = `${finalText} ${r[0].transcript.trim()}`.trim();
      else interim += r[0].transcript;
    }
    h.onText(finalText, interim.trim());
  };
  rec.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    stopped = true;
    h.onError(SPEECH_ERRORS[e.error] ?? `Speech recognition stopped (${e.error}).`);
  };
  const restarts: number[] = [];
  rec.onend = () => {
    // Chrome ends a session after a long pause; keep listening until the user stops,
    // but give up if it keeps ending immediately (no microphone input at all).
    const now = performance.now();
    while (restarts.length && now - restarts[0] > 2000) restarts.shift();
    if (!stopped && restarts.length < 3) {
      restarts.push(now);
      try {
        rec.start();
        return;
      } catch {
        /* fall through and finish */
      }
    }
    h.onEnd(finalText);
  };
  rec.start();
  return {
    stop() {
      stopped = true;
      rec.stop();
    },
  };
}

// ---------- Recording for cloud transcription ----------

export interface Recording {
  stop(): Promise<{ base64: string; mimeType: string; seconds: number; bytes: number }>;
  cancel(): void;
}

export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  const t0 = performance.now();
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };
  recorder.start(250);
  const release = () => {
    for (const t of stream.getTracks()) t.stop();
  };
  return {
    cancel() {
      if (recorder.state !== 'inactive') recorder.stop();
      release();
    },
    stop() {
      return new Promise((resolve, reject) => {
        recorder.onstop = async () => {
          release();
          try {
            const wav = await toWav16k(new Blob(chunks, { type: recorder.mimeType }));
            resolve({ base64: await blobToBase64(wav), mimeType: 'audio/wav', seconds: (performance.now() - t0) / 1000, bytes: wav.size });
          } catch (e) {
            reject(e instanceof Error ? e : new Error(String(e)));
          }
        };
        recorder.stop();
      });
    },
  };
}

/** Gemini accepts WAV; 16 kHz mono 16-bit keeps a minute of speech under 2 MB. */
async function toWav16k(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  await ctx.close();
  const rate = 16_000;
  const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(decoded.duration * rate)), rate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const pcm = (await offline.startRendering()).getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const ascii = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i));
  };
  ascii(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  ascii(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    view.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view], { type: 'audio/wav' });
}

async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
