/** Strip network identifiers, and phone numbers for anonymous visitors, from a signup audit entry. */
export function redactAuditChanges(
  changes: Record<string, unknown>,
  phoneFieldIds: string[],
  isSignedIn: boolean
): Record<string, unknown> {
  const hidden = (key: string) =>
    /^ip/i.test(key) || (!isSignedIn && (/phone/i.test(key) || phoneFieldIds.includes(key)))
  const clean = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(clean)
    if (!value || typeof value !== "object") return value
    return Object.fromEntries(
      Object.entries(value).filter(([key]) => !hidden(key)).map(([key, v]) => [key, clean(v)])
    )
  }
  return clean(changes) as Record<string, unknown>
}
