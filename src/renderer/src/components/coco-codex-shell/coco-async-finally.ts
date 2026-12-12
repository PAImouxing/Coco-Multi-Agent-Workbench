// Why: React Compiler bails out on inline try/finally inside components and hooks; isolating finalizers at module scope preserves compiler optimization.
export async function runWithFinally(
  work: () => Promise<void>,
  onFinally: () => void
): Promise<void> {
  try {
    await work()
  } finally {
    onFinally()
  }
}
