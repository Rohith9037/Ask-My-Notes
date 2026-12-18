import { useCallback, useEffect, useRef, useState } from "react";
import "./App.css";
import {
  AttachIcon,
  BookOpenIcon,
  FileIcon,
  LightbulbIcon,
  Logo,
  MicIcon,
  PenIcon,
  RefreshIcon,
  SendIcon,
  SidebarIcon,
  SparkIcon,
  WrenchIcon,
} from "./components/Icons";
import { MarkdownMessage } from "./components/MarkdownMessage";
import { Sidebar } from "./components/Sidebar";
import { VoiceMode } from "./components/VoiceMode";

const API = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:8000" : "/api");
const STORAGE_KEY = "study-buddy-conversations-v1";
const THEME_KEY = "ask-my-notes-theme";

const SUGGESTION_CARDS = [
  {
    title: "Explain a Concept",
    hint: "Break down a complex topic clearly",
    prompt: "Explain the most important concept in my notes simply with an example.",
    icon: <LightbulbIcon size={17} />,
  },
  {
    title: "Summarize Content",
    hint: "Distill key points from your notes",
    prompt: "Summarize the key points from my notes cleanly.",
    icon: <BookOpenIcon size={17} />,
  },
  {
    title: "Generate Ideas",
    hint: "Brainstorm practice prompts & angles",
    prompt: "Generate 5 practice questions and study ideas based on my notes.",
    icon: <SparkIcon size={17} />,
  },
  {
    title: "Write Something",
    hint: "Draft a revision guide or outline",
    prompt: "Write a concise revision outline from my notes.",
    icon: <PenIcon size={17} />,
  },
];

function sourceList(sources) {
  const names = sources.map((s) => `${s.source} p.${s.page}`);
  return [...new Set(names)];
}

