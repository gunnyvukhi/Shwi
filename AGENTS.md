# Project Agent Guidelines

## Mandatory UI/UX Pro Max Skill Usage

For any task in this repository that creates, edits, designs, styles, reviews, or fixes UI, frontend components, pages, layouts, CSS, themes, charts, icons, or user interactions (including anything under `ui/`), **always activate and follow** the project-local `ui-ux-pro-max` skill—even when the user does not explicitly mention it.

### Required Workflow for UI / Frontend Tasks
1. Read `.agents/skills/ui-ux-pro-max/SKILL.md` before designing or editing UI code.
2. Check if `design-system/*/MASTER.md` (and any page override under `design-system/*/pages/`) already exists and follow it when present.
3. Run `.agents/skills/ui-ux-pro-max/scripts/search.py` with Python 3 for relevant `--design-system`, `--domain`, or `--stack react` queries as specified by the skill.
   - On Windows, if bare `python3` or `python` hits a blocked `WindowsApps` alias in the sandbox, use `C:\Users\anh.nguyentuan\AppData\Local\Python\bin\python3.exe` (or another working Python 3 binary on the system).
4. Consult the companion project skills in `.agents/skills/` when applicable (`design-system`, `ui-styling`, `design`, `brand`, `slides`, `banner-design`), adapting recommendations to this project's actual frontend stack in `ui/package.json` (React 19, TypeScript, Vite, CSS stylesheets, `lucide-react`, `react-icons`, `recharts`, `zustand`).
5. Apply the skill's UX, accessibility (contrast, keyboard focus, semantic labels/ARIA, reduced motion), responsive layout, and visual/icon consistency checks before concluding UI work.
