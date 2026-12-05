export function activityPath(owner?: string, orderID?: string) {
  const query = new URLSearchParams({ $expand: 'items', $orderby: 'createdAt desc' });
  const filters: string[] = [];
  if (owner !== undefined) filters.push("owner eq '" + owner.replaceAll("'", "''") + "'");
  if (orderID !== undefined) filters.push(`(ID eq ${orderID} or orderID eq ${orderID})`);
  if (filters.length) query.set('$filter', filters.join(' and '));
  // CAP's OData parser expects URI-encoded spaces in sort and filter expressions.
  return 'Activity?' + query.toString().replaceAll('+', '%20');
}
