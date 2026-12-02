import type { Queryable } from '../../db/database';

/** eShop's status for an order still inside its grace period (`OrderStatus.Submitted`, stored by name). */
const SUBMITTED = 'Submitted';

/**
 * Numbers of a user's orders still "Submitted": inside eShop's grace period, not yet picked up by
 * the ordering pipeline. `userId` is the user's Identity id, which orderingdb keeps as the buyer's
 * `IdentityGuid`. In order number order.
 */
export async function findSubmittedOrderNumbers(db: Queryable, userId: string): Promise<number[]> {
  const rows = await db.query<{ orderNumber: number }>(
    `select o."Id" as "orderNumber"
       from ordering.orders o
       join ordering.buyers b on b."Id" = o."BuyerId"
      where b."IdentityGuid" = $1 and o."OrderStatus" = $2
      order by o."Id"`,
    [userId, SUBMITTED],
  );
  return rows.map(row => row.orderNumber);
}
