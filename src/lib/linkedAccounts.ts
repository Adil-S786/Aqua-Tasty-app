type Account = { id: number; parent_customer_id?: number | null };

/** The account that holds the group's advance: the parent, or the account itself. */
export const advanceHolderId = (id: number, customers: Account[]) =>
  customers.find((c) => c.id === id)?.parent_customer_id ?? id;

/** Ids of every account linked with this one, including itself. */
export const linkedIds = (id: number, customers: Account[]) => {
  const parentId = advanceHolderId(id, customers);
  return [parentId, ...customers.filter((c) => c.parent_customer_id === parentId).map((c) => c.id)];
};
