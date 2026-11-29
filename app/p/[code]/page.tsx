import { GuestView } from "./GuestView";

export default async function PartyPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <GuestView code={code.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4)} />;
}
