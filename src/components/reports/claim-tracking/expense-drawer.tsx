import type { ClaimReportKind, ClaimTrackingDetails, ClaimTrackingRow } from "@/lib/api/orient-claim-tracking-service";
import { ClaimApprovalTrail, ClaimAttachments, ClaimDetailDrawer, ClaimVisitSummary, type ClaimDetailField } from "./claim-detail-drawer";
import { claimDate, expenseTrail } from "./expense-trail";

const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const km = (distance?: number | null) => distance == null ? "—" : `${distance} km`;

export function ExpenseDrawer({ row, detail, kind, error, onClose }: {
  row: ClaimTrackingRow;
  detail?: ClaimTrackingDetails;
  kind: ClaimReportKind;
  error: string;
  onClose: () => void;
}) {
  const visit = kind === "visit-claims";
  const trail = detail && expenseTrail(detail);
  const cap = visit
    ? detail?.maxDistanceKm != null ? `${detail.maxDistanceKm} km a day` : "No cap"
    : detail?.capType === "no-cap" ? "No cap" : detail?.cap != null ? money.format(detail.cap) + " per claim" : null;
  const rules = visit ? "Visit claims · Visits › Claims"
    : detail?.approvalEnabled ? ["Approval levels", detail.rulesName].filter(Boolean).join(" · ") : null;
  const capped = row.distanceKm != null && row.claimableDistanceKm != null && row.distanceKm > row.claimableDistanceKm;
  const fields: ClaimDetailField[] = [
    [visit ? "Date of claim (visit date)" : "Date of claim", claimDate(row.claimDate) || "—"],
    ["Submitted", claimDate(row.submissionTime) || "—"],
  ];
  if (visit) {
    fields.push(
      ["Distance", capped ? `${km(row.distanceKm)} · claimed for ${km(row.claimableDistanceKm)}` : km(row.distanceKm)],
      ["Rate", detail?.perKmRate != null ? `${money.format(detail.perKmRate)} per km` : "—"],
    );
  } else if (detail?.transport) {
    fields.push(["Mode of transport", detail.transport]);
  }
  fields.push(
    ["Cap", cap],
    ["Approval path", trail?.path],
    ["Rules", rules],
    row.payoutDate ? ["Payout date", claimDate(row.payoutDate)] : ["At Finance since", claimDate(trail?.financeSince, true) || "—"],
  );
  if (row.validatedAt) fields.push(["Validated", claimDate(row.validatedAt)]);
  if (detail?.payoutReference) fields.push(["Payout reference", detail.payoutReference]);
  if (detail?.rejectionStage) fields.push(["Rejection stage", detail.rejectionStage]);
  if (detail?.remarks) fields.push(["Remarks", detail.remarks]);

  return <ClaimDetailDrawer claimId={row.claimId} type={visit ? "Visit claim" : row.claimType}
    employee={row.employee} employeeCode={row.employeeId} designation={row.designation} status={row.status}
    amount={row.amount == null ? "—" : money.format(row.amount)} fields={fields} onClose={onClose}>
    {!!detail?.attachments?.length && <ClaimAttachments paths={detail.attachments} />}
    {visit && <ClaimVisitSummary legs={detail?.travelLegs}
      warning={capped ? `Above the ${detail?.maxDistanceKm ?? row.claimableDistanceKm} km daily maximum. The claim is processed for ${km(row.claimableDistanceKm)}.` : undefined}
      total={detail?.perKmRate != null && row.amount != null ? `Claimable · ${km(row.claimableDistanceKm)} × ${money.format(detail.perKmRate)} = ${money.format(row.amount)}` : undefined} />}
    <ClaimApprovalTrail steps={trail?.steps} error={error} />
  </ClaimDetailDrawer>;
}
