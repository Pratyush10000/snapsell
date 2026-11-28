export function visitorCheck({ ip, forwardedFor, cloudflareIp }) {
  const hops = (forwardedFor ?? '').split(',').map((part) => part.trim()).filter(Boolean)
  const nearest = cloudflareIp === undefined ? -1 : hops.lastIndexOf(cloudflareIp)
  return {
    viaCloudflare: cloudflareIp !== undefined,
    matches: cloudflareIp !== undefined && ip === cloudflareIp,
    hops: hops.length,
    cloudflareAt: nearest === -1 ? null : hops.length - nearest,
  }
}
