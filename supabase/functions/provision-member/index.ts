import "@supabase/functions-js/edge-runtime.d.ts";

import { withSupabase } from "@supabase/server";

type Role = "student" | "faculty" | "staff" | "hod" | "librarian";

interface ProvisionMemberInput {
  fullName: string;
  email: string;
  role: Role;
  department: string;
  registerNumber?: string;
  year?: number;
  section?: string;
  employeeId?: string;
}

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
      // Verify that the caller is the active Administrator.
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
          403
        );
      }

      // Exactly one Administrator must exist.
      const { count: adminCount, error: adminCountError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id", {
            count: "exact",
            head: true,
          })
          .eq("role", "admin");

      if (adminCountError) {
        console.error(
          "Admin count check failed:",
          adminCountError
        );

        return errorResponse(
          "Unable to verify Administrator status.",
          500
        );
      }

      if (adminCount !== 1) {
        return errorResponse(
          "System Administrator integrity check failed. Exactly one Administrator must exist.",
          409
        );
      }

      const input =
        (await req.json()) as Partial<ProvisionMemberInput>;

      const fullName = input.fullName?.trim() ?? "";
      const email = input.email?.trim().toLowerCase() ?? "";
      const role = input.role;
      const department = input.department?.trim() ?? "";
      const registerNumber =
        input.registerNumber?.trim() ?? "";
      const section = input.section?.trim() ?? "";
      const employeeId =
        input.employeeId?.trim() ?? "";
      const year = input.year;

      // Basic validation.
      if (!fullName) {
        return errorResponse("Full name is required.");
      }

      if (!email) {
        return errorResponse("Email is required.");
      }

      if (!role) {
        return errorResponse("Role is required.");
      }

      // Administrator creation is never allowed.
      if (role === "admin") {
        return errorResponse(
          "Creating or promoting another Administrator is not allowed.",
          403
        );
      }

      const allowedRoles: Role[] = [
        "student",
        "faculty",
        "staff",
        "hod",
        "librarian",
      ];

      if (!allowedRoles.includes(role as Role)) {
        return errorResponse("Invalid member role.");
      }

      if (!department) {
        return errorResponse("Department is required.");
      }

      let memberCode: string;
      let membershipType: Role;
      let maxBooks: number;

      if (role === "student") {
        if (!registerNumber) {
          return errorResponse(
            "Register number is required for students."
          );
        }

        if (!/^[0-9]+$/.test(registerNumber)) {
          return errorResponse(
            "Register number must contain only digits."
          );
        }

        if (
          !/^9536[0-9]{2}244[0-9]{3}@ritrjpm\.ac\.in$/.test(
            email
          )
        ) {
          return errorResponse(
            "Student email must match 9536YY244XXX@ritrjpm.ac.in."
          );
        }

        if (
          typeof year !== "number" ||
          !Number.isInteger(year) ||
          year < 1 ||
          year > 4
        ) {
          return errorResponse(
            "Student year must be between 1 and 4."
          );
        }

        if (!section) {
          return errorResponse(
            "Section is required for students."
          );
        }

        memberCode = registerNumber;
        membershipType = "student";
        maxBooks = 2;
      } else {
        if (!employeeId) {
          return errorResponse(
            "Employee ID is required for this role."
          );
        }

        memberCode = employeeId;
        membershipType = role;
        maxBooks = 3;
      }

      // Check duplicate email in profiles.
      const { data: existingEmailProfile } =
        await ctx.supabaseAdmin
          .from("profiles")
          .select("id")
          .eq("email", email)
          .maybeSingle();

      if (existingEmailProfile) {
        return errorResponse(
          "That email address is already in use.",
          409
        );
      }

      // Check duplicate student register number.
      if (role === "student") {
        const { data: existingRegister } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("register_number", registerNumber)
            .eq("role", "student")
            .maybeSingle();

        if (existingRegister) {
          return errorResponse(
            "That register number is already in use.",
            409
          );
        }
      } else {
        // Check duplicate employee ID.
        const { data: existingEmployee } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id")
            .eq("employee_id", employeeId)
            .maybeSingle();

        if (existingEmployee) {
          return errorResponse(
            "That Employee ID is already in use.",
            409
          );
        }
      }

      // Check duplicate library Member ID.
      const { data: existingMember } =
        await ctx.supabaseAdmin
          .from("members")
          .select("id")
          .eq("member_code", memberCode)
          .maybeSingle();

      if (existingMember) {
        return errorResponse(
          "That Member ID is already in use.",
          409
        );
      }

      // Required initial passwords.
      const initialPassword =
        role === "student" ? "123" : "321";

      // Create the Supabase Auth account.
      const { data: authData, error: authError } =
        await ctx.supabaseAdmin.auth.admin.createUser({
          email,
          password: initialPassword,
          email_confirm: true,
          user_metadata: {
            full_name: fullName,
          },
        });

      if (authError || !authData.user) {
        console.error(
          "Auth user creation failed:",
          authError
        );

        return errorResponse(
          authError?.message ??
            "Unable to create the user account.",
          400
        );
      }

      const userId = authData.user.id;

      // Create the profile.
      //
      // IMPORTANT:
      // provisioned_by_admin_id records which Administrator
      // created this account.
      //
      // provisioned_at records when the account was provisioned.
      const { error: profileError } =
        await ctx.supabaseAdmin
          .from("profiles")
          .insert({
            id: userId,
            email,
            full_name: fullName,
            role,
            department,

            register_number:
              role === "student"
                ? registerNumber
                : null,

            employee_id:
              role === "student"
                ? null
                : employeeId,

            year:
              role === "student"
                ? year
                : null,

            section:
              role === "student"
                ? section
                : null,

            is_active: true,

            // Administrator provenance.
            provisioned_by_admin_id: callerId,
            provisioned_at: new Date().toISOString(),
          });

      if (profileError) {
        console.error(
          "Profile creation failed:",
          profileError
        );

        // Roll back the Auth account if profile creation fails.
        await ctx.supabaseAdmin.auth.admin.deleteUser(
          userId
        );

        return errorResponse(
          "Unable to create the user profile.",
          400
        );
      }

      // Create the library membership.
      const { data: memberData, error: memberError } =
        await ctx.supabaseAdmin
          .from("members")
          .insert({
            profile_id: userId,
            member_code: memberCode,
            membership_type: membershipType,
            max_books: maxBooks,
            membership_date: new Date()
              .toISOString()
              .slice(0, 10),
            expiry_date: null,
            is_active: true,
          })
          .select()
          .single();

      if (memberError) {
        console.error(
          "Membership creation failed:",
          memberError
        );

        // Roll back profile and Auth account.
        await ctx.supabaseAdmin
          .from("profiles")
          .delete()
          .eq("id", userId);

        await ctx.supabaseAdmin.auth.admin.deleteUser(
          userId
        );

        return errorResponse(
          "Unable to create the library membership.",
          400
        );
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

          initialPassword,
        },
        { status: 201 }
      );
    } catch (error) {
      console.error(
        "Provision member error:",
        error
      );

      return errorResponse(
        "An unexpected error occurred while creating the member.",
        500
      );
    }
  }),
};