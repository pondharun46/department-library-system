export interface InvitationEmailConfig {
  resendApiKey: string;
  fromEmail: string;
  appBaseUrl: string;
}

export function getInvitationEmailConfig(): InvitationEmailConfig {
  const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim() ?? "";
  const fromEmail = Deno.env.get("INVITE_FROM_EMAIL")?.trim() ?? "";
  const configuredBaseUrl = Deno.env.get("APP_BASE_URL")?.trim() ?? "";

  const missing: string[] = [];
  if (!resendApiKey) missing.push("RESEND_API_KEY");
  if (!fromEmail) missing.push("INVITE_FROM_EMAIL");
  if (!configuredBaseUrl) missing.push("APP_BASE_URL");

  if (missing.length > 0) {
    throw new Error(
      `Invitation email is not configured. Missing Edge Function secrets: ${missing.join(", ")}.`,
    );
  }

  let appUrl: URL;
  try {
    appUrl = new URL(configuredBaseUrl);
  } catch {
    throw new Error("APP_BASE_URL must be a valid application URL.");
  }

  const isLocalDevelopment =
    appUrl.hostname === "localhost" ||
    appUrl.hostname === "127.0.0.1";

  if (
    appUrl.protocol !== "https:" &&
    !(isLocalDevelopment && appUrl.protocol === "http:")
  ) {
    throw new Error("APP_BASE_URL must use HTTPS outside local development.");
  }

  if (
    appUrl.username ||
    appUrl.password ||
    appUrl.search ||
    appUrl.hash
  ) {
    throw new Error(
      "APP_BASE_URL must contain only the application origin, without credentials, query parameters, or fragments.",
    );
  }

  return {
    resendApiKey,
    fromEmail,
    appBaseUrl: `${appUrl.origin}/`,
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function sendInvitationEmail({
  config,
  to,
  fullName,
  actionLink,
  idempotencyKey,
}: {
  config: InvitationEmailConfig;
  to: string;
  fullName: string;
  actionLink: string;
  idempotencyKey: string;
}): Promise<string> {
  const safeName = escapeHtml(fullName);
  const safeActionLink = escapeHtml(actionLink);

  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.6;color:#172033;max-width:560px;margin:0 auto;padding:24px">
      <h2 style="color:#17324d">Your library account is ready</h2>
      <p>Hello ${safeName},</p>
      <p>An account has been created for you in the Department Library System.</p>
      <p>Use the secure invitation link below to verify your email address and choose your own password.</p>
      <p style="margin:28px 0">
        <a href="${safeActionLink}" style="background:#17324d;color:#fff;text-decoration:none;padding:12px 20px;border-radius:6px;display:inline-block">Accept invitation</a>
      </p>
      <p>This link is single-use. Do not forward it to anyone. If you were not expecting this invitation, contact your library administrator.</p>
      <p style="font-size:12px;color:#667085">Department Library System</p>
    </div>
  `;

  const text = [
    `Hello ${fullName},`,
    "",
    "An account has been created for you in the Department Library System.",
    "Use this single-use invitation link to verify your email address and choose your own password:",
    actionLink,
    "",
    "Do not forward this link. If you were not expecting this invitation, contact your library administrator.",
    "",
    "Department Library System",
  ].join("\n");

  const requestBody = JSON.stringify({
    from: config.fromEmail,
    to: [to],
    subject: "Your Department Library System invitation",
    html,
    text,
  });

  let response: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.resendApiKey}`,
          "Content-Type": "application/json",
          "User-Agent": "department-library-system/1.0",
          "Idempotency-Key": idempotencyKey,
        },
        body: requestBody,
        signal: AbortSignal.timeout(15000),
      });
    } catch (error) {
      if (attempt === 0) continue;
      console.error("Invitation email provider request failed after retry.", error);
      throw new Error(
        "The invitation email provider could not be reached. No account was left half-created; retry the member invitation.",
      );
    }

    if (response.ok) break;

    const retryableStatus =
      response.status === 408 ||
      response.status === 429 ||
      response.status >= 500;

    if (attempt === 0 && retryableStatus) continue;

    console.error("Invitation email provider rejected the message.", {
      status: response.status,
    });
    throw new Error(
      `Invitation email provider returned HTTP ${response.status}. Check the Resend sender domain and API key.`,
    );
  }

  if (!response?.ok) {
    throw new Error("Invitation email could not be queued.");
  }

  const result = await response.json() as { id?: unknown };
  if (typeof result.id !== "string" || result.id.length === 0) {
    throw new Error("Invitation email provider returned an invalid response.");
  }

  return result.id;
}
