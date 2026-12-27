import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cleanRoomCode, ROOM_CODE } from "@/game/sim/wire";
import Load from "@/ui/Load";

type Props = { params: Promise<{ roomId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Room ${cleanRoomCode((await params).roomId)}`, robots: { index: false } };
}
/** The link a host sends to friends. */
export default async function Page({ params }: Props) {
  const code = cleanRoomCode((await params).roomId);
  if (!ROOM_CODE.test(code)) notFound();
  return <Load code={code} />;
}
