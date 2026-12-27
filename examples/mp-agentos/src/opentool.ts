import { defineTool } from '@litevar/vitul-mp'
import { Notes } from './notes'

const notes = new Notes()
defineTool(({ method, params }) => notes.call(method, params))
