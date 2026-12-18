const agentRefreshListeners = new Set<(userInitiated: boolean) => void>()
const localAgentsDetectedListeners = new Set<(agents: readonly string[]) => void>()
let lastDetectedLocalAgents: readonly string[] = []

/** An agent refresh is how a user says a CLI or its login changed; host caches drop on it. */
export function onAgentsRefreshedOnHost(listener: (userInitiated: boolean) => void): () => void {
  agentRefreshListeners.add(listener)
  return () => agentRefreshListeners.delete(listener)
}

export function notifyAgentsRefreshedOnHost(userInitiated = false): void {
  agentRefreshListeners.forEach((listener) => listener(userInitiated))
}

/** Subscribes to local host CLI detection results so catalog prewarm runs only for installed agents. */
export function onLocalAgentsDetected(listener: (agents: readonly string[]) => void): () => void {
  localAgentsDetectedListeners.add(listener)
  return () => localAgentsDetectedListeners.delete(listener)
}

export function recordDetectedLocalAgents(agents: readonly string[]): void {
  const clean = Array.from(new Set(agents.map((item) => item.trim()).filter(Boolean)))
  lastDetectedLocalAgents = clean
  localAgentsDetectedListeners.forEach((listener) => listener(clean))
}

export function getLastDetectedLocalAgents(): readonly string[] {
  return lastDetectedLocalAgents
}
