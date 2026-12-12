// /portal/privacy — the client's own privacy door (Dec 12, 2026 —
// Expert Additions Round 2, item 5): ask for a copy of your file,
// or ask for your account and file to be deleted, and read the
// founder's answer. The page is a thin shell; the door itself is
// src/components/portal/PrivacyRequestDoor.tsx and the rules live
// in src/lib/privacyRequests.ts. Nothing here deletes anything —
// a person decides every request.
import PrivacyRequestDoor from "@/components/portal/PrivacyRequestDoor";

export default function PortalPrivacyPage() {
  return <PrivacyRequestDoor />;
}
