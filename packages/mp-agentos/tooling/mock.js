;(() => {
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
      return response.json()
    }
  }
  window.agentos = window.agentosMobile = { bridge }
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
