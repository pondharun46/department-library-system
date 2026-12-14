import "@supabase/functions-js/edge-runtime.d.ts";

import { withSupabase } from "@supabase/server";
import {
  buildInvitationLandingLink,
  getInvitationRedirectTo,
} from "../_shared/invitation-link.ts";

type InvitationVerificationType = "invite" | "recovery";

const ALLOWED_TARGET_ROLES = [
  "student",
  "faculty",
  "staff",
  "hod",
  "librarian",
] as const;
const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "Pragma": "no-cache",
};
function errorResponse(message: string, status = 400) {
  return Response.json(
    { error: message },
    { status, headers: PRIVATE_HEADERS },
  );
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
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
      const { data: callerProfile, error: callerError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id, role, is_active")
          .eq("id", callerId)
          .single();

      if (callerError || !callerProfile) {
        return errorResponse("Administrator profile not found.", 403);
      }

      if (callerProfile.role !== "admin" || !callerProfile.is_active) {
        return errorResponse(
          "Only the active Administrator can reissue account setup links.",
          403,
        );
      }

      const { count: adminCount, error: adminCountError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "admin");

      if (adminCountError) {
        console.error("Reissue invitation Administrator check failed.");
        return errorResponse(
          "Unable to verify Administrator status.",
          500,
        );
      }

      if (adminCount !== 1) {
        return errorResponse(
          "System Administrator integrity check failed. Exactly one Administrator must exist.",
          409,
        );
      }

      let input: { profileId?: unknown };
      try {
        input = await req.json() as { profileId?: unknown };
      } catch {
        return errorResponse("A valid request body is required.", 400);
      }

      const profileId =
        typeof input.profileId === "string" ? input.profileId.trim() : "";

      if (!isUuid(profileId)) {
        return errorResponse("A valid member profile ID is required.", 400);
      }

      if (profileId === callerId) {
        return errorResponse(
          "The Administrator account cannot use member invitation recovery.",
          403,
        );
      }

      const { data: targetProfile, error: profileError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id, full_name, email, role, is_active")
          .eq("id", profileId)
          .maybeSingle();

      if (profileError) {
        console.error("Reissue invitation target profile lookup failed.");
        return errorResponse("Unable to verify the target member.", 500);
      }

      if (!targetProfile) {
        return errorResponse("The requested member profile was not found.", 404);
      }

      if (targetProfile.role === "admin") {
        return errorResponse(
          "Administrator accounts cannot be reissued through this flow.",
          403,
        );
      }

      if (!ALLOWED_TARGET_ROLES.includes(targetProfile.role as typeof ALLOWED_TARGET_ROLES[number])) {
        return errorResponse("The target account role is not eligible for setup recovery.", 403);
      }

      if (!targetProfile.is_active) {
        return errorResponse(
          "This account is inactive. Reactivate it before generating a setup link.",
          409,
        );
      }

      const { data: authData, error: authLookupError } =
        await ctx.supabaseAdmin.auth.admin.getUserById(profileId);

      const targetAuthUser = authData.user;
      if (authLookupError || !targetAuthUser) {
        console.error("Reissue invitation Auth user lookup failed.");
        return errorResponse("Unable to verify the target Auth account.", 404);
      }

      const profileEmail = targetProfile.email.trim().toLowerCase();
      const authEmail = (targetAuthUser.email ?? "").trim().toLowerCase();
      if (!profileEmail || !authEmail || profileEmail !== authEmail) {
        return errorResponse(
          "The profile email and Auth account email do not match. Ask the Administrator to review this account.",
          409,
        );
      }

      if (targetAuthUser.app_metadata?.needs_password_setup !== true) {
        return errorResponse(
          "This account has already completed invitation setup. A new setup link cannot be issued.",
          409,
        );
      }

      const isEmailConfirmed = Boolean(
        targetAuthUser.email_confirmed_at || targetAuthUser.confirmed_at,
      );
      const verificationType: InvitationVerificationType = isEmailConfirmed
        ? "recovery"
        : "invite";

      let redirectTo: string | undefined;
      try {
        redirectTo = getInvitationRedirectTo();
      } catch {
        console.error("Reissue invitation redirect configuration is invalid.");
        return errorResponse(
          "The invitation redirect URL is not configured correctly. Ask the system Administrator to check Supabase Auth Site URL settings.",
          503,
        );
      }

      const { data: generatedLink, error: generateError } =
        await ctx.supabaseAdmin.auth.admin.generateLink({
          type: verificationType,
          email: authEmail,
          options: redirectTo ? { redirectTo } : undefined,
        });

      if (
        generateError ||
        !generatedLink?.user ||
        generatedLink.user.id !== profileId ||
        !generatedLink.properties?.hashed_token
      ) {
        console.error(
          "Reissue invitation link generation failed:",
          generateError?.code ?? "missing-link-properties",
        );
        return errorResponse(
          "Unable to generate a new account setup link. The account was not changed. Contact the Administrator if the problem continues.",
          409,
        );
      }

      const resolvedRedirectTo =
        redirectTo ?? generatedLink.properties.redirect_to;

      if (!resolvedRedirectTo) {
        console.error("Reissue invitation redirect destination is missing.");
        return errorResponse(
          "The account setup redirect URL is unavailable. Check Supabase Auth Site URL settings.",
          503,
        );
      }

      const invitationLink = buildInvitationLandingLink(
        resolvedRedirectTo,
        generatedLink.properties.hashed_token,
        verificationType,
      );

      return Response.json(
  {
    success: true,
    user: {
      id: targetProfile.id,
      email: targetProfile.email,
      fullName: targetProfile.full_name,
    },
    verificationType,
    invitationLink,
  },
  { headers: PRIVATE_HEADERS },
);
    } catch {
      // Never log the generated URL, token hash, Auth user object, or request body.
      console.error("Unexpected reissue invitation failure.");
      return errorResponse(
        "An unexpected error occurred while generating the account setup link.",
        500,
      );
    }
  }),
};
