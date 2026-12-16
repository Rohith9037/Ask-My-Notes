import { useEffect, useRef, useState } from "react";
import "./App.css";

const API = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://localhost:8000" : "/api");

// Starter questions shown on the empty screen
const SUGGESTIONS = [
  { title: "Summarize my notes", hint: "The big picture in seconds" },
  { title: "What are the key points?", hint: "Pull out what matters most" },
  { title: "Explain the main idea simply", hint: "Plain language, no jargon" },
];

// Turns the sources into a short list, like ["rules.pdf p.2", "rules.pdf p.5"]
function sourceList(sources) {
  const names = sources.map((s) => `${s.source} p.${s.page}`);
  return [...new Set(names)];
}

// Current time for the message stamp, like "4:32 PM"
function timeNow() {
  return new Date().toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

/* ---------- Small inline SVG pieces (no image files needed) ---------- */

function Logo({ size = 40 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <defs>
        <linearGradient
          id="logo-grad"
          x1="0"
          y1="0"
          x2="48"
          y2="48"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#7C5CFF" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="14" fill="url(#logo-grad)" />
      <path
        d="M14 15.5c0-1.4 1.1-2.5 2.5-2.5H24v22h-7.5a2.5 2.5 0 0 0-2.5 2.5v-22z"
        fill="#fff"
        fillOpacity=".95"
      />
      <path
        d="M34 15.5c0-1.4-1.1-2.5-2.5-2.5H24v22h7.5a2.5 2.5 0 0 1 2.5 2.5v-22z"
        fill="#fff"
        fillOpacity=".7"
      />
      <path d="M37 7l1.1 3.2L41.3 11.3l-3.2 1.1L37 15.6l-1.1-3.2-3.2-1.1 3.2-1.1z" fill="#fff" />
    </svg>
  );
}

function FileIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M14 2H6c-1.1 0-2 .9-2 2v16c0 1.1.89 2 1.99 2H18c1.1 0 2-.9 2-2V8l-6-6zm2 16H8v-2h8v2zm0-4H8v-2h8v2zm-3-5V3.5L18.5 9H13z"
      />
    </svg>
  );
}

function Illustration() {
  return (
    <svg className="illo" viewBox="0 0 240 170" aria-hidden="true">
      <defs>
        <linearGradient id="ill-a" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7C5CFF" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
        <linearGradient id="ill-b" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".3" />
          <stop offset="1" stopColor="#fff" stopOpacity=".06" />
        </linearGradient>
      </defs>
      <ellipse cx="120" cy="154" rx="78" ry="9" fill="#000" opacity=".28" />
      <rect x="52" y="34" width="104" height="116" rx="14" fill="url(#ill-b)" stroke="#fff" strokeOpacity=".22" transform="rotate(-8 104 92)" />
      <rect x="84" y="24" width="104" height="124" rx="14" fill="url(#ill-b)" stroke="#fff" strokeOpacity=".3" transform="rotate(6 136 86)" />
      <rect x="68" y="30" width="104" height="124" rx="14" fill="url(#ill-b)" stroke="#fff" strokeOpacity=".4" />
      <rect x="84" y="52" width="48" height="8" rx="4" fill="url(#ill-a)" />
      <rect x="84" y="72" width="72" height="6" rx="3" fill="#fff" fillOpacity=".35" />
      <rect x="84" y="86" width="64" height="6" rx="3" fill="#fff" fillOpacity=".25" />
      <rect x="84" y="100" width="70" height="6" rx="3" fill="#fff" fillOpacity=".25" />
      <rect x="84" y="114" width="40" height="6" rx="3" fill="#fff" fillOpacity=".18" />
      <circle cx="176" cy="46" r="20" fill="url(#ill-a)" />
      <path d="M176 36l2.6 7.4 7.4 2.6-7.4 2.6L176 56l-2.6-7.4-7.4-2.6 7.4-2.6z" fill="#fff" />
    </svg>
  );
}

