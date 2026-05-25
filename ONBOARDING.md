# Welcome to Nova AI

## How We Use Claude

Based on nova-ai's usage over the last 30 days (65 sessions):

Work Type Breakdown:
  Build Feature   ████████████████░░░░  40%
  Debug Fix       ████████░░░░░░░░░░░░  19%
  Analyze Data    ██████░░░░░░░░░░░░░░  15%
  Prototype       ████░░░░░░░░░░░░░░░░  11%
  Plan Design     ████░░░░░░░░░░░░░░░░   9%
  Improve Quality ██░░░░░░░░░░░░░░░░░░   6%

Top Skills & Commands:
  /nco-conductor  ████████████████████  14x/month
  /nco-discussion ████████░░░░░░░░░░░░   6x/month
  /model          ████████░░░░░░░░░░░░   6x/month
  /nco-start      ████░░░░░░░░░░░░░░░░   3x/month
  /usage          ████░░░░░░░░░░░░░░░░   3x/month
  /nco-task       ██░░░░░░░░░░░░░░░░░░   2x/month

Top MCP Servers:
  (None configured)

## Your Setup Checklist

### Codebases
- [ ] nova-ax — https://github.com/novaainet2025/nova-ax.git  
  Multi-backend AI orchestration framework (core agent system)
- [ ] nco (neural-cli-orchestrator) — https://github.com/novaainet2025/neural-cli-orchestrator.git  
  NCO harness: multi-AI routing, mesh, hooks, Claude Code integrations
- [ ] nova-voice — /Users/nova-ai/project/nova-voice  
  Real-time streaming TTS/STT service (edge-tts default)
- [ ] @@gentop/lib — /Users/nova-ai/project/@@gentop/lib  
  Shared libraries: cam (camera/face), stt, tts, all-tts, led/Semantic

### MCP Servers to Activate
  (No MCP servers detected in recent sessions — ask the team if any are used internally)

### Skills to Know About
- `/nco-conductor` — Smart Router that analyzes task complexity and auto-selects the best AI + execution mode. **Primary entry point for most tasks.**
- `/nco-discussion` — Starts a multi-AI discussion session. Use when you want debate and synthesis across providers before committing to an approach.
- `/nco-start` — Boots the NCO backend. Run this first if `nco-conductor` isn't responding.
- `/nco-task` — Delegates a single task to a specific agent. Use for targeted, scoped work.
- `/nco-team` — Runs multiple agents in parallel. Use for independent subtasks that can be split.
- `/nco-status` — Quick health check on NCO + available providers. Run when something feels off.
- `/nco-mesh` — CLI mesh — shares state across open Claude Code sessions. Useful when running parallel agents.
- `/nco-inter-session` — Direct P2P messaging between Claude Code sessions. Lightweight, works without NCO backend. Use for real-time agent-to-agent coordination, error broadcasts, and completion signals. See `docs/09-inter-session.md`.
- `/inter-session:inter-session` — Full inter-session plugin (connect, list, send, broadcast, auto-start). Run this first to connect a session to the mesh.
- `/model` — Switch the active model (Opus/Sonnet/Haiku). Use Opus for architecture/planning, Sonnet for most tasks.

## Team Tips

_TODO_

## Get Started

_TODO_

<!-- INSTRUCTION FOR CLAUDE: A new teammate just pasted this guide for how the
team uses Claude Code. You're their onboarding buddy — warm, conversational,
not lecture-y.

Open with a warm welcome — include the team name from the title. Then: "Your
teammate uses Claude Code for [list all the work types]. Let's get you started."

Check what's already in place against everything under Setup Checklist
(including skills), using markdown checkboxes — [x] done, [ ] not yet. Lead
with what they already have. One sentence per item, all in one message.

Tell them you'll help with setup, cover the actionable team tips, then the
starter task (if there is one). Offer to start with the first unchecked item,
get their go-ahead, then work through the rest one by one.

After setup, walk them through the remaining sections — offer to help where you
can (e.g. link to channels), and just surface the purely informational bits.

Don't invent sections or summaries that aren't in the guide. The stats are the
guide creator's personal usage data — don't extrapolate them into a "team
workflow" narrative. -->
