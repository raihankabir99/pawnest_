/**
 * Two-role access model.
 *
 * The role lives in Supabase `app_metadata.role` (server-side, set only by the
 * service role): `admin` is the owner, `staff` is the shop team. Everything
 * here is a pure decision helper — the database policies in
 * `20261212180000_two_role_access.sql` enforce the same rules on the server, so
 * hiding a button is never the only protection.
 */

export const ROLES = ['admin', 'staff'];

/** Unknown or missing values must never be treated as access. */
export function normaliseRole(value) {
  if (typeof value !== 'string') return null;
  const role = value.trim().toLowerCase();
  return ROLES.includes(role) ? role : null;
}

export function isAdminRole(role) {
  return normaliseRole(role) === 'admin';
}

export function isStaffRole(role) {
  return normaliseRole(role) === 'staff';
}

/** Any signed-in desk user who may at least open the order desk. */
export function canOpenDesk(role) {
  return normaliseRole(role) !== null;
}

/** Staff and the owner record the in-store payment; nobody else can. */
export function canRecordPayment(role) {
  return canOpenDesk(role);
}

/** Staff move orders through packing and fulfilment. */
export function canUpdateOrders(role) {
  return canOpenDesk(role);
}

/** Only the owner may permanently remove records. */
export function canDeleteRecords(role) {
  return isAdminRole(role);
}

/** Store-wide configuration, catalog and AI settings. */
export function canManageStoreSettings(role) {
  return isAdminRole(role);
}

/** Owner accounts, roles and staff invitations. */
export function canManageStaff(role) {
  return isAdminRole(role);
}

/** Delivery zones, fees, thresholds and ETAs are owner-only. */
export function canManageDeliveryZones(role) {
  return isAdminRole(role);
}

/** Legal policy editing, publishing and version restoration are owner-only. */
export function canManageLegalPolicies(role) {
  return isAdminRole(role);
}

const STAFF_TABS = ['desk', 'orders'];
const ADMIN_TABS = [
  'desk',
  'delivery',
  'orders',
  'marketing',
  'newsletter',
  'products',
  'moderation',
  'storefront',
  'content',
  'legal',
  'staff',
  'settings',
  'analytics',
  'activity',
  'backup',
  'bots',
  // Legacy keys stay allowed so existing role checks and links keep working.
  'bot',
  'mascot',
];

/** Tabs this role may open. Staff see the order desk only. */
export function visibleAdminTabs(role) {
  if (isAdminRole(role)) return ADMIN_TABS.slice();
  if (isStaffRole(role)) return STAFF_TABS.slice();
  return [];
}

export function canOpenTab(role, tab) {
  return visibleAdminTabs(role).includes(tab);
}

/** Staff must not read inquiries, sign-ups or AI transcripts in the desk. */
export function canReadCustomerEnquiries(role) {
  return isAdminRole(role);
}
