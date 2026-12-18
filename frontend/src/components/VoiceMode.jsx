import { useCallback, useEffect, useRef, useState } from "react";
import {
  CloseIcon,
  Logo,
  MicIcon,
  MicOffIcon,
  PhoneOffIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from "./Icons";

function getVoiceUrl() {
  if (import.meta.env.VITE_VOICE_URL) return import.meta.env.VITE_VOICE_URL;
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL.replace(/^http/, "ws") + "/voice";
  }
  if (import.meta.env.DEV) return "ws://localhost:8000/voice";
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}/api/voice`;
}

function toPCM16(samples) {
  const pcm = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    pcm[i] = Math.max(-1, Math.min(1, samples[i])) * 0x7fff;
  }
  return pcm.buffer;
}

const STATUS_LABELS = {
  connecting: "Connecting...",
  listening: "Listening...",
  processing: "Processing your voice...",
  thinking: "Thinking...",
  speaking: "Speaking...",
  muted: "Muted",
  error: "Something went wrong",
};

export function VoiceMode({ initialMessages, onSaveTurn, onClose }) {
  const [voiceState, setVoiceState] = useState("connecting");
  const [muted, setMuted] = useState(false);
  const [speakerMuted, setSpeakerMuted] = useState(false);
  const [userCaption, setUserCaption] = useState("");
  const [botCaption, setBotCaption] = useState("");
  const [errorDetail, setErrorDetail] = useState("");
  const [attempt, setAttempt] = useState(0);

  const orbRef = useRef(null);
  const initialMessagesRef = useRef(initialMessages);
  const sessionRef = useRef({});
  const mutedRef = useRef(false);
  const speakerMutedRef = useRef(false);
  const userTurnRef = useRef("");
  const botTurnRef = useRef("");
  const spokeSinceLastTurnRef = useRef(false);

  const flushTurn = useCallback(() => {
    const u = userTurnRef.current.trim();
    const b = botTurnRef.current.trim();
    userTurnRef.current = "";
    botTurnRef.current = "";
    spokeSinceLastTurnRef.current = false;
    if (u || b) {
      onSaveTurn(u, b);
    }
  }, [onSaveTurn]);

  const cleanupResources = useCallback(() => {
    const {
      ws,
      micCtx,
      speakerCtx,
      stream,
      worklet,
      playbackSources,
      speakEndTimer,
      silenceTimer,
    } = sessionRef.current;

    sessionRef.current = {};
    if (speakEndTimer) clearTimeout(speakEndTimer);
    if (silenceTimer) clearTimeout(silenceTimer);

    if (playbackSources) {
      playbackSources.forEach((s) => {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      });
    }

    if (worklet) {
      worklet.port.onmessage = null;
      try {
        worklet.disconnect();
      } catch {
        /* ignore */
      }
    }

    stream?.getTracks().forEach((t) => t.stop());
    if (ws && ws.readyState < WebSocket.CLOSING) {
      ws.onclose = null;
      ws.onerror = null;
      ws.onmessage = null;
      ws.close();
    }
    if (micCtx && micCtx.state !== "closed") micCtx.close().catch(() => {});
    if (speakerCtx && speakerCtx.state !== "closed") speakerCtx.close().catch(() => {});
    orbRef.current?.style.setProperty("--orb-level", "0");
  }, []);

  useEffect(() => {
    let cancelled = false;
    cleanupResources();

    async function startSession() {
      if (
        !navigator.mediaDevices?.getUserMedia ||
        typeof AudioContext === "undefined" ||
        typeof AudioWorkletNode === "undefined"
      ) {
        if (!cancelled) {
          setVoiceState("error");
          setErrorDetail("Your browser does not support live microphone streaming.");
        }
        return;
      }

      let stream;
      let micCtx;
      let speakerCtx;
      let speakerGain;
      let ws;

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
      } catch (err) {
        if (!cancelled) {
          setVoiceState("error");
          if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
            setErrorDetail("Microphone permission was denied. Allow mic access and try again.");
          } else {
            setErrorDetail(err?.message || "Could not access your microphone.");
          }
        }
        return;
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      try {
        micCtx = new AudioContext({ sampleRate: 16000 });
        await micCtx.audioWorklet.addModule("/mic-processor.js");
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          micCtx.close().catch(() => {});
          return;
        }

        speakerCtx = new AudioContext({ sampleRate: 24000 });
        speakerGain = speakerCtx.createGain();
        speakerGain.gain.value = speakerMutedRef.current ? 0 : 1;
        speakerGain.connect(speakerCtx.destination);

        const worklet = new AudioWorkletNode(micCtx, "mic-processor");
        micCtx.createMediaStreamSource(stream).connect(worklet);

        ws = new WebSocket(getVoiceUrl());
        ws.binaryType = "arraybuffer";

        const playbackSources = new Set();
        let playAt = 0;
        let newBotTurn = true;
        let newUserTurn = true;

        sessionRef.current = {
          ws,
          micCtx,
          speakerCtx,
          speakerGain,
          stream,
          worklet,
          playbackSources,
        };

        // Apply current mute state to tracks
        stream.getAudioTracks().forEach((t) => {
          t.enabled = !mutedRef.current;
        });

        let savedSamples = [];
        worklet.port.onmessage = (e) => {
          if (cancelled || mutedRef.current) return;
          const samples = e.data;

          // Compute RMS energy for smooth orb visualization
          let sumSq = 0;
          for (let i = 0; i < samples.length; i++) {
            sumSq += samples[i] * samples[i];
          }
          const rms = Math.sqrt(sumSq / samples.length);
          const normalized = Math.min(1, rms * 6.5);
          orbRef.current?.style.setProperty("--orb-level", normalized.toFixed(3));

          if (rms > 0.025) {
            spokeSinceLastTurnRef.current = true;
            if (sessionRef.current.silenceTimer) {
              clearTimeout(sessionRef.current.silenceTimer);
              sessionRef.current.silenceTimer = null;
            }
          } else if (spokeSinceLastTurnRef.current && !sessionRef.current.silenceTimer) {
            sessionRef.current.silenceTimer = setTimeout(() => {
              sessionRef.current.silenceTimer = null;
              setVoiceState((prev) => (prev === "listening" ? "processing" : prev));
            }, 650);
          }

          savedSamples.push(...samples);
          if (savedSamples.length >= 1600 && ws.readyState === WebSocket.OPEN) {
            ws.send(toPCM16(savedSamples));
            savedSamples = [];
          }
        };

        ws.onmessage = (e) => {
          if (cancelled) return;

          if (typeof e.data === "string") {
            const msg = JSON.parse(e.data);

            if (msg.type === "ready") {
              if (initialMessagesRef.current?.length > 0) {
                ws.send(
                  JSON.stringify({ type: "history", messages: initialMessagesRef.current })
                );
              }
              setVoiceState(mutedRef.current ? "muted" : "listening");
              return;
            }

            if (msg.type === "thinking") {
              setVoiceState("thinking");
              return;
            }

            if (msg.type === "user_caption") {
              if (newUserTurn) {
                userTurnRef.current = msg.text;
                setUserCaption(msg.text);
                newUserTurn = false;
              } else {
                userTurnRef.current += msg.text;
                setUserCaption((old) => old + msg.text);
              }
              setVoiceState((prev) =>
                prev === "speaking" || prev === "thinking" ? prev : "processing"
              );
              return;
            }

            if (msg.type === "caption") {
              if (newBotTurn) {
                botTurnRef.current = msg.text;
                setBotCaption(msg.text);
                newBotTurn = false;
              } else {
                botTurnRef.current += msg.text;
                setBotCaption((old) => old + msg.text);
              }
              return;
            }

            if (msg.type === "done") {
              newBotTurn = true;
              newUserTurn = true;
              flushTurn();
              if (playbackSources.size === 0) {
                setVoiceState(mutedRef.current ? "muted" : "listening");
              }
              return;
            }

            if (msg.type === "interrupted") {
              playbackSources.forEach((s) => {
                try {
                  s.stop();
                } catch {
                  /* ignore */
                }
              });
              playbackSources.clear();
              playAt = 0;
              newBotTurn = true;
              newUserTurn = true;
              flushTurn();
              setVoiceState(mutedRef.current ? "muted" : "listening");
              return;
            }

            if (msg.type === "error") {
              setVoiceState("error");
              setErrorDetail(msg.text || "Voice connection failed.");
              return;
            }
            return;
          }

          // Raw 24 kHz PCM audio from Gemini Live
          if (speakerCtx.state === "suspended") {
            speakerCtx.resume().catch(() => {});
          }
          const pcm = new Int16Array(e.data);
          const sound = speakerCtx.createBuffer(1, pcm.length, 24000);
          const channel = sound.getChannelData(0);
          for (let i = 0; i < pcm.length; i++) {
            channel[i] = pcm[i] / 0x8000;
          }
          const source = speakerCtx.createBufferSource();
          source.buffer = sound;
          source.connect(speakerGain);

          playAt = Math.max(playAt, speakerCtx.currentTime);
          source.start(playAt);
          playAt += sound.duration;

          playbackSources.add(source);
          setVoiceState("speaking");

          if (sessionRef.current.speakEndTimer) {
            clearTimeout(sessionRef.current.speakEndTimer);
          }

          source.onended = () => {
            playbackSources.delete(source);
            if (playbackSources.size === 0 && !cancelled) {
              sessionRef.current.speakEndTimer = setTimeout(() => {
                if (!cancelled && playbackSources.size === 0) {
                  setVoiceState((prev) =>
                    prev === "speaking" ? (mutedRef.current ? "muted" : "listening") : prev
                  );
                }
              }, 160);
            }
          };
        };

        ws.onerror = () => {
          if (!cancelled) {
            setVoiceState("error");
            setErrorDetail("Unable to reach the voice server.");
          }
        };

        ws.onclose = (ev) => {
          if (!cancelled && ev.code !== 1000) {
            setVoiceState((prev) => {
              if (prev === "error") return "error";
              setErrorDetail((d) => d || "Voice session closed.");
              return "error";
            });
          }
        };
      } catch (err) {
        if (!cancelled) {
          setVoiceState("error");
          setErrorDetail(err?.message || "Failed to initialize audio.");
        }
        stream?.getTracks().forEach((t) => t.stop());
        if (micCtx && micCtx.state !== "closed") micCtx.close().catch(() => {});
        if (speakerCtx && speakerCtx.state !== "closed") speakerCtx.close().catch(() => {});
      }
    }

    startSession();

    return () => {
      cancelled = true;
      cleanupResources();
    };
  }, [attempt, cleanupResources, flushTurn]);

  function handleToggleMute() {
    const nextMuted = !muted;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    orbRef.current?.style.setProperty("--orb-level", "0");

    const { stream, ws } = sessionRef.current;
    stream?.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });

    if (nextMuted && ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: "audio_stream_end" }));
    }

    setVoiceState((prev) => {
      if (prev === "speaking" || prev === "thinking" || prev === "error" || prev === "connecting") {
        return prev;
      }
      return nextMuted ? "muted" : "listening";
    });
  }

  function handleToggleSpeaker() {
    const next = !speakerMuted;
    speakerMutedRef.current = next;
    setSpeakerMuted(next);
    const { speakerGain } = sessionRef.current;
    if (speakerGain) {
      speakerGain.gain.value = next ? 0 : 1;
    }
  }

  function handleExit() {
    flushTurn();
    cleanupResources();
    onClose();
  }

  const orbStateClass = muted && voiceState === "listening" ? "muted" : voiceState;
  const statusText = STATUS_LABELS[orbStateClass] || "Listening...";

  return (
    <div className="voice-overlay" role="dialog" aria-modal="true" aria-label="Voice Chat">
      <div className="voice-bg-glow" aria-hidden="true" />

      {/* Top section */}
      <header className="voice-top">
        <div className="voice-brand">
          <Logo size={32} />
          <div className="voice-brand-text">
            <strong>Study Buddy</strong>
            <span className="voice-badge">Voice Chat</span>
          </div>
        </div>

        <button
          type="button"
          className="voice-close-btn"
          onClick={handleExit}
          aria-label="Close voice mode"
          title="Close voice mode"
        >
          <CloseIcon size={18} />
        </button>
      </header>

      {/* Center section: Animated Emerald AI Orb + Status + Live Captions */}
      <section className="voice-center">
        <div className={`orb-stage state-${orbStateClass}`} ref={orbRef}>
          <span className="orb-ring outer" aria-hidden="true" />
          <span className="orb-ring spinner" aria-hidden="true" />
          <div className="ai-orb" aria-hidden="true">
            <span className="orb-core" />
            <div className="orb-waves">
              <i />
              <i />
              <i />
              <i />
              <i />
            </div>
          </div>
        </div>

        <p className={`voice-status${orbStateClass === "error" ? " error" : ""}`} aria-live="polite">
          {statusText}
        </p>

        {orbStateClass === "error" && (
          <div className="voice-error-box glass-panel">
            <p>{errorDetail || "Could not start the voice session."}</p>
            <button
              type="button"
              className="voice-retry-btn"
              onClick={() => {
                setVoiceState("connecting");
                setErrorDetail("");
                setUserCaption("");
                setBotCaption("");
                setAttempt((a) => a + 1);
              }}
            >
              Try Again
            </button>
          </div>
        )}

        {(userCaption || botCaption) && orbStateClass !== "error" && (
          <div className="voice-transcript glass-panel">
            {userCaption && (
              <p className="transcript-user">
                <span>You:</span> {userCaption}
              </p>
            )}
            {botCaption && (
              <p className="transcript-bot">
                <span>Study Buddy:</span> {botCaption}
              </p>
            )}
          </div>
        )}
      </section>

      {/* Bottom section: Mute, Speaker, End Conversation */}
      <footer className="voice-controls">
        <button
          type="button"
          className={`voice-ctrl-btn${muted ? " muted" : ""}`}
          onClick={handleToggleMute}
          disabled={voiceState === "error"}
          aria-label={muted ? "Unmute microphone" : "Mute microphone"}
          title={muted ? "Unmute microphone" : "Mute microphone"}
        >
          {muted ? <MicOffIcon size={20} /> : <MicIcon size={20} />}
          <span>{muted ? "Unmute" : "Mute"}</span>
        </button>

        <button
          type="button"
          className={`voice-ctrl-btn${speakerMuted ? " muted" : ""}`}
          onClick={handleToggleSpeaker}
          disabled={voiceState === "error"}
          aria-label={speakerMuted ? "Unmute speaker" : "Mute speaker"}
          title={speakerMuted ? "Unmute speaker" : "Mute speaker"}
        >
          {speakerMuted ? <VolumeOffIcon size={20} /> : <VolumeOnIcon size={20} />}
          <span>{speakerMuted ? "Speaker off" : "Speaker"}</span>
        </button>

        <button
          type="button"
          className="voice-end-btn"
          onClick={handleExit}
          aria-label="End conversation"
          title="End conversation"
        >
          <PhoneOffIcon size={20} />
          <span>End</span>
        </button>
      </footer>
    </div>
  );
}
