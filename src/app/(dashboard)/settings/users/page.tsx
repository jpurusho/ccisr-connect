import { redirect } from "next/navigation"

/** User management lives in the Users tab of Settings. */
export default function UsersPage() {
  redirect("/settings")
}
