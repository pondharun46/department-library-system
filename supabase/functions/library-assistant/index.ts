import "@supabase/functions-js/edge-runtime.d.ts";

import { withSupabase } from "@supabase/server";

type RoleId =
  | "admin"
  | "hod"
  | "librarian"
  | "staff"
  | "faculty"
  | "student";

interface AssistantRequest {
  query: string;
  intent?:
    | "books"
    | "loans"
    | "fines"
    | "reservations"
    | "settings"
    | "members"
    | "general";
  limit?: number;
}

interface AssistantSource {
  type: string;
  count: number;
}

interface AssistantResponse {
  ok: boolean;
  answer: string;
  sources: AssistantSource[];
  error?: string;
}

function errorResponse(message: string, status = 400): Response {
  return Response.json(
    {
      error: message,
      ok: false,
    },
    { status },
  );
}

function canReadAll(role: RoleId): boolean {
  return (
    role === "admin" ||
    role === "librarian" ||
    role === "staff" ||
    role === "hod"
  );
}

function isReadOnlyIntent(intent: string): boolean {
  return [
    "books",
    "loans",
    "fines",
    "reservations",
    "settings",
    "members",
    "general",
  ].includes(intent);
}

const GEMINI_MODEL = "gemini-3.5-flash-lite";

function buildDeterministicAnswer(
  query: string,
  context: string,
): string {
  if (!context || context.trim() === "") {
    return "I couldn't find any matching library records for your request.";
  }

  const q = query.toLowerCase();

    if (q.includes("overdue")) {
    const lines = context.split("\n");
    const overdueLines = lines.filter(
      (line) =>
        line.toLowerCase().includes("status: overdue") ||
        line.toLowerCase().includes("overdue: true"),
    );
    const titles = overdueLines
      .map((line) => {
        const match = line.match(/"([^"]+)"/);
        return match ? match[1] : null;
      })
      .filter(Boolean) as string[];

    if (overdueLines.length === 0) {
      return (
        "There are no overdue book loans right now.\n\n" +
        "Note: AI synthesis is not configured; this is a direct summary of your records."
      );
    }
    return (
      `There are ${overdueLines.length} overdue book loan(s) right now:\n\n` +
      titles.map((title, i) => `${i + 1}. "${title}"`).join("\n") +
      "\n\nNote: AI synthesis is not configured; this is a direct summary of your records."
    );
  }

  return (
    `Based on your library records:\n\n${context}\n\n` +
    "Note: AI synthesis is not configured; this is a direct summary of your records."
  );
}

async function synthesizeAnswer(
  apiKey: string | undefined,
  query: string,
  context: string,
): Promise<string> {
  if (!apiKey) {
    return buildDeterministicAnswer(query, context);
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `You are a read-only library assistant. Answer ONLY using the provided library data below. Do not invent books, copies, loans, fines, or members, and never suggest mutations. If the answer is not in the data, say so. Keep answers concise.\n\nUSER QUERY: ${query}\n\nLIBRARY DATA:\n${context}`,
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: 512,
          },
        }),
      },
    );

    if (!response.ok) {
      const body = await response.text().catch(() => undefined);
      console.error(
        `Gemini API request failed: HTTP ${response.status} ${response.statusText}`,
        body ?? "",
      );
      return buildDeterministicAnswer(query, context);
    }

    const data = await response.json();
    return (
      data.candidates?.[0]?.content?.parts?.[0]?.text ??
      buildDeterministicAnswer(query, context)
    );
  } catch (error) {
    console.error("Gemini API request error:", error);
    return buildDeterministicAnswer(query, context);
  }
}

