import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";

function errorResponse(message: string, status = 400) {
  return Response.json({ error: message }, { status });
}

export default {
  fetch: withSupabase({ auth: "user" }, async (req, ctx) => {
    if (req.method !== "POST") {
      return errorResponse("Method not allowed.", 405);
    }

    const callerId = ctx.userClaims?.id;
    if (!callerId) {
      return errorResponse("Authentication required.", 401);
    }

    try {
      const input = await req.json() as { password?: unknown };
      const password = typeof input.password === "string"
        ? input.password
        : "";

      const passwordBytes = new TextEncoder().encode(password).length;
      if (password.length < 12 || passwordBytes > 72) {
        return errorResponse(
          "Choose a password with at least 12 characters and no more than 72 UTF-8 bytes.",
        );
      }

      const { data: authData, error: authError } =
        await ctx.supabaseAdmin.auth.admin.getUserById(callerId);

      const invitedUser = authData.user;
      if (authError || !invitedUser) {
        return errorResponse("Unable to verify the invited account.", 401);
      }

      if (invitedUser.app_metadata?.needs_password_setup !== true) {
        return errorResponse(
          "This account does not require invitation setup.",
          409,
        );
      }

      const { data: profile, error: profileError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id, is_active")
          .eq("id", callerId)
          .maybeSingle();

      if (profileError || !profile || !profile.is_active) {
        return errorResponse(
          "This library account is unavailable. Contact the Administrator.",
          403,
        );
      }

      const { error: updateError } =
        await ctx.supabaseAdmin.auth.admin.updateUserById(
          callerId,
          {
            password,
            app_metadata: {
              ...invitedUser.app_metadata,
              needs_password_setup: false,
            },
          },
        );

      if (updateError) {
        console.error("Invite password setup failed:", updateError);
        return errorResponse(
          "Unable to set your password. Please try again.",
          400,
        );
      }

      return Response.json({ success: true });
    } catch (error) {
      console.error("Complete account setup error:", error);
      return errorResponse(
        "An unexpected error occurred while setting up your account.",
        500,
      );
    }
  }),
};
