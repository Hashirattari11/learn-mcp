-- 008: pgvector semantic search. Passages and embeddings live under the same
-- forced row-level security as every other business table. The company is in
-- every key, and current_setting('app.tenant_id', true) fails closed when unset.

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS policy_documents (
  org_id      text NOT NULL,
  document_id text NOT NULL,
  title       text NOT NULL CHECK (length(title) > 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, document_id)
);

CREATE TABLE IF NOT EXISTS policy_passages (
  org_id      text NOT NULL,
  document_id text NOT NULL,
  line        integer NOT NULL CHECK (line > 0),
  content     text NOT NULL CHECK (length(content) > 0),
  embedding   vector(1024) NOT NULL,
  PRIMARY KEY (org_id, document_id, line),
  FOREIGN KEY (org_id, document_id)
    REFERENCES policy_documents (org_id, document_id)
    ON DELETE CASCADE
);

ALTER TABLE products ADD COLUMN IF NOT EXISTS description text;
ALTER TABLE products ADD COLUMN IF NOT EXISTS description_embedding vector(1024);

-- HNSW index for cosine distance on larger tables. At small table sizes Postgres
-- may still choose a sequential scan; EXPLAIN verifies the plan. vector_cosine_ops
-- matches the <=> operator used by semantic search queries.
CREATE INDEX IF NOT EXISTS policy_passages_embedding_hnsw
  ON policy_passages USING hnsw (embedding vector_cosine_ops);

CREATE INDEX IF NOT EXISTS products_description_embedding_hnsw
  ON products USING hnsw (description_embedding vector_cosine_ops)
  WHERE description_embedding IS NOT NULL;

ALTER TABLE policy_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON policy_documents;
CREATE POLICY tenant_isolation ON policy_documents
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE policy_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE policy_passages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON policy_passages;
CREATE POLICY tenant_isolation ON policy_passages
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
