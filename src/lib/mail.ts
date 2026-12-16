import "server-only";

type Mail = { to: string; subject: string; html: string; text: string };

/**
 * აგზავნის წერილს Resend-ის API-ით, თუ RESEND_API_KEY მითითებულია.
 * წინააღმდეგ შემთხვევაში წერილს ბეჭდავს სერვერის ლოგში (განვითარებისას / პირველი გაშვებისას).
 */
export async function sendMail(mail: Mail): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM ?? "შესყიდვების ასისტენტი <onboarding@resend.dev>";
  if (!key) {
    console.log(`[mail:dev] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [mail.to], subject: mail.subject, html: mail.html, text: mail.text }),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend error ${res.status}: ${body.slice(0, 300)}`);
  }
}
