import type pg from 'pg';

/**
 * Inventory invariant (blueprint 6.3): each ticket type's counters equal its ledger.
 * reserved_quantity = sum of ACTIVE allocations, sold_quantity = sum of CONSUMED allocations.
 * (reserved + sold <= total is the ticket_types_capacity_ck CHECK.) Returns the offending ticket type ids.
 */
export async function inventoryMismatches(client: pg.Client): Promise<string[]> {
  const { rows } = await client.query<{ id: string }>(`
    SELECT tt.id
    FROM ticket_types tt
    LEFT JOIN inventory_allocations a ON a.ticket_type_id = tt.id
    GROUP BY tt.id
    HAVING tt.reserved_quantity <> COALESCE(SUM(a.quantity) FILTER (WHERE a.status = 'ACTIVE'), 0)
        OR tt.sold_quantity <> COALESCE(SUM(a.quantity) FILTER (WHERE a.status = 'CONSUMED'), 0)
    ORDER BY tt.id`);
  return rows.map((r) => r.id);
}
