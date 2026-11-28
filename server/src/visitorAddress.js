import { BlockList, isIPv6 } from 'node:net'

const CLOUDFLARE_IPV4 = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
]
const CLOUDFLARE_IPV6 = [
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32',
]

const cloudflare = new BlockList()
for (const range of CLOUDFLARE_IPV4) {
  const [address, prefix] = range.split('/')
  cloudflare.addSubnet(address, Number(prefix), 'ipv4')
}
for (const range of CLOUDFLARE_IPV6) {
  const [address, prefix] = range.split('/')
  cloudflare.addSubnet(address, Number(prefix), 'ipv6')
}

export function isCloudflare(address) {
  try {
    return cloudflare.check(address, isIPv6(address) ? 'ipv6' : 'ipv4')
  } catch {
    return false
  }
}

export function trustRenderAndCloudflare(address, hop) {
  return hop < 2 || (hop === 2 && isCloudflare(address))
}
