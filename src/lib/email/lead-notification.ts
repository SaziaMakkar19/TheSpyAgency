/**
 * New-lead notification to the owning agent, via Resend (HTTPS API).
 *
 * This is the ONLY transactional mail path at MVP — it does NOT revive the
 * disarmed SMTP route (send.ts stays cold; no marketing mail, ever).
 *
 * Discipline: this function NEVER throws. It runs inside `after()` in the
 * lead route, so a notification failure must never fail or delay the POST
 * that recorded the lead. Two kill layers, checked in order:
 *   1. site_settings.lead_email_enabled (Session 4.7) — an admin can
 *      silence ALL outbound lead email from /leads without touching env.
 *   2. RESEND_API_KEY absent — the deepest backstop.
 * The leads inbox remains the source of truth either way.
 */
import { Resend } from "resend";
import { lookupListing } from "@/lib/bridge/client";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isLeadEmailEnabledCached } from "@/lib/site-settings";

const FROM = "The Spy Agency | New Lead <leads@thespyagency.com>";
const INBOX_URL = "https://thespyagency.com/leads";

export async function notifyAgentNewLead(opts: {
  /** landing_links.user_id of the link that captured the lead. */
  ownerUserId: string;
  listingNo: string;
  visitorName: string;
  visitorEmail: string;
  /** The parsed instant the visitor picked. */
  requestedAt: Date;
  note: string | null;
}): Promise<void> {
  // Kill switch first (Session 4.7): an admin "off" wins even when a
  // Resend key is configured.
  if (!(await isLeadEmailEnabledCached())) {
    console.log("lead email disabled by admin");
    return;
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.log("lead email disarmed: RESEND_API_KEY absent — lead recorded, no email sent");
    return;
  }

  try {
    const supabase = getSupabaseAdmin();
    if (!supabase) {
      console.error("lead email skipped: service-role client unavailable");
      return;
    }

    // profiles has no email column — auth.users is the only source.
    const { data, error } = await supabase.auth.admin.getUserById(opts.ownerUserId);
    const to = data?.user?.email;
    if (error || !to) {
      console.error("lead email skipped: owner email unresolvable", error);
      return;
    }

    let addressLine: string | null = null;
    try {
      const brief = await lookupListing(opts.listingNo);
      addressLine = brief.city ? `${brief.address}, ${brief.city}` : brief.address;
    } catch {
      // Bridge unreachable / listing gone: send without the address rather
      // than skip the notification (no-slop: omit, never invent).
    }

    // The visitor picked a wall time; the route parsed it as server-local,
    // so formatting server-local here reproduces what they asked for.
    const when = opts.requestedAt.toLocaleString("en-CA", {
      dateStyle: "medium",
      timeStyle: "short",
    });

    // Remove '#' in all occurrences
    const listing = addressLine
      ? `MLS® ${opts.listingNo} — ${addressLine}`
      : `MLS® ${opts.listingNo}`;
    const noteLine = opts.note ? opts.note : "—";

    const subject = addressLine
      ? `Showing request — ${opts.listingNo} | ${addressLine}`
      : `Showing request — ${opts.listingNo}`;

    const text = [
      `New showing request on the wire.`,
      ``,
      `Visitor: ${opts.visitorName} <${opts.visitorEmail}>`,
      `Listing: ${listing}`,
      `Requested: ${when}`,
      `Note: ${noteLine}`,
      ``,
      `Open your inbox: ${INBOX_URL}`,
      ``,
      `Hit Reply in your mail client to respond to the Client directly.`,
      ``,
      `— The Spy Agency`,
    ].join("\n");

    const esc = (s: string) =>
      s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

    // Email layout: outer background white (#ffffff), inner message card dark black (#0b0f17)
    // with blue-purple border outline (#6366f1).
    const html = `
      <div style="margin:0;padding:24px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;">
        <div style="max-width:480px;margin:0 auto;background:#0b0f17;border:1px solid #6366f1;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.15);">
          <div style="padding:20px 24px;border-bottom:1px solid #1e293b;">
            <div style="color:#a78bfa;font-size:10px;letter-spacing:3px;font-weight:bold;">THE SPY AGENCY · NEW LEAD</div>
            <div style="color:#ffffff;font-size:16px;font-weight:bold;margin-top:4px;">Showing request — MLS® ${esc(opts.listingNo)}</div>
          </div>
          <div style="padding:20px 24px;color:#e2e8f0;font-size:14px;line-height:1.6;">
            <p style="margin:0 0 12px;"><strong style="color:#ffffff;">${esc(opts.visitorName)}</strong> &lt;${esc(opts.visitorEmail)}&gt; requested a showing.</p>
            <table style="border-collapse:collapse;font-size:13px;color:#cbd5e1;width:100%;">
              <tr><td style="padding:4px 12px 4px 0;color:#94a3b8;white-space:nowrap;width:70px;">Listing</td><td style="padding:4px 0;">${esc(listing)}</td></tr>
              <tr><td style="padding:4px 12px 4px 0;color:#94a3b8;white-space:nowrap;">Requested</td><td style="padding:4px 0;">${esc(when)}</td></tr>
              <tr><td style="padding:4px 12px 4px 0;color:#94a3b8;vertical-align:top;white-space:nowrap;">Note</td><td style="padding:4px 0;">${esc(noteLine)}</td></tr>
            </table>
            <p style="margin:20px 0 0;">
              <a href="${INBOX_URL}" style="display:inline-block;padding:10px 20px;background:linear-gradient(90deg,#8b5cf6,#6366f1);color:#ffffff;font-weight:bold;font-size:13px;border-radius:8px;text-decoration:none;">Open your inbox</a>
            </p>
            <p style="margin:16px 0 0;font-size:12px;color:#64748b;">Hit Reply in your mail client to respond to the Client directly.</p>
          </div>
        </div>
      </div>`;

    const resend = new Resend(apiKey);
    const { error: sendError } = await resend.emails.send({
      from: FROM,
      to,
      replyTo: opts.visitorEmail,
      subject,
      text,
      html,
    });
    if (sendError) console.error("lead email send failed:", sendError);
  } catch (e) {
    console.error("lead notification failed:", e);
  }
}
