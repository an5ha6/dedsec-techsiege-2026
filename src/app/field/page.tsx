import type { Metadata } from "next";
import { FieldApp } from "./field-app";

export const metadata: Metadata = { title: "MNG // FIELD" };

export default function FieldPage() {
  return <FieldApp />;
}
