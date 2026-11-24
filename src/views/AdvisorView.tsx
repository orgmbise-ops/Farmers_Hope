import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Camera,
  Droplets,
  ExternalLink,
  ImagePlus,
  Loader2,
  MapPin,
  MessageCircle,
  Mic,
  MicOff,
  MoreVertical,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Sprout,
  TrendingUp,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  ChatMessage,
  GroundingSource,
  Language,
  SoilTelemetry,
} from '../types/farm';

interface AdvisorViewProps {
  lang: Language;
  authToken: string;
  farmerName?: string;
  latestTelemetry: SoilTelemetry | null;
  initialPrompt?: string | null;
  openDiagnoseSignal?: number;
  onConsumeInitialPrompt: () => void;
  onAuthExpired?: () => void;
  onBack?: () => void;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function FormattedAdvisorText({ text, isUser }: { text: string; isUser?: boolean }) {
  const lines = text.split('\n');
  const headingColor = isUser ? 'text-[#A5E663]' : 'text-[#3C6A22]';
  const bodyColor = isUser ? 'text-white' : 'text-[#24331E]';
  const strongColor = isUser ? 'text-white' : 'text-[#182414]';

  return (
    <div className={`space-y-1.5 text-sm leading-relaxed ${bodyColor}`}>
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;

        const isBullet = line.startsWith('- ') || line.startsWith('* ');
        const cleanLine = isBullet ? line.replace(/^[-*]\s+/, '') : line;

        const parts = cleanLine.split(/(\*\*[^*]+\*\*)/g).map((seg, i) => {
          if (seg.startsWith('**') && seg.endsWith('**')) {
            return (
              <strong key={i} className={`font-semibold ${strongColor}`}>
                {seg.slice(2, -2)}
              </strong>
            );
          }
          return <React.Fragment key={i}>{seg}</React.Fragment>;
        });

        if (cleanLine.startsWith('### ') || cleanLine.startsWith('## ')) {
          return (
            <h4 key={idx} className={`pt-1 font-display text-sm font-bold ${headingColor}`}>
              {cleanLine.replace(/^#{2,3}\s+/, '').replace(/\*\*/g, '')}
            </h4>
          );
        }
        if (isBullet) {
          return (
            <div key={idx} className={`flex items-start gap-2 pl-1 ${bodyColor}`}>
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#82C841]" />
              <span>{parts}</span>
            </div>
          );
        }
        return (
          <p key={idx} className={bodyColor}>
            {parts}
          </p>
        );
      })}
    </div>
  );
}

