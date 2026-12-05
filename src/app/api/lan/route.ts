import { networkInterfaces } from "node:os";
import { connection } from "next/server";

/** LAN address so phones on the same Wi-Fi (or on this laptop's hotspot) can open /field. */
export async function GET(request: Request) {
  await connection();
  // Hosted on Railway: the public domain is the link for phones on any network.
  const domain = process.env.RAILWAY_PUBLIC_DOMAIN;
  if (domain) return Response.json({ url: `https://${domain}/field`, public: `https://${domain}`, hosted: true });
  const port = new URL(request.url).port || "3000";
  // Skip virtual adapters (WSL, Hyper-V, Docker, VPN, Bluetooth) so the URL points at a network phones can join.
  const ifaces = Object.entries(networkInterfaces())
    .filter(([name]) => !/vethernet|wsl|docker|virtual|vmware|vbox|loopback|tailscale|zerotier|bluetooth/i.test(name))
    .flatMap(([name, list]) => (list ?? []).filter((i) => i.family === "IPv4" && !i.internal).map((i) => ({ name, ip: i.address })));
  const pick =
    // Windows Mobile Hotspot adapter is only listed while the hotspot is on; phones joined to it can reach only this address.
    ifaces.find((i) => /local area connection\*/i.test(i.name)) ??
    ifaces.find((i) => /wi-?fi|wlan|^en\d|^eth/i.test(i.name)) ??
    ifaces.find((i) => i.ip.startsWith("192.168.")) ??
    ifaces.find((i) => i.ip.startsWith("10.")) ??
    ifaces[0];
  return Response.json({ url: `http://${pick?.ip ?? "localhost"}:${port}/field`, public: await tunnelUrl() });
}

/**
 * Public https link of a running Cloudflare quick tunnel, read from cloudflared's local metrics server
 * (ports 20241-20245). The link changes on every tunnel restart, so the header asks again each time.
 */
async function tunnelUrl(): Promise<string | null> {
  const found = await Promise.all(
    [20241, 20242, 20243, 20244, 20245].map((p) =>
      fetch(`http://127.0.0.1:${p}/quicktunnel`, { signal: AbortSignal.timeout(400), cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { hostname?: string } | null) => (d?.hostname ? `https://${d.hostname}` : null))
        .catch(() => null),
    ),
  );
  return found.find(Boolean) ?? null;
}
