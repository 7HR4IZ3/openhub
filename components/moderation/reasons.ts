import type { ReportReason } from "@/convex/schema";

export const REASON_LABELS: Record<ReportReason, string> = {
  spam: "Spam",
  harassment: "Harassment or abuse",
  private_code: "Private or leaked code",
  impersonation: "Impersonation",
  other: "Something else",
};

/** In the order the report dialog lists them. */
export const REASONS = Object.keys(REASON_LABELS) as ReportReason[];
