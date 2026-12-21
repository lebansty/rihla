/** The finance partner (Pay Later lender). It approves loans and, after delivery, disburses the freight to Rihla. */
export interface DrawdownRequest {
  drawdownId: string;
  agencyOrgId: string;
  agencyName: string;
  principalMinor: number;
  currency: string;
  tenorDays: number;
}

export interface DisbursementRequest {
  /** Collection row id; also the idempotency key for the disbursement. */
  collectionId: string;
  lenderLoanRef: string | null;
  amountMinor: number;
  currency: string;
}

export type LenderStatus = "PROCESSING" | "APPROVED" | "REJECTED";

export interface LenderAdapter {
  readonly name: string;
  /** Whether results arrive later via the background worker (simulated delay). */
  readonly simulated: boolean;
  requestDrawdown(input: DrawdownRequest): Promise<{ lenderLoanRef: string; status: LenderStatus }>;
  /** Pay the loan principal (the freight) into Rihla's collection account. */
  requestDisbursement(input: DisbursementRequest): Promise<{ ref: string; status: "PROCESSING" | "RECEIVED" | "FAILED"; failureReason?: string }>;
  getRepaymentStatus(lenderLoanRef: string): Promise<{ status: "OPEN" | "REPAID" }>;
}