function timeNow() {
  return new Date().toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

function makeTitle(text) {
  const clean = text.replace(/^📎\s*/, "").trim();
  return clean.length > 40 ? clean.slice(0, 40) + "…" : clean || "New chat";
}

function loadSavedChats() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function App() {
  const [conversations, setConversations] = useState(loadSavedChats);
  const [activeChatId, setActiveChatId] = useState(() => loadSavedChats()[0]?.id || null);
  const [searchQuery, setSearchQuery] = useState("");
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [agentMode, setAgentMode] = useState(false);
  const [docs, setDocs] = useState([]);
  const [dragging, setDragging] = useState(false);
  const [copiedKey, setCopiedKey] = useState(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);
  const [darkMode, setDarkMode] = useState(() => {
    const saved = window.localStorage.getItem(THEME_KEY);
    return saved ? saved === "dark" : true;
  });

  const chatScrollRef = useRef(null);
  const inputRef = useRef(null);
  const fileInputRef = useRef(null);
  const voiceChatIdRef = useRef(null);

  const activeChat = conversations.find((c) => c.id === activeChatId) || null;
  const messages = activeChat?.messages || [];

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleConversations = normalizedSearch
    ? conversations.filter(
        (c) =>
          c.title.toLowerCase().includes(normalizedSearch) ||
          c.messages.some((m) => m.text.toLowerCase().includes(normalizedSearch))
      )
    : conversations;

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    window.localStorage.setItem(THEME_KEY, darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
    } catch {
      /* ignore storage quota issues */
    }
  }, [conversations]);

  useEffect(() => {
    if (chatScrollRef.current && (messages.length > 0 || loading)) {
      chatScrollRef.current.scrollTo({
        top: chatScrollRef.current.scrollHeight,
        behavior: "smooth",
      });
    }
  }, [messages.length, loading]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 144) + "px";
  }, [question]);

  function appendMessage(targetChatId, msg) {
    const stamped = { ...msg, time: timeNow() };

    if (!targetChatId) {
      const newId = `chat-${Date.now()}`;
      const newChat = {
        id: newId,
        title: makeTitle(msg.text),
        updatedAt: Date.now(),
        messages: [stamped],
      };
      setConversations((old) => [newChat, ...old]);
      setActiveChatId(newId);
      return newId;
    }

    setConversations((old) =>
      old.map((c) => {
        if (c.id !== targetChatId) return c;
        const nextMessages = [...c.messages, stamped];
        return {
          ...c,
          title: c.messages.length === 0 ? makeTitle(msg.text) : c.title,
          updatedAt: Date.now(),
          messages: nextMessages,
        };
      })
    );
    return targetChatId;
  }

  function replaceMessageAt(targetChatId, index, nextMsg) {
    const stamped = { ...nextMsg, time: timeNow() };
    setConversations((old) =>
      old.map((c) => {
        if (c.id !== targetChatId) return c;
        const nextMessages = c.messages.map((m, i) => (i === index ? stamped : m));
        return { ...c, updatedAt: Date.now(), messages: nextMessages };
      })
    );
  }

  function handleNewChat() {
    setActiveChatId(null);
    setQuestion("");
    setMobileMenuOpen(false);
    setTimeout(() => inputRef.current?.focus(), 60);
  }

  function handleSelectChat(chatId) {
    setActiveChatId(chatId);
    setMobileMenuOpen(false);
    setTimeout(() => inputRef.current?.focus(), 60);
  }

  function handleDeleteChat(chatId) {
    setConversations((old) => {
      const remaining = old.filter((c) => c.id !== chatId);
      if (activeChatId === chatId) {
        setActiveChatId(remaining[0]?.id || null);
      }
      return remaining;
    });
  }

  function handleClearCurrent() {
    if (!activeChatId) return;
    handleDeleteChat(activeChatId);
    setQuestion("");
  }

  function handleClearAllHistory() {
    setConversations([]);
    setActiveChatId(null);
    setSearchQuery("");
    setSettingsOpen(false);
  }

  function handleOpenVoiceMode() {
    if (loading || voiceModeOpen) return;
    voiceChatIdRef.current = activeChatId;
    setVoiceModeOpen(true);
  }

  const handleSaveVoiceTurn = useCallback((userText, botText) => {
    const stamp = timeNow();
    const newEntries = [];
    if (userText) newEntries.push({ role: "user", text: userText, time: stamp });
    if (botText) newEntries.push({ role: "bot", text: botText, time: stamp });
    if (newEntries.length === 0) return;

    const currentTarget = voiceChatIdRef.current;
    if (!currentTarget) {
      const newId = `chat-${Date.now()}`;
      voiceChatIdRef.current = newId;
      const newChat = {
        id: newId,
        title: makeTitle(userText || botText),
        updatedAt: Date.now(),
        messages: newEntries,
      };
      setConversations((old) => [newChat, ...old]);
      setActiveChatId(newId);
      return;
    }

    setConversations((old) =>
      old.map((c) => {
        if (c.id !== currentTarget) return c;
        const nextMessages = [...c.messages, ...newEntries];
        return {
          ...c,
          title: c.messages.length === 0 ? makeTitle(userText || botText) : c.title,
          updatedAt: Date.now(),
          messages: nextMessages,
        };
      })
    );
  }, []);

  const handleCloseVoiceMode = useCallback(() => {
    setVoiceModeOpen(false);
    setTimeout(() => inputRef.current?.focus(), 80);
  }, []);

  async function requestReply(promptText) {
    const endpoint = agentMode ? "agent" : "ask";
    const res = await fetch(`${API}/${endpoint}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: promptText }),
    });
    if (!res.ok) {
      let detail = "Unable to get a response right now. Please try again.";
      try {
        const errData = await res.json();
        if (errData?.detail) detail = errData.detail;
      } catch {
        /* keep default message */
      }
      throw new Error(detail);
    }
    return res.json();
  }

  async function askQuestion(text = question) {
    const myQuestion = text.trim();
    if (!myQuestion || loading) return;

    const targetId = appendMessage(activeChatId, { role: "user", text: myQuestion });
    setQuestion("");
    setLoading(true);

    try {
      const data = await requestReply(myQuestion);
      appendMessage(targetId, {
        role: "bot",
        text: data.answer,
        sources: data.sources,
        steps: data.steps,
      });
    } catch (err) {
      appendMessage(targetId, {
        role: "bot",
        text:
          err.message && err.message !== "Failed to fetch"
            ? err.message
            : "Could not reach the Study Buddy backend. Make sure the server is running and try again.",
        error: true,
      });
    } finally {
      setLoading(false);
    }
  }

  async function regenerateAt(botIndex) {
    if (loading || !activeChatId) return;
    let promptText = null;
    for (let i = botIndex - 1; i >= 0; i--) {
      if (messages[i].role === "user" && !messages[i].text.startsWith("📎 ")) {
        promptText = messages[i].text;
        break;
      }
    }
    if (!promptText) return;

    setLoading(true);
    try {
      const data = await requestReply(promptText);
      replaceMessageAt(activeChatId, botIndex, {
        role: "bot",
        text: data.answer,
        sources: data.sources,
        steps: data.steps,
      });
    } catch (err) {
      replaceMessageAt(activeChatId, botIndex, {
        role: "bot",
        text:
          err.message && err.message !== "Failed to fetch"
            ? err.message
            : "Could not reach the Study Buddy backend. Make sure the server is running and try again.",
        error: true,
      });
    } finally {
      setLoading(false);
    }
  }

  function hasPromptBefore(index) {
    for (let i = index - 1; i >= 0; i--) {
      if (messages[i].role === "user" && !messages[i].text.startsWith("📎 ")) {
        return true;
      }
    }
    return false;
  }

  async function uploadPdf(file) {
    if (!file || loading) return;

    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      appendMessage(activeChatId, {
        role: "bot",
        text: "Only PDF files are supported. Please choose a `.pdf` file.",
        error: true,
      });
      return;
    }

    const targetId = appendMessage(activeChatId, { role: "user", text: `📎 ${file.name}` });
    const form = new FormData();
    form.append("file", file);
    setLoading(true);

    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: form });
      if (!res.ok) {
        let detail = "Upload failed. Please check the file size (max 4 MB) and try again.";
        try {
          const errData = await res.json();
          if (errData?.detail) detail = errData.detail;
        } catch {
          /* keep default message */
        }
        throw new Error(detail);
      }
      const data = await res.json();
      appendMessage(targetId, { role: "bot", text: data.message });
      setDocs((old) => (old.includes(file.name) ? old : [...old, file.name]));
    } catch (err) {
      appendMessage(targetId, {
        role: "bot",
        text: err.message || "Upload failed. Try again.",
        error: true,
      });
    } finally {
      setLoading(false);
    }
  }

  function onFilePick(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    uploadPdf(file);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) uploadPdf(file);
  }

  async function copyMessage(text, idx) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(idx);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      /* ignore clipboard error */
    }
  }

  return (
    <div
      className={`app-shell${dragging ? " dragging" : ""}${voiceModeOpen ? " voice-active" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={onDrop}
    >
      {/* Subtle graphite & emerald glow */}
      <div className="ambient-bg" aria-hidden="true">
        <span className="glow-orb primary" />
        <span className="glow-orb soft" />
      </div>

      <Sidebar
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onToggleCollapse={() => setSidebarCollapsed((v) => !v)}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onNewChat={handleNewChat}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        conversations={visibleConversations}
        activeChatId={activeChatId}
        onSelectChat={handleSelectChat}
        onDeleteChat={handleDeleteChat}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="chat-main">
        {/* Minimal top bar */}
        <header className="chat-topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open sidebar"
            >
              <SidebarIcon size={18} />
            </button>

            <div className="mode-pill glass-panel" role="group" aria-label="Response mode">
              <button
                type="button"
                className={!agentMode ? "active" : ""}
                onClick={() => setAgentMode(false)}
              >
                Notes RAG
              </button>
              <button
                type="button"
                className={agentMode ? "active" : ""}
                onClick={() => setAgentMode(true)}
              >
                <WrenchIcon size={12} />
                Agent mode
              </button>
            </div>
          </div>

          <div className="topbar-right">
            {messages.length > 0 && (
              <button
                type="button"
                className="clear-btn"
                onClick={handleClearCurrent}
              >
                Clear chat
              </button>
            )}
          </div>
        </header>

        {/* Scrollable chat canvas */}
        <div className="chat-scroll" ref={chatScrollRef} role="log" aria-live="polite">
          {messages.length === 0 ? (
            <div className="empty-stage">
              <div className="empty-badge emerald-glow" aria-hidden="true">
                <SparkIcon size={22} />
              </div>
              <h1>Hello, how can I help you today?</h1>
              <p className="empty-sub">
                Your intelligent AI companion, ready to explore ideas with you.
              </p>

              <div className="prompt-grid">
                {SUGGESTION_CARDS.map((item) => (
                  <button
                    key={item.title}
                    type="button"
                    className="prompt-card glass-panel"
                    onClick={() => askQuestion(item.prompt)}
                    disabled={loading}
                  >
                    <span className="prompt-icon" aria-hidden="true">
                      {item.icon}
                    </span>
                    <div className="prompt-copy">
                      <strong>{item.title}</strong>
                      <span>{item.hint}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="message-column">
              {messages.map((m, idx) => (
                <div key={idx} className={`msg-row ${m.role}`}>
                  {m.role === "bot" && (
                    <span className="bot-avatar" aria-hidden="true">
                      <Logo size={28} />
                    </span>
                  )}

                  <div className={`msg-bubble ${m.role}${m.error ? " error" : ""}`}>
                    {m.role === "bot" && !m.error ? (
                      <MarkdownMessage text={m.text} />
                    ) : (
                      <p className="plain-text">{m.text}</p>
                    )}

                    {m.sources && m.sources.length > 0 && (
                      <div className="chip-row">
                        {sourceList(m.sources).map((s) => (
                          <span className="chip source-chip" key={s}>
                            <FileIcon size={12} />
                            {s}
                          </span>
                        ))}
                      </div>
                    )}

                    {m.steps?.length > 0 && (
                      <div className="chip-row">
                        <span className="chip step-chip">
                          <WrenchIcon size={12} />
                          {m.steps.join(" → ")}
                        </span>
                      </div>
                    )}

                    <div className="msg-meta">
                      <span>{m.time}</span>
                      {m.role === "bot" && (
                        <div className="msg-actions">
                          {hasPromptBefore(idx) && (
                            <button
                              type="button"
                              className="msg-action-btn"
                              onClick={() => regenerateAt(idx)}
                              disabled={loading}
                              title="Regenerate response"
                            >
                              <RefreshIcon size={12} />
                              Regenerate
                            </button>
                          )}
                          {!m.error && (
                            <button
                              type="button"
                              className="msg-action-btn"
                              onClick={() => copyMessage(m.text, idx)}
                            >
                              {copiedKey === idx ? "Copied" : "Copy"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {loading && (
                <div className="msg-row bot">
                  <span className="bot-avatar" aria-hidden="true">
                    <Logo size={28} />
                  </span>
                  <div className="msg-bubble bot typing-bubble" aria-label="Generating response">
                    <span />
                    <span />
                    <span />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Floating Gemini-inspired input */}
        <div className="composer-wrap">
          <div className="floating-composer glass-panel">
            <textarea
              ref={inputRef}
              rows={1}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  askQuestion();
                }
              }}
              placeholder="Ask anything..."
              aria-label="Ask anything"
            />

            <div className="composer-actions">
              <div className="composer-left">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf"
                  hidden
                  disabled={loading}
                  onChange={onFilePick}
                />
                <button
                  type="button"
                  className="composer-icon-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={loading}
                  title="Attach PDF notes (max 4 MB)"
                  aria-label="Attach PDF notes"
                >
                  <AttachIcon size={18} />
                </button>

                {docs.length > 0 && (
                  <span className="attached-note" title={docs.join(", ")}>
                    <FileIcon size={12} />
                    {docs.length} PDF{docs.length > 1 ? "s" : ""}
                  </span>
                )}
              </div>

              <div className="composer-right">
                <button
                  type="button"
                  className="composer-icon-btn voice-launch-btn"
                  onClick={handleOpenVoiceMode}
                  disabled={loading}
                  title="Open Voice Chat"
                  aria-label="Open Voice Chat"
                >
                  <MicIcon size={18} />
                </button>
                <button
                  type="button"
                  className="send-btn"
                  onClick={() => askQuestion()}
                  disabled={loading || !question.trim()}
                  title="Send message"
                  aria-label="Send message"
                >
                  <SendIcon size={17} />
                </button>
              </div>
            </div>
          </div>

          <p className="composer-hint">
            Enter to send · Shift + Enter for new line
          </p>
        </div>
      </main>

      {/* Dedicated Full-Screen Voice Chat */}
      {voiceModeOpen && (
        <VoiceMode
          initialMessages={messages}
          onSaveTurn={handleSaveVoiceTurn}
          onClose={handleCloseVoiceMode}
        />
      )}

      {/* Drag & Drop PDF overlay */}
      {dragging && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card glass-panel emerald-glow">
            <AttachIcon size={24} />
            <strong>Drop your PDF to add it to Study Buddy</strong>
          </div>
        </div>
      )}

      {/* Settings modal */}
      {settingsOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Study Buddy settings"
          onClick={() => setSettingsOpen(false)}
        >
          <div className="settings-modal glass-panel" onClick={(e) => e.stopPropagation()}>
            <div className="settings-head">
              <h2>Settings</h2>
              <button
                type="button"
                className="sb-icon-btn"
                onClick={() => setSettingsOpen(false)}
                aria-label="Close settings"
              >
                ✕
              </button>
            </div>

            <div className="settings-row">
              <div>
                <strong>Appearance</strong>
                <span>Switch between Graphite Dark and Light theme</span>
              </div>
              <button
                type="button"
                className="setting-action"
                onClick={() => setDarkMode((d) => !d)}
              >
                {darkMode ? "Dark" : "Light"}
              </button>
            </div>

            <div className="settings-row">
              <div>
                <strong>Response Mode</strong>
                <span>Notes RAG searches PDFs; Agent uses tools</span>
              </div>
              <button
                type="button"
                className="setting-action"
                onClick={() => setAgentMode((a) => !a)}
              >
                {agentMode ? "Agent mode" : "Notes RAG"}
              </button>
            </div>

            {docs.length > 0 && (
              <div className="settings-docs">
                <strong>Uploaded this session</strong>
                <ul>
                  {docs.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="settings-row">
              <div>
                <strong>Conversation History</strong>
                <span>Remove all saved chats from this browser</span>
              </div>
              <button
                type="button"
                className="setting-danger"
                onClick={handleClearAllHistory}
                disabled={conversations.length === 0}
              >
                Clear all
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