export const AdvisorView: React.FC<AdvisorViewProps> = ({
  lang,
  authToken,
  farmerName = 'Mbise',
  latestTelemetry,
  initialPrompt,
  openDiagnoseSignal,
  onConsumeInitialPrompt,
  onAuthExpired,
  onBack,
}) => {
  const firstName = farmerName.trim().split(' ')[0] || 'Mbise';

  const [mobilePane, setMobilePane] = useState<'chat' | 'voice'>('chat');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showAllIdeas, setShowAllIdeas] = useState(false);
  const [showChatMenu, setShowChatMenu] = useState(false);
  const [showVoiceMenu, setShowVoiceMenu] = useState(false);
  const [showPlusDrawer, setShowPlusDrawer] = useState(false);

  const [userCoords, setUserCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locNotice, setLocNotice] = useState<string | null>(null);

  // Voice assistant state
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [micTarget, setMicTarget] = useState<'voice' | 'chat' | null>(null);
  const [micInterim, setMicInterim] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceReply, setVoiceReply] = useState<string | null>(null);
  const [voiceSources, setVoiceSources] = useState<GroundingSource[] | undefined>(undefined);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<BlobPart[]>([]);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (initialPrompt) {
      setInput(initialPrompt);
      setMobilePane('chat');
      onConsumeInitialPrompt();
    }
  }, [initialPrompt, onConsumeInitialPrompt]);

  useEffect(() => {
    if (openDiagnoseSignal && openDiagnoseSignal > 0) {
      setMobilePane('chat');
      fileInputRef.current?.click();
    }
  }, [openDiagnoseSignal]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const stopSpeech = () => {
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.src = '';
      } catch {
        // ignore audio stop cleanup error
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTtsLoading(false);
    setIsSpeaking(false);
  };

  const releaseMicStream = () => {
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore track stop error
        }
      }
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore stop cleanup error
      }
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
      } catch {
        // ignore recorder cleanup error
      }
      releaseMicStream();
      stopSpeech();
    };
  }, []);

  const fallbackBrowserSpeech = (rawText: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    const voices = window.speechSynthesis.getVoices();
    const hasNativeSwahili = voices.some((v) => v.lang.toLowerCase().startsWith('sw'));
    if (lang === 'sw' && !hasNativeSwahili) {
      return false;
    }
    const plain = rawText
      .replace(/[#*`>_]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 650);
    if (!plain) return false;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(plain);
    utterance.lang = lang === 'sw' ? 'sw-TZ' : 'en-US';
    if (lang === 'sw') {
      const swVoice = voices.find((v) => v.lang.toLowerCase().startsWith('sw'));
      if (swVoice) utterance.voice = swVoice;
    }
    utterance.rate = 0.98;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);
    window.speechSynthesis.speak(utterance);
    return true;
  };

  const speakResponse = async (rawText: string, forceSpeak = false) => {
    if (!forceSpeak && !autoSpeak) return;
    const cleaned = rawText.trim();
    if (!cleaned) return;

    stopSpeech();
    const controller = new AbortController();
    ttsAbortRef.current = controller;
    setTtsLoading(true);

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ text: cleaned, lang }),
        signal: controller.signal,
      });

      if (res.status === 401) {
        setTtsLoading(false);
        onAuthExpired?.();
        return;
      }

      if (!res.ok) {
        throw new Error(`TTS HTTP ${res.status}`);
      }

      const payload = (await res.json()) as { audioBase64?: string; mimeType?: string };
      if (!payload.audioBase64) {
        throw new Error('Empty audio payload');
      }

      const binary = atob(payload.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: payload.mimeType || 'audio/wav' });
      const objectUrl = URL.createObjectURL(blob);
      audioUrlRef.current = objectUrl;

      const audio = new Audio(objectUrl);
      audioRef.current = audio;
      audio.onplay = () => {
        setTtsLoading(false);
        setIsSpeaking(true);
      };
      audio.onended = () => {
        setIsSpeaking(false);
        if (audioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          audioUrlRef.current = null;
        }
      };
      audio.onerror = () => {
        setTtsLoading(false);
        setIsSpeaking(false);
      };
      await audio.play();
    } catch (err) {
      if (controller.signal.aborted) return;
      setTtsLoading(false);
      const usedBrowser = fallbackBrowserSpeech(cleaned);
      if (!usedBrowser) {
        const errMsg = err instanceof Error ? err.message : '';
        if (!errMsg.includes('NotAllowedError')) {
          setVoiceNotice(
            lang === 'sw'
              ? 'Sauti ya Kiswahili haikuweza kuchezwa sasa hivi. Gusa ikoni ya spika kusikiliza jibu.'
              : 'Audio playback was blocked or unavailable. Tap the speaker button to listen.'
          );
        }
      }
    } finally {
      if (ttsAbortRef.current === controller) {
        ttsAbortRef.current = null;
      }
    }
  };

  const requestLocation = () => {
    setShowChatMenu(false);
    setShowVoiceMenu(false);
    setShowPlusDrawer(false);
    if (!navigator.geolocation) {
      setLocNotice(lang === 'sw' ? 'Kivinjari hakina huduma ya GPS.' : 'Geolocation unavailable.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          latitude: Number(pos.coords.latitude.toFixed(5)),
          longitude: Number(pos.coords.longitude.toFixed(5)),
        });
        setLocNotice(
          lang === 'sw' ? 'Eneo lako la GPS limeunganishwa.' : 'Farm GPS coordinates attached.'
        );
      },
      () => {
        setLocNotice(
          lang === 'sw' ? 'Ruhusa ya eneo imekataliwa; Dodoma inatumika.' : 'Location denied; using Dodoma.'
        );
      }
    );
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedImage(reader.result);
        setShowPlusDrawer(false);
        setMobilePane('chat');
      }
    };
    reader.readAsDataURL(file);
  };

  const sendPrompt = async (customPrompt?: string, fromVoice = false) => {
    const textToSend = (customPrompt ?? input).trim();
    if (!textToSend && (!selectedImage || fromVoice)) return;
    if (loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text:
        textToSend ||
        (lang === 'sw'
          ? 'Tafadhali chunguza picha hii ya zao/jani.'
          : 'Please diagnose this crop/leaf photo.'),
      imagePreview: !fromVoice ? selectedImage || undefined : undefined,
      timestamp: new Date().toISOString(),
    };

    const imagePayload = !fromVoice ? selectedImage : null;
    setMessages((prev) => [...prev, userMsg]);
    if (!customPrompt && !fromVoice) setInput('');
    if (!fromVoice) setSelectedImage(null);
    setShowPlusDrawer(false);
    setLoading(true);
    if (fromVoice) {
      setVoiceNotice(null);
    }

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      };

      if (imagePayload) {
        const res = await fetch('/api/diagnose', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            image: imagePayload,
            prompt: textToSend || undefined,
            latestSoilLog: latestTelemetry,
          }),
        });
        if (res.status === 401) {
          onAuthExpired?.();
          return;
        }
        const data = (await res.json()) as { text?: string; sources?: GroundingSource[]; error?: string };
        if (!res.ok) {
          throw new Error(data.error || `HTTP ${res.status}`);
        }
        const replyText = data.text || '';
        setMessages((prev) => [
          ...prev,
          {
            id: `m-${Date.now()}`,
            role: 'model',
            text: replyText,
            sources: data.sources,
            timestamp: new Date().toISOString(),
          },
        ]);
      } else {
        const historyPayload = messages.slice(-6).map((m) => ({
          role: m.role,
          text: m.text,
        }));
        const res = await fetch('/api/chat/stream', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            prompt: textToSend,
            latestSoilLog: latestTelemetry,
            history: historyPayload,
            userLocation: userCoords,
            voiceMode: fromVoice,
          }),
        });
        if (res.status === 401) {
          onAuthExpired?.();
          return;
        }

        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('text/event-stream') && res.body) {
          const streamMsgId = `m-${Date.now()}`;
          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let fullText = '';
          let finalSources: GroundingSource[] | undefined;
          let inserted = false;

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const events = buffer.split('\n\n');
            buffer = events.pop() ?? '';

            for (const event of events) {
              const line = event
                .split('\n')
                .find((l) => l.startsWith('data: '));
              if (!line) continue;
              const jsonStr = line.slice(6).trim();
              if (!jsonStr) continue;
              const parsed = JSON.parse(jsonStr) as {
                delta?: string;
                done?: boolean;
                sources?: GroundingSource[];
                error?: string;
              };
              if (parsed.error) {
                throw new Error(parsed.error);
              }
              if (parsed.delta) {
                fullText += parsed.delta;
                if (!inserted) {
                  inserted = true;
                  setMessages((prev) => [
                    ...prev,
                    {
                      id: streamMsgId,
                      role: 'model',
                      text: fullText,
                      timestamp: new Date().toISOString(),
                    },
                  ]);
                } else {
                  setMessages((prev) =>
                    prev.map((m) => (m.id === streamMsgId ? { ...m, text: fullText } : m))
                  );
                }
                if (fromVoice) {
                  setVoiceReply(fullText);
                }
              }
              if (parsed.done) {
                finalSources = parsed.sources;
              }
            }
          }

          if (inserted && finalSources && finalSources.length > 0) {
            setMessages((prev) =>
              prev.map((m) => (m.id === streamMsgId ? { ...m, sources: finalSources } : m))
            );
          }

          if (fromVoice && fullText.trim()) {
            setVoiceReply(fullText);
            setVoiceSources(finalSources);
            void speakResponse(fullText);
          }
        } else {
          const data = (await res.json()) as { text?: string; sources?: GroundingSource[]; error?: string };
          if (!res.ok) {
            throw new Error(data.error || `HTTP ${res.status}`);
          }
          const replyText = data.text || '';
          setMessages((prev) => [
            ...prev,
            {
              id: `m-${Date.now()}`,
              role: 'model',
              text: replyText,
              sources: data.sources,
              timestamp: new Date().toISOString(),
            },
          ]);

          if (fromVoice) {
            setVoiceReply(replyText);
            setVoiceSources(data.sources);
            void speakResponse(replyText);
          }
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : lang === 'sw'
            ? 'Hitilafu ya mtandao imetokea.'
            : 'Network error occurred.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'model',
          text: msg,
          isError: true,
          timestamp: new Date().toISOString(),
        },
      ]);
      if (fromVoice) {
        setVoiceNotice(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  const showMicNotice = (target: 'voice' | 'chat', msg: string) => {
    if (target === 'voice') {
      setVoiceNotice(msg);
    } else {
      setLocNotice(msg);
    }
  };

  const startMediaRecorderCapture = (stream: MediaStream, target: 'voice' | 'chat') => {
    if (typeof MediaRecorder === 'undefined') {
      releaseMicStream();
      setIsListening(false);
      setMicTarget(null);
      showMicNotice(
        target,
        lang === 'sw'
          ? 'Kurekodi sauti hakupatikani kwenye kivinjari hiki. Tafadhali andika swali lako.'
          : 'Audio recording is unavailable in this browser. Please type your question.'
      );
      return;
    }

    try {
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recordedChunksRef.current = [];
      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        setIsListening(false);
        releaseMicStream();
        mediaRecorderRef.current = null;
        const mime = recorder.mimeType || 'audio/webm';
        const blob = new Blob(recordedChunksRef.current, { type: mime });
        recordedChunksRef.current = [];
        if (blob.size < 400) {
          setMicTarget(null);
          return;
        }

        setIsTranscribing(true);
        try {
          const dataUrl = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
            reader.onerror = () => reject(new Error('Audio read error'));
            reader.readAsDataURL(blob);
          });
          const res = await fetch('/api/transcribe', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({ audioBase64: dataUrl, mimeType: mime, lang }),
          });
          if (res.status === 401) {
            onAuthExpired?.();
            return;
          }
          const data = (await res.json()) as { transcript?: string; error?: string };
          if (!res.ok || !data.transcript?.trim()) {
            showMicNotice(
              target,
              data.error ||
                (lang === 'sw'
                  ? 'Sauti haikusikika vizuri. Tafadhali jaribu tena.'
                  : 'Could not transcribe audio cleanly. Please try again.')
            );
            return;
          }
          const spoken = data.transcript.trim();
          if (target === 'voice') {
            setVoiceTranscript(spoken);
            void sendPrompt(spoken, true);
          } else {
            setInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
            setTimeout(() => chatInputRef.current?.focus(), 60);
          }
        } catch {
          showMicNotice(
            target,
            lang === 'sw'
              ? 'Hitilafu ya kutafsiri sauti. Jaribu tena au andika kwenye Chat.'
              : 'Audio transcription failed. Please try again or type in Chat.'
          );
        } finally {
          setIsTranscribing(false);
          setMicTarget(null);
        }
      };

      setMicTarget(target);
      if (target === 'voice') {
        setVoiceTranscript('');
        setVoiceReply(null);
      }
      setIsListening(true);
      recorder.start();
    } catch {
      releaseMicStream();
      setIsListening(false);
      setMicTarget(null);
      showMicNotice(
        target,
        lang === 'sw'
          ? 'Imeshindikana kuanzisha kinasa sauti. Tumia maandishi kwenye Chat.'
          : 'Unable to start audio capture. Please use text input.'
      );
    }
  };

  const handleToggleVoiceMic = async (target: 'voice' | 'chat' = 'voice') => {
    setVoiceNotice(null);
    if (target === 'chat') setLocNotice(null);
    if (isSpeaking) {
      stopSpeech();
    }
    if (isTranscribing) return;

    if (isListening) {
      try {
        if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
          return;
        }
        recognitionRef.current?.stop();
      } catch {
        // ignore stop error
      }
      releaseMicStream();
      setMicInterim('');
      setIsListening(false);
      setMicTarget(null);
      return;
    }

    // Explicitly prompt & acquire browser/iframe microphone permission first
    let grantedStream: MediaStream | null = null;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        grantedStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        showMicNotice(
          target,
          errName === 'NotAllowedError' || errName === 'PermissionDeniedError'
            ? lang === 'sw'
              ? 'Ruhusa ya maikrofoni imekataliwa. Ruhusu maikrofoni kwenye kivinjari chako kisha jaribu tena.'
              : 'Microphone permission denied. Allow microphone access in your browser settings and try again.'
            : lang === 'sw'
              ? 'Maikrofoni haikupatikana au inatumiwa na programu nyingine.'
              : 'Microphone device unavailable or busy.'
        );
        return;
      }
    }

    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      if (grantedStream) {
        startMediaRecorderCapture(grantedStream, target);
      } else {
        showMicNotice(
          target,
          lang === 'sw'
            ? 'Maikrofoni ya sauti haipatikani kwenye kivinjari hiki. Tafadhali andika swali.'
            : 'Microphone speech capture is unavailable in this browser. Please type your question.'
        );
      }
      return;
    }

    // Release temporary permission-check stream before starting Web Speech API
    if (grantedStream) {
      for (const track of grantedStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
    }

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = lang === 'sw' ? 'sw-TZ' : 'en-US';
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        const lastIdx = event.results.length - 1;
        if (lastIdx < 0) return;
        const result = event.results[lastIdx];
        const spoken = result[0]?.transcript?.trim() || '';
        if (target === 'voice') {
          setVoiceTranscript(spoken);
        } else {
          setMicInterim(spoken);
        }

        if (result.isFinal && spoken) {
          setIsListening(false);
          setMicTarget(null);
          setMicInterim('');
          try {
            recognition.stop();
          } catch {
            // ignore
          }
          if (target === 'voice') {
            void sendPrompt(spoken, true);
          } else {
            setInput((prev) => (prev.trim() ? `${prev.trim()} ${spoken}` : spoken));
            setTimeout(() => chatInputRef.current?.focus(), 60);
          }
        }
      };

      recognition.onerror = async (ev) => {
        setIsListening(false);
        setMicTarget(null);
        // Inside iframes or restricted browsers, Web Speech API may fail with service-not-allowed/network even when mic is permitted
        if (
          (ev.error === 'service-not-allowed' || ev.error === 'network' || ev.error === 'audio-capture') &&
          typeof navigator !== 'undefined' &&
          navigator.mediaDevices?.getUserMedia
        ) {
          try {
            const fallbackStream = await navigator.mediaDevices.getUserMedia({ audio: true });
            startMediaRecorderCapture(fallbackStream, target);
            return;
          } catch {
            // fall through to notice
          }
        }
        showMicNotice(
          target,
          ev.error === 'not-allowed'
            ? lang === 'sw'
              ? 'Ruhusa ya maikrofoni imekataliwa. Washa maikrofoni kwenye mipangilio au tumia Chat.'
              : 'Microphone permission denied. Allow mic access or type in Chat.'
            : lang === 'sw'
              ? 'Sauti haikusikika vizuri. Jaribu tena au andika kwenye Chat.'
              : 'Could not capture audio clearly. Please try again or use Chat.'
        );
      };

      recognition.onend = () => {
        setIsListening(false);
        setMicTarget(null);
        setMicInterim('');
      };

      recognitionRef.current = recognition;
      setMicTarget(target);
      if (target === 'voice') {
        setVoiceTranscript('');
        setVoiceReply(null);
      }
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setMicTarget(null);
      showMicNotice(
        target,
        lang === 'sw'
          ? 'Imeshindikana kuanzisha maikrofoni. Tumia uwanja wa Chat.'
          : 'Unable to start microphone. Please use the Chat input.'
      );
    }
  };

  const handleStopVoiceSession = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    try {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    } catch {
      // ignore
    }
    releaseMicStream();
    setIsListening(false);
    setMicTarget(null);
    stopSpeech();
    if (voiceReply || voiceTranscript || voiceNotice) {
      setVoiceTranscript('');
      setVoiceReply(null);
      setVoiceSources(undefined);
      setVoiceNotice(null);
    } else {
      setMobilePane('chat');
    }
  };

  const handleResetChat = () => {
    setMessages([]);
    setSelectedImage(null);
    setShowChatMenu(false);
    setLocNotice(null);
  };

  const popularIdeas =
    lang === 'sw'
      ? [
          {
            id: 'soil',
            tag: 'Udongo',
            title: 'Chunguza vipimo vya udongo sasa',
            prompt: 'Chunguza udongo wangu kulingana na vipimo vya sasa vya ESP32',
            icon: Sprout,
          },
          {
            id: 'irrig',
            tag: 'Maji',
            title: 'Ratiba ya umwagiliaji wiki hii',
            prompt: 'Nipangeje ratiba ya umwagiliaji wiki hii kulingana na unyevu wa sasa?',
            icon: Droplets,
          },
          {
            id: 'mkt',
            tag: 'Soko',
            title: 'Bei za mahindi na nyanya leo',
            prompt: 'Bei ya mahindi na nyanya Tanzania leo ikoje?',
            icon: TrendingUp,
          },
          {
            id: 'agro',
            tag: 'Duka',
            title: 'Maduka ya pembejeo karibu',
            prompt: 'Ni wapi naweza kupata duka la pembejeo (agrovets) karibu?',
            icon: MapPin,
          },
        ]
      : [
          {
            id: 'soil',
            tag: 'Soil',
            title: 'Analyze live soil telemetry',
            prompt: 'Analyze my current soil sensor telemetry and NPK status',
            icon: Sprout,
          },
          {
            id: 'irrig',
            tag: 'Water',
            title: 'Weekly irrigation plan',
            prompt: 'Recommend an irrigation schedule for this week based on moisture',
            icon: Droplets,
          },
          {
            id: 'mkt',
            tag: 'Market',
            title: 'Tanzania crop prices today',
            prompt: 'What are current maize and tomato prices in Tanzania today?',
            icon: TrendingUp,
          },
          {
            id: 'agro',
            tag: 'Nearby',
            title: 'Find nearby agrovet stores',
            prompt: 'Find nearby agrovet and farm input stores near me',
            icon: MapPin,
          },
        ];

  const visibleIdeas = showAllIdeas ? popularIdeas : popularIdeas.slice(0, 2);
  const hasConversation = messages.length > 0;

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handleImagePick}
        className="hidden"
      />

      {/* Responsive Split: Mobile swaps cleanly between Chat & Voice screens; Desktop displays both side-by-side */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* ==================== LEFT SCREEN: CHAT ==================== */}
        <section
          aria-label={lang === 'sw' ? 'Mazungumzo na Daktari AI' : 'Daktari AI Chat'}
          className={`${
            mobilePane === 'chat' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-7 relative flex-col justify-between overflow-hidden rounded-3xl border border-[#E4EAE0] bg-gradient-to-b from-[#EEF7E4] via-[#F7FAF4] to-[#FFFFFF] shadow-sm min-h-[640px] lg:min-h-[700px]`}
        >
          {/* Top Bar matching Reference Left Screen */}
          <div className="relative z-20 flex items-center justify-between gap-3 px-5 pt-5 pb-3">
            <button
              type="button"
              onClick={() => (onBack ? onBack() : handleResetChat())}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E4EAE0] bg-white/95 text-[#182414] shadow-xs transition-colors hover:border-[#82C841]"
              aria-label={lang === 'sw' ? 'Rudi' : 'Back'}
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <div className="min-w-0 text-center">
              <h1 className="font-display text-base font-bold tracking-tight text-[#182414] truncate">
                {lang === 'sw' ? 'Chat · Daktari AI' : 'Chat'}
              </h1>
              {latestTelemetry && (
                <p className="font-mono-tabular text-[11px] text-[#586852] truncate">
                  {latestTelemetry.soilMoisture}% {lang === 'sw' ? 'Unyevu' : 'Moist'} · pH{' '}
                  {latestTelemetry.ph} · {latestTelemetry.temperature}°C
                </p>
              )}
            </div>

            <div className="relative flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMobilePane('voice')}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#DCE4D7] bg-[#EEF7E4] text-[#24371B] shadow-xs transition-colors hover:border-[#82C841] lg:hidden"
                aria-label={lang === 'sw' ? 'Badili kwenda Sauti' : 'Switch to Voice'}
              >
                <Mic className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setShowChatMenu((prev) => !prev)}
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E4EAE0] bg-white/95 text-[#182414] shadow-xs transition-colors hover:border-[#82C841]"
                aria-label={lang === 'sw' ? 'Chaguo za Chat' : 'Chat options'}
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              {showChatMenu && (
                <div className="absolute right-0 top-13 z-30 w-56 rounded-2xl border border-[#DCE4D7] bg-white p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={requestLocation}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#182414] hover:bg-[#F5F7F3]"
                  >
                    <MapPin className="h-4 w-4 text-[#3C6A22]" />
                    <span>
                      {userCoords
                        ? `${userCoords.latitude}, ${userCoords.longitude}`
                        : lang === 'sw'
                          ? 'Unganisha GPS ya Shamba'
                          : 'Attach Farm GPS'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowChatMenu(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#182414] hover:bg-[#F5F7F3]"
                  >
                    <Camera className="h-4 w-4 text-[#3C6A22]" />
                    <span>{lang === 'sw' ? 'Pakia Picha ya Zao' : 'Scan Crop Photo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetChat}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#182414] hover:bg-[#F5F7F3]"
                  >
                    <RotateCcw className="h-4 w-4 text-[#586852]" />
                    <span>{lang === 'sw' ? 'Anza Mazungumzo Mapya' : 'New Conversation'}</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {locNotice && (
            <div className="mx-5 rounded-xl border border-[#DCE4D7] bg-white/90 px-3.5 py-2 text-xs font-medium text-[#3C6A22]">
              {locNotice}
            </div>
          )}

          {/* Middle Stage: Clean Centered Hero + Popular Idea Cards OR Live Transcript */}
          <div className="flex-1 overflow-y-auto px-5 py-4">
            {!hasConversation ? (
              <div className="flex h-full flex-col justify-between gap-8 py-4">
                {/* Centered Greeting matching Reference Left Screen */}
                <div className="my-auto px-2 py-6 text-center space-y-2.5">
                  <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#182414] text-balance">
                    {lang === 'sw' ? (
                      <>
                        Habari, {firstName}!
                        <br />
                        Nikusaidieje shambani?
                      </>
                    ) : (
                      <>
                        Hi, {firstName}!
                        <br />
                        How can I help you?
                      </>
                    )}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#586852]">
                    {lang === 'sw'
                      ? 'Mtaalamu wako wa kilimo yuko tayari'
                      : 'Your smart agronomy assistant is ready'}
                  </p>
                  {latestTelemetry && (
                    <p className="pt-1 font-mono-tabular text-xs text-[#3C6A22]">
                      {latestTelemetry.soilMoisture}% {lang === 'sw' ? 'Unyevu' : 'Moisture'} · pH{' '}
                      {latestTelemetry.ph} · {latestTelemetry.ec} µS/cm · {latestTelemetry.temperature}°C
                    </p>
                  )}
                </div>

                {/* Popular Idea Grid matching Reference Left Screen */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-sm font-bold text-[#182414]">
                      {lang === 'sw' ? 'Mada Maarufu' : 'Popular Idea'}
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowAllIdeas((prev) => !prev)}
                      className="text-xs font-semibold text-[#3C6A22] hover:underline whitespace-nowrap shrink-0"
                    >
                      {showAllIdeas
                        ? lang === 'sw'
                          ? 'Ona chache'
                          : 'Show less'
                        : lang === 'sw'
                          ? 'Ona zote'
                          : 'See all'}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    {visibleIdeas.map((idea) => {
                      const Icon = idea.icon;
                      return (
                        <button
                          key={idea.id}
                          type="button"
                          onClick={() => void sendPrompt(idea.prompt)}
                          disabled={loading}
                          className="group flex flex-col items-center justify-center gap-3 rounded-2xl border border-[#E4EAE0] bg-white p-4 text-center shadow-xs transition-all hover:border-[#82C841] hover:shadow-sm active:scale-[0.99] min-h-[126px]"
                        >
                          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#DCE4D7] bg-[#EEF7E4] text-[#24371B] transition-colors group-hover:bg-[#82C841] group-hover:text-[#13200D]">
                            <Icon className="h-5 w-5" />
                          </span>
                          <span className="text-xs font-semibold leading-snug text-[#182414] line-clamp-2">
                            {idea.title}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4 pb-2">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[92%] sm:max-w-[82%] rounded-2xl px-4 py-3.5 shadow-xs ${
                        msg.role === 'user'
                          ? 'bg-[#24371B] text-white'
                          : msg.isError
                            ? 'border border-[#FECACA] bg-[#FEF2F2] text-[#991B1B]'
                            : 'border border-[#E4EAE0] bg-white text-[#182414]'
                      }`}
                    >
                      {msg.role === 'model' && !msg.isError && (
                        <div className="mb-2 flex items-center justify-between gap-2 text-xs font-bold text-[#3C6A22]">
                          <span className="inline-flex items-center gap-1.5">
                            <Bot className="h-3.5 w-3.5" />
                            <span>Daktari wa Shamba</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => (isSpeaking ? stopSpeech() : void speakResponse(msg.text, true))}
                            className="inline-flex items-center gap-1 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-2.5 py-0.5 text-[11px] font-semibold text-[#24371B] hover:border-[#82C841]"
                            aria-label={isSpeaking ? (lang === 'sw' ? 'Acha kusoma' : 'Stop audio') : (lang === 'sw' ? 'Sikiliza jibu' : 'Listen')}
                          >
                            {isSpeaking ? <VolumeX className="h-3 w-3 text-[#DC2626]" /> : <Volume2 className="h-3 w-3 text-[#3C6A22]" />}
                            <span>{isSpeaking ? (lang === 'sw' ? 'Acha' : 'Stop') : (lang === 'sw' ? 'Sikiliza' : 'Listen')}</span>
                          </button>
                        </div>
                      )}

                      {msg.imagePreview && (
                        <img
                          src={msg.imagePreview}
                          alt="Uploaded crop specimen"
                          referrerPolicy="no-referrer"
                          className="mb-3 max-h-52 w-auto rounded-xl border border-black/10 object-cover"
                        />
                      )}

                      {msg.isError ? (
                        <p className="text-sm text-[#991B1B]">{msg.text}</p>
                      ) : (
                        <FormattedAdvisorText text={msg.text} isUser={msg.role === 'user'} />
                      )}

                      {msg.sources && msg.sources.length > 0 && (
                        <div className="mt-3 border-t border-[#E4EAE0] pt-2.5">
                          <p className="text-[11px] font-semibold text-[#586852]">
                            {lang === 'sw' ? 'Vyanzo & Ramani:' : 'Verified Sources & Maps:'}
                          </p>
                          <div className="mt-1.5 flex flex-wrap gap-2">
                            {msg.sources.map((src, i) => (
                              <a
                                key={`${src.uri}-${i}`}
                                href={src.uri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-3 py-1 text-xs font-medium text-[#3C6A22] hover:border-[#82C841]"
                              >
                                {src.type === 'maps' ? (
                                  <MapPin className="h-3 w-3 shrink-0" />
                                ) : (
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                )}
                                <span className="max-w-[200px] truncate">{src.title}</span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                    <span className="mt-1 px-1 font-mono-tabular text-[11px] text-[#7C8C76]">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}

                {loading && (
                  <div className="flex items-center gap-2 px-1 text-xs font-medium text-[#586852]">
                    <Loader2 className="h-4 w-4 animate-spin text-[#5EA827]" />
                    <span>
                      {lang === 'sw'
                        ? 'Daktari wa Shamba anachambua...'
                        : 'Analyzing soil telemetry and agronomy data...'}
                    </span>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {/* Bottom Attachment Preview + Reference Composer Bar */}
          <div className="relative z-20 border-t border-[#E4EAE0]/80 bg-white/95 px-4 py-3.5 backdrop-blur-md sm:px-5">
            {showPlusDrawer && (
              <div className="mb-3 flex flex-wrap items-center gap-2 rounded-2xl border border-[#DCE4D7] bg-[#F8FAF6] p-2.5">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-white px-3.5 py-2 text-xs font-semibold text-[#182414] hover:border-[#82C841] min-h-[40px]"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-[#3C6A22]" />
                  <span>{lang === 'sw' ? 'Picha ya Zao' : 'Crop Photo'}</span>
                </button>
                <button
                  type="button"
                  onClick={requestLocation}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-white px-3.5 py-2 text-xs font-semibold text-[#182414] hover:border-[#82C841] min-h-[40px]"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#3C6A22]" />
                  <span>{userCoords ? (lang === 'sw' ? 'GPS Imeunganishwa' : 'GPS Attached') : lang === 'sw' ? 'Ambatanisha GPS' : 'Attach GPS'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowPlusDrawer(false);
                    setMobilePane('voice');
                    void handleToggleVoiceMic('voice');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#24371B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#324B26] min-h-[40px] lg:hidden"
                >
                  <Mic className="h-3.5 w-3.5 text-[#82C841]" />
                  <span>{lang === 'sw' ? 'Ongea Sasa' : 'Voice Mode'}</span>
                </button>
              </div>
            )}

            {selectedImage && (
              <div className="mb-3 flex items-center gap-3 rounded-2xl border border-[#E4EAE0] bg-[#F8FAF6] p-2.5">
                <img
                  src={selectedImage}
                  alt="Preview"
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 rounded-xl border border-[#DCE4D7] object-cover"
                />
                <div className="flex-1 text-xs text-[#586852]">
                  <p className="font-semibold text-[#182414]">
                    {lang === 'sw' ? 'Picha iko tayari kwa uchunguzi' : 'Crop photo ready'}
                  </p>
                  <p>{lang === 'sw' ? 'Andika swali au tuma moja kwa moja.' : 'Add a note or send.'}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedImage(null)}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#586852] hover:text-[#DC2626]"
                  aria-label="Remove image"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {(isListening || isTranscribing) && micTarget === 'chat' && (
              <div className="mb-2.5 flex items-center justify-between gap-2 rounded-2xl border border-[#C6E3A6] bg-[#EEF7E4] px-3.5 py-2 text-xs font-semibold text-[#24371B]">
                <span className="inline-flex min-w-0 items-center gap-2">
                  {isTranscribing ? (
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#3C6A22]" />
                  ) : (
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-[#5EA827] animate-pulse" />
                  )}
                  <span className="truncate">
                    {isTranscribing
                      ? lang === 'sw'
                        ? 'Inatafsiri sauti yako...'
                        : 'Transcribing your voice...'
                      : micInterim
                        ? `“${micInterim}”`
                        : lang === 'sw'
                          ? 'Ninasikiliza... gusa maikrofoni tena ukimaliza'
                          : 'Listening... tap mic again when done'}
                  </span>
                </span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendPrompt();
              }}
              className="flex items-center gap-2.5"
            >
              <button
                type="button"
                onClick={() => setShowPlusDrawer((prev) => !prev)}
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors ${
                  showPlusDrawer
                    ? 'border-[#82C841] bg-[#EEF7E4] text-[#24371B]'
                    : 'border-[#DCE4D7] bg-[#F8FAF6] text-[#182414] hover:border-[#82C841]'
                }`}
                aria-label={lang === 'sw' ? 'Zana za ziada' : 'More attachments'}
              >
                <Plus className={`h-5 w-5 transition-transform ${showPlusDrawer ? 'rotate-45' : ''}`} />
              </button>

              <div className="flex flex-1 items-center gap-1 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] pl-4 pr-1.5 py-1 transition-colors focus-within:border-[#82C841] focus-within:bg-white">
                <input
                  ref={chatInputRef}
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={lang === 'sw' ? 'Andika hapa ...' : 'Write here ...'}
                  className="h-9 flex-1 bg-transparent text-sm text-[#182414] placeholder:text-[#7C8C76] focus:outline-none min-w-0"
                />
                <button
                  type="button"
                  onClick={() => void handleToggleVoiceMic('chat')}
                  disabled={isTranscribing || (isListening && micTarget === 'voice')}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
                    isListening && micTarget === 'chat'
                      ? 'bg-[#82C841] text-[#13200D]'
                      : 'text-[#3C6A22] hover:bg-[#EEF7E4]'
                  } disabled:opacity-40`}
                  aria-label={
                    isListening && micTarget === 'chat'
                      ? lang === 'sw'
                        ? 'Acha kurekodi sauti'
                        : 'Stop recording'
                      : lang === 'sw'
                        ? 'Tumia maikrofoni kuandika'
                        : 'Dictate with microphone'
                  }
                >
                  {isTranscribing && micTarget === 'chat' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : isListening && micTarget === 'chat' ? (
                    <MicOff className="h-4 w-4" />
                  ) : (
                    <Mic className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="submit"
                  disabled={loading || (!input.trim() && !selectedImage)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#24371B] text-[#82C841] transition-colors hover:bg-[#182414] disabled:opacity-40"
                  aria-label={lang === 'sw' ? 'Tuma ujumbe' : 'Send message'}
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* ==================== RIGHT SCREEN: VOICE ASSISTANT ==================== */}
        <section
          aria-label={lang === 'sw' ? 'Msaidizi wa Sauti' : 'Voice Agronomy Assistant'}
          className={`${
            mobilePane === 'voice' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-5 relative flex-col justify-between overflow-hidden rounded-3xl border border-[#E4EAE0] bg-gradient-to-b from-[#E7F4D8] via-[#F4F8EF] to-[#FFFFFF] shadow-sm min-h-[640px] lg:min-h-[700px]`}
        >
          {/* Top Bar matching Reference Right Screen */}
          <div className="relative z-20 flex items-center justify-between gap-3 px-5 pt-5 pb-2">
            <button
              type="button"
              onClick={() => {
                if (mobilePane === 'voice') {
                  setMobilePane('chat');
                } else {
                  handleStopVoiceSession();
                }
              }}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E4EAE0] bg-white/95 text-[#182414] shadow-xs transition-colors hover:border-[#82C841]"
              aria-label={lang === 'sw' ? 'Rudi kwenye Chat' : 'Back to Chat'}
            >
              <ArrowLeft className="h-4 w-4" />
            </button>

            <h2 className="font-display text-base font-bold tracking-tight text-[#182414]">
              {lang === 'sw' ? 'Sauti' : 'Voice'}
            </h2>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowVoiceMenu((prev) => !prev)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[#E4EAE0] bg-white/95 text-[#182414] shadow-xs transition-colors hover:border-[#82C841]"
                aria-label={lang === 'sw' ? 'Mipangilio ya Sauti' : 'Voice options'}
              >
                <MoreVertical className="h-4 w-4" />
              </button>

              {showVoiceMenu && (
                <div className="absolute right-0 top-13 z-30 w-52 rounded-2xl border border-[#DCE4D7] bg-white p-1.5 shadow-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setAutoSpeak((prev) => !prev);
                      setShowVoiceMenu(false);
                      if (autoSpeak) stopSpeech();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#182414] hover:bg-[#F5F7F3]"
                  >
                    {autoSpeak ? (
                      <Volume2 className="h-4 w-4 text-[#3C6A22]" />
                    ) : (
                      <VolumeX className="h-4 w-4 text-[#7C8C76]" />
                    )}
                    <span>
                      {autoSpeak
                        ? lang === 'sw'
                          ? 'Soma Majibu: IMEWASHWA'
                          : 'Voice Reply: ON'
                        : lang === 'sw'
                          ? 'Soma Majibu: IMEZIMWA'
                          : 'Voice Reply: OFF'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={requestLocation}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs font-medium text-[#182414] hover:bg-[#F5F7F3]"
                  >
                    <MapPin className="h-4 w-4 text-[#3C6A22]" />
                    <span>
                      {userCoords
                        ? lang === 'sw'
                          ? 'GPS Imeunganishwa'
                          : 'GPS Attached'
                        : lang === 'sw'
                          ? 'Unganisha GPS'
                          : 'Attach GPS'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Centerpiece Animated Organic Luminous Orb + Equalizer + Assistant Greeting */}
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-4 text-center">
            <button
              type="button"
              onClick={() => void handleToggleVoiceMic('voice')}
              aria-label={
                isListening
                  ? lang === 'sw'
                    ? 'Acha kusikiliza'
                    : 'Stop listening'
                  : lang === 'sw'
                    ? 'Gusa kuongea na Daktari AI'
                    : 'Tap to speak with Daktari AI'
              }
              className="group relative flex h-52 w-52 items-center justify-center focus:outline-none"
            >
              {/* Expanding Acoustic Ripple Rings */}
              <span
                className={`pointer-events-none absolute h-40 w-40 rounded-full border border-[#82C841]/55 ${
                  isListening || isSpeaking ? 'animate-orb-ripple' : 'opacity-0'
                }`}
              />
              <span
                className={`pointer-events-none absolute h-40 w-40 rounded-full border border-[#A5E663]/45 ${
                  isListening || isSpeaking ? 'animate-orb-ripple-delayed' : 'opacity-0'
                }`}
              />

              {/* Soft Botanical Halo Glow */}
              <span
                className={`absolute inset-3 rounded-full bg-[#82C841]/38 blur-2xl transition-transform duration-500 ${
                  isListening || isSpeaking ? 'scale-115 opacity-100' : 'scale-95 opacity-80 group-hover:scale-105'
                }`}
              />

              {/* Outer Floating Organic Rim */}
              <span
                className={`relative h-36 w-36 overflow-hidden rounded-full shadow-[0_18px_45px_rgba(36,55,27,0.28)] transition-transform duration-300 animate-orb-float ${
                  isListening
                    ? 'scale-105 ring-4 ring-[#82C841]/70'
                    : isSpeaking
                      ? 'scale-[1.03] ring-4 ring-[#A5E663]/65'
                      : 'group-hover:scale-[1.03]'
                }`}
                style={{
                  background:
                    'radial-gradient(circle at 32% 28%, #ECFCCB 0%, #A5E663 26%, #629E31 58%, #24371B 94%)',
                }}
              >
                {/* Animated Rotating Light Refraction */}
                <span
                  className="pointer-events-none absolute -inset-2 rounded-full opacity-85 animate-orb-shimmer"
                  style={{
                    background:
                      'conic-gradient(from 0deg at 50% 50%, rgba(255,255,255,0.45) 0deg, rgba(217,249,157,0.08) 120deg, rgba(165,230,99,0.5) 220deg, rgba(255,255,255,0.45) 360deg)',
                  }}
                />
                {/* Inner Crisp Gloss Crescent */}
                <span className="pointer-events-none absolute left-5 top-4 h-12 w-16 -rotate-12 rounded-full bg-white/50 blur-md" />
                {(loading || ttsLoading) && (
                  <span className="absolute inset-0 flex items-center justify-center rounded-full bg-[#182414]/25">
                    <Loader2 className="h-8 w-8 animate-spin text-white" />
                  </span>
                )}
              </span>
            </button>

            {/* Live Equalizer Wave Bars */}
            {(isListening || isSpeaking || loading || ttsLoading) && (
              <div className="mb-2 flex h-6 items-center justify-center gap-1.5" aria-hidden="true">
                {[0, 140, 280, 120, 240].map((delayMs, idx) => (
                  <span
                    key={idx}
                    className={`w-1 rounded-full animate-eq-bar ${
                      isListening ? 'bg-[#5EA827]' : 'bg-[#24371B]'
                    }`}
                    style={{
                      height: idx === 2 ? '22px' : idx === 1 || idx === 3 ? '16px' : '11px',
                      animationDelay: `${delayMs}ms`,
                    }}
                  />
                ))}
              </div>
            )}

            {/* Frosted Chip Label */}
            <div className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[#DCE4D7] bg-white/90 px-3.5 py-1.5 text-xs font-semibold text-[#24371B] shadow-xs">
              <Sparkles className="h-3.5 w-3.5 text-[#5EA827]" />
              <span>
                {isSpeaking
                  ? lang === 'sw'
                    ? 'Anaongea · Daktari AI'
                    : 'Speaking · Daktari AI'
                  : isListening
                    ? lang === 'sw'
                      ? 'Anasikiliza...'
                      : 'Listening...'
                    : 'Daktari wa Shamba'}
              </span>
            </div>

            {/* Dynamic Headline / Spoken Transcript / Reply */}
            {voiceReply ? (
              <div className="mt-4 w-full max-w-sm rounded-2xl border border-[#DCE4D7] bg-white/95 p-4 text-left shadow-xs">
                <div className="mb-2 flex items-center justify-between gap-2">
                  {voiceTranscript ? (
                    <p className="text-[11px] font-semibold text-[#3C6A22] truncate">
                      “{voiceTranscript}”
                    </p>
                  ) : (
                    <span className="text-[11px] font-semibold text-[#3C6A22]">Daktari AI</span>
                  )}
                  <button
                    type="button"
                    onClick={() => (isSpeaking ? stopSpeech() : void speakResponse(voiceReply, true))}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#DCE4D7] bg-[#F8FAF6] px-2.5 py-1 text-[11px] font-semibold text-[#24371B] hover:border-[#82C841]"
                  >
                    {isSpeaking ? (
                      <>
                        <VolumeX className="h-3 w-3 text-[#DC2626]" />
                        <span>{lang === 'sw' ? 'Nyamaza' : 'Stop'}</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="h-3 w-3 text-[#3C6A22]" />
                        <span>{ttsLoading ? '...' : lang === 'sw' ? 'Sikiliza' : 'Listen'}</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="max-h-36 overflow-y-auto pr-1">
                  <FormattedAdvisorText text={voiceReply} />
                </div>
                {voiceSources && voiceSources.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[#E4EAE0] pt-2">
                    {voiceSources.slice(0, 2).map((src, idx) => (
                      <a
                        key={`${src.uri}-${idx}`}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#3C6A22] hover:underline"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span className="max-w-[140px] truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-2 max-w-xs">
                <h3 className="font-display text-xl sm:text-2xl font-bold leading-snug text-[#182414] text-balance">
                  {isListening
                    ? lang === 'sw'
                      ? 'Ninasikiliza swali lako...'
                      : 'Listening to your question...'
                    : loading
                      ? lang === 'sw'
                        ? 'Nachambua vipimo...'
                        : 'Analyzing your telemetry...'
                      : lang === 'sw'
                        ? 'Habari, nikusaidie nini shambani leo?'
                        : 'Hey, what can I do for you today?'}
                </h3>
                {voiceTranscript && (
                  <p className="text-xs font-medium text-[#3C6A22]">“{voiceTranscript}”</p>
                )}
                {voiceNotice && (
                  <div className="space-y-2 pt-1">
                    <p className="text-xs text-[#991B1B]">{voiceNotice}</p>
                    <button
                      type="button"
                      onClick={() =>
                        void sendPrompt(
                          lang === 'sw'
                            ? 'Nipe muhtasari mfupi wa hali ya udongo wangu sasa.'
                            : 'Give me a brief spoken summary of my current soil health.',
                          true
                        )
                      }
                      className="rounded-full border border-[#DCE4D7] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#24371B] hover:border-[#82C841]"
                    >
                      {lang === 'sw' ? 'Jaribu Swali la Sauti' : 'Try Quick Voice Summary'}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Bottom 3-Button Voice Dock matching Reference Right Screen */}
          <div className="flex items-center justify-center gap-6 px-6 pb-6 pt-3">
            <button
              type="button"
              onClick={() => {
                setMobilePane('chat');
                setTimeout(() => chatInputRef.current?.focus(), 60);
              }}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-[#DCE4D7] bg-[#F5F7F3] text-[#24371B] shadow-xs transition-colors hover:border-[#82C841] hover:bg-white"
              aria-label={lang === 'sw' ? 'Fungua Chat ya Maandishi' : 'Switch to Text Chat'}
            >
              <MessageCircle className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => void handleToggleVoiceMic('voice')}
              className={`flex h-16 w-16 items-center justify-center rounded-full shadow-lg transition-all active:scale-95 ring-8 ${
                isListening
                  ? 'bg-[#82C841] text-[#13200D] ring-[#D9F99D]'
                  : 'bg-[#24371B] text-white ring-[#EEF7E4] hover:bg-[#182414]'
              }`}
              aria-label={
                isListening
                  ? lang === 'sw'
                    ? 'Zima Maikrofoni'
                    : 'Stop Microphone'
                  : lang === 'sw'
                    ? 'Washa Maikrofoni'
                    : 'Start Voice Assistant'
              }
            >
              {isListening ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </button>

            <button
              type="button"
              onClick={handleStopVoiceSession}
              className="flex h-12 w-12 items-center justify-center rounded-full border border-[#DCE4D7] bg-[#F5F7F3] text-[#24371B] shadow-xs transition-colors hover:border-[#DC2626] hover:text-[#DC2626] hover:bg-white"
              aria-label={lang === 'sw' ? 'Funga Sauti' : 'Close Voice'}
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
