import type { Metadata } from "next";
import { CitizenApp } from "@/components/citizen/citizen-app";

export const metadata: Metadata = {
  title: "MNG//INFRA — Citizen Portal",
  description: "Report and track civic infrastructure issues in Mangaluru and Dakshina Kannada.",
};

export default function CitizenPage() {
  return <CitizenApp />;
}
