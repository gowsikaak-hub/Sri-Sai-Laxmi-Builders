import { useEffect, useRef, useState } from "react";
import { X, Send, ArrowUpRight } from "lucide-react";
import { request } from "./api";

const QUICK_QUESTIONS = [
  "What services do you offer?",
  "Show materials & brands",
  "How does your process work?",
  "What is the construction rate?",
  "Contact details"
];

const WELCOME_MESSAGE = {
  id: "welcome",
  role: "bot",
  text: "Hello! Welcome to **Sri Sai Laxmi Builders**.\nI'm here to help you explore our services, materials, brands, construction process, projects, pricing, and contact details.\n\nWhat kind of project are you planning?",
  links: [
    { label: "Services", href: "/services" },
    { label: "Materials", href: "/materials" }
  ]
};

function renderFormattedText(text) {
  const lines = String(text || "").split("\n");
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <span key={lineIdx} className="chat-line">
        {parts.map((part, partIdx) => {
          if (part.startsWith("**") && part.endsWith("**")) {
            return <strong key={partIdx}>{part.slice(2, -2)}</strong>;
          }
          if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
            return <em key={partIdx}>{part.slice(1, -1)}</em>;
          }
          return part;
        })}
      </span>
    );
  });
}

export default function ChatWidget({ onNavigate }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bodyRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (bodyRef.current) {
      bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  async function sendQuestion(rawText) {
    const text = String(rawText || "").trim();
    if (!text || loading) return;
    const userMsg = { id: `u-${Date.now()}`, role: "user", text };
    const historyPayload = messages
      .filter(m => m.id !== "welcome")
      .slice(-12)
      .map(m => ({ role: m.role, text: m.text }));
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    try {
      const data = await request("/public/chat", {
        method: "POST",
        body: JSON.stringify({ message: text, history: historyPayload })
      });
      setMessages(prev => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: "bot",
          text: data.reply || "Sorry, I couldn't find an answer on the website right now.",
          links: Array.isArray(data.links) ? data.links : []
        }
      ]);
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "bot",
          text: err.message || "Unable to reach the server right now. Please try again shortly.",
          links: [{ label: "Contact page", href: "/contact" }]
        }
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    sendQuestion(input);
  }

  function handleLinkClick(e, href) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    const [pathPart, hashPart] = href.split("#");
    onNavigate(pathPart || "/");
    if (hashPart) {
      setTimeout(() => {
        document.getElementById(hashPart)?.scrollIntoView({ behavior: "smooth" });
      }, 120);
    }
    if (window.innerWidth < 600) setOpen(false);
  }

  return (
    <div className="ssl-chat-root">
      {open && (
        <section className="ssl-chat-window" role="dialog" aria-label="Sri Sai Laxmi Builders AI Assistant">
          <header className="ssl-chat-header">
            <div className="ssl-chat-brand">
              <span className="ssl-chat-avatar-ring">
                <img src="/logo.png" alt="Sri Sai Laxmi Builders" />
              </span>
              <div>
                <strong>SSL Assistant</strong>
                <small>Answers from website data</small>
              </div>
            </div>
            <button
              type="button"
              className="ssl-chat-close"
              onClick={() => setOpen(false)}
              aria-label="Close chat window"
            >
              <X size={18} />
            </button>
          </header>

          <div className="ssl-chat-body" ref={bodyRef} role="log" aria-live="polite">
            {messages.map(msg => (
              <div key={msg.id} className={`ssl-chat-msg ssl-chat-msg-${msg.role}`}>
                {msg.role === "bot" && (
                  <span className="ssl-chat-msg-avatar">
                    <img src="/logo.png" alt="" />
                  </span>
                )}
                <div className="ssl-chat-bubble">
                  <div className="ssl-chat-text">{renderFormattedText(msg.text)}</div>
                  {msg.links?.length > 0 && (
                    <div className="ssl-chat-links">
                      {msg.links.map(link => (
                        <a
                          key={`${msg.id}-${link.href}`}
                          href={link.href}
                          onClick={e => handleLinkClick(e, link.href)}
                        >
                          {link.label} <ArrowUpRight size={12} />
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="ssl-chat-msg ssl-chat-msg-bot">
                <span className="ssl-chat-msg-avatar">
                  <img src="/logo.png" alt="" />
                </span>
                <div className="ssl-chat-bubble ssl-chat-typing" aria-label="Assistant is typing">
                  <span /><span /><span />
                </div>
              </div>
            )}
          </div>

          <div className="ssl-chat-quick" aria-label="Quick questions">
            {QUICK_QUESTIONS.map(q => (
              <button
                key={q}
                type="button"
                disabled={loading}
                onClick={() => sendQuestion(q)}
              >
                {q}
              </button>
            ))}
          </div>

          <form className="ssl-chat-input-bar" onSubmit={handleSubmit}>
            <input
              ref={inputRef}
              type="text"
              maxLength={500}
              placeholder="Ask about services, brands, cost…"
              value={input}
              onChange={e => setInput(e.target.value)}
            />
            <button type="submit" disabled={loading || !input.trim()} aria-label="Send message">
              <Send size={17} />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={`ssl-chat-fab ${open ? "is-open" : ""}`}
        onClick={() => setOpen(v => !v)}
        aria-label={open ? "Close AI assistant" : "Open Sri Sai Laxmi Builders AI assistant"}
        aria-expanded={open}
      >
        <img src="/logo.png" alt="Sri Sai Laxmi Builders AI Assistant" />
      </button>
    </div>
  );
}
