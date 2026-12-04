import { neon } from "@neondatabase/serverless";
import { COMPANY_POLICIES } from "../src/policy-data";
import { embedTexts, splitIntoPassages, toVectorLiteral, EMBEDDING_DIMENSIONS } from "../src/embeddings";

const url = process.env.DEV_NEON_MIGRATIONS_URL ?? process.env.NEON_URL;
if (!url) {
  throw new Error("DEV_NEON_MIGRATIONS_URL is not set. Add the stockroom_owner connection string to your gitignored .dev.vars.");
}

const sql = neon(url);

const PRODUCT_DESCRIPTIONS_BY_NAME: Record<string, string> = {
  "Wireless Scanner": "Portable wireless barcode scanner for warehouse and retail checkout scanning.",
  "Label Printer": "Desktop label printer for shipping labels and product barcode stickers.",
  "Thermal Paper Rolls": "Thermal paper rolls for receipt printers and point-of-sale terminals.",
  "Barcode Labels": "Adhesive barcode labels for inventory tracking and product labeling.",
};

async function embedPolicies() {
  for (const company of COMPANY_POLICIES) {
    for (const doc of company.documents) {
      const passages = splitIntoPassages(doc.content);
      const embeddings = await embedTexts(passages.map((p) => p.content), process.env as any);
      await sql.transaction((txn) => [
        txn`SELECT set_config('app.tenant_id', ${company.orgId}, true)`,
        txn`INSERT INTO policy_documents (org_id, document_id, title, updated_at)
            VALUES (${company.orgId}, ${doc.documentId}, ${doc.title}, now())
            ON CONFLICT (org_id, document_id)
            DO UPDATE SET title = EXCLUDED.title, updated_at = now()`,
        txn`DELETE FROM policy_passages WHERE org_id = ${company.orgId} AND document_id = ${doc.documentId}`,
        ...passages.map((p, i) =>
          txn`INSERT INTO policy_passages (org_id, document_id, line, content, embedding)
              VALUES (${company.orgId}, ${doc.documentId}, ${p.line}, ${p.content}, ${toVectorLiteral(embeddings[i])}::vector)`,
        ),
      ]);
      console.log(`embedded ${company.orgId}/${doc.documentId} (${passages.length} passages)`);
    }

    // Product descriptions + embeddings by name
    const names = Object.keys(PRODUCT_DESCRIPTIONS_BY_NAME);
    const descs = names.map((n) => PRODUCT_DESCRIPTIONS_BY_NAME[n]);
    const vecs = await embedTexts(descs, process.env as any);
    await sql.transaction((txn) => [
      txn`SELECT set_config('app.tenant_id', ${company.orgId}, true)`,
      ...names.map((name, i) =>
        txn`UPDATE products SET description = ${descs[i]}, description_embedding = ${toVectorLiteral(vecs[i])}::vector
            WHERE org_id = ${company.orgId} AND name = ${name}`,
      ),
    ]);
    console.log(`embedded product descriptions for ${company.orgId}`);
  }
}

await embedPolicies();
console.log(`Done. Embedding dimensions: ${EMBEDDING_DIMENSIONS}`);
