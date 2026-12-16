import fs from 'node:fs'
import path from 'node:path'
import {
  DEFAULT_RELAY_BRANCH,
  RELAY_STATE_PATH,
  REPO_ROOT,
  getDefaultWorktreePath,
  isGitClean,
  normalizeIsolation,
  readRelayState,
  runGit,
  writeRelayState
} from './coco-relay-state.mjs'

function linkSharedNodeModules(repoRoot, worktreePath) {
  const srcModules = path.join(repoRoot, 'node_modules')
  const dstModules = path.join(worktreePath, 'node_modules')
  if (!fs.existsSync(srcModules) || fs.existsSync(dstModules)) {
    return false
  }
  try {
    // Windows 下使用 directory junction 复用依赖目录，无需管理员权限且不触发复制开销
    fs.symlinkSync(srcModules, dstModules, process.platform === 'win32' ? 'junction' : 'dir')
    return true
  } catch {
    return false
  }
}

function isRegisteredWorktree(repoRoot, targetPath, git = runGit) {
  try {
    const out = git(repoRoot, ['worktree', 'list', '--porcelain'])
    const normalizedTarget = path.resolve(targetPath).toLowerCase()
    for (const line of out.split(/\r?\n/)) {
      if (line.startsWith('worktree ')) {
        const wt = path.resolve(line.slice('worktree '.length).trim()).toLowerCase()
        if (wt === normalizedTarget) {
          return true
        }
      }
    }
  } catch {
    // ignore
  }
  return false
}

