export function formatPrice(rupees) {
  return '₹' + new Intl.NumberFormat('en-IN').format(rupees)
}
