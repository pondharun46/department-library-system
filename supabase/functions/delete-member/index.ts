import "@supabase/functions-js/edge-runtime.d.ts";

import { withSupabase } from "@supabase/server";

function errorResponse(message: string, status = 400) {
  return Response.json({ error: message }, { status });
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
         * Verify that the caller is an active Administrator.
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
          return errorResponse(
            "Administrator profile not found.",
            403,
          );
        }

        if (
          callerProfile.role !== "admin" ||
          !callerProfile.is_active
        ) {
          return errorResponse(
            "Only the active Administrator can delete member accounts.",
            403,
          );
        }

        /*
         * Verify Administrator integrity before modifying accounts.
         */
        const {
          count: adminCount,
          error: adminCountError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select("id", {
            count: "exact",
            head: true,
          })
          .eq("role", "admin");

        if (adminCountError) {
          console.error(
            "Admin count check failed before delete:",
            adminCountError,
          );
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

        const input = (await req.json()) as {
          profileId?: unknown;
        };
        const profileId =
          typeof input.profileId === "string"
            ? input.profileId.trim()
            : "";

        if (!profileId) {
          return errorResponse("Profile ID is required.", 400);
        }

        if (profileId === callerId) {
          return errorResponse(
            "The sole Administrator cannot be deleted.",
            403,
          );
        }

        /*
         * Load the target profile and block deleting any Administrator.
         */
        const {
          data: targetProfile,
          error: targetError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select("id, email, role")
          .eq("id", profileId)
          .single();

        if (targetError || !targetProfile) {
          return errorResponse(
            "The requested member profile was not found.",
            404,
          );
        }

        if (targetProfile.role === "admin") {
          return errorResponse(
            "Administrator accounts cannot be deleted.",
            403,
          );
        }

        /*
         * Check for an associated library membership and any loan rows
         * referencing members.id (loans.member_id has ON DELETE RESTRICT).
         */
        const {
          data: membership,
          error: membershipError,
        } = await ctx.supabaseAdmin
          .from("members")
          .select("id")
          .eq("profile_id", profileId)
          .maybeSingle();

        if (membershipError) {
          console.error(
            "Membership lookup failed before delete:",
            membershipError,
          );
          return errorResponse(
            "Unable to inspect the member's library membership.",
            500,
          );
        }

        if (membership?.id) {
          const {
            count: loanCount,
            error: loanCountError,
          } = await ctx.supabaseAdmin
            .from("loans")
            .select("id", {
              count: "exact",
              head: true,
            })
            .eq("member_id", membership.id);

          if (loanCountError) {
            console.error(
              "Loan check failed before delete:",
              loanCountError,
            );
            return errorResponse(
              "Unable to verify whether this member has loan records.",
              500,
            );
          }

          if ((loanCount ?? 0) > 0) {
            return errorResponse(
              "Cannot delete this member because loan history or active loans exist. Deactivate the account instead.",
              409,
            );
          }
        }

        /*
         * Deleting the Auth user cascades to profiles, members,
         * reservations, fines, notifications, and audit_logs.
         */
        const { error: deleteAuthError } =
          await ctx.supabaseAdmin.auth.admin.deleteUser(
            profileId,
          );

        if (deleteAuthError) {
          console.error(
            "Auth user deletion failed:",
            deleteAuthError,
          );
          const message = deleteAuthError.message.toLowerCase();
          if (
            message.includes("foreign key") ||
            message.includes("restrict") ||
            message.includes("loans")
          ) {
            return errorResponse(
              "Cannot delete this member because existing loan records restrict deletion. Deactivate the account instead.",
              409,
            );
          }
          if (message.includes("sole administrator")) {
            return errorResponse(
              "The sole Administrator cannot be deleted.",
              403,
            );
          }
          return errorResponse(
            deleteAuthError.message ||
              "Unable to delete the member account.",
            400,
          );
        }

        return Response.json({
          success: true,
          deletedUser: {
            id: targetProfile.id,
            email: targetProfile.email ?? null,
            role: targetProfile.role,
          },
          deletedMembershipId: membership?.id ?? null,
        });
      } catch (err) {
        console.error(
          "Delete member Edge Function error:",
          err,
        );
        return errorResponse(
          "An unexpected error occurred while deleting the member account.",
          500,
        );
      }
    },
  ),
};
