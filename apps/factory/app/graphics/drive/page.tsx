import { redirect } from "next/navigation";

import { getDesignerSession } from "@repo/lib/auth/session";

import { AmingDrive } from "../../aming-drive";
import { GraphicsShell } from "../shell";

export const metadata = { title: "Drive · Graphics" };

export default async function GraphicsDrivePage({ searchParams }: { searchParams: Promise<{ folder?: string }> }) {
  const session = await getDesignerSession();
  if (!session) redirect("/graphics");
  return (
    <GraphicsShell name={session.name} avatarUrl={session.avatarUrl}>
      <AmingDrive folder={(await searchParams).folder} basePath="/graphics/drive" />
    </GraphicsShell>
  );
}
