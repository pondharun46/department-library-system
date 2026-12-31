import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  Loader2,
  MessageCircle,
  Send,
  X,
} from "lucide-react";

import { cn } from "@/utils";
import { useAuth } from "@/hooks/useAuth";
import {
  askLibraryAssistant,
  type AssistantIntent,
} from "@/services/assistant";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface QuickPrompt {
  label: string;
  query: string;
  intent: AssistantIntent;
}

const QUICK_PROMPTS: Record<string, QuickPrompt[]> = {
  student: [
    {
      label: "My active loans",
      query: "What books do I currently have on loan and when are they due?",
      intent: "loans",
    },
    {
      label: "My unpaid fines",
      query: "Do I have any unpaid fines?",
      intent: "fines",
    },
    {
      label: "My reservations",
      query: "What reservations do I currently have active?",
      intent: "reservations",
    },
    {
      label: "Student borrowing rules",
      query: "What are the student borrowing limits and loan duration?",
      intent: "settings",
    },
  ],
  faculty: [
    {
      label: "My active loans",
      query: "What books do I currently have on loan and when are they due?",
      intent: "loans",
    },
    {
      label: "My unpaid fines",
      query: "Do I have any unpaid fines?",
      intent: "fines",
    },
    {
      label: "Faculty borrowing rules",
      query: "What are the faculty borrowing limits and loan duration?",
      intent: "settings",
    },
  ],
  staff: [
    {
      label: "Available books",
      query: "Show me books that are currently available for borrowing.",
      intent: "books",
    },
    {
      label: "Overdue loans",
      query: "Which loans are currently overdue?",
      intent: "loans",
    },
    {
      label: "Unpaid fines",
      query: "Which members have unpaid fines?",
      intent: "fines",
    },
    {
      label: "Borrowing rules",
      query: "What are the borrowing limits and fine rates?",
      intent: "settings",
    },
  ],
};

const DEFAULT_PROMPTS: QuickPrompt[] = [
  {
    label: "Available books",
    query: "Show me books that are currently available for borrowing.",
    intent: "books",
  },
  {
    label: "Borrowing rules",
    query: "What are the borrowing limits and loan duration?",
    intent: "settings",
  },
];

const GREETING =
  "Hello! I'm your library assistant. I can help you check book availability, your loans, fines, reservations, and borrowing rules. What would you like to know?";

interface LibraryAssistantWidgetProps {
  className?: string;
}

export function LibraryAssistantWidget({
  className,
}: LibraryAssistantWidgetProps) {
  const { profile } = useAuth();
  const role = profile?.role ?? "student";
  const prompts: QuickPrompt[] =
    QUICK_PROMPTS[role] ?? DEFAULT_PROMPTS;

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([
    { role: "assistant", content: GREETING },
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading, error]);

  const sendMessage = useCallback(
    async (query: string, intent: AssistantIntent = "general") => {
      const trimmed = query.trim();
      if (!trimmed) return;

      setMessages((prev) => [...prev, { role: "user", content: trimmed }]);
      setInput("");
      setError(null);
      setLoading(true);

      try {
        const result = await askLibraryAssistant({
          query: trimmed,
          intent,
        });

        if (result.ok) {
          setMessages((prev) => [
            ...prev,
            { role: "assistant", content: result.answer },
          ]);
        } else {
          setError(result.error ?? "Unable to get a response.");
          setMessages((prev) => [
            ...prev,
            {
              role: "assistant",
              content: `Sorry, I couldn't answer that. ${result.error ?? ""}`.trim(),
            },
          ]);
        }
      } catch {
        setError("An unexpected error occurred. Please try again.");
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    sendMessage(input);
  };

  const handlePrompt = (prompt: QuickPrompt) => {
    sendMessage(prompt.query, prompt.intent);
  };

  const toggle = (
    <button
      type="button"
      onClick={() => setOpen((prev) => !prev)}
      aria-label={open ? "Close library assistant" : "Open library assistant"}
      className={cn(
        "fixed bottom-6 right-6 z-[100] flex h-12 w-12 items-center justify-center rounded-full bg-brand-primary text-sidebar-text shadow-elevated transition-ui hover:bg-brand-hover",
        className,
      )}
    >
      {open ? (
        <X className="h-5 w-5" aria-hidden="true" />
      ) : (
        <MessageCircle className="h-5 w-5" aria-hidden="true" />
      )}
    </button>
  );

  const isOwnScope = role === "student" || role === "faculty";

  return (
    <>
      {toggle}
      {open && (
        <div
          className={cn(
            "fixed bottom-6 right-6 z-[100] flex w-[400px] flex-col h-[80vh] rounded-t-xl border border-line bg-surface-elevated shadow-elevated transition-ui",
            className,
          )}
        >
        <div className="flex items-center justify-between border-b border-line bg-surface-workspace px-4 py-3 rounded-t-xl">
          <div className="flex items-center gap-2">
            <MessageCircle className="h-4 w-4 text-brand-primary" aria-hidden="true" />
            <span className="text-sm font-semibold text-ink-primary">Library Assistant</span>
          </div>
          <span className="text-xs text-ink-muted uppercase tracking-wider">{role}</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close assistant"
            className="rounded-md p-1.5 text-ink-muted hover:bg-surface-workspace hover:text-ink-primary transition-ui"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin">
          {messages.length === 0 && !loading && !error && (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <p className="text-sm text-ink-muted">
                Select a quick prompt or type a question below.
              </p>
              <div className="flex flex-wrap justify-center gap-2 mt-4">
                {prompts.map((prompt) => (
                  <button
                    key={prompt.label}
                    type="button"
                    onClick={() => handlePrompt(prompt)}
                    className={cn(
                      "rounded-lg border border-line bg-surface-card px-3 py-2 text-xs font-medium text-ink-primary transition-ui hover:bg-surface-workspace hover:border-line-strong",
                    )}
                  >
                    {prompt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((message, index) => (
            <div
              key={index}
              className={cn(
                "max-w-[85%] rounded-lg p-3 text-sm leading-relaxed shadow-subtle",
                message.role === "user"
                  ? "ml-auto bg-brand-primary text-sidebar-text rounded-tr-none"
                  : "mr-auto bg-surface-card border border-line text-ink-primary rounded-tl-none",
              )}
            >
              {message.content}
            </div>
          ))}

          {loading && (
            <div className="flex items-center gap-2 mr-auto max-w-[60%]">
              <Loader2 className="h-4 w-4 animate-spin text-brand-primary" aria-hidden="true" />
              <span className="text-xs text-ink-muted">Assistant is typing…</span>
            </div>
          )}

          {error && (
            <div className="mr-auto max-w-[85%] rounded-lg border border-error-200 bg-error-50 px-3 py-3 text-sm text-error-700">
              {error}
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={handleSubmit} className="border-t border-line p-3">
          <div className="flex items-end gap-2">
            <input
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about books, loans, fines, reservations…"
              disabled={loading}
              className={cn(
                "flex-1 rounded-lg border border-line bg-surface-elevated px-3.5 py-2.5 text-sm text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:ring-2 focus:ring-brand-primary/20 focus:outline-none disabled:opacity-50",
              )}
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className={cn(
                "rounded-lg bg-brand-primary text-sidebar-text px-3.5 py-2.5 text-sm font-medium transition-ui hover:bg-brand-hover disabled:opacity-50 disabled:cursor-not-allowed",
              )}
              aria-label="Send message"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {isOwnScope && (
            <p className="mt-2 text-xs text-ink-muted">
              You are viewing your own loans, fines, and reservations only.
            </p>
          )}
        </form>
      </div>
      )}
    </>
  );
}
