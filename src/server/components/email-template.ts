const escape = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const styles = {
  container: "max-width:600px;margin:0 auto;padding:24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#333;line-height:1.6",
  header: "color:#2563eb;font-size:24px;margin-bottom:24px;border-bottom:2px solid #e5e7eb;padding-bottom:12px",
  buttonBox: "padding:16px 32px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;margin:24px 0;text-align:center",
  button: "font-family:monospace;font-size:24px;letter-spacing:4px;font-weight:bold;text-decoration:none;display:inline-block;padding:12px 24px;background-color:#2563eb;color:white;border-radius:6px",
  notice: "background-color:#fff7ed;padding:16px 32px;border-radius:8px;border:1px solid #fed7aa;margin:16px 0",
  link: "word-break:break-all;color:#2563eb;font-size:13px",
  footer: "font-size:12px;color:#64748b;margin-top:32px;text-align:center;border-top:1px solid #e5e7eb;padding-top:16px",
};

type Content = { title: string; firstName: string; intro: string; action: string; url: string; fallback?: boolean; noticeTitle: string; notices: string[] };

function layout({ title, firstName, intro, action, url, fallback, noticeTitle, notices }: Content) {
  const link = escape(url);
  return `<!DOCTYPE html>
<html>
<body>
<div style="${styles.container}">
<h1 style="${styles.header}">${title}</h1>
<p>Hello ${escape(firstName)},</p>
<p>${intro}</p>
<div style="${styles.buttonBox}"><a href="${link}" style="${styles.button}">${action}</a></div>
${fallback ? `<p>If the button doesn't work, copy and paste this link into your browser:</p>\n<p style="${styles.link}">${link}</p>\n` : ""}<p><strong>${noticeTitle}</strong></p>
<ul style="${styles.notice}">${notices.map((n) => `<li>${n}</li>`).join("")}</ul>
<p style="${styles.footer}">This is an automated message. Please do not reply to this email.</p>
</div>
</body>
</html>`;
}

export const resetPasswordEmail = (firstName: string, url: string) => layout({
  title: "Reset Your Password",
  firstName,
  intro: "You recently requested to reset your password. Click the button below to reset your password:",
  action: "Reset Password",
  url,
  noticeTitle: "Important Security Notice:",
  notices: [
    "If you did not request this password reset, please ignore this email.",
    "This link will expire in 30 minutes.",
    "We will never ask for your password via email or phone.",
  ],
});

const duration = (seconds: number) => {
  const [amount, unit] = seconds % 86400 === 0 ? [seconds / 86400, "day"] : seconds % 3600 === 0 ? [seconds / 3600, "hour"] : [Math.max(1, Math.round(seconds / 60)), "minute"];
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
};

export const verificationEmail = (firstName: string, url: string, expiresIn: number) => layout({
  title: "Verify Your Email",
  firstName,
  intro: "Thank you for creating an account! Please verify your email address by clicking the button below:",
  action: "Verify Email",
  url,
  fallback: true,
  noticeTitle: "Important Notice:",
  notices: [
    `This link will expire in ${duration(expiresIn)}.`,
    "If you did not create this account, please ignore this email.",
  ],
});
