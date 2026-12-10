import { AmingDrive } from "../../../aming-drive";

export const metadata = { title: "Drive" };

export default async function DashboardDrivePage({ searchParams }: { searchParams: Promise<{ folder?: string }> }) {
  return <AmingDrive folder={(await searchParams).folder} basePath="/dashboard/drive" />;
}
