import { supabase } from "@/lib/supabase";

export type AssistantIntent =
  | "books"
  | "loans"
  | "fines"
  | "reservations"
  | "settings"
  | "members"
  | "general";

export interface AssistantRequest {
  query: string;
  intent?: AssistantIntent;
  limit?: number;
}

export interface AssistantSource {
  type: string;
  count: number;
}

export interface AssistantResponse {
  ok: boolean;
  answer: string;
  sources: AssistantSource[];
  error?: string;
}

/**
 * Send a read-only query to the library-assistant Edge Function.
 *
 * The caller's session is verified first; unauthenticated users are
 * rejected before any function call is made. All results are
 * role-scoped server-side, so this service never performs mutations.
 */
export async function askLibraryAssistant(
  input: AssistantRequest,
): Promise<AssistantResponse> {
  const {
    data: sessionData,
    error: sessionError,
  } = await supabase.auth.getSession();

  if (sessionError || !sessionData.session) {
    return {
      ok: false,
      answer: "",
      sources: [],
      error: "You must be signed in to ask the library assistant.",
    };
  }

  if (!input.query || !input.query.trim()) {
    return {
      ok: false,
      answer: "",
      sources: [],
      error: "Please enter a question.",
    };
  }

  const { data, error } = await supabase.functions.invoke(
    "library-assistant",
    {
      body: {
        query: input.query.trim(),
        intent: input.intent ?? "general",
        limit: input.limit ?? 20,
      },
    },
  );

  if (error) {
    return {
      ok: false,
      answer: "",
      sources: [],
      error: "Unable to reach the library assistant. Try again later.",
    };
  }

  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    return {
      ok: false,
      answer: "",
      sources: [],
      error: "The library assistant returned an invalid response.",
    };
  }

  const result =
    data as Partial<AssistantResponse> & { error?: unknown };

  if (
    typeof result.error === "string" &&
    result.error.trim()
  ) {
    return {
      ok: false,
      answer: "",
      sources: [],
      error: result.error.trim(),
    };
  }

  if (
    result.ok !== true ||
    typeof result.answer !== "string"
  ) {
    return {
      ok: false,
      answer: "",
      sources: [],
      error: "The library assistant returned an incomplete response.",
    };
  }

  return {
    ok: true,
    answer: result.answer,
    sources: Array.isArray(result.sources)
      ? result.sources
      : [],
  };
}
