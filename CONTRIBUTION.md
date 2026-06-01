# Contributing to Doom Player

Thank you for your interest in contributing to the Doom Player component! To maintain high code quality and consistency with the Datacore ecosystem, please adhere to the following rules when developing new features or refactoring code.

## Guidelines

### 1. Arrow Functions Prohibition
*   **Do not use arrow functions (`() => {}`)** inside the React component and logic files. All functions must use standard function syntax:
    ```javascript
    function handleSomething() {
        // ...
    }
    ```
*   This applies to React event callbacks, hook dependencies, helper methods, array map/filter iterators, and promises.

### 2. Styling Standards
*   Styles must align with the Host-Native Theme Adaptability standard, integrating cleanly with Obsidian CSS color properties (like `var(--background-primary)`, `var(--text-normal)`).
*   Any dialogs, modal overlays, or leaderboard frames must have fully opaque backgrounds to prevent underlying gameplay frames from bleeding through.

### 3. Git commits
*   Ensure that any new dependency scripts or assets are registered under the local cache directory (`data/cache/`) rather than hardcoding external CDNs inside the JSX core.
