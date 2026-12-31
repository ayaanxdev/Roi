import type { PostHog } from 'posthog-js'

const posthogKey = import.meta.env.VITE_POSTHOG_KEY as string | undefined
const posthogHost =
  (import.meta.env.VITE_POSTHOG_HOST as string | undefined) ??
  'https://us.i.posthog.com'

let clientPromise: Promise<PostHog | null> | null = null

export function initAnalytics(): Promise<PostHog | null> {
  if (!posthogKey || posthogKey.trim().length === 0) {
    return Promise.resolve(null)
  }
  if (!clientPromise) {
    clientPromise = import('posthog-js')
      .then(({ default: posthog }) => {
        posthog.init(posthogKey.trim(), {
          api_host: posthogHost,
          person_profiles: 'identified_only',
          respect_dnt: true,
          disable_session_recording: true,
        })
        return posthog
      })
      .catch(() => null)
  }
  return clientPromise
}

export function identifyUser(userId: string, email?: string): void {
  void initAnalytics().then((client) => {
    if (!client) return
    client.identify(userId, email ? { email } : undefined)
  })
}

export function resetAnalytics(): void {
  void initAnalytics().then((client) => {
    if (!client) return
    client.reset()
  })
}

export function trackEvent(
  eventName: string,
  properties?: Record<string, string | number | boolean | null>,
): void {
  void initAnalytics().then((client) => {
    if (!client) return
    client.capture(eventName, properties)
  })
}
