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
          force?: unknown;
        };
        const profileId =
          typeof input.profileId === "string"
            ? input.profileId.trim()
            : "";
        const force = input.force === true;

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
         * Historical loans (returned/lost) are always deleted.
         * Active/unreturned loans block deletion unless force is true.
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
          /*
           * Count active/unreturned loans that would block deletion.
           */
          const {
            count: activeLoanCount,
            error: activeLoanCountError,
          } = await ctx.supabaseAdmin
            .from("loans")
            .select("id", {
              count: "exact",
              head: true,
            })
            .eq("member_id", membership.id)
            .in("status", ["active", "overdue"]);

          if (activeLoanCountError) {
            console.error(
              "Active loan check failed before delete:",
              activeLoanCountError,
            );
            return errorResponse(
              "Unable to verify whether this member has active loans.",
              500,
            );
          }

          if ((activeLoanCount ?? 0) > 0 && !force) {
            return errorResponse(
              "Cannot delete this member because they have active or overdue loans. Return or renew the loans first, or confirm force deletion.",
              409,
            );
          }

          /*
           * Delete all loan history for this member.
           * fines.loan_id → loans.id ON DELETE CASCADE removes linked fines.
           */
          const { error: loansDeleteError } =
            await ctx.supabaseAdmin
              .from("loans")
              .delete()
              .eq("member_id", membership.id);

          if (loansDeleteError) {
            console.error(
              "Loan history deletion failed:",
              loansDeleteError,
            );
            return errorResponse(
              "Unable to delete the member's loan history.",
              500,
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
