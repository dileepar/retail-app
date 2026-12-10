const num = (v: string | undefined, d: number) => (v ? Number(v) : d);
export const config = {
  appUrl: process.env.APP_URL ?? "http://localhost:3100",
  storeName: process.env.STORE_NAME ?? "Northfield Peripherals",
  locale: process.env.STORE_LOCALE ?? "en-US",
  currency: process.env.STORE_CURRENCY ?? "USD",
  country: process.env.STORE_COUNTRY ?? "US",
  reservationMinutes: num(process.env.RESERVATION_MINUTES, 30),
  returnWindowDays: num(process.env.RETURN_WINDOW_DAYS, 30),
  reviewThreshold: num(process.env.REVIEW_THRESHOLD, 50000),
  refundDualApproval: num(process.env.REFUND_DUAL_APPROVAL, 10000),
  webhookSecret: process.env.WEBHOOK_SECRET ?? "",
  // Safe by default: both switches must be turned off or on explicitly.
  staffMfaRequired: process.env.STAFF_MFA_REQUIRED !== "false",
  allowSandbox: process.env.ALLOW_SANDBOX_PAYMENTS === "true",
  smtpUrl: process.env.SMTP_URL ?? "",
  mailFrom: process.env.MAIL_FROM ?? "shop@example.com",
};
