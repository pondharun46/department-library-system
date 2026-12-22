import "@supabase/functions-js/edge-runtime.d.ts";

import { withSupabase } from "@supabase/server";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json",
    },
  });
}

function errorResponse(
  message: string,
  status = 400,
  rollbackWarning?: string,
) {
  return jsonResponse(
    {
      error: rollbackWarning ? `${message} ${rollbackWarning}` : message,
      ...(rollbackWarning ? { partialState: true, rollbackWarning } : {}),
    },
    status,
  );
}

const supabaseHandler = withSupabase(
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
      const { data: callerProfile, error: callerError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id, role, is_active")
          .eq("id", callerId)
          .single();

      if (callerError || !callerProfile) {
        return errorResponse("Administrator profile not found.", 403);
      }

      const normalizedRole =
        typeof callerProfile.role === "string"
          ? callerProfile.role.toLowerCase()
          : "";

      if (normalizedRole !== "admin" || callerProfile.is_active === false) {
        return errorResponse(
          "Only active administrators can change passwords.",
          403,
        );
      }

      const body = await req.json().catch(() => null);
      const userId = typeof body?.userId === "string" ? body.userId.trim() : "";
      const newPassword =
        typeof body?.newPassword === "string" ? body.newPassword : "";

      if (!userId) {
        return errorResponse("Target userId is required.", 400);
      }
      if (newPassword.length < 8) {
        return errorResponse(
          "New password must be at least 8 characters.",
          400,
        );
      }

      const { error: updateError } =
        await ctx.supabaseAdmin.auth.admin.updateUserById(userId, {
          password: newPassword,
          app_metadata: { needs_password_setup: false },
        });

      if (updateError) {
        return errorResponse(
          `Failed to update password: ${updateError.message}`,
          400,
        );
      }

      const { error: auditError } = await ctx.supabaseAdmin
        .from("audit_logs")
        .insert({
          user_id: callerId,
          action: "change_password",
          entity_type: "profile",
          entity_id: userId,
          details: {
            ip_address: req.headers.get("x-real-ip") || "unknown",
          },
        });

      if (auditError) {
        return jsonResponse(
          {
            success: true,
            partialState: true,
            rollbackWarning: `Password updated, but audit log failed: ${auditError.message}`,
          },
          200,
        );
      }

      return jsonResponse({ success: true }, 200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unexpected error.";
      return errorResponse(msg, 500);
    }
  },
);

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    return supabaseHandler(req);
  },
};
