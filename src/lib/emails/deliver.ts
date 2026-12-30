/** Ask the server to send one dispatch, and record a refusal instead of leaving it queued. */
export type Deliver = (dispatchId: string) => Promise<{ ok: boolean; error?: string }>

export async function deliverOrFail(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  dispatchId: string,
  deliver: Deliver
): Promise<{ ok: boolean; error?: string }> {
  const result = await deliver(dispatchId).catch((err: Error) => ({ ok: false, error: err.message }))
  if (result.ok) return result
  const error = result.error || "Send failed"
  // Only a row the server never claimed: a claimed one is "sending", "sent" or
  // already "failed", for instance when the connection dropped mid-send.
  await db
    .from("dispatch_queue")
    .update({ status: "failed", error_message: error })
    .eq("id", dispatchId)
    .eq("status", "pending")
  return { ok: false, error }
}
