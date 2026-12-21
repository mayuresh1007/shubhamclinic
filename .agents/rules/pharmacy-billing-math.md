---
trigger: model_decision
description: "Apply whenever writing or editing pharmacy POS billing, GST calculation, loose-tablet pricing, FEFO batch selection, or distributor GRN scheme math."
---

# Pharmacy Billing, FEFO & GST Math Rules

1. **FEFO Auto-Selection:** Always auto-select the active batch with the earliest valid `expiryDate` where `availableUnits > 0`.
2. **Hard Block on Expired Stock:** Reject billing any batch where `expiryDate <= today` at both UI and API layers.
3. **Loose Tablet Pro-Rata Pricing:**
   - Formula: `unitMrp = stripMrp / unitsPerStrip`.
   - Billed price for loose units must NEVER exceed `unitMrp * qtyUnits`.
   - Deduct exact integer `qtyUnits` from `inventory_batches.availableUnits`.
4. **Configurable GST Calculation (India):**
   - Support item-level HSN and configurable GST rates (0%, 5%, 12%, 18%).
   - Split intra-state tax equally into `CGST = gst/2` and `SGST = gst/2`; use `IGST` for inter-state B2B.
   - Reconcile `taxableValue + cgst + sgst + roundOff === grandTotal` to the exact paisa.
5. **Distributor Free Schemes (e.g., 10 + 1 Free):**
   - Add total received units (`paidUnits + freeUnits`) to batch stock.
   - Compute effective landed purchase cost per unit as `totalInvoiceCost / (paidUnits + freeUnits)`.
   - Flag doctor samples (`isSample = true`) separately so they are excluded from ITC (GSTR-2B) reports.
