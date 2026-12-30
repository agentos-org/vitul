// The SDK is also callable directly (including browser preview). Validate
// output paths again here before using them in generated code or filenames.
const valid = (path) =>
  typeof path === 'string' && /^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/i.test(path)
export function routes({ entry, pages, subPackages = [], tabBar }) {
  if ((entry !== undefined) === (pages !== undefined))
    throw Error('Expected one of frontend.entry or pages')
  const main = pages ?? [{ path: 'pages/index/index', entry }]
  const paths = new Set(['app', 'runtime', 'base', 'comp', 'utils'])
  const roots = []
  const groups = [{ root: '', pages: main }, ...subPackages]
  for (const group of groups) {
    if (!Array.isArray(group.pages) || !group.pages.length)
      throw Error('Empty mp-wechat pages')
    if (group !== groups[0]) {
      if (!valid(group.root)) throw Error('Invalid mp-wechat package root')
      const prefix = group.root.toLowerCase() + '/'
      if (
        roots.some(
          (other) => prefix.startsWith(other) || other.startsWith(prefix)
        )
        || main.some((p) => p.path.toLowerCase().startsWith(prefix))
      )
        throw Error('Overlapping mp-wechat packages')
      roots.push(prefix)
    }
    for (const { path, entry } of group.pages) {
      if (
        !valid(path)
        || path.toLowerCase() === '__vitul'
        || !/\.[jt]sx$/.test(entry)
      )
        throw Error('Invalid mp-wechat page')
      const full = ((group.root ? group.root + '/' : '') + path).toLowerCase()
      if (paths.has(full)) throw Error('Duplicate or reserved mp-wechat page')
      paths.add(full)
    }
  }
  if (tabBar) {
    const tabs = tabBar.list.map((tab) => tab.pagePath)
    if (
      tabs.length < 2
      || tabs.length > 5
      || new Set(tabs).size !== tabs.length
      || tabs.some((path) => !main.some((p) => p.path === path))
    )
      throw Error('Invalid mp-wechat tabBar')
  }
  return groups.map(({ root, pages }) => ({
    root,
    pages: pages.map((page) => ({
      ...page,
      full: root ? root + '/' + page.path : page.path
    }))
  }))
}
