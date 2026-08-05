import { userRoles, userStatus } from "./constants.js";

export const validator = {
  isUsername: (data: string) => /^[0-9a-zA-Z].*/.test(data),
  isEmail: (data: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data),
  isMobilePhone: (data: string) => /^\d{10}$/.test(data),
  isStrongPassword: (data: string) =>
    /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])(?=.*[^a-zA-Z\d]).{8,}$/.test(data),
  isValidRole: (data: string) => [userRoles.FOS, userRoles.ZSM].includes(data),
  isValidUserStatus: (data: string) => Object.values(userStatus).includes(data),
  isValidUUID: (data: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      data,
    ),
  isDate: (data: string) =>
    /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(data),
};
