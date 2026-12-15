import { expect, test } from "@playwright/test";
import { checkoutFixture } from "./fixture";

test("RS-DEMO-001 preserves the applied cart discount at checkout", async ({ page }) => {
  const mode = process.env.RS_CHECKOUT_FIXTURE;
  if (mode !== "reference" && mode !== "drop-discount") {
    throw new Error("Fixture mode must be reference or drop-discount");
  }

  await page.setContent(checkoutFixture(mode === "drop-discount"));
  const cart = page.getByRole("region", { name: "Cart" });
  await expect(cart).toContainText("SKU DEMO-LANTERN, quantity 2");
  const cartTotal = cart.getByTestId("cart-total");
  await expect(cartTotal).toHaveText("11500");

  await cart.getByRole("button", { name: "Continue to checkout" }).click();
  const checkout = page.getByRole("region", { name: "Checkout" });
  await expect(checkout).toBeVisible();
  const checkoutTotal = checkout.getByTestId("checkout-total");
  await expect(checkoutTotal).toBeVisible();
  const text = (await checkoutTotal.innerText()).trim();
  expect(text, "Checkout total must be an integer amount in cents").toMatch(/^\d+$/);

  expect(
    Number(text),
    "RS-DEMO-001: Checkout must retain the applied cart discount",
  ).toBe(11500);
});
