import { defineTool, host } from '@litevar/vitul-mp-agentos/runtime'
import { Notes } from './notes'

defineTool(({ method, params }) => new Notes(host.storage).call(method, params))
