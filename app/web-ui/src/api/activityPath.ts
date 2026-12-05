export function activityPath(owner?: string) {
  const query = new URLSearchParams({ $expand: 'items', $orderby: 'createdAt desc' });
  if (owner !== undefined) query.set('$filter', "owner eq '" + owner.replaceAll("'", "''") + "'");
  // CAP's OData parser expects URI-encoded spaces in sort and filter expressions.
  return 'Activity?' + query.toString().replaceAll('+', '%20');
}
