export type DeskRole = 'admin' | 'staff';

export const ROLES: DeskRole[];

export function normaliseRole(value: unknown): DeskRole | null;
export function isAdminRole(role: unknown): boolean;
export function isStaffRole(role: unknown): boolean;
export function canOpenDesk(role: unknown): boolean;
export function canRecordPayment(role: unknown): boolean;
export function canUpdateOrders(role: unknown): boolean;
export function canDeleteRecords(role: unknown): boolean;
export function canManageStoreSettings(role: unknown): boolean;
export function canManageStaff(role: unknown): boolean;
export function canManageDeliveryZones(role: unknown): boolean;
export function canManageLegalPolicies(role: unknown): boolean;
export function visibleAdminTabs(role: unknown): string[];
export function canOpenTab(role: unknown, tab: string): boolean;
export function canReadCustomerEnquiries(role: unknown): boolean;
