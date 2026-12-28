import "@supabase/functions-js/edge-runtime.d.ts";
import { withSupabase } from "@supabase/server";
import { buildInvitationLandingLink, getInvitationRedirectTo } from "../_shared/invitation-link.ts";

const STUDENT_EMAIL_REGEX =
  /^9536[0-9]{2}244[0-9]{3}@ritrjpm\.ac\.in$/;

const MAX_BATCH_SIZE = 25;

interface BulkStudentInput {
  fullName?: unknown;
  email?: unknown;
  registerNumber?: unknown;
  department?: unknown;
  year?: unknown;
  section?: unknown;
  dateOfBirth: unknown;
  rollNo?: unknown;
}

interface ValidatedStudent {
  fullName: string;
  email: string;
  registerNumber: string;
  department: string;
  year: number;
  section: string;
  dateOfBirth: string | null;
  dobPassword: string | null;
  rollNo: string;
}

interface BulkStudentImportRowResult {
  rowNumber: number;
  success: boolean;
  fullName: string;
  email: string;
  registerNumber: string;
  userId?: string;
  memberId?: string;
  invitationLink?: string;
  cleanupStatus?: "rolled_back" | "cleanup_warning";
  cleanupWarning?: string;
  error?: string;
}

interface RollbackResult {
  complete: boolean;
  failedSteps: string[];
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

async function rollbackProvisionedStudent(
  supabaseAdmin: {
    from: (table: string) => {
      delete: () => {
        eq: (
          column: string,
          value: string,
        ) => PromiseLike<{ error: { message: string } | null }>;
      };
    };
    auth: {
      admin: {
        deleteUser: (
          id: string,
        ) => PromiseLike<{ error: { message: string } | null }>;
      };
    };
  },
  rowNumber: number,
  ids: {
    memberId: string | null;
    profileId: string | null;
    userId: string | null;
  },
): Promise<RollbackResult> {
  const failedSteps: string[] = [];

  if (ids.memberId || ids.profileId) {
    try {
      const { error: memberDeleteError } = ids.memberId
        ? await supabaseAdmin
            .from("members")
            .delete()
            .eq("id", ids.memberId)
        : await supabaseAdmin
            .from("members")
            .delete()
            .eq("profile_id", ids.profileId as string);

      if (memberDeleteError) {
        console.error(
          `Row ${rowNumber}: member rollback failed:`,
          memberDeleteError.message,
        );
        failedSteps.push("member");
      }
    } catch (cleanupError) {
      console.error(
        `Row ${rowNumber}: member rollback threw:`,
        cleanupError instanceof Error
          ? cleanupError.message
          : "Unknown error",
      );
      failedSteps.push("member");
    }
  }

  if (ids.profileId) {
    try {
      const { error: profileDeleteError } = await supabaseAdmin
        .from("profiles")
        .delete()
        .eq("id", ids.profileId);

      if (profileDeleteError) {
        console.error(
          `Row ${rowNumber}: profile rollback failed:`,
          profileDeleteError.message,
        );
        failedSteps.push("profile");
      }
    } catch (cleanupError) {
      console.error(
        `Row ${rowNumber}: profile rollback threw:`,
        cleanupError instanceof Error
          ? cleanupError.message
          : "Unknown error",
      );
      failedSteps.push("profile");
    }
  }

  if (ids.userId) {
    try {
      const { error: authDeleteError } =
        await supabaseAdmin.auth.admin.deleteUser(ids.userId);

      if (authDeleteError) {
        console.error(
          `Row ${rowNumber}: Auth user rollback failed:`,
          authDeleteError.message,
        );
        failedSteps.push("auth");
      }
    } catch (cleanupError) {
      console.error(
        `Row ${rowNumber}: Auth user rollback threw:`,
        cleanupError instanceof Error
          ? cleanupError.message
          : "Unknown error",
      );
      failedSteps.push("auth");
    }
  }

  return {
    complete: failedSteps.length === 0,
    failedSteps,
  };
}

function errorResponse(
  message: string,
  status = 400,
) {
  return Response.json(
    { error: message },
    { status },
  );
}

function cleanString(value: unknown): string {
  return typeof value === "string"
    ? value.trim()
    : "";
}

function validateStudent(
  input: BulkStudentInput,
  rowNumber: number,
): {
  student?: ValidatedStudent;
  errors: string[];
} {
  const errors: string[] = [];

  const fullName = cleanString(input.fullName);
  const email = cleanString(input.email).toLowerCase();
  const registerNumber = cleanString(input.registerNumber);
  const department = cleanString(input.department);
  const section = cleanString(input.section);
  const rollNo = cleanString(input.rollNo).toUpperCase();
  const rawDob = cleanString(input.dateOfBirth);
  const dobPassword = rawDob ? parseDobToDdmmyyyy(rawDob) : null;

  const yearValue =
    typeof input.year === "number"
      ? input.year
      : Number(cleanString(input.year));

  if (!fullName) errors.push(`Row ${rowNumber}: Full name is required.`);
  if (!email) {
    errors.push(`Row ${rowNumber}: College email is required.`);
  } else if (!STUDENT_EMAIL_REGEX.test(email)) {
    errors.push(`Row ${rowNumber}: Invalid student email format.`);
  }
  if (!registerNumber) {
    errors.push(`Row ${rowNumber}: Register number is required.`);
  } else if (!/^\d+$/.test(registerNumber)) {
    errors.push(`Row ${rowNumber}: Register number must contain digits only.`);
  }
  if (!department) errors.push(`Row ${rowNumber}: Department is required.`);
  if (!Number.isInteger(yearValue) || yearValue < 1 || yearValue > 4) {
    errors.push(`Row ${rowNumber}: Year must be between 1 and 4.`);
  }
  if (!section) errors.push(`Row ${rowNumber}: Section is required.`);
  if (!rawDob) {
    errors.push(`Row ${rowNumber}: Date of Birth is required.`);
  } else if (!dobPassword) {
    errors.push(`Row ${rowNumber}: Invalid Date of Birth format (use DD-MM-YYYY or YYYY-MM-DD).`);
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    student: {
      fullName,
      email,
      registerNumber,
      department,
      year: yearValue,
      section,
      dateOfBirth: rawDob || null,
      dobPassword,
      rollNo,
    },
    errors: [],
  };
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
        const {
          data: callerProfile,
          error: callerProfileError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select("id, role, is_active")
          .eq("id", callerId)
          .single();

        if (callerProfileError || !callerProfile) {
          return errorResponse("Administrator profile not found.", 403);
        }

        if (callerProfile.role !== "admin" || !callerProfile.is_active) {
          return errorResponse(
            "Only the active Administrator can import students.",
            403,
          );
        }

        const {
          count: adminCount,
          error: adminCountError,
        } = await ctx.supabaseAdmin
          .from("profiles")
          .select("id", { count: "exact", head: true })
          .eq("role", "admin");

        if (adminCountError) {
          console.error("Administrator count check failed:", adminCountError);
          return errorResponse("Unable to verify Administrator status.", 500);
        }

        if (adminCount !== 1) {
          return errorResponse(
            "System Administrator integrity check failed. Exactly one Administrator must exist.",
            409,
          );
        }

        let body: { students?: unknown };
        try {
          body = await req.json();
        } catch {
          return errorResponse("Invalid JSON request.");
        }

        if (!Array.isArray(body.students)) {
          return errorResponse("The students field must be an array.");
        }
        if (body.students.length === 0) {
          return errorResponse("At least one student row is required.", 400);
        }
        if (body.students.length > MAX_BATCH_SIZE) {
          return errorResponse(
            `A maximum of ${MAX_BATCH_SIZE} students can be imported per request. Split larger imports into smaller batches.`,
            400,
          );
        }

        const validatedStudents: ValidatedStudent[] = [];
        const validationResults: BulkStudentImportRowResult[] = [];
        const seenEmails = new Set<string>();
        const seenRegisterNumbers = new Set<string>();
        const seenRollNos = new Set<string>();

        for (let index = 0; index < body.students.length; index += 1) {
          const rowNumber = index + 2;
          const input = body.students[index];
          const { student, errors } = validateStudent(
            input && typeof input === "object"
              ? (input as BulkStudentInput)
              : {},
            rowNumber,
          );

          const rowErrors = [...errors];

          if (student) {
            if (seenEmails.has(student.email)) {
              rowErrors.push(`Row ${rowNumber}: Duplicate email in this import.`);
            }
            if (seenRegisterNumbers.has(student.registerNumber)) {
              rowErrors.push(`Row ${rowNumber}: Duplicate register number in this import.`);
            }
            if (student.rollNo && seenRollNos.has(student.rollNo)) {
              rowErrors.push(`Row ${rowNumber}: Duplicate roll number in this import.`);
            }
            seenEmails.add(student.email);
            seenRegisterNumbers.add(student.registerNumber);
            if (student.rollNo) {
              seenRollNos.add(student.rollNo);
            }
          }

          if (rowErrors.length > 0) {
            validationResults.push({
              rowNumber,
              success: false,
              fullName: student?.fullName ?? cleanString((input as BulkStudentInput)?.fullName),
              email: student?.email ?? cleanString((input as BulkStudentInput)?.email).toLowerCase(),
              registerNumber: student?.registerNumber ?? cleanString((input as BulkStudentInput)?.registerNumber),
              error: rowErrors.join(" "),
            });
          } else if (student) {
            validatedStudents.push(student);
          }
        }

        if (validationResults.length > 0) {
          return Response.json({
            success: false,
            totalRows: body.students.length,
            successCount: 0,
            failureCount: validationResults.length,
            results: validationResults,
            error: "Import validation failed. No student accounts were created.",
          });
        }

        const emails = validatedStudents.map((s) => s.email);
        const registerNumbers = validatedStudents.map((s) => s.registerNumber);
        const normalizedEmailFilter = emails.map((email) => `email.ilike.${email}`).join(",");

        const { data: existingEmailProfiles, error: existingEmailError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id, email, register_number")
            .or(normalizedEmailFilter);

        if (existingEmailError) {
          console.error("Existing email check failed:", existingEmailError.message);
          return errorResponse("Unable to check existing student accounts.", 500);
        }

        if (existingEmailProfiles && existingEmailProfiles.length > 0) {
          const existingEmails = new Set(
            existingEmailProfiles.map((p) => p.email.trim().toLowerCase()),
          );
          return errorResponse(
            `Import rejected because one or more college emails already exist: ${emails
              .filter((e) => existingEmails.has(e))
              .join(", ")}`,
            409,
          );
        }

        const { data: existingRegisterProfiles, error: existingRegisterError } =
          await ctx.supabaseAdmin
            .from("profiles")
            .select("id, email, register_number")
            .in("register_number", registerNumbers);

        if (existingRegisterError) {
          console.error("Existing register check failed:", existingRegisterError.message);
          return errorResponse("Unable to check existing register numbers.", 500);
        }

        if (existingRegisterProfiles && existingRegisterProfiles.length > 0) {
          const existingRegisters = new Set(
            existingRegisterProfiles
              .map((p) => p.register_number?.trim() ?? null)
              .filter((v): v is string => typeof v === "string" && v.length > 0),
          );
          return errorResponse(
            `Import rejected because one or more register numbers already exist: ${registerNumbers
              .filter((r) => existingRegisters.has(r))
              .join(", ")}`,
            409,
          );
        }

        const { data: existingMemberRecords, error: existingMemberError } =
          await ctx.supabaseAdmin
            .from("members")
            .select("id, member_code")
            .in("member_code", registerNumbers);

        if (existingMemberError) {
          console.error("Existing member code check failed:", existingMemberError.message);
          return errorResponse("Unable to check existing library Member IDs.", 500);
        }

        if (existingMemberRecords && existingMemberRecords.length > 0) {
          const existingMemberCodes = new Set(
            existingMemberRecords
              .map((m) => (typeof m.member_code === "string" ? m.member_code.trim() : null))
              .filter((v): v is string => typeof v === "string" && v.length > 0),
          );
          return errorResponse(
            `Import rejected because one or more Member IDs already exist: ${registerNumbers
              .filter((r) => existingMemberCodes.has(r))
              .join(", ")}`,
            409,
          );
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

        const results: BulkStudentImportRowResult[] = [];

        for (let index = 0; index < validatedStudents.length; index += 1) {
          const student = validatedStudents[index];
          const rowNumber = index + 2;

          let createdUserId: string | null = null;
          let createdProfileId: string | null = null;
          let createdMemberId: string | null = null;

          try {
            const { data: invitationData, error: invitationError } =
              await ctx.supabaseAdmin.auth.admin.generateLink({
                type: "invite",
                email: student.email,
                options: {
                  data: { full_name: student.fullName },
                  ...(invitationRedirectTo ? { redirectTo: invitationRedirectTo } : {}),
                },
              });

            if (
              invitationError ||
              !invitationData?.user ||
              !invitationData.properties?.hashed_token
            ) {
              if (invitationData?.user?.id) {
                createdUserId = invitationData.user.id;
              }
              throw new Error(
                "Unable to prepare the account invitation. Check the email address and try again.",
              );
            }

            createdUserId = invitationData.user.id;
            const invitationLink = buildInvitationLandingLink(
              invitationRedirectTo ?? invitationData.properties.redirect_to,
              invitationData.properties.hashed_token,
            );

            const { data: updatedAuthData, error: onboardingFlagError } =
              await ctx.supabaseAdmin.auth.admin.updateUserById(
                createdUserId,
                {
                  ...(student.dobPassword
                    ? {
                        password: student.dobPassword,
                        email_confirm: true,
                      }
                    : {}),
                  app_metadata: {
                    ...(invitationData.user.app_metadata ?? {}),
                    needs_password_setup: !student.dobPassword,
                  },
                },
              );

            if (onboardingFlagError || !updatedAuthData.user) {
              throw new Error(
                "Unable to prepare the invited account. Please retry this row.",
              );
            }

            const { data: profileData, error: profileError } =
              await ctx.supabaseAdmin
                .from("profiles")
                .insert({
                  id: createdUserId,
                  full_name: student.fullName,
                  email: student.email,
                  department: student.department,
                  role: "student",
                  register_number: student.registerNumber,
                  year: student.year,
                  section: student.section,
                  roll_no: student.rollNo || null,
                  is_active: true,
                  provisioned_by_admin_id: callerId,
                  provisioned_at: new Date().toISOString(),
                })
                .select("id")
                .single();

            if (profileError || !profileData) {
              throw new Error(
                profileError?.message ?? "Unable to create student profile.",
              );
            }

            createdProfileId = profileData.id;

            const { data: memberData, error: memberError } =
              await ctx.supabaseAdmin
                .from("members")
                .insert({
                  profile_id: createdProfileId,
                  member_code: student.registerNumber,
                  membership_type: "student",
                  max_books: 2,
                  is_active: true,
                  expiry_date: null,
                  date_of_birth: student.dateOfBirth,
                })
                .select("id")
                .single();

            if (memberError || !memberData) {
              throw new Error(
                memberError?.message ?? "Unable to create library membership.",
              );
            }

            createdMemberId = memberData.id;

            results.push({
              rowNumber,
              success: true,
              fullName: student.fullName,
              email: student.email,
              registerNumber: student.registerNumber,
              userId: createdUserId,
              memberId: memberData.id,
              invitationLink,
            });
          } catch (cause) {
            const errorMessage =
              cause instanceof Error ? cause.message : "Unable to create student.";

            console.error(`Bulk import failed for row ${rowNumber}: ${errorMessage}`);

            const rollback = await rollbackProvisionedStudent(
              ctx.supabaseAdmin,
              rowNumber,
              {
                memberId: createdMemberId,
                profileId: createdProfileId,
                userId: createdUserId,
              },
            );

            const cleanupWarning = rollback.complete
              ? undefined
              : `Cleanup incomplete for ${rollback.failedSteps.join(", ")}. Administrator verification is required before retrying this student.`;

            results.push({
              rowNumber,
              success: false,
              fullName: student.fullName,
              email: student.email,
              registerNumber: student.registerNumber,
              cleanupStatus: rollback.complete ? "rolled_back" : "cleanup_warning",
              ...(cleanupWarning ? { cleanupWarning } : {}),
              error: cleanupWarning
                ? `${errorMessage} (${cleanupWarning})`
                : errorMessage,
            });
          }
        }

        const successCount = results.filter((r) => r.success).length;
        const failureCount = results.filter((r) => !r.success).length;

        return Response.json({
          success: failureCount === 0,
          totalRows: validatedStudents.length,
          successCount,
          failureCount,
          results,
        });
      } catch (error) {
        console.error("Bulk student import error:", error);
        return errorResponse(
          "An unexpected error occurred during bulk student import.",
          500,
        );
      }
    },
  ),
};