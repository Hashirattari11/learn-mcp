export interface PolicyDoc {
  documentId: string;
  title: string;
  content: string;
}

export interface CompanyPolicies {
  orgId: string;
  label: string;
  documents: PolicyDoc[];
}

export const COMPANY_POLICIES: CompanyPolicies[] = [
  {
    orgId: "org_demo",
    label: "Demo Distributors",
    documents: [
      {
        documentId: "discount-policy",
        title: "Discount Policy",
        content: [
          "1. Sales reps may offer up to 10% discount to new customers without manager approval.",
          "2. Discounts above 10% and up to 20% require sales manager approval before confirming the order.",
          "3. Discounts above 20% are not allowed under any circumstances.",
        ].join("\n"),
      },
      {
        documentId: "returns-policy",
        title: "Returns Policy",
        content: [
          "1. Unopened items may be returned within 30 days of delivery for a full refund.",
          "2. Opened items may be returned within 14 days of delivery only if defective, with manager approval.",
          "3. Custom or special-order items are not eligible for return unless defective on arrival.",
        ].join("\n"),
      },
      {
        documentId: "credit-terms",
        title: "Credit Terms",
        content: [
          "1. Standard payment terms are Net 30 days from invoice date for approved customers.",
          "2. New customers must pay in advance until credit is approved by finance.",
          "3. Overdue balances over 60 days pause new shipments until the account is current.",
        ].join("\n"),
      },
    ],
  },
  {
    orgId: "org_other",
    label: "Other Retail",
    documents: [
      {
        documentId: "discount-policy",
        title: "Discount Policy",
        content: [
          "1. Sales reps may offer up to 5% discount to new customers without manager approval.",
          "2. Discounts above 5% and up to 15% require sales manager approval before confirming the order.",
          "3. Discounts above 15% are not allowed under any circumstances.",
        ].join("\n"),
      },
      {
        documentId: "returns-policy",
        title: "Returns Policy",
        content: [
          "1. Unopened items may be returned within 15 days of delivery for a full refund.",
          "2. Opened items may be returned within 7 days of delivery only if defective, with manager approval.",
          "3. Clearance items are final sale and not eligible for return.",
        ].join("\n"),
      },
      {
        documentId: "credit-terms",
        title: "Credit Terms",
        content: [
          "1. Standard payment terms are Net 15 days from invoice date for approved customers.",
          "2. New customers must pay in advance until credit is approved by finance.",
          "3. Overdue balances over 30 days pause new shipments until the account is current.",
        ].join("\n"),
      },
    ],
  },
];

export const PRODUCT_DESCRIPTIONS: Record<string, Record<string, string>> = {
  org_demo: {
    "prd_0be3be30d5b1": "Portable wireless barcode scanner for warehouse and retail checkout scanning.",
    "prd_4a8f05220d7a": "Desktop label printer for shipping labels and product barcode stickers.",
    "prd_3ba177e2bb82": "Thermal paper rolls for receipt printers and point-of-sale terminals.",
    "prd_59f8d6744f4f": "Adhesive barcode labels for inventory tracking and product labeling.",
  },
  org_other: {
    "prd_0be3be30d5b1": "Portable wireless barcode scanner for quick inventory counting and checkout.",
    "prd_4a8f05220d7a": "Compact label printer for shelf labels and shipping stickers.",
    "prd_3ba177e2bb82": "Thermal paper rolls for POS receipts and kitchen printers.",
    "prd_59f8d6744f4f": "Adhesive barcode labels for shelf pricing and stock tracking.",
  },
};
