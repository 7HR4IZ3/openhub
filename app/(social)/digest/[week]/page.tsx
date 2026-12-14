import type { Metadata } from "next";
import { DigestView } from "@/components/digest/digest-view";

export const metadata: Metadata = { title: "Your week" };

export default async function DigestPage({ params }: { params: Promise<{ week: string }> }) {
  const { week } = await params;
  return <DigestView week={week} />;
}