function hasLocalBranch(repoRoot, branch, git = runGit) {
  try {
    git(repoRoot, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`])
    return true
  } catch {
    return false
  }
}

function inspectBranchUnmerged(repoRoot, baseCommit, branch, git = runGit) {
  if (!hasLocalBranch(repoRoot, branch, git)) {
    return { exists: false, unmergedDiffFiles: 0, diffFailed: false }
  }
  try {
    const diffOut = git(repoRoot, [
      'diff',
      '--name-only',
      baseCommit,
      `refs/heads/${branch}`
    ]).trim()
    const unmergedDiffFiles = diffOut ? diffOut.split(/\r?\n/).filter(Boolean).length : 0
    return { exists: true, unmergedDiffFiles, diffFailed: false }
  } catch (err) {
    // diff 核验失败必须 fail-closed，防止误判为“无未合回改动”而重置分支
    return {
      exists: true,
      unmergedDiffFiles: null,
      diffFailed: true,
      error: err instanceof Error ? err.message : String(err)
    }
  }
}

function inspectWorktreeOrBranchUnmerged(repoRoot, baseCommit, branch, worktreePath, git = runGit) {
  const branchState = inspectBranchUnmerged(repoRoot, baseCommit, branch, git)
  if (branchState.exists || !worktreePath) {
    return branchState
  }
  try {
    const diffOut = git(worktreePath, ['diff', '--name-only', baseCommit, 'HEAD']).trim()
    const unmergedDiffFiles = diffOut ? diffOut.split(/\r?\n/).filter(Boolean).length : 0
    return { exists: false, unmergedDiffFiles, diffFailed: false }
  } catch (err) {
    return {
      exists: false,
      unmergedDiffFiles: null,
      diffFailed: true,
      error: err instanceof Error ? err.message : String(err)
    }
  }
}

export function prepareIsolationWorktree(opts = {}) {
  const repoRoot = path.resolve(opts.repoRoot ?? REPO_ROOT)
  const branch = opts.branch || DEFAULT_RELAY_BRANCH
  const worktreePath = path.resolve(opts.worktreePath ?? getDefaultWorktreePath(repoRoot))
  const noWorktree = Boolean(opts.noWorktree)
  const git = opts.runGit ?? runGit

  if (noWorktree) {
    return normalizeIsolation(
      {
        mode: 'in_place',
        branch,
        worktreePath,
        fallbackReason: '已按配置关闭隔离施工区，使用当前目录按阶段施工（不做自动合并）。',
        mergeStatus: 'skipped_in_place'
      },
      repoRoot
    )
  }

  let baseBranch = null
  let baseCommit = null
  try {
    baseBranch = git(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']).trim()
    baseCommit = git(repoRoot, ['rev-parse', 'HEAD']).trim()
  } catch {
    return normalizeIsolation(
      {
        mode: 'in_place',
        branch,
        worktreePath,
        fallbackReason: '当前目录不是有效 Git 仓库，已降级为就地分段施工（不做自动合并）。',
        mergeStatus: 'skipped_in_place'
      },
      repoRoot
    )
  }

  if (!isGitClean(repoRoot)) {
    return normalizeIsolation(
      {
        mode: 'in_place',
        baseBranch,
        baseCommit,
        branch,
        worktreePath,
        fallbackReason:
          '主线存在未提交改动，已自动降级为当前目录分段施工（不做自动合并，避免覆盖在研代码）。',
        mergeStatus: 'skipped_in_place'
      },
      repoRoot
    )
  }

  try {
    const registered = isRegisteredWorktree(repoRoot, worktreePath, git)
    if (registered && fs.existsSync(worktreePath)) {
      const wtDirty = !isGitClean(worktreePath)
      const diffState = inspectWorktreeOrBranchUnmerged(
        repoRoot,
        baseCommit,
        branch,
        worktreePath,
        git
      )
      if (
        (wtDirty || diffState.diffFailed || (diffState.unmergedDiffFiles ?? 0) > 0) &&
        !opts.forceReset
      ) {
        const fallbackReason = diffState.diffFailed
          ? `无法核验隔离分支 ${branch} 的未合回差异（${diffState.error || 'git diff 失败'}），按 fail-closed 保护策略不重置，安全降级为当前目录分段施工。`
          : `检测到隔离施工区仍有未合回改动（dirty=${wtDirty}, diffFiles=${diffState.unmergedDiffFiles}），已保护现有分支 ${branch} 不重置，安全降级为当前目录分段施工。`
        return normalizeIsolation(
          {
            mode: 'in_place',
            baseBranch,
            baseCommit,
            branch,
            worktreePath,
            fallbackReason,
            mergeStatus: 'skipped_in_place'
          },
          repoRoot
        )
      }
      // 仅确认无未合回残留时才重置持久化隔离施工区到当前干净基线
      git(worktreePath, ['checkout', '-B', branch, baseCommit])
      git(worktreePath, ['reset', '--hard', baseCommit])
      git(worktreePath, ['clean', '-fd', '-e', 'node_modules'])
    } else {
      if (fs.existsSync(worktreePath)) {
        return normalizeIsolation(
          {
            mode: 'in_place',
            baseBranch,
            baseCommit,
            branch,
            worktreePath,
            fallbackReason: `隔离目录 ${worktreePath} 已存在且未注册为受管 worktree，为防止误删已有文件已降级为当前目录分段施工。`,
            mergeStatus: 'skipped_in_place'
          },
          repoRoot
        )
      }
      const branchState = inspectBranchUnmerged(repoRoot, baseCommit, branch, git)
      if (
        branchState.exists &&
        (branchState.diffFailed || (branchState.unmergedDiffFiles ?? 0) > 0) &&
        !opts.forceReset
      ) {
        const fallbackReason = branchState.diffFailed
          ? `隔离目录已移除但分支 ${branch} 仍存在，且无法核验未合回差异（${branchState.error || 'git diff 失败'}），按 fail-closed 保护策略不重置，安全降级为当前目录分段施工。`
          : `隔离目录已移除但分支 ${branch} 仍有未合回改动（diffFiles=${branchState.unmergedDiffFiles}），已保护现有分支不重置，安全降级为当前目录分段施工。`
        return normalizeIsolation(
          {
            mode: 'in_place',
            baseBranch,
            baseCommit,
            branch,
            worktreePath,
            fallbackReason,
            mergeStatus: 'skipped_in_place'
          },
          repoRoot
        )
      }
      if (registered) {
        git(repoRoot, ['worktree', 'prune'])
      }
      git(repoRoot, ['worktree', 'add', '-B', branch, worktreePath, baseCommit])
    }
    linkSharedNodeModules(repoRoot, worktreePath)
    return normalizeIsolation(
      {
        mode: 'worktree',
        baseBranch,
        baseCommit,
        branch,
        worktreePath,
        fallbackReason: null,
        merged: false,
        mergeStatus: 'pending'
      },
      repoRoot
    )
  } catch (err) {
    return normalizeIsolation(
      {
        mode: 'in_place',
        baseBranch,
        baseCommit,
        branch,
        worktreePath,
        fallbackReason: `准备隔离施工区失败（${err instanceof Error ? err.message : String(err)}），已安全降级为当前目录分段施工。`,
        mergeStatus: 'skipped_in_place'
      },
      repoRoot
    )
  }
}

export function mergeIsolationToMain(opts = {}) {
  const repoRoot = path.resolve(opts.repoRoot ?? REPO_ROOT)
  const statePath = opts.statePath ?? RELAY_STATE_PATH
  const state = readRelayState(statePath, repoRoot)

  if (state.phase !== 'ready_to_merge') {
    return {
      ok: false,
      status: 'not_ready_to_merge',
      phase: state.phase,
      reason: `当前阶段为 ${state.phase}（需全部阶段验收 + 全量门禁 + Codex 终审放行后进入 ready_to_merge），拒绝提前合回主线。`
    }
  }

  if (state.isolation.mode !== 'worktree') {
    state.isolation.mergeStatus = 'skipped_in_place'
    state.phase = 'completed'
    state.enabled = false
    writeRelayState(state, statePath)
    return {
      ok: true,
      status: 'skipped_in_place',
      phase: state.phase,
      reason:
        '当前为就地分段施工模式，代码已在当前主目录验收通过，已自动关闭接力，请直接向用户汇报待拍板提交。'
    }
  }

  const wtPath = state.isolation.worktreePath
  const branch = state.isolation.branch || DEFAULT_RELAY_BRANCH
  const baseBranch = state.isolation.baseBranch
  if (!wtPath || !fs.existsSync(wtPath)) {
    state.phase = 'escalated'
    state.enabled = false
    state.isolation.mergeStatus = 'conflict'
    writeRelayState(state, statePath)
    return {
      ok: false,
      status: 'worktree_missing',
      reason: `隔离施工区不存在（${wtPath}），无法自动合回，已停手待人工查看。`
    }
  }

  // 合回前强核主线分支与工作区干净，绝不覆盖用户中途新改的文件
  try {
    const currentMainBranch = runGit(repoRoot, ['rev-parse', '--abbrev-ref', 'HEAD']).trim()
    if (baseBranch && currentMainBranch !== baseBranch) {
      state.phase = 'escalated'
      state.enabled = false
      state.isolation.mergeStatus = 'conflict'
      writeRelayState(state, statePath)
      return {
        ok: false,
        status: 'branch_changed',
        reason: `主仓当前分支已切为 ${currentMainBranch}（原基线为 ${baseBranch}），已停手并保留施工分支 ${branch}，避免误合。`
      }
    }
    if (!isGitClean(repoRoot)) {
      state.phase = 'escalated'
      state.enabled = false
      state.isolation.mergeStatus = 'conflict'
      writeRelayState(state, statePath)
      return {
        ok: false,
        status: 'main_dirty',
        reason: `主线工作区中途产生了未提交改动，已中止自动合回并完整保留施工分支 ${branch}，请人工处理。`
      }
    }

    // 在隔离分支内部打包未提交改动，绝不触碰主线提交历史且遵守提交门禁
    if (!isGitClean(wtPath)) {
      runGit(wtPath, ['add', '-A'])
      runGit(wtPath, [
        '-c',
        'user.name=Coco Relay',
        '-c',
        'user.email=coco-relay@local',
        'commit',
        '-m',
        `relay snapshot: ${state.title}`
      ])
    }

    const aheadCount = Number(
      runGit(repoRoot, ['rev-list', '--count', `HEAD..${branch}`]).trim() || '0'
    )
    if (aheadCount === 0) {
      state.isolation.merged = true
      state.isolation.mergeStatus = 'merged'
      state.phase = 'completed'
      state.enabled = false
      writeRelayState(state, statePath)
      return {
        ok: true,
        status: 'merged_no_diff',
        phase: state.phase,
        reason: '隔离施工区与主线无额外差异，已收口并关闭接力。'
      }
    }

    // 使用 --squash 合回主线暂存区，不自动 commit / push / tag，把提交与发版留给用户拍板
    try {
      runGit(repoRoot, ['merge', '--squash', branch])
    } catch (mergeErr) {
      // 任何冲突立即回滚主线保持干干净净，完整保留施工分支交用户处理
      try {
        runGit(repoRoot, ['reset', '--merge'])
      } catch {
        try {
          runGit(repoRoot, ['reset', '--hard', 'HEAD'])
        } catch {
          // ignore
        }
      }
      state.isolation.merged = false
      state.isolation.mergeStatus = 'conflict'
      state.phase = 'escalated'
      state.enabled = false
      writeRelayState(state, statePath)
      return {
        ok: false,
        status: 'merge_conflict',
        branch,
        worktreePath: wtPath,
        reason: `自动合回主线检测到冲突，已立即回滚主线保持原样并完整保留施工分支 ${branch}（${wtPath}），请人工解决。详情：${mergeErr instanceof Error ? mergeErr.message : String(mergeErr)}`
      }
    }

    state.isolation.merged = true
    state.isolation.mergeStatus = 'merged'
    state.phase = 'completed'
    state.enabled = false
    writeRelayState(state, statePath)
    return {
      ok: true,
      status: 'merged',
      phase: state.phase,
      branch,
      reason:
        '已零冲突自动合回主线工作区（未自动提交、推送或打标签），接力已关闭，请向用户呈报最终验收结果并等待拍板提交与发版。'
    }
  } catch (err) {
    state.phase = 'escalated'
    state.enabled = false
    state.isolation.mergeStatus = 'conflict'
    writeRelayState(state, statePath)
    return {
      ok: false,
      status: 'merge_error',
      reason: `合回主线异常：${err instanceof Error ? err.message : String(err)}，已停手并保留施工分支 ${branch}。`
    }
  }
}
