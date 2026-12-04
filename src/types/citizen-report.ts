export const ISSUE_TYPES = ["Pothole", "Garbage", "Streetlight", "Drain", "Water", "Building"] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export type CitizenStatus = "reported" | "verified" | "in-progress" | "resolved";

export interface CitizenReport {
  id: string;
  type: IssueType;
  title: string;
  description: string;
  severity: number;
  locationName: string;
  latitude: number;
  longitude: number;
  photoDataUrl?: string;
  status: CitizenStatus;
  reportedAt: string;
  verifiedAt?: string;
  inProgressAt?: string;
  resolvedAt?: string;
}
