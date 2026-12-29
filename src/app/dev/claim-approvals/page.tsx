import { notFound } from "next/navigation";
import ApprovalLab from "./approval-lab";

export const metadata = { title: "Claim approvals · InField local testing" };

export default function Page() {
  if (process.env.NODE_ENV !== "development" || !process.env.BACKEND_URL) notFound();
  const { hostname, origin } = new URL(process.env.BACKEND_URL);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(hostname)) notFound();
  return <ApprovalLab backend={origin} />;
}
