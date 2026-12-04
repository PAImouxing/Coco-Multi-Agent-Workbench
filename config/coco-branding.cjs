'use strict'

// Single source of truth for Coco's outbound product identity.
// Everything here overrides the upstream Orca values, so upstream edits to the
// same keys never require resolving a conflict by hand.
const appId = 'com.coco.desktop'
const productName = 'Coco'
const protocolScheme = 'coco'
const githubOwner = 'PAImouxing'
const githubRepo = 'Coco-Multi-Agent-Workbench'
const githubFullRepo = `${githubOwner}/${githubRepo}`
const releaseRepo = 'Coco-Releases'
const releaseFullRepo = `${githubOwner}/${releaseRepo}`

function buildIdentity() {
  return {
    appId,
    productName,
    protocols: [{ name: productName, schemes: [protocolScheme] }]
  }
}

module.exports = {
  appId,
  productName,
  protocolScheme,
  githubOwner,
  githubRepo,
  githubFullRepo,
  releaseRepo,
  releaseFullRepo,
  buildIdentity
}
