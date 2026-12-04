import { networkInterfaces } from "node:os";
import { connection } from "next/server";

/** LAN address so phones on the same Wi-Fi can open /field. */
export async function GET(request: Request) {
  await connection();
  const port = new URL(request.url).port || "3000";
  // Skip virtual adapters (WSL, Hyper-V, Docker, VPN, Windows Mobile Hotspot, Bluetooth) so the URL points at the real Wi-Fi/LAN card.
  const ifaces = Object.entries(networkInterfaces())
    .filter(([name]) => !/vethernet|wsl|docker|virtual|vmware|vbox|loopback|tailscale|zerotier|local area connection\*|bluetooth/i.test(name))
    .flatMap(([name, list]) => (list ?? []).filter((i) => i.family === "IPv4" && !i.internal).map((i) => ({ name, ip: i.address })));
  const pick =
    ifaces.find((i) => /wi-?fi|wlan|^en\d|^eth/i.test(i.name)) ??
    ifaces.find((i) => i.ip.startsWith("192.168.")) ??
    ifaces.find((i) => i.ip.startsWith("10.")) ??
    ifaces[0];
  return Response.json({ url: `http://${pick?.ip ?? "localhost"}:${port}/field` });
}
