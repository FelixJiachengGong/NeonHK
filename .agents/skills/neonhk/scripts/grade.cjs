'use strict'
// Resolve the engine from this checkout even when invoked from another folder.
require('../../../../src/local.cjs').main(process.argv.slice(2))
