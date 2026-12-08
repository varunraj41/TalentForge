import type { Role } from "@/domain/records"

/** Where each role lands after sign-in. */
export function homeFor(role: Role | undefined): string {
  return role === "trainer" ? "/trainer" : role === "client" ? "/client" : "/home"
}
