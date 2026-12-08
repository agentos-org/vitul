// Copyright 2019-2024 Tauri Programme within The Commons Conservancy
// SPDX-License-Identifier: Apache-2.0
// SPDX-License-Identifier: MIT

// This fixture is copied into a generated app for its TypeScript and build checks.
import {
  ModelBillingType,
  isHarnessKitSubagentModelSelectedEvent,
  type AppModel,
  type AppModelRegistration,
  type AppModelUpdate,
  type AppOpenToolRegistration,
  type HarnessKitDecisionModelConfig,
  type HarnessKitRunRequest,
  type HarnessKitSkillSelection,
  type ModelInfo,
  type TransferFileInfo
} from 'agentos-sdk-ts'
import { createAgentOSClient } from './lib/agentos'

export async function checkAppKitOpenToolTypes(
  sdk: ReturnType<typeof createAgentOSClient>,
  registration: AppOpenToolRegistration
): Promise<string> {
  const { toolId } = await sdk.agentos.registerOpenTool(registration)
  return toolId
}

export async function checkHarnessKitSdkCompatibility() {
  const sdk = createAgentOSClient()
  const skills = await sdk.harnesskit.listSkills()
  const selection: HarnessKitSkillSelection = {
    preferred: skills.map(({ skillId }) => ({ skillId })),
    autoSelect: true
  }
  const decision: HarnessKitDecisionModelConfig = {
    modelId: 'decision-model',
    toolSelectionEnabled: true,
    contextWindowSize: 8192
  }
  const request: HarnessKitRunRequest = {
    requestId: 'request',
    goal: 'Review the project',
    llmConfig: { model: 'chat-model' },
    decisionModelConfig: decision,
    skillSelection: selection,
    skillPolicy: { allowAutomaticSelection: true }
  }
  const run = await sdk.harnesskit.startRun('thread', request)
  const branch = await sdk.harnesskit.forkThread({
    sourceThreadId: 'thread',
    threadId: 'branch',
    throughTurnId: 'turn',
    title: 'Branch'
  })
  const events = await sdk.harnesskit.events('thread', { runId: run.runId })
  for await (const event of events) {
    if (isHarnessKitSubagentModelSelectedEvent(event)) {
      const reason: string | undefined = event.data.reason
      return { branch, reason }
    }
  }
  return { branch }
}

// These APIs are available only to the built-in Harness app on the host.
export async function checkHostOnlyHarnessKitTypes() {
  const sdk = createAgentOSClient()
  const settings = await sdk.harnesskit.getSkillSettings()
  const workspaces = await sdk.harnesskit.listWorkspaces()
  return { settings, workspaces }
}

export async function checkModelKitTypes() {
  const sdk = createAgentOSClient()
  const registration: AppModelRegistration = {
    name: 'chat-model',
    baseUrl: 'https://models.example.com',
    modelEndpoints: ['/v1/chat/completions'],
    contextWindowSize: 32768,
    maxOutputTokens: 4096
  }
  const update: AppModelUpdate = {
    modelEndpoints: ['/v1/chat/completions', '/v1/responses'],
    maxOutputTokens: 2048
  }
  const registered = await sdk.modelkit.registerAppModel({
    request: registration
  })
  if (registered.id) {
    await sdk.modelkit.updateAppModel({
      modelId: registered.id,
      request: update
    })
  }
  const models: ModelInfo[] = await sdk.modelkit.listModels()
  const appModels: AppModel[] = await sdk.modelkit.listAppModels()
  const modelLimit: number | undefined = models[0]?.maxOutputTokens
  const appModelLimit: number | undefined = appModels[0]?.maxOutputTokens
  const modelEndpoints: string[] | undefined = models[0]?.modelEndpoints
  const appModelEndpoints: string[] | undefined = appModels[0]?.modelEndpoints
  return { modelLimit, appModelLimit, modelEndpoints, appModelEndpoints }
}

export function checkModelKitBillingTypes(
  model: ModelInfo
): string | undefined {
  switch (model.billingType) {
    case ModelBillingType.benefitCard:
      return model.cardName
    case ModelBillingType.free:
    case ModelBillingType.inPlan:
      return model.planNameZh ?? model.planNameEn
    default:
      return model.billingType
  }
}

const invalidModel: AppModelRegistration = {
  name: 'chat-model',
  baseUrl: 'https://models.example.com',
  modelEndpoints: ['/v1/chat/completions'],
  // @ts-expect-error The output-token limit must be a number.
  maxOutputTokens: '4096'
}
void invalidModel

const invalidDecision: HarnessKitDecisionModelConfig = {
  modelId: 'decision-model',
  // @ts-expect-error The SDK requires a boolean for tool selection.
  toolSelectionEnabled: 'yes'
}
void invalidDecision

export async function checkNearbyTransferTypes(files: TransferFileInfo[]) {
  const sdk = createAgentOSClient()
  const [peer] = await sdk.discoverykit.getPeers()
  if (peer) {
    const transfer = await sdk.transferkit.send({
      targetDeviceId: peer.deviceId,
      files
    })
    return transfer.targetDeviceId
  }
}
