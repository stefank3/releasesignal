// Self-contained synthetic storefront. No server, accounts, or external resources.
export function checkoutFixture(dropDiscount: boolean): string {
  const unitPriceCents = 6500;
  const quantity = 2;
  const promotionCents = 1500;
  const subtotal = unitPriceCents * quantity;
  const cartTotal = subtotal - promotionCents;
  const checkoutTotal = subtotal - (dropDiscount ? 0 : promotionCents);

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Synthetic checkout</title></head>
<body>
  <section aria-label="Cart">
    <h1>Cart</h1>
    <p>SKU DEMO-LANTERN, quantity ${quantity}. Promotion applied.</p>
    <p>Cart total: <output data-testid="cart-total">${cartTotal}</output> cents</p>
    <button id="continue">Continue to checkout</button>
  </section>
  <section id="checkout" aria-label="Checkout" hidden>
    <h1>Checkout</h1>
    <p>Checkout total: <output data-testid="checkout-total">${checkoutTotal}</output> cents</p>
  </section>
  <script>
    document.getElementById('continue').addEventListener('click', () => {
      document.getElementById('checkout').hidden = false;
    });
  </script>
</body>
</html>`;
}
