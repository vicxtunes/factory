import { notFound } from "next/navigation";
import { after } from "next/server";

import { FileBrowser } from "@repo/ui/files/FileBrowser";
import { RowsSkeleton } from "@repo/ui/skeletons/blocks";
import { Loading } from "@repo/ui/skeletons/Loading";
import { filesCaller } from "@repo/lib/files/access";
import { folderIdSchema } from "@repo/lib/files/core";
import { FileService } from "@repo/lib/files/service";

// Aming's own Drive (the factory's files), for office staff (/dashboard/drive)
// and designers (/graphics/drive): a folder at a time (?folder=<id>; none: the top).
export async function AmingDrive({ folder, basePath }: { folder: string | undefined; basePath: string }) {
  const folderId = folder === undefined ? null : folderIdSchema.safeParse(folder).data;
  if (folderId === undefined) notFound();
  return (
    <Loading skeleton={<RowsSkeleton />}>
      <Browser folderId={folderId} basePath={basePath} />
    </Loading>
  );
}

async function Browser({ folderId, basePath }: { folderId: string | null; basePath: string }) {
  const via = { as: "aming" } as const;
  const found = await filesCaller(via).catch(() => null);
  if (!found) notFound();
  const listing = await found.drive.list(found.scope, folderId, found.access);
  if (!listing) notFound();
  if (folderId && FileService.missingPreviews(listing)) after(() => found.drive.ensurePreviews(found.scope, folderId));
  return <FileBrowser listing={listing} basePath={basePath} scope={{ locale: found.scope.locale, timeZone: found.scope.timeZone }} via={via} />;
}