export default {
  fetch: withSupabase(
    { auth: "user" },
    async (req, ctx) => {
      if (req.method !== "POST") {
        return errorResponse("Method not allowed.", 405);
      }

      const callerId = ctx.userClaims?.id;

      if (!callerId) {
        return errorResponse("Authentication required.", 401);
      }

      try {
        /*
         * Verify the caller's profile and role using the admin client.
         * Data queries below use `ctx.supabase` (RLS-scoped) so the
         * database enforces role-based row visibility automatically.
         */
        const {
          data: callerProfile,
          error: callerError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select("id, role, is_active")
          .eq("id", callerId)
          .single();

        if (callerError || !callerProfile) {
          return errorResponse("Profile not found.", 403);
        }

        if (!callerProfile.is_active) {
          return errorResponse("Your account is inactive.", 403);
        }

        const role = callerProfile.role as RoleId;

        let body: AssistantRequest;
        try {
          body = (await req.json()) as AssistantRequest;
        } catch {
          return errorResponse("Invalid JSON request.");
        }

        const query =
          typeof body.query === "string" ? body.query.trim() : "";
        if (!query) {
          return errorResponse("A query is required.");
        }

        const intent = body.intent ?? "general";
        if (!isReadOnlyIntent(intent)) {
          return errorResponse("Unsupported request intent.", 400);
        }

        const limit = Math.min(Math.max(Number(body.limit ?? 20), 1), 100);

        const sources: AssistantSource[] = [];
        const contextParts: string[] = [];
        let booksData: any[] = [];
        let loansData: any[] = [];
        let finesData: any[] = [];
        let reservationsData: any[] = [];

        /* ------------------------------------------------------------------ */
        /* Books & copy availability (readable by every authenticated role)   */
        /* ------------------------------------------------------------------ */
        if (intent === "books" || intent === "general") {
          const {
            data: books,
            error: booksError,
          } = await ctx.supabase
            .from("books")
            .select(`
              id, isbn, title, subtitle, description, publisher,
              publication_year, edition, language, pages,
              category_id, shelf_location, cover_url,
              categories (name),
              book_authors (authors (name)),
              book_copies (id, accession_number, barcode, status, condition, location)
            `)
            .order("title", { ascending: true })
            .limit(limit);

          if (booksError) {
            console.error("Library assistant books query error:", booksError);
            return errorResponse("Unable to load books.", 500);
          }

          const rows = books ?? [];
          booksData = rows;
          sources.push({ type: "books", count: rows.length });

          for (const book of rows) {
            const b = book as Record<string, unknown>;
            const authors = ((b.book_authors as any[]) ?? []).map(
              (ba) => (ba as Record<string, unknown>).authors?.name,
            );
            const copies = (b.book_copies as any[]) ?? [];
            const available = copies.filter(
              (c) => c.status === "available",
            ).length;
            contextParts.push(
              `- "${b.title}" (ISBN: ${b.isbn ?? "n/a"}) by ${(authors.filter(Boolean) as string[]).join(", ") || "unknown author"} · ${available}/${copies.length} copies available · category: ${(b.categories as Record<string, unknown> | null)?.name ?? "uncategorized"}`,
            );
          }
        }

        /* ------------------------------------------------------------------ */
        /* Library settings (readable by every authenticated role)            */
        /* ------------------------------------------------------------------ */
        if (intent === "settings" || intent === "general") {
          const {
            data: settings,
            error: settingsError,
          } = await ctx.supabase
            .from("library_settings")
            .select("*")
            .eq("id", 1)
            .maybeSingle();

          if (settingsError) {
            console.error(
              "Library assistant settings query error:",
              settingsError,
            );
            return errorResponse("Unable to load library settings.", 500);
          }

          if (settings) {
            sources.push({ type: "library_settings", count: 1 });
            contextParts.push(
              `Library settings: loan duration ${(settings as Record<string, unknown>).loan_duration_days} days, max renewals ${(settings as Record<string, unknown>).max_renewals}, student borrow limit ${(settings as Record<string, unknown>).student_borrow_limit}, faculty borrow limit ${(settings as Record<string, unknown>).faculty_borrow_limit}, fine ₹${(settings as Record<string, unknown>).fine_per_day}/day (max ₹${(settings as Record<string, unknown>).max_fine}), block borrowing at max fine: ${(settings as Record<string, unknown>).block_borrowing_on_max_fine}`,
            );
          }
        }

        /* ------------------------------------------------------------------ */
        /* Loans (RLS scopes to own for student/faculty; all for staff+)      */
        /* ------------------------------------------------------------------ */
        if (intent === "loans" || intent === "general") {
          const {
            data: loans,
            error: loansError,
          } = await ctx.supabase
            .from("loans")
            .select(`
              id, due_date, returned_at, status, renewal_count,
              book_copy_id,
              book_copies!loans_book_copy_id_fkey (accession_number, status, books (title, isbn))
            `)
            .order("due_date", { ascending: true })
            .limit(limit);

          if (loansError) {
            console.error(
              "Library assistant loans query error:",
              loansError,
            );
            return errorResponse("Unable to load loans.", 500);
          }

          const rows = loans ?? [];
          loansData = rows;
          sources.push({ type: "loans", count: rows.length });

          const todayStr = new Date().toISOString().slice(0, 10);

          for (const loan of rows) {
            const l = loan as Record<string, unknown>;
            const copy = (l.book_copies as Record<string, unknown> | null) ?? {};
            const book = (copy.books as Record<string, unknown> | null) ?? {};
            const dueDate = l.due_date as string | undefined;
            const returnedAt = l.returned_at as string | undefined;
            const isOverdue =
              l.status === "overdue" ||
              (!returnedAt &&
                Boolean(dueDate && dueDate.slice(0, 10) < todayStr));
            contextParts.push(
              `Loan · "${book.title ?? "unknown"}" (${copy.accession_number ?? "n/a"}) · status: ${l.status} · overdue: ${isOverdue} · due: ${l.due_date} · returned: ${l.returned_at ?? "not returned"}`,
            );
          }
        }

        /* ------------------------------------------------------------------ */
        /* Fines (RLS scopes to own for student/faculty; all for staff+)      */
        /* ------------------------------------------------------------------ */
        if (intent === "fines" || intent === "general") {
          const {
            data: fines,
            error: finesError,
          } = await ctx.supabase
            .from("fines")
            .select(`
              id, amount, reason, status, paid_at, created_at, member_id
            `)
            .order("created_at", { ascending: false })
            .limit(limit);

          if (finesError) {
            console.error(
              "Library assistant fines query error:",
              finesError,
            );
            return errorResponse("Unable to load fines.", 500);
          }

          const rows = fines ?? [];
          finesData = rows;
          sources.push({ type: "fines", count: rows.length });

          for (const fine of rows) {
            const f = fine as Record<string, unknown>;
            contextParts.push(
              `Fine · ₹${f.amount} · ${f.status} · ${f.reason} · ${f.paid_at ?? "unpaid"}`,
            );
          }
        }

        /* ------------------------------------------------------------------ */
        /* Reservations (RLS scopes to own for student/faculty; all for staff+) */
        /* ------------------------------------------------------------------ */
        if (intent === "reservations" || intent === "general") {
          const {
            data: reservations,
            error: resError,
          } = await ctx.supabase
            .from("reservations")
            .select(`
              id, book_id, reserved_at, expires_at, status,
              books (title, isbn)
            `)
            .order("reserved_at", { ascending: false })
            .limit(limit);

          if (resError) {
            console.error(
              "Library assistant reservations query error:",
              resError,
            );
            return errorResponse("Unable to load reservations.", 500);
          }

          const rows = reservations ?? [];
          reservationsData = rows;
          sources.push({ type: "reservations", count: rows.length });

          for (const res of rows) {
            const r = res as Record<string, unknown>;
            const book = (r.books as Record<string, unknown> | null) ?? {};
            contextParts.push(
              `Reservation · "${book.title ?? "unknown"}" · ${r.status} · reserved ${r.reserved_at} · expires ${r.expires_at ?? "n/a"}`,
            );
          }
        }

        /* ------------------------------------------------------------------ */
        /* Members (staff+ only; RLS enforces role-based visibility)          */
        /* ------------------------------------------------------------------ */
        if (intent === "members") {
          if (!canReadAll(role)) {
            return errorResponse(
              "You can only view your own membership record.",
              403,
            );
          }

          const {
            data: members,
            error: membersError,
          } = await ctx.supabase
            .from("members")
            .select(`
              id, member_code, membership_type, max_books, is_active,
              profiles (full_name, email, role, department)
            `)
            .order("member_code", { ascending: true })
            .limit(limit);

          if (membersError) {
            console.error(
              "Library assistant members query error:",
              membersError,
            );
            return errorResponse("Unable to load members.", 500);
          }

          const rows = members ?? [];
          sources.push({ type: "members", count: rows.length });

          for (const member of rows) {
            const m = member as Record<string, unknown>;
            const profile = (m.profiles as Record<string, unknown> | null) ?? {};
            contextParts.push(
              `${m.member_code} · ${profile.full_name ?? "unknown"} · ${m.membership_type} · ${m.is_active ? "active" : "inactive"} · ${profile.role}`,
            );
          }
        }

        /* ------------------------------------------------------------------ */
        /* Summary counts for the assistant prompt                            */
        /* ------------------------------------------------------------------ */
        const summaryLines: string[] = [];

        if (intent === "general" || intent === "loans") {
          const todayStr = new Date().toISOString().slice(0, 10);
          const overdue = loansData.filter(
            (l) =>
              l.status === "overdue" ||
              (!l.returned_at &&
                Boolean(l.due_date && l.due_date.slice(0, 10) < todayStr)),
          );
          if (overdue.length) {
            const titles = overdue
              .map((l) => {
                const copy = (l as Record<string, unknown>).book_copies as
                  | Record<string, unknown>
                  | null
                  | undefined;
                const book = (copy?.books as Record<string, unknown> | null) ?? {};
                return book.title ?? "unknown";
              })
              .slice(0, 10);
            summaryLines.push(`overdue loans: ${overdue.length} (${titles.join(", ")})`);
          } else {
            summaryLines.push("overdue loans: 0");
          }
        }

        if (intent === "general" || intent === "fines") {
          const unpaid = finesData.filter((f) => f.status !== "paid");
          const total = unpaid.reduce(
            (sum, f) => sum + Number((f as Record<string, unknown>).amount ?? 0),
            0,
          );
          summaryLines.push(`unpaid fines: ${unpaid.length} (total ₹${total})`);
        }

        if (intent === "general" || intent === "reservations") {
          summaryLines.push(
            `pending reservations: ${reservationsData.filter(
              (r) => r.status === "pending",
            ).length}`,
          );
        }

        if (intent === "general" || intent === "books") {
          const {
            count: availableCount,
            error: availableCountError,
          } = await ctx.supabase
            .from("book_copies")
            .select("id", { count: "exact", head: true })
            .eq("status", "available");

          if (availableCountError) {
            console.error(
              "Library assistant available copies count error:",
              availableCountError,
            );
            summaryLines.push(`available copies: 0`);
          } else {
            summaryLines.push(`available copies: ${availableCount ?? 0}`);
          }
        }

        if (summaryLines.length > 0) {
          contextParts.unshift(`COUNTS: ${summaryLines.join("; ")}.`);
        }

        const context = contextParts.join("\n");
        const answer = await synthesizeAnswer(
          Deno.env.get("GEMINI_API_KEY"),
          query,
          context,
        );

        return Response.json(
          {
            ok: true,
            answer,
            sources,
          },
          { status: 200 },
        );
      } catch (error) {
        console.error("Library assistant error:", error);
        return errorResponse(
          "An unexpected error occurred while processing your request.",
          500,
        );
      }
    },
  ),
};
