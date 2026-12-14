import "@supabase/functions-js/edge-runtime.d.ts";

import { withSupabase } from "@supabase/server";

function errorResponse(
  message: string,
  status = 400,
  rollbackWarning?: string,
) {
  return Response.json(
    {
      error: rollbackWarning ? `${message} ${rollbackWarning}` : message,
      ...(rollbackWarning ? { partialState: true, rollbackWarning } : {}),
    },
    { status },
  );
}

export default {
  fetch: withSupabase(
    { auth: "user" },
    async (req, ctx) => {
      if (req.method !== "POST") {
        return errorResponse(
          "Method not allowed.",
          405,
        );
      }

      const callerId = ctx.userClaims?.id;

      if (!callerId) {
        return errorResponse(
          "Authentication required.",
          401,
        );
      }

      try {
        /*
         * Verify that the caller is the active
         * Administrator.
         */
        const {
          data: callerProfile,
          error: callerError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select("id, role, is_active")
          .eq("id", callerId)
          .single();

        if (
          callerError ||
          !callerProfile
        ) {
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
            "Only the active Administrator can change member status.",
            403,
          );
        }

        /*
         * Verify the system still contains exactly
         * one Administrator.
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
            "Admin count check failed:",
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

        const input =
          (await req.json()) as {
            profileId?: unknown;
            isActive?: unknown;
          };

        const profileId =
          typeof input.profileId === "string"
            ? input.profileId.trim()
            : "";

        const isActive =
          typeof input.isActive === "boolean"
            ? input.isActive
            : null;

        if (!profileId) {
          return errorResponse(
            "Profile ID is required.",
          );
        }

        if (isActive === null) {
          return errorResponse(
            "A valid active status is required.",
          );
        }

        /*
         * Never allow the Administrator account to
         * be deactivated or changed through this flow.
         */
        if (profileId === callerId) {
          return errorResponse(
            "The sole Administrator cannot be deactivated or changed.",
            403,
          );
        }

        /*
         * Load the target profile.
         */
        const {
          data: targetProfile,
          error: targetProfileError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select(
            "id, email, role, is_active",
          )
          .eq("id", profileId)
          .single();

        if (
          targetProfileError ||
          !targetProfile
        ) {
          return errorResponse(
            "The requested member profile was not found.",
            404,
          );
        }

        /*
         * Never modify an Administrator through
         * member status management.
         */
        if (targetProfile.role === "admin") {
          return errorResponse(
            "Administrator accounts cannot be deactivated or changed here.",
            403,
          );
        }

        /*
         * Find the user's library membership.
         * A profile may exist without a membership
         * because legacy records are still supported.
         */
        const {
          data: membership,
          error: membershipLookupError,
        } = await ctx.supabaseAdmin
          .from("members")
          .select("id, is_active")
          .eq("profile_id", profileId)
          .maybeSingle();

        if (membershipLookupError) {
          console.error(
            "Membership lookup failed:",
            membershipLookupError,
          );

          return errorResponse(
            "Unable to load the member's library membership.",
            500,
          );
        }

        /*
         * If the requested state is already applied,
         * return success without making unnecessary
         * changes.
         */
        if (
          targetProfile.is_active === isActive &&
          (!membership ||
            membership.is_active === isActive)
        ) {
          return Response.json({
            success: true,
            user: {
              id: profileId,
              isActive,
            },
            membership: {
              id: membership?.id ?? null,
              isActive:
                membership?.is_active ??
                isActive,
            },
          });
        }

        /*
         * Supabase Auth does not expose a simple
         * "disabled" boolean. A long-duration ban
         * prevents authentication while preserving
         * the Auth account.
         *
         * Reactivation removes the ban.
         */
        const {
          data: authUserData,
          error: authError,
        } =
          await ctx.supabaseAdmin.auth.admin
            .updateUserById(
              profileId,
              {
                ban_duration: isActive
                  ? "none"
                  : "876000h",
              },
            );

        if (
          authError ||
          !authUserData.user
        ) {
          console.error(
            "Auth status update failed:",
            authError,
          );

          return errorResponse(
            authError?.message ??
              "Unable to change the account status.",
            400,
          );
        }

        /*
         * Update the profile.
         */
        const {
          error: profileUpdateError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .update({
            is_active: isActive,
          })
          .eq("id", profileId);

        if (profileUpdateError) {
          console.error(
            "Profile status update failed:",
            profileUpdateError,
          );

          /*
           * Roll Auth back if the profile update
           * failed.
           */
          const { error: authRollbackError, data: authRollbackData } =
            await ctx.supabaseAdmin.auth.admin
            .updateUserById(
              profileId,
              {
                ban_duration:
                  targetProfile.is_active
                    ? "none"
                    : "876000h",
              },
            );

          if (authRollbackError || !authRollbackData.user) {
            console.error("Auth status rollback failed:", authRollbackError);
            return errorResponse(
              "Unable to update the user profile status.",
              500,
              "Partial state remains: the Auth ban could not be restored. Review this account before retrying.",
            );
          }

          return errorResponse(
            "Unable to update the user profile status.",
            400,
          );
        }

        /*
         * Update the library membership when one
         * exists.
         */
        if (membership) {
          const {
            error: membershipUpdateError,
          } = await ctx.supabaseAdmin
            .from("members")
            .update({
              is_active: isActive,
            })
            .eq("id", membership.id);

          if (membershipUpdateError) {
            console.error(
              "Membership status update failed:",
              membershipUpdateError,
            );

            /*
             * Roll both previous changes back.
             */
            const rollbackFailures: string[] = [];
            try {
              const { error: profileRollbackError } = await ctx.supabaseAdmin
                .from("profiles")
                .update({ is_active: targetProfile.is_active })
                .eq("id", profileId);
              if (profileRollbackError) throw profileRollbackError;
            } catch (rollbackError) {
              console.error("Profile status rollback failed:", rollbackError);
              rollbackFailures.push("profile status");
            }

            try {
              const { error: authRollbackError, data: authRollbackData } =
                await ctx.supabaseAdmin.auth.admin.updateUserById(profileId, {
                  ban_duration: targetProfile.is_active ? "none" : "876000h",
                });
              if (authRollbackError || !authRollbackData.user) {
                throw authRollbackError ?? new Error("Auth account not returned");
              }
            } catch (rollbackError) {
              console.error("Auth status rollback failed:", rollbackError);
              rollbackFailures.push("Auth ban");
            }

            if (rollbackFailures.length > 0) {
              return errorResponse(
                "Unable to update the library membership status.",
                500,
                `Partial state remains: rollback failed for ${rollbackFailures.join(" and ")}. Review this account before retrying.`,
              );
            }

            return errorResponse(
              "Unable to update the library membership status.",
              400,
            );
          }
        }

        return Response.json({
          success: true,
          user: {
            id: profileId,
            isActive,
          },
          membership: {
            id: membership?.id ?? null,
            isActive:
              membership
                ? isActive
                : isActive,
          },
        });
      } catch (error) {
        console.error(
          "Manage member status error:",
          error,
        );

        return errorResponse(
          "An unexpected error occurred while changing the member status.",
          500,
        );
      }
    },
  ),
}
