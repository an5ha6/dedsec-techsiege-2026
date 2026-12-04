import { reporterView } from "@/lib/store";

/** Trust score and remaining daily quota for one reporter/device. */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[\w-]{6,64}$/.test(id)) return Response.json({ error: "id required" }, { status: 400 });
  return Response.json(reporterView(id));
}
