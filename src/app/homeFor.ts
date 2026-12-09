import type { Role } from "@/domain/records"

/** Where each role lands after sign-in. */
export function homeFor(role: Role | undefined): string {
  switch (role) {
    case "admin":
      return "/admin"
    case "trainer":
      return "/trainer"
    case "client":
      return "/client"
    default:
      return "/home"
  }
}
