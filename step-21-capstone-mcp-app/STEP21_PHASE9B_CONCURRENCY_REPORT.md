# STEP21 Phase 9B Concurrency Report

## Scope
Inventory stock movement race hardening.

## Code change
`recordStockMovement` now:
1. validates product
2. ensures stock row exists (`INSERT ... ON CONFLICT DO NOTHING`)
3. locks row (`SELECT on_hand ... FOR UPDATE`)
4. checks insufficient stock against locked value
5. atomically updates (`on_hand = on_hand + delta`)
6. inserts movement record
All inside tenant transaction.

## Real DB evidence
- Real Neon (NO-BYPASSRLS role): negative on_hand blocked by DB CHECK; rollback leaves no partial movement. VERIFIED AGAINST REAL NEON.
- Prior code had read-then-write race (no lock).

## True parallel concurrency test
- NOT VERIFIED. Environment lacks two independent DB client connections; Neon MCP SQL tool is sequential.
- Required for full verification: two parallel sessions contending on same product row, assert one fails insufficient-stock and final on_hand/movements consistent.

## Risk
Without live parallel test, race fix is code-reviewed + constraint-backed but not stress-proven.
