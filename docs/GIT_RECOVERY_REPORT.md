# Git Recovery Report

## Local repository

`C:\Tanmay\ad_craft_aI` is not a Git repository. There is no local branch, remote, stash, or reflog to restore from.

## GitHub / Origin

GitHub CLI is not installed on this machine. Origin namespaces available to this account were empty. Public GitHub search did not find this AdCraft studio codebase.

## What was recovered

The live Neon database still contains earlier SaaS work that is **not** in the local source tree:

- Applied migrations recorded in `_prisma_migrations`:
  - `20261211100000_saas_credits_payments_chat`
  - `20261211120000_gemini_model_registry`
  - `20261211140000_chat_generation_messages`
  - `20261211160000_provider_scoped_pause_and_capability_routing`
- Tables: `CreditWallet`, `CreditReservation`, `CreditTransaction`, `Plan`, `Payment`, `PaymentEvent`, `Conversation`, `ChatMessage`, `BusinessSettings`, `GeminiModel`
- Existing plans, Gemini model registry rows, conversations, and wallets were preserved. This implementation maps onto those tables instead of recreating conflicting `Plan.slug` / `ConversationMessage` schemas.

The original source for those migrations was not found locally, in the pre-change backup, or in Cursor history.

## Backup

A file backup was created before platform edits:

`C:\Tanmay\.backup\ad_craft_aI-20261217-pre-platform`

Secrets in `backend/.env` were not copied into documentation.

## Not recovered

- Missing Git history and the original SaaS source files
- Any unpushed frontend/backend commits that may have existed on another machine
