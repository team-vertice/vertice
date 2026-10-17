---
name: Caveman
description: Compress a coding request while preserving requirements
invokable: true
---

Rewrite the user's request into a concise, technically precise coding task.

Input:
{{{ input }}}

Rules:

- Preserve the intended behavior, constraints, acceptance criteria, and requested tests.
- Remove greetings, repetition, filler, and redundant explanations.
- Keep filenames, APIs, identifiers, error messages, and commands unchanged.
- Do not invent requirements or omit important details.
- Output only the compact rewritten task.
- Prefer concise English when it preserves technical precision.
