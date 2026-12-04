import { networkInterfaces } from "node:os";
import { connection } from "next/server";

/** LAN address so phones on the same Wi-Fi can open /field. */
export async function GET(request: Request) {
  await connection();
  const port = new URL(request.url).port || "3000";
  // Skip virtual adapters (WSL, Hyper-V, Docker, VPN) so the URL points at the real Wi-Fi/LAN card.
  const ips = Object.entries(networkInterfaces())
    .filter(([name]) => !/vethernet|wsl|docker|virtual|vmware|vbox|loopback|tailscale|zerotier/i.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((i) => i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
  const ip = ips.find((a) => a.startsWith("192.168.")) ?? ips.find((a) => a.startsWith("10.")) ?? ips[0] ?? "localhost";
  return Response.json({ url: `http://${ip}:${port}/field` });
}
