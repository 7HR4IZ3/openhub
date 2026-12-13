import type { Metadata } from "next";
import { ProfileSettings } from "@/components/settings/profile-settings";

export const metadata: Metadata = { title: "Edit profile" };

export default function ProfileSettingsPage() {
  return <ProfileSettings />;
}
