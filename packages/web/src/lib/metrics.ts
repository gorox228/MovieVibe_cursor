export function trackMetric(name: string, extra?: Record<string, unknown>) {
  void import('./api').then(({ api }) => {
    void api.trackMetric(name, extra).catch(() => undefined)
  })
}

export function notifyDesktop(title: string, body: string) {
  const bridge = window.movievibeDesktop
  if (bridge?.notify) {
    bridge.notify(title, body)
    return
  }
  if (typeof Notification === 'undefined') return
  if (Notification.permission === 'granted') {
    new Notification(title, { body })
  } else if (Notification.permission === 'default') {
    void Notification.requestPermission().then((status) => {
      if (status === 'granted') new Notification(title, { body })
    })
  }
}
