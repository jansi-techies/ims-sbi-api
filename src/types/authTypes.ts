export interface AuthenticatedUser {
  id: string;
  role: string;
  email: string;
  employee_id: string;
  warehouse_id: string | null;
}
