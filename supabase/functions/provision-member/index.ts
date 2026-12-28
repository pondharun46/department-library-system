import "@supabase/functions-js/edge-runtime.d.ts";

import { withSupabase } from "@supabase/server";
import { buildInvitationLandingLink, getInvitationRedirectTo } from "../_shared/invitation-link.ts";

type MemberRole = "student" | "faculty" | "staff" | "hod" | "librarian";
type Role = MemberRole | "admin";

interface ProvisionMemberInput {
  fullName: string;
  email: string;
  role: Role;
  department: string;
  dateOfBirth: string;
  registerNumber?: string;
  year?: number;
  section?: string;
  employeeId?: string;
  rollNo?: string;
}

function parseDobToDdmmyyyy(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // YYYY-MM-DD (HTML <input type="date"> / ISO)
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const [, yyyy, mm, dd] = isoMatch;
    return `${dd}${mm}${yyyy}`;
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = /^(\d{2})[-/](\d{2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    const [, dd, mm, yyyy] = dmyMatch;
    return `${dd}${mm}${yyyy}`;
  }

  // DDMMYYYY
  const compactMatch = /^(\d{8})$/.exec(trimmed);
  if (compactMatch) {
    return compactMatch[1];
  }

  return null;
}

function errorResponse(message: string, status = 400, cleanupWarning?: string) {
  return Response.json(
    {
      error: cleanupWarning ? `${message} ${cleanupWarning}` : message,
      ...(cleanupWarning ? { partialState: true, cleanupWarning } : {}),
    },
    { status },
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

    let createdUserId: string | null = null;

    const cleanupCreatedAccount = async (): Promise<string[]> => {
      if (!createdUserId) return [];
      const failedSteps: string[] = [];

      try {
        const { error } = await ctx.supabaseAdmin.from("members").delete().eq("profile_id", createdUserId);
        if (error) throw error;
      } catch (cleanupError) {
        console.error("Provisioning member cleanup failed:", cleanupError);
        failedSteps.push("membership cleanup");
      }

      try {
        const { error } = await ctx.supabaseAdmin.from("profiles").delete().eq("id", createdUserId);
        if (error) throw error;
      } catch (cleanupError) {
        console.error("Provisioning profile cleanup failed:", cleanupError);
        failedSteps.push("profile cleanup");
      }

      try {
        const { error } = await ctx.supabaseAdmin.auth.admin.deleteUser(createdUserId);
        if (error) throw error;
      } catch (cleanupError) {
        console.error("Provisioning Auth cleanup failed:", cleanupError);
        failedSteps.push("Auth account cleanup");
      }

      return failedSteps;
    };

    const rollbackFailure = async (message: string, status: number) => {
      const failedSteps = await cleanupCreatedAccount();
      if (failedSteps.length > 0) {
        return errorResponse(
          message,
          500,
          `Partial account state may remain; cleanup failed for: ${failedSteps.join(", ")}. Review the member before retrying.`,
        );
      }
      return errorResponse(message, status);
    };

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

      if (
        callerProfile.role !== "admin" ||
        !callerProfile.is_active
      ) {
        return errorResponse(
          "Only the active Administrator can create members.",
          403,
        );
      }

      const { count: adminCount, error: adminCountError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id", {
            count: "exact",
            head: true,
          })
          .eq("role", "admin");

      if (adminCountError) {
        console.error("Admin count check failed:", adminCountError);
        return errorResponse("Unable to verify Administrator status.", 500);
      }

      if (adminCount !== 1) {
        return errorResponse(
          "System Administrator integrity check failed. Exactly one Administrator must exist.",
          409,
        );
      }

      const input = (await req.json()) as Partial<ProvisionMemberInput>;

      const fullName = input.fullName?.trim() ?? "";
      const email = input.email?.trim().toLowerCase() ?? "";
      const role = input.role;
      const department = input.department?.trim() ?? "";
      const rawDob = input.dateOfBirth.trim();
      const dobPassword = parseDobToDdmmyyyy(rawDob);
      const registerNumber = input.registerNumber?.trim() ?? "";
      const section = input.section?.trim() ?? "";
      const employeeId = input.employeeId?.trim() ?? "";
      const rollNo = input.rollNo?.trim().toUpperCase() ?? "";
      const year = input.year;

      if (!fullName) return errorResponse("Full name is required.");
      if (!email) return errorResponse("Email is required.");
      if (!role) return errorResponse("Role is required.");

      if (role === "admin") {
        return errorResponse(
          "Creating or promoting another Administrator is not allowed.",
          403,
        );
      }

      const allowedRoles: MemberRole[] = [
        "student",
        "faculty",
        "staff",
        "hod",
        "librarian",
      ];

      if (!allowedRoles.includes(role as MemberRole)) {
        return errorResponse("Invalid member role.");
      }

      if (!department) {
        return errorResponse("Department is required.");
      }

      if (!rawDob) {
        return errorResponse("Date of Birth is required.");
      }

      if (!dobPassword) {
        return errorResponse(
          "Invalid Date of Birth format (use DD-MM-YYYY or YYYY-MM-DD).",
        );
      }

      let memberCode: string;
      let membershipType: MemberRole;
      let maxBooks: number;

      if (role === "student") {
        if (!registerNumber) {
          return errorResponse("Register number is required for students.");
        }
        if (!/^[0-9]+$/.test(registerNumber)) {
          return errorResponse("Register number must contain only digits.");
        }
        if (!/^9536[0-9]{2}244[0-9]{3}@ritrjpm\.ac\.in$/.test(email)) {
          return errorResponse("Student email must match 9536YY244XXX@ritrjpm.ac.in.");
        }
        if (
          typeof year !== "number" ||
          !Number.isInteger(year) ||
          year < 1 ||
          year > 4
        ) {
          return errorResponse("Student year must be between 1 and 4.");
        }
        if (!section) {
          return errorResponse("Section is required for students.");
        }

        memberCode = registerNumber;
        membershipType = "student";
        maxBooks = 2;
      } else {
        if (!employeeId) {
          return errorResponse("Employee ID is required for this role.");
        }

        memberCode = employeeId;
        membershipType = role;
        maxBooks = 3;
      }

      const { data: existingEmailProfile, error: emailLookupError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("email", email)
          .maybeSingle();

      if (emailLookupError) {
        console.error("Existing email lookup failed:", emailLookupError);
        return errorResponse("Unable to verify whether the email address is already in use.", 500);
      }

      if (existingEmailProfile) {
        return errorResponse("That email address is already in use.", 409);
      }

      if (role === "student") {
        const { data: existingRegister, error: registerLookupError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("register_number", registerNumber)
            .eq("role", "student")
            .maybeSingle();

        if (registerLookupError) {
          console.error("Existing register-number lookup failed:", registerLookupError);
          return errorResponse("Unable to verify whether the register number is already in use.", 500);
        }

        if (existingRegister) {
          return errorResponse("That register number is already in use.", 409);
        }

        if (rollNo) {
          const { data: existingRollNo, error: rollNoLookupError } =
            await ctx.supabaseAdmin
              .from("profiles")
              .select("id")
              .eq("roll_no", rollNo)
              .eq("role", "student")
              .maybeSingle();

          if (rollNoLookupError) {
            console.error("Existing roll number lookup failed:", rollNoLookupError);
            return errorResponse("Unable to verify whether the roll number is already in use.", 500);
          }

          if (existingRollNo) {
            return errorResponse("That roll number is already in use.", 409);
          }
        }
      } else {
        const { data: existingEmployee, error: employeeLookupError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("employee_id", employeeId)
            .maybeSingle();

        if (employeeLookupError) {
          console.error("Existing employee-ID lookup failed:", employeeLookupError);
          return errorResponse("Unable to verify whether the Employee ID is already in use.", 500);
        }

        if (existingEmployee) {
          return errorResponse("That Employee ID is already in use.", 409);
        }
      }

      const { data: existingMember, error: memberLookupError } =
        await ctx.supabaseAdmin
          .from("members")
          .select("id")
          .eq("member_code", memberCode)
          .maybeSingle();

      if (memberLookupError) {
        console.error("Existing member-code lookup failed:", memberLookupError);
        return errorResponse("Unable to verify whether the member code is already in use.", 500);
      }

      if (existingMember) {
        return errorResponse("That Member ID is already in use.", 409);
      }

      let invitationRedirectTo: string | undefined;
      try {
        invitationRedirectTo = getInvitationRedirectTo();
      } catch (configurationError) {
        console.error("Invitation redirect configuration is invalid:", configurationError);
        return errorResponse(
          "The invitation redirect URL is not configured correctly. Ask the system administrator to check the Supabase Auth Site URL.",
          503,
        );
      }

      const {
        data: invitationData,
        error: invitationError,
      } = await ctx.supabaseAdmin.auth.admin.generateLink({
        type: "invite",
        email,
        options: {
          data: {
            full_name: fullName,
          },
          ...(invitationRedirectTo
            ? { redirectTo: invitationRedirectTo }
            : {}),
        },
      });

      if (
        invitationError ||
        !invitationData.user ||
        !invitationData.properties?.hashed_token
      ) {
        if (invitationData.user?.id) {
          createdUserId = invitationData.user.id;
          return await rollbackFailure(
            "Unable to prepare the account invitation. Check the email address and try again.",
            502,
          );
        }

        console.error("Auth invitation link generation failed:", invitationError);
        return errorResponse(
          "Unable to prepare the account invitation. Check the email address and try again.",
          502,
        );
      }

      const userId = invitationData.user.id;
      createdUserId = userId;
      let invitationLink: string;
      try {
        invitationLink = buildInvitationLandingLink(
          invitationRedirectTo ?? invitationData.properties.redirect_to,
          invitationData.properties.hashed_token,
        );
      } catch (linkError) {
        console.error("Unable to build the invitation landing link:", linkError);
        return await rollbackFailure(
          "Unable to prepare a safe invitation link. Check the Supabase Auth Site URL.",
          503,
        );
      }

      const { data: updatedAuthData, error: onboardingFlagError } =
        await ctx.supabaseAdmin.auth.admin.updateUserById(
          userId,
          {
            ...(dobPassword
              ? {
                  password: dobPassword,
                  email_confirm: true,
                }
              : {}),
            app_metadata: {
              ...(invitationData.user.app_metadata ?? {}),
              needs_password_setup: !dobPassword,
            },
          },
        );

      if (onboardingFlagError || !updatedAuthData.user) {
        console.error("Unable to set invitation onboarding state:", onboardingFlagError);
        return await rollbackFailure(
          "Unable to prepare the invited account. Please try again.",
          500,
        );
      }

      const { error: profileError } = await ctx.supabaseAdmin
        .from("profiles")
        .insert({
          id: userId,
          email,
          full_name: fullName,
          role,
          department,
          register_number: role === "student" ? registerNumber : null,
          employee_id: role === "student" ? null : employeeId,
          year: role === "student" ? year : null,
          section: role === "student" ? section : null,
          roll_no: role === "student" ? (rollNo || null) : null,
          is_active: true,
          provisioned_by_admin_id: callerId,
          provisioned_at: new Date().toISOString(),
        });

      if (profileError) {
        console.error("Profile creation failed:", profileError);
        return await rollbackFailure("Unable to create the user profile.", 400);
      }

      const { data: memberData, error: memberError } =
        await ctx.supabaseAdmin
          .from("members")
          .insert({
            profile_id: userId,
            member_code: memberCode,
            membership_type: membershipType,
            max_books: maxBooks,
            expiry_date: null,
            is_active: true,
            date_of_birth: rawDob || null,
          })
          .select()
          .single();

      if (memberError || !memberData) {
        console.error("Membership creation failed:", memberError);
        return await rollbackFailure("Unable to create the library membership.", 400);
      }

      return Response.json(
        {
          success: true,
          user: {
            id: userId,
            email,
            role,
          },
          membership: {
            id: memberData.id,
            memberCode,
            membershipType,
            maxBooks,
            isActive: true,
          },
          invitationLink,
        },
        { status: 201 },
      );
    } catch (error) {
      console.error("Provision member error:", error);

      if (createdUserId) {
        return await rollbackFailure(
          "An unexpected error occurred while creating the member.",
          500,
        );
      }

      return errorResponse("An unexpected error occurred while creating the member.", 500);
    }
  }),
};
