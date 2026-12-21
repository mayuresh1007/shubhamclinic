---
trigger: model_decision
description: "Apply whenever working on pharmacy invoices, Schedule H/H1/X registers, prescription handoff, patient privacy/consent, or GST export reports."
---

# India Healthcare & Pharmacy Compliance Rules

1. **Rule 65 Invoice Header & Lines:** Every retail pharmacy invoice must display Store GSTIN, Drug License Numbers (Forms 20, 20B, 21, 21B), sequential invoice number, and per-line HSN, Batch Number, Expiry Date, and MRP.
2. **Schedule H1 Enforcement:** If any cart item has `scheduleType = 'H1'`, block checkout until the following are captured and saved to `schedule_h1_register`:
   - Patient full name, age, and address
   - Prescribing doctor name, qualification, and medical council registration number
   - Medicine name, batch number, dispensed quantity, and optional prescription image URL
3. **OPD Consultation Receipts:** Keep healthcare consultation fees GST-exempt (Entry 74) and separate from taxable pharmacy/consumable line items.
4. **DPDP & Security Hygiene:** Capture patient consent timestamp on registration, mask sensitive PII in application logs, and never expose owner purchase rates/margins to non-Owner roles.
