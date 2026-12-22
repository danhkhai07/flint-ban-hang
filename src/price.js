// Selling prices, shared by the screens and by the server's price check. Keep it free of browser code.
// A running price book of the customer, then of the customer's group.
export const bookFor = (books, c) => c && (books?.find((b) => b.running && b.customers.includes(c.id)) ?? books?.find((b) => b.running && b.groups.includes(c.group_id)));
export function bookPrice(item, book, rounding = 1) {
  if (!book) return item.price;
  return book.prices[item.id] ?? Math.round(item.price * (1 + book.percent / 100) / rounding) * rounding;
}
// With a price book the book is the final price; otherwise the group discount applies.
export const linePrice = (item, book, customer, config) => ({ unit_price: bookPrice(item, book, config.priceRounding),
  discount_pct: book ? 0 : config.customerGroups.find((g) => g.id === customer?.group_id)?.discount ?? 0 });
export const lineAmount = (l) => Math.round((Number(l.qty) || 0) * l.unit_price * (1 - (Number(l.discount_pct) || 0) / 100));