function App() {
  // The app's memory
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [docs, setDocs] = useState([]); // uploaded PDF names
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(null);
  const [pieceCount, setPieceCount] = useState(0);
  const [darkMode, setDarkMode] = useState(() => {
    const saved = window.localStorage.getItem("ask-my-notes-theme");
    return saved ? saved === "dark" : true;
  });
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? "dark" : "light";
    window.localStorage.setItem("ask-my-notes-theme", darkMode ? "dark" : "light");
  }, [darkMode]);

  useEffect(() => {
    let active = true;

    async function refreshPieceCount() {
      try {
        const res = await fetch(`${API}/`);
        if (!res.ok) return;
        const data = await res.json();
        if (active) setPieceCount(data.pieces ?? 0);
      } catch {
        // The counter stays at zero when the backend is unavailable.
      }
    }

    refreshPieceCount();
    return () => {
      active = false;
    };
  }, []);

  // Scroll to the newest message whenever the chat changes
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  // Let the text box grow as you type (up to a limit)
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight, 140) + "px";
  }, [question]);

  // Adds one message to the chat (with a time stamp)
  function addMessage(msg) {
    setMessages((old) => [...old, { ...msg, time: timeNow() }]);
  }

  // Runs when you press Send, hit Enter, or tap a suggestion
  async function askQuestion(text = question) {
    const myQuestion = text.trim();
    if (!myQuestion || loading) return;

    addMessage({ role: "user", text: myQuestion });
    setQuestion("");
    setLoading(true);

    try {
      const res = await fetch(`${API}/ask`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: myQuestion }),
      });
      if (!res.ok) throw new Error("Server error");
      const data = await res.json();
      addMessage({ role: "bot", text: data.answer, sources: data.sources });
    } catch {
      addMessage({
        role: "bot",
        text: "Oops! Is the backend running?",
        error: true,
      });
    }
    setLoading(false);
  }

  // Uploads one PDF (from the file picker or drag and drop)
  async function uploadPdf(file) {
    if (!file || loading) return;

    const isPdf =
      file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      addMessage({ role: "bot", text: "Please choose a PDF file.", error: true });
      return;
    }

    addMessage({ role: "user", text: `📎 ${file.name}` });

    const form = new FormData();
    form.append("file", file);
    setLoading(true);

    try {
      const res = await fetch(`${API}/upload`, { method: "POST", body: form });
      if (!res.ok) throw new Error("Upload error");
      const data = await res.json();
      addMessage({ role: "bot", text: data.message });
      setDocs((old) => (old.includes(file.name) ? old : [...old, file.name]));
      setPieceCount(data.pieces ?? 0);
    } catch {
      addMessage({
        role: "bot",
        text: "Upload failed. Try again.",
        error: true,
      });
    }
    setLoading(false);
  }

  function onPick(e) {
    const file = e.target.files[0];
    e.target.value = ""; // lets you pick the same file again later
    uploadPdf(file);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    uploadPdf(e.dataTransfer.files[0]);
  }

  async function copyText(text, i) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(i);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  }

  function clearChat() {
    setMessages([]);
    setQuestion("");
  }

  const statusText = loading
    ? "Reading your notes…"
    : docs.length
    ? `${docs.length} ${docs.length === 1 ? "document" : "documents"} loaded`
    : "Upload a PDF to get started";

  // What you see on the screen
  return (
    <div className="shell">
      {/* Aurora background */}
      <div className="bg" aria-hidden="true">
        <span className="orb a" />
        <span className="orb b" />
        <span className="orb c" />
      </div>

      {/* Sidebar */}
      <aside className="side glass">
        <div className="brand">
          <Logo size={44} />
          <div>
            <h1>Ask My Notes</h1>
            <p>Study smarter with your PDFs</p>
          </div>
        </div>

        <label
          className={`drop${dragging ? " dragging" : ""}${loading ? " disabled" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
        >
          <span className="drop-icon">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path
                fill="currentColor"
                d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96zM14 13v4h-4v-4H7l5-5 5 5h-3z"
              />
            </svg>
          </span>
          <span className="drop-text">
            <strong>Upload a PDF</strong>
            <span className="drop-sub">Drag and drop, or click to browse</span>
          </span>
          <input type="file" accept=".pdf" hidden disabled={loading} onChange={onPick} />
        </label>

        <section className="docs">
          <h2>Your documents</h2>
          {docs.length === 0 ? (
            <p className="docs-empty">Nothing here yet. Add a PDF and it will show up in this list.</p>
          ) : (
            <ul>
              {docs.map((d) => (
                <li key={d}>
                  <FileIcon />
                  <span className="doc-name" title={d}>
                    {d}
                  </span>
                  <span className="doc-badge">Ready</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="side-foot">Every answer shows the file and page it came from.</p>
      </aside>

      {/* Chat panel */}
      <main className="panel glass">
        <header className="panel-head">
          <div>
            <h2>Chat with your notes</h2>
            <p>Ask in plain language and get answers with sources.</p>
          </div>
          <div className="head-actions">
            <span className="piece-count" title="Indexed note pieces">
              {pieceCount} {pieceCount === 1 ? "piece" : "pieces"}
            </span>
            <span className={`pill ${loading ? "busy" : "ok"}`}>
              <i />
              {statusText}
            </span>
            <button
              className="icon-button"
              type="button"
              onClick={clearChat}
              disabled={messages.length === 0}
              title="Clear chat"
              aria-label="Clear chat"
            >
              Clear chat
            </button>
            <button
              className="icon-button theme-button"
              type="button"
              onClick={() => setDarkMode((old) => !old)}
              title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
            >
              {darkMode ? "Light" : "Dark"}
            </button>
          </div>
        </header>

        <div className="chat" role="log" aria-live="polite">
          {messages.length === 0 ? (
            <div className="empty">
              <Illustration />
              <h3>What would you like to know?</h3>
              <p>Ask anything about your notes, or start with one of these.</p>
              <div className="suggestions">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s.title}
                    className="suggestion"
                    onClick={() => askQuestion(s.title)}
                    disabled={loading}
                  >
                    <strong>{s.title}</strong>
                    <span>{s.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <span className="day">Today</span>
          )}

          {messages.map((m, i) => (
            <div key={i} className={`row ${m.role}`}>
              {m.role === "bot" && (
                <span className="mini">
                  <Logo size={30} />
                </span>
              )}
              <div className={`msg ${m.role}${m.error ? " error" : ""}`}>
                <p>{m.text}</p>

                {m.sources && m.sources.length > 0 && (
                  <div className="sources">
                    {sourceList(m.sources).map((s) => (
                      <span className="source" key={s}>
                        <FileIcon size={13} />
                        {s}
                      </span>
                    ))}
                  </div>
                )}

                <div className="meta">
                  <span>{m.time}</span>
                  {m.role === "bot" && !m.error && (
                    <button className="copy" onClick={() => copyText(m.text, i)}>
                      {copied === i ? "Copied" : "Copy"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}

          {loading && (
            <div className="row bot">
              <span className="mini">
                <Logo size={30} />
              </span>
              <div className="msg bot typing" aria-label="Thinking">
                <span />
                <span />
                <span />
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        <div className="composer">
          <div className="composer-box">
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
              placeholder="Type your question…"
              aria-label="Your question"
            />
            <button
              className="send"
              onClick={() => askQuestion()}
              disabled={loading || !question.trim()}
              aria-label="Send question"
              title="Send"
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path fill="currentColor" d="M2.01 21 23 12 2.01 3 2 10l15 2-15 2z" />
              </svg>
            </button>
          </div>
          <p className="composer-hint">Press Enter to send, Shift+Enter for a new line.</p>
        </div>
      </main>
    </div>
  );
}

export default App;