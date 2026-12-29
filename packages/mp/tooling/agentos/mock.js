;(() => {
  function setRecentStatus(text) {
    if (text !== null && (typeof text !== 'string' || text.length > 128))
      return false
    const line = (text ?? '')
      .replace(/[\s\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]+/g, ' ')
      .trim()
    if (parent !== window)
      parent.postMessage({ recentStatus: line }, location.origin)
    return true
  }
  const bridge = {
    async request(message) {
      const response = await fetch('/__mp-agentos/call', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(message)
      })
      if (!response.ok)
        throw Error(
          'Mock bridge: ' + ((await response.text()) || response.status)
        )
      const reply = await response.json()
      if ('recentStatus' in reply) setRecentStatus(reply.recentStatus)
      return reply
    }
  }
  window.agentos = window.agentosMobile = { bridge, setRecentStatus }
  setRecentStatus(null)
  function apply({ lang, dark, insets }) {
    const root = document.documentElement
    root.lang = lang
    root.dataset.theme = dark ? 'dark' : 'light'
    ;['top', 'right', 'bottom', 'left'].forEach((side, i) =>
      root.style.setProperty('--agentos-safe-' + side, insets[i] + 'px')
    )
  }
  if (parent !== window) apply(parent.layout)
  window.addEventListener('message', (event) => {
    if (
      event.source === parent
      && event.origin === location.origin
      && event.data?.insets
    )
      apply(event.data)
  })
})()
