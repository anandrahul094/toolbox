# The Toolbox — Product UX and Quality Standard

This document defines the acceptance criteria for improving the complete product experience. It is a quality gate, not a claim that every scenario has already been tested.

## Product principles

1. A first-time visitor should understand the product and find a useful tool without needing instructions.
2. Search is the fastest path to a tool. Navigation and category browsing are reliable alternatives.
3. Every interactive control has a clear label, visible state, keyboard support where appropriate, and a sufficiently large touch target.
4. Every tool follows a predictable workflow: input → options → processing → result → next action.
5. Errors explain what happened and what the user can do next. A failed operation must never look successful.
6. Explain clearly, on each tool, whether processing is local or uses a remote service. Never imply that all files stay on-device unless that is true for every relevant path.
7. Mobile is a first-class experience, not a compressed desktop layout.

## Experience-wide acceptance criteria

### Discovery and navigation
- Search is available from the global shell and homepage.
- Search supports keyboard focus, arrow-key selection, Enter to open, Escape to dismiss, and clear empty/no-results states.
- Search suggestions use globally understandable examples.
- Categories have descriptive headings and clear tool counts.
- Navigation labels remain understandable when the sidebar is collapsed.
- Current navigation state is visible and announced accessibly.
- Browser Back and Forward preserve expected navigation and search state.
- Every page has a clear route back to a parent or relevant discovery page.
- No dead-end pages, empty links, or controls that appear clickable but do nothing.

### Tool workflow
- Primary action is visually obvious and uses a consistent label.
- File inputs explain accepted formats and relevant size limits before processing.
- Drag-and-drop is optional; selecting a file remains easy on touch devices.
- Inputs are validated before processing, with inline explanations.
- Processing state prevents accidental duplicate submissions and communicates progress where measurable.
- Success state shows the result, output details, and a clear download/copy/use-again action.
- Failure state preserves user input where possible and offers a recovery action.
- Empty, invalid, unsupported, oversized, corrupted, and interrupted inputs are handled deliberately.
- Object URLs, workers, temporary buffers and event listeners are cleaned up when no longer needed.
- No tool reports success unless its output has actually been produced and verified.

### Visual system
- Use consistent spacing, typography, colour tokens, radii, borders and elevation.
- Keep body text readable and secondary text distinguishable in both themes.
- Maintain visible focus indicators and adequate contrast.
- Touch controls should generally be at least 44 CSS pixels high/wide where practical; compact controls must have a documented reason and remain easy to operate.
- Hover effects must not be required to understand or operate an interface.
- Respect reduced-motion preferences.
- Avoid layout shifts when content, errors, results or banners appear.
- Avoid decorative UI that competes with the primary task.

### Responsive behaviour
- Verify common narrow phone widths, larger phones, tablets, laptops and wide desktop screens.
- No horizontal overflow except inside intentionally scrollable data/table regions.
- File selection, editors, dialogs, dropdowns, results and downloads remain usable on mobile.
- Fixed navigation and banners must not cover primary actions or content.
- Respect device safe-area insets.

### Accessibility
- Semantic landmarks and heading order.
- Labels for all inputs and accessible names for icon-only buttons.
- Keyboard operation for search, menus, dialogs, tabs and tool controls.
- Focus is moved into dialogs and returned to the trigger when closed.
- Errors and completion messages are announced without relying on colour alone.
- Contrast and focus states are checked in light and dark themes.
- Images and icons that convey meaning have accessible text; decorative artwork is hidden from assistive technology.

## Quality assurance matrix

Run these checks for every tool family and for each tool with materially different processing logic.

| Area | Test cases |
|---|---|
| Basic operation | Valid small input, typical input, large but supported input |
| Validation | Empty input, malformed input, wrong type, unsupported format |
| Boundaries | Minimum, maximum, just below and just above limits |
| Failure recovery | Corrupt input, interrupted processing, unavailable browser capability |
| Results | Correct output, correct file name/type, copy/download, repeat operation |
| State | Reset, replace input, multiple files, back navigation |
| Device | Mobile touch, tablet, desktop, narrow viewport |
| Accessibility | Keyboard-only, focus visibility, screen-reader labels |
| Themes | Light and dark theme readability |
| Performance | Initial load, tool load, processing responsiveness, memory cleanup |

## Release gates

A change is ready for release only when:
- Production build and type checks pass.
- Catalogue integrity checks pass.
- Automated tests pass where coverage exists.
- Changed routes render their prerendered HTML correctly.
- No new console errors or unhandled promise rejections appear in tested flows.
- Critical user journeys work on mobile and desktop.
- Keyboard and focus behaviour are checked for changed interactive components.
- Existing tools and routes remain available.
- Privacy and security claims match actual implementation, including API calls, proxies, analytics and third-party services.
- Changes have been reviewed before production deployment.

## Known limitation

“Bug-free” cannot be guaranteed by a code review or a single successful build. The goal is to reduce defects through automated checks, representative device testing, regression coverage, clear error handling and staged releases. A build passing is necessary, but it is not proof that every tool is correct.
